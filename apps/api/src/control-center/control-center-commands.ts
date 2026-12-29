import { existsSync } from 'node:fs';
import {
  CONTROL_CENTER_COMMAND_TYPES,
  CONTROL_CENTER_DEFAULT_APP_VERSION,
  CONTROL_CENTER_LEDGER_VERSION,
  CONTROL_CENTER_PATHS,
  CONTROL_CENTER_PURGE_CODES,
  CONTROL_CENTER_SYNC_SCOPES,
  type ControlCenterCommandLedger,
  type ControlCenterCommandLedgerEntry,
  type ControlCenterCommandResultPayload,
  type ControlCenterDocument,
  type ControlCenterInstallationState,
  type ControlCenterTrustedKey,
} from './control-center.constants';
import { instantNanos, verifyEnvelope } from './control-center-crypto';
import {
  isTrustAnchorKey,
  type RuntimeBootstrapClient,
} from './control-center-client';
import { readJsonFile, writePrivateJsonAtomic } from './control-center-store';
import { statePaths } from './control-center-state';

type JsonRecord = Record<string, unknown>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function record(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

export class LedgerError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'LedgerError';
  }
}

export function readCommandLedger(
  ledgerPath: string,
): ControlCenterCommandLedger {
  if (!existsSync(ledgerPath)) {
    return { v: CONTROL_CENTER_LEDGER_VERSION, entries: {} };
  }
  const parsed = record(readJsonFile(ledgerPath));
  if (
    !parsed ||
    parsed.v !== CONTROL_CENTER_LEDGER_VERSION ||
    !record(parsed.entries)
  ) {
    throw new LedgerError('LEDGER_INVALID');
  }
  return parsed as unknown as ControlCenterCommandLedger;
}

export function writeCommandLedger(
  ledgerPath: string,
  ledger: ControlCenterCommandLedger,
): void {
  writePrivateJsonAtomic(ledgerPath, ledger);
}

export type CommandVerification =
  { ok: true; payload: JsonRecord } | { ok: false; code: string };

export function verifyDeliveredCommand(
  delivered: unknown,
  options: {
    trustedKeys: ControlCenterTrustedKey[];
    state: ControlCenterInstallationState;
    now: bigint;
  },
): CommandVerification {
  const item = record(delivered);
  const envelope = record(item?.document);
  if (
    !envelope ||
    envelope.v !== 1 ||
    envelope.alg !== 'ed25519' ||
    typeof envelope.keyId !== 'string' ||
    typeof envelope.signature !== 'string' ||
    !record(envelope.payload)
  ) {
    return { ok: false, code: 'COMMAND_FORMAT_INVALID' };
  }
  const anchor = options.trustedKeys.find(
    (entry) => entry.keyId === envelope.keyId && isTrustAnchorKey(entry),
  );
  if (!anchor) {
    return { ok: false, code: 'COMMAND_KEY_UNKNOWN' };
  }
  if (
    !verifyEnvelope(
      envelope as unknown as ControlCenterDocument,
      anchor.publicKey,
    )
  ) {
    return { ok: false, code: 'COMMAND_SIGNATURE_INVALID' };
  }
  const payload = record(envelope.payload) as JsonRecord;
  if (
    typeof payload.commandId !== 'string' ||
    !UUID_PATTERN.test(payload.commandId) ||
    payload.commandId !== item?.commandId ||
    payload.agentId !== options.state.installationId ||
    payload.targetInstanceId !== options.state.instanceId ||
    payload.commandType !== item?.commandType ||
    payload.schemaVersion !== 1 ||
    typeof payload.idempotencyKey !== 'string' ||
    payload.idempotencyKey.trim() === '' ||
    (payload.parameters !== undefined &&
      payload.parameters !== null &&
      record(payload.parameters) === null)
  ) {
    return { ok: false, code: 'COMMAND_BINDING_MISMATCH' };
  }
  if (!CONTROL_CENTER_COMMAND_TYPES.has(payload.commandType as string)) {
    return { ok: false, code: 'COMMAND_UNKNOWN_TYPE' };
  }
  const expiresAt = instantNanos(payload.expiresAt);
  if (expiresAt === null) {
    return { ok: false, code: 'COMMAND_FORMAT_INVALID' };
  }
  if (options.now >= expiresAt) {
    return { ok: false, code: 'COMMAND_EXPIRED' };
  }
  return { ok: true, payload };
}

export interface TelemetrySnapshot {
  payload: {
    appVersion: string;
    health: 'OK' | 'DEGRADED';
    collectedAt: string;
    components: { name: string; status: 'UP' | 'DEGRADED' }[];
    metrics: { cache_present: number; rights_usable: number };
  };
  health: 'OK' | 'DEGRADED';
  usable: boolean;
  cachePresent: boolean;
  rights: string;
}

export function collectTelemetry(
  state: ControlCenterInstallationState,
  client: RuntimeBootstrapClient,
  nowMs = Date.now(),
): TelemetrySnapshot {
  const cache = client.readCache();
  const rights = client.evaluateOffline(BigInt(nowMs) * 1_000_000n);
  const usable = rights.ok && rights.usable === true;
  const rightsLabel = rights.ok ? rights.licenseState : rights.reason;
  const health: 'OK' | 'DEGRADED' = usable ? 'OK' : 'DEGRADED';
  return {
    payload: {
      appVersion: String(
        state.appVersion ?? CONTROL_CENTER_DEFAULT_APP_VERSION,
      ).slice(0, 64),
      health,
      collectedAt: new Date(nowMs).toISOString(),
      components: [{ name: 'runtime', status: usable ? 'UP' : 'DEGRADED' }],
      metrics: {
        cache_present: cache ? 1 : 0,
        rights_usable: usable ? 1 : 0,
      },
    },
    health,
    usable,
    cachePresent: Boolean(cache),
    rights: String(rightsLabel),
  };
}

export async function executeCommand(
  payload: JsonRecord,
  context: {
    client: RuntimeBootstrapClient;
    state: ControlCenterInstallationState;
    clock?: () => number;
  },
): Promise<ControlCenterCommandResultPayload> {
  const { client, state } = context;
  const now = context.clock ?? Date.now;
  const parameters = record(payload.parameters) ?? {};
  if (payload.commandType === 'HEALTH_CHECK') {
    const snapshot = collectTelemetry(state, client, now());
    return {
      status: 'SUCCEEDED',
      summary: snapshot.usable
        ? 'Runtime healthy'
        : `Runtime degraded: ${snapshot.rights}`.slice(0, 500),
      data: {
        cache_present: snapshot.cachePresent,
        usable: snapshot.usable,
        rights: snapshot.rights.slice(0, 200),
        key_protection: state.keyProtection.provider,
      },
    };
  }
  if (payload.commandType === 'SYNC_NOW') {
    const scope =
      typeof parameters.scope === 'string' ? parameters.scope : 'ALL';
    if (!CONTROL_CENTER_SYNC_SCOPES.has(scope)) {
      return {
        status: 'FAILED',
        summary: `Unsupported sync scope: ${scope.slice(0, 64)}`,
      };
    }
    const refreshed = await client.refresh();
    if (!refreshed.ok) {
      return {
        status: 'FAILED',
        summary: `Sync refused: ${refreshed.reason}`.slice(0, 500),
        data: { scope },
      };
    }
    const rights = client.evaluateOffline();
    return {
      status: 'SUCCEEDED',
      summary: `Sync completed (scope=${scope})`,
      data: {
        scope,
        license: refreshed.license?.state ?? 'NONE',
        entitlement: refreshed.entitlement?.state ?? 'NONE',
        usable: Boolean(rights.ok && rights.usable),
      },
    };
  }
  if (payload.commandType === 'COLLECT_TELEMETRY') {
    const snapshot = collectTelemetry(state, client, now());
    let sent = false;
    try {
      const posted = await client.signedPost(
        CONTROL_CENTER_PATHS.telemetry,
        snapshot.payload,
      );
      sent = posted.status === 200;
    } catch {
      sent = false;
    }
    return {
      status: sent ? 'SUCCEEDED' : 'FAILED',
      summary: sent ? 'Telemetry collected' : 'Telemetry refused',
      data: {
        health: snapshot.health,
        sent,
        cache_present: snapshot.cachePresent,
      },
    };
  }
  return { status: 'FAILED', summary: 'Unsupported command type' };
}

export interface CommandSkip {
  commandId: string;
  code: string;
}

export interface CommandOutcome {
  commandId: string;
  commandType: string;
  status: 'SUCCEEDED' | 'FAILED';
  reported: boolean;
  replayed: boolean;
  code: string | null;
}

export interface CommandProcessResult {
  ok: boolean;
  reason?: string;
  detail?: string;
  status?: number | null;
  purged?: boolean;
  installationId?: string;
  pulled?: number;
  reported?: number;
  skipped?: CommandSkip[];
  results?: CommandOutcome[];
}

function handleRejected(
  response: { status: number; body: unknown },
  client: RuntimeBootstrapClient,
): CommandProcessResult {
  const body = record(response.body);
  if (response.status === 403) {
    const reason = typeof body?.code === 'string' ? body.code : 'FORBIDDEN';
    const purged = CONTROL_CENTER_PURGE_CODES.has(reason);
    if (purged) {
      client.purgeCache();
    }
    return { ok: false, reason, status: 403, purged };
  }
  return {
    ok: false,
    reason: `HTTP_${response.status}`,
    status: response.status,
    purged: false,
  };
}

export async function processCommands(
  client: RuntimeBootstrapClient,
  state: ControlCenterInstallationState,
  stateDir: string,
  options: { clock?: () => number } = {},
): Promise<CommandProcessResult> {
  const clock = options.clock ?? Date.now;
  const paths = statePaths(stateDir);
  let response: { status: number; body: unknown };
  try {
    response = await client.signedGet(CONTROL_CENTER_PATHS.commands);
  } catch {
    return { ok: false, reason: 'NETWORK_ERROR' };
  }
  if (response.status !== 200) {
    return handleRejected(response, client);
  }
  const body = record(response.body);
  const list = Array.isArray(body?.commands) ? body.commands : [];
  const trustedKeys = await client.fetchKeyHistory();
  if (!trustedKeys) {
    return { ok: false, reason: 'KEY_HISTORY_UNAVAILABLE' };
  }
  let ledger: ControlCenterCommandLedger;
  try {
    ledger = readCommandLedger(paths.ledgerPath);
  } catch (error) {
    if (error instanceof LedgerError) {
      return { ok: false, reason: error.code };
    }
    throw error;
  }
  const results: CommandOutcome[] = [];
  const skipped: CommandSkip[] = [];
  let reported = 0;
  for (const delivered of list) {
    const deliveredId =
      typeof record(delivered)?.commandId === 'string'
        ? (record(delivered)?.commandId as string)
        : 'unknown';
    const verified = verifyDeliveredCommand(delivered, {
      trustedKeys,
      state,
      now: BigInt(clock()) * 1_000_000n,
    });
    if (!verified.ok) {
      skipped.push({ commandId: deliveredId, code: verified.code });
      continue;
    }
    const payload = verified.payload;
    const commandId = payload.commandId as string;
    const idempotencyKey = payload.idempotencyKey as string;
    let entry: ControlCenterCommandLedgerEntry | undefined =
      ledger.entries[commandId];
    if (entry && entry.idempotencyKey !== idempotencyKey) {
      skipped.push({ commandId, code: 'COMMAND_IDEMPOTENCY_MISMATCH' });
      continue;
    }
    if (entry && entry.reportedAt) {
      skipped.push({ commandId, code: 'COMMAND_ALREADY_REPORTED' });
      continue;
    }
    if (!entry) {
      let result: ControlCenterCommandResultPayload;
      try {
        result = await executeCommand(payload, { client, state, clock });
      } catch (error) {
        result = {
          status: 'FAILED',
          summary: `Execution error: ${
            error instanceof Error ? error.message : 'unknown'
          }`.slice(0, 500),
        };
      }
      entry = {
        idempotencyKey,
        executedAt: new Date(clock()).toISOString(),
        result,
        reportedAt: null,
        outcome: 'PENDING',
      };
      ledger.entries[commandId] = entry;
      writeCommandLedger(paths.ledgerPath, ledger);
    }
    const currentEntry = entry;
    let submitted: { status: number; body: unknown };
    try {
      submitted = await client.signedPost(
        `${CONTROL_CENTER_PATHS.commands}/${commandId}/result`,
        currentEntry.result,
      );
    } catch {
      results.push({
        commandId,
        commandType: payload.commandType as string,
        status: currentEntry.result.status,
        reported: false,
        replayed: false,
        code: 'RESULT_NOT_REPORTED',
      });
      continue;
    }
    const nowIso = new Date(clock()).toISOString();
    if (submitted.status === 200) {
      const replayed = Boolean(record(submitted.body)?.replayed);
      currentEntry.reportedAt = nowIso;
      currentEntry.outcome = replayed ? 'REPLAYED' : 'REPORTED';
      reported += 1;
      results.push({
        commandId,
        commandType: payload.commandType as string,
        status: currentEntry.result.status,
        reported: true,
        replayed,
        code: null,
      });
    } else {
      const submitBody = record(submitted.body);
      const code =
        typeof submitBody?.code === 'string'
          ? submitBody.code
          : `HTTP_${submitted.status}`;
      if (
        submitted.status === 409 &&
        (code === 'CC.COMMAND_EXPIRED' || code === 'CC.CONFLICT')
      ) {
        currentEntry.reportedAt = nowIso;
        currentEntry.outcome = code;
      } else {
        currentEntry.outcome = 'RESULT_REJECTED';
      }
      results.push({
        commandId,
        commandType: payload.commandType as string,
        status: currentEntry.result.status,
        reported: false,
        replayed: false,
        code,
      });
    }
    writeCommandLedger(paths.ledgerPath, ledger);
  }
  writeCommandLedger(paths.ledgerPath, ledger);
  return {
    ok: true,
    installationId: state.installationId,
    pulled: list.length,
    reported,
    skipped,
    results,
  };
}

export interface TelemetrySendResult {
  ok: boolean;
  reason?: string;
  status?: number | null;
  purged?: boolean;
  installationId?: string;
  health?: 'OK' | 'DEGRADED';
  usable?: boolean;
  cachePresent?: boolean;
  collectedAt?: string;
}

export async function sendTelemetry(
  client: RuntimeBootstrapClient,
  state: ControlCenterInstallationState,
  options: { clock?: () => number } = {},
): Promise<TelemetrySendResult> {
  const nowMs = (options.clock ?? Date.now)();
  const snapshot = collectTelemetry(state, client, nowMs);
  let response: { status: number; body: unknown };
  try {
    response = await client.signedPost(
      CONTROL_CENTER_PATHS.telemetry,
      snapshot.payload,
    );
  } catch {
    return { ok: false, reason: 'NETWORK_ERROR' };
  }
  if (response.status !== 200) {
    return handleRejected(response, client);
  }
  return {
    ok: true,
    installationId: state.installationId,
    health: snapshot.health,
    usable: snapshot.usable,
    cachePresent: snapshot.cachePresent,
    collectedAt: snapshot.payload.collectedAt,
  };
}
