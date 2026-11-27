/** Client helpers for Control Center Thunder observability (`/api/super-admin/v1/thunder`). */

export type SaThunderBreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";

export type SaThunderBreaker = {
  dependencyKey: string;
  state: SaThunderBreakerState;
  stateGauge: 0 | 1 | 2;
  failures: number;
  openedAt: string | null;
};

export type SaMonitorSnapshot = {
  schemaVersion: 1;
  asOf: string;
  cpu: {
    usageRatio: number | null;
    loadAvg1: number | null;
    cores: number;
  };
  ram: {
    usedBytes: number;
    totalBytes: number;
    usageRatio: number;
    processRssBytes: number;
  };
  workers: {
    enabled: boolean;
    queues: Array<{ family: string; concurrency: number }>;
  };
  queues: Array<{
    family: string;
    pending: number;
    running: number;
    failed: number;
    pausedByModule: number;
  }>;
  jobs: {
    pending: number;
    running: number;
    failed: number;
    completed: number;
    cancelled: number;
    pausedByModule: number;
    dlq: number;
  };
  events: {
    outboxLag: number;
    outboxLagSeconds: {
      oldest: number | null;
      p50: number | null;
      p95: number | null;
      p99: number | null;
    };
    outboxDlq: number;
    publishedLastMinute: number;
    eventsPerSecondEstimate: number;
    processedEventRows: number;
  };
  breakers: SaThunderBreaker[];
  admission: {
    rejectTotal: number;
    rejectByReason: Record<string, number>;
  };
  metrics: {
    scrapePath: string;
    contentType: string;
    jobSuccessTotal: number;
    jobFailTotal: number;
    jobRetryTotal: number;
    admissionRejectTotal: number;
  };
  tracing: {
    enabled: boolean;
    tracerName: string;
  };
  db: {
    ok: boolean;
    poolUsageRatio: number | null;
  };
  redis: {
    configured: boolean;
    ok: boolean;
    usedMemoryBytes: number | null;
  };
  api: {
    p95Ms: number | null;
  };
  pressure: {
    shedP4: boolean;
    reason?: string;
  };
  systemMode: string;
};

export type SaDlqItem = {
  id: string;
  jobId: string;
  companyId: string | null;
  jobType: string;
  queue: string;
  lastError: string;
  attempts: number;
  createdAt: string;
};

export type SaOutboxDlqItem = {
  id: string;
  outboxId: string;
  companyId: string | null;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  eventVersion: number;
  lastError: string;
  publishAttempts: number;
  createdAt: string;
  failedAt: string;
};

export type SaDlqPage<T> = { items: T[]; nextCursor: string | null };

type ApiFail = { ok: false; status: number; message: string };

async function parseError(res: Response): Promise<ApiFail> {
  const body = (await res.json().catch(() => ({}))) as {
    code?: string;
    message?: string | string[];
  };
  let message = `HTTP ${res.status}`;
  if (Array.isArray(body.message)) message = body.message.join(", ");
  else if (typeof body.message === "string" && body.message) message = body.message;
  return { ok: false, status: res.status, message };
}

async function call<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: true; data: T } | ApiFail> {
  try {
    const res = await fetch(`/api/super-admin/v1/thunder${path}`, {
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init?.method && init.method !== "GET"
          ? { "Content-Type": "application/json" }
          : {}),
      },
      cache: "no-store",
      ...init,
    });
    if (!res.ok) return parseError(res);
    if (res.status === 204) return { ok: true, data: null as T };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function fetchSaMonitorSnapshot() {
  return call<SaMonitorSnapshot>("/monitor/snapshot");
}

export function fetchSaDlq(limit = 20, cursor?: string | null) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  return call<SaDlqPage<SaDlqItem>>(`/dlq?${params.toString()}`);
}

export function fetchSaOutboxDlq(limit = 20, cursor?: string | null) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  return call<SaDlqPage<SaOutboxDlqItem>>(`/outbox-dlq?${params.toString()}`);
}

export function forceOpenSaBreaker(dependencyKey: string) {
  return call<SaThunderBreaker>(
    `/breakers/${encodeURIComponent(dependencyKey)}/open`,
    { method: "POST" },
  );
}

export function resetSaBreaker(dependencyKey: string) {
  return call<SaThunderBreaker>(
    `/breakers/${encodeURIComponent(dependencyKey)}/reset`,
    { method: "POST" },
  );
}

export function formatBytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const units = ["o", "Ko", "Mo", "Go", "To"];
  let n = value;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n < 10 && i > 0 ? n.toFixed(1) : Math.round(n)} ${units[i]}`;
}

export function formatSeconds(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value < 60) return `${Math.round(value)} s`;
  if (value < 3600) return `${Math.floor(value / 60)} min ${Math.round(value % 60)} s`;
  return `${Math.floor(value / 3600)} h ${Math.floor((value % 3600) / 60)} min`;
}
