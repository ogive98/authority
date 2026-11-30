/**
 * Print agent — pulls AUTHORITY print jobs (device token) and prints them
 * silently on the Windows printer (TSC MH241) through Chromium.
 *
 * Reliability: transient print errors are retried locally, then acknowledged
 * FAILED and re-queued server-side with exponential backoff (max 3 attempts).
 * A job the agent could not acknowledge stays CLAIMED and the server requeues
 * it after its claim timeout. Events also go to a rotating local log file so
 * support can diagnose a station without the ERP.
 */
const { BrowserWindow, app } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");

const HEARTBEAT_MS = 30_000;
const POLL_MS = 5_000;
const PRINT_TIMEOUT_MS = 45_000;
const LOCAL_PRINT_RETRIES = 1;
const LOCAL_RETRY_DELAY_MS = 2_000;
const LOG_MAX_BYTES = 1_000_000;

/** Windows exposes TSC label printers by brand or model code in their name. */
const TSC_PRINTER_PATTERN =
  /(^|[^a-z0-9])(tsc|mh240|mh241|mh340|te200|te210|te244|te300|da210|da220|da240)([^a-z0-9]|$)/i;

/** @type {NodeJS.Timeout | null} */
let pollTimer = null;
/** @type {NodeJS.Timeout | null} */
let heartbeatTimer = null;
let busy = false;
let started = false;
let printerWindow = null;
/** @type {string | null} */
let detectedTscPrinter = null;
/** @type {string | null} */
let loggedDetection = null;
/** @type {string | null} */
let logFilePath = null;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function initLogFile() {
  if (logFilePath) return logFilePath;
  try {
    logFilePath = path.join(app.getPath("userData"), "print-agent.log");
  } catch {
    logFilePath = null;
  }
  return logFilePath;
}

/** Rotating one-file log (print-agent.log → print-agent.log.1 above 1 MB). */
function fileLog(line) {
  const target = initLogFile();
  if (!target) return;
  try {
    const stats = fs.statSync(target);
    if (stats.size > LOG_MAX_BYTES) {
      try {
        fs.unlinkSync(`${target}.1`);
      } catch {
        /* first rotation */
      }
      fs.renameSync(target, `${target}.1`);
    }
  } catch {
    /* file does not exist yet */
  }
  try {
    fs.appendFileSync(target, `${new Date().toISOString()} ${line}\n`);
  } catch {
    /* a log failure must never break printing */
  }
}

function isTscPrinterName(name) {
  return TSC_PRINTER_PATTERN.test(String(name ?? ""));
}

function pickTscPrinter(printers) {
  const match = (printers ?? []).find((printer) => isTscPrinterName(printer.name));
  return match ? match.name : null;
}

function getDetectedTscPrinter() {
  return detectedTscPrinter;
}

function apiBase() {
  return (process.env.AUTHORITY_API_URL || "http://127.0.0.1:3001").replace(/\/$/, "");
}

async function api(path, auth, init = {}) {
  const headers = {
    Accept: "application/json",
    Authorization: `Bearer ${auth.token}`,
    "X-Authority-Company-Id": auth.companyId,
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(init.headers || {}),
  };
  const res = await fetch(`${apiBase()}${path}`, { ...init, headers });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message = body?.message || `HTTP ${res.status}`;
    // Status must be visible: heartbeat fallback and log filters key on it.
    throw new Error(`${path}: ${message} (HTTP ${res.status})`);
  }
  return body;
}

function hiddenWindow() {
  if (printerWindow && !printerWindow.isDestroyed()) return printerWindow;
  printerWindow = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  return printerWindow;
}

async function listPrinters() {
  try {
    const printers = await hiddenWindow().webContents.getPrintersAsync();
    const mapped = printers.map((printer) => ({
      name: printer.name,
      driver: printer.description || undefined,
      isDefault: Boolean(printer.isDefault),
    }));
    detectedTscPrinter = pickTscPrinter(mapped);
    return mapped;
  } catch {
    return [];
  }
}

function logDetection(log) {
  const next = detectedTscPrinter ?? "none";
  if (loggedDetection === next) return;
  loggedDetection = next;
  if (detectedTscPrinter) {
    log(`[print-agent] imprimante TSC auto-détectée: ${detectedTscPrinter}`);
  } else {
    log(
      "[print-agent] aucune imprimante TSC détectée — repli sur l'imprimante Windows par défaut",
    );
  }
}

/** Detection is local: it must run even before the device is paired. */
async function detectPrinters(log) {
  await listPrinters();
  logDetection(log);
  return detectedTscPrinter;
}

async function printJob(job) {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  try {
    const html = String(job.html || "");
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await new Promise((resolve) => {
      let settled = false;
      const finish = (ok, error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ ok, error });
      };
      const timer = setTimeout(
        () => finish(false, "timeout impression"),
        PRINT_TIMEOUT_MS,
      );
      win.webContents.print(
        {
          silent: true,
          printBackground: true,
          copies: Math.max(1, Number(job.copies) || 1),
          ...(job.printerName || detectedTscPrinter
            ? { deviceName: job.printerName || detectedTscPrinter }
            : {}),
          margins: { marginType: "none" },
          // Exact label size in microns. Without these the TSC driver applies
          // its own paper size and scales the page, which skewed the prints.
          scaleFactor: 100,
          usePrinterDefaultPageSize: false,
          pageSize: {
            width: Math.round(Number(job.widthMm) * 1000),
            height: Math.round(Number(job.heightMm) * 1000),
          },
        },
        (success, failureReason) => finish(success, failureReason),
      );
    });
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

/** One local retry absorbs "printer busy" blips before the server backoff. */
async function printWithRetries(job, log) {
  let result = await printJob(job);
  for (let attempt = 1; attempt <= LOCAL_PRINT_RETRIES && !result.ok; attempt += 1) {
    log(`[print-agent] job ${job.id} — retry local ${attempt}/${LOCAL_PRINT_RETRIES}`);
    await sleep(LOCAL_RETRY_DELAY_MS * attempt);
    result = await printJob(job);
  }
  return result;
}

async function ack(auth, jobId, status, error) {
  await api(`/api/v1/print_agent/print-jobs/${jobId}/ack`, auth, {
    method: "POST",
    body: JSON.stringify({
      status,
      ...(error ? { error: String(error).slice(0, 900) } : {}),
    }),
  });
}

async function pullOnce(readDeviceAuth, log) {
  if (busy) return;
  const auth = readDeviceAuth();
  if (!auth?.token) return;
  busy = true;
  try {
    const result = await api(
      "/api/v1/print_agent/print-agents/jobs?limit=5",
      auth,
    );
    for (const job of result?.jobs ?? []) {
      const target = job.printerName || detectedTscPrinter || "default";
      log(
        `[print-agent] job ${job.id} → ${target}${
          job.printerName ? "" : detectedTscPrinter ? " (TSC auto)" : ""
        } ×${job.copies}`,
      );
      const printed = await printWithRetries(job, log);
      try {
        const acked = await ack(
          auth,
          job.id,
          printed.ok ? "PRINTED" : "FAILED",
          printed.ok ? undefined : printed.error,
        );
        log(
          `[print-agent] job ${job.id} ${printed.ok ? "printed" : "failed"}${
            acked?.retryAt ? ` — retry planned ${acked.retryAt}` : ""
          }`,
        );
      } catch (error) {
        log(`[print-agent] ack ${job.id}: ${error.message} (server will requeue)`);
      }
    }
  } catch (error) {
    if (!/HTTP 403|HTTP 401|fetch failed|ECONNREFUSED/.test(String(error.message))) {
      log(`[print-agent] poll: ${error.message}`);
    }
  } finally {
    busy = false;
  }
}

async function announce(auth, log) {
  const printers = await listPrinters();
  logDetection(log);
  const hostname = os.hostname();
  const appVersion = app.getVersion();
  try {
    await api("/api/v1/print_agent/print-agents/heartbeat", auth, {
      method: "POST",
      body: JSON.stringify({ status: "ONLINE", printers, appVersion }),
    });
  } catch (error) {
    // First contact after a server reset / reinstall: register the station.
    if (/HTTP 404/.test(String(error.message))) {
      await api("/api/v1/print_agent/print-agents/register", auth, {
        method: "POST",
        body: JSON.stringify({ hostname, printers, appVersion }),
      });
      return;
    }
    throw error;
  }
}

async function heartbeat(readDeviceAuth, log) {
  const auth = readDeviceAuth();
  if (!auth?.token) return;
  try {
    await announce(auth, log);
  } catch (error) {
    if (!/HTTP 401|HTTP 403|fetch failed|ECONNREFUSED/.test(String(error.message))) {
      log(`[print-agent] heartbeat: ${error.message}`);
    }
  }
}

/** Register + pull immediately — used at boot and right after device pairing. */
async function refreshAgent(readDeviceAuth, log = console.log) {
  const sink = (line) => {
    log(line);
    fileLog(line);
  };
  await heartbeat(readDeviceAuth, sink);
  await pullOnce(readDeviceAuth, sink);
}

function startPrintAgent({ readDeviceAuth, log = console.log }) {
  if (started) return;
  started = true;
  const sink = (line) => {
    log(line);
    fileLog(line);
  };
  const tick = () => {
    void heartbeat(readDeviceAuth, sink);
    void pullOnce(readDeviceAuth, sink);
  };
  void detectPrinters(sink);
  setTimeout(tick, 800);
  heartbeatTimer = setInterval(
    () => void heartbeat(readDeviceAuth, sink),
    HEARTBEAT_MS,
  );
  pollTimer = setInterval(() => void pullOnce(readDeviceAuth, sink), POLL_MS);
  sink(`[print-agent] started → ${apiBase()} · ${os.hostname()}`);
}

function stopPrintAgent() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (pollTimer) clearInterval(pollTimer);
  heartbeatTimer = null;
  pollTimer = null;
  started = false;
}

module.exports = {
  startPrintAgent,
  stopPrintAgent,
  refreshAgent,
  listPrinters,
  getDetectedTscPrinter,
  getLogFilePath: initLogFile,
  isTscPrinterName,
};
