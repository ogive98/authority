/** Client helpers for Control Center aggregate metrics (`/api/super-admin/v1/metrics`). */

export type SaDayPoint = { day: string; count: number };

export type SaMetricsOverview = {
  asOf: string;
  days: number;
  audit: {
    total: number;
    byDay: SaDayPoint[];
    topActions: Array<{ action: string; count: number }>;
  };
  sessions: {
    createdByDay: SaDayPoint[];
    activeByRealm: Record<string, number>;
  };
  jobs: {
    createdByDay: SaDayPoint[];
    failedByDay: SaDayPoint[];
    byStatus: Record<string, number>;
    dlqByDay: SaDayPoint[];
    dlqTotal: number;
  };
  keys: {
    byStatus: Record<string, number>;
    revenueByMonth: Array<{ month: string; count: number; revenueCents: number }>;
  };
  instance: {
    companiesByStatus: Record<string, number>;
    users: number;
    sites: number;
  };
};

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

export async function fetchSaMetrics(
  days = 14,
): Promise<{ ok: true; data: SaMetricsOverview } | ApiFail> {
  try {
    const res = await fetch(`/api/super-admin/v1/metrics?days=${days}`, {
      credentials: "include",
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return parseError(res);
    return { ok: true, data: (await res.json()) as SaMetricsOverview };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function sumCounts(points: SaDayPoint[]): number {
  return points.reduce((acc, p) => acc + p.count, 0);
}

export function peakCount(points: SaDayPoint[]): SaDayPoint | null {
  let best: SaDayPoint | null = null;
  for (const p of points) if (!best || p.count > best.count) best = p;
  return best;
}