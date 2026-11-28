/** Client helpers for Control Center Thunder rules (`/api/super-admin/v1/thunder/rules`). */

export type SaRuleChannel = "ui" | "email";

export type SaRuleAction =
  | {
      type: "enqueue_job";
      jobType: string;
      queue: string;
      emitsEventType?: string;
    }
  | {
      type: "notify";
      templateId: string;
      channel: SaRuleChannel;
    };

export type SaRule = {
  id: string;
  companyId: string | null;
  moduleKey: string;
  name: string;
  enabled: boolean;
  priority: number;
  eventPattern: string;
  conditions: Record<string, unknown>;
  actions: SaRuleAction[];
};

export type SaRuleInput = {
  companyId?: string | null;
  moduleKey: string;
  name: string;
  enabled?: boolean;
  priority?: number;
  eventPattern: string;
  conditions: Record<string, unknown>;
  actions: SaRuleAction[];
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

async function call<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: true; data: T } | ApiFail> {
  try {
    const res = await fetch(`/api/super-admin/v1/thunder/rules${path}`, {
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
      ...init,
    });
    if (!res.ok) return parseError(res);
    if (res.status === 204) return { ok: true, data: undefined as T };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function fetchSaRules(companyId?: string) {
  const qs = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
  return call<SaRule[]>(qs);
}

export function createSaRule(input: SaRuleInput) {
  return call<SaRule>("", { method: "POST", body: JSON.stringify(input) });
}

export function setSaRuleEnabled(id: string, enabled: boolean) {
  return call<SaRule>(`/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

export function deleteSaRule(id: string) {
  return call<void>(`/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export const THUNDER_QUEUE_OPTIONS = [
  "critical",
  "ops",
  "notify",
  "print",
  "import",
  "analytics",
] as const;

export function summarizeActions(actions: SaRuleAction[]): string {
  return actions
    .map((a) =>
      a.type === "notify"
        ? `notify ${a.channel}`
        : `job ${a.jobType} → ${a.queue}`,
    )
    .join(" · ");
}