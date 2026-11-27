/** Client helpers for Super Admin account control (`/api/super-admin/v1/users`). */

export type SaManagedUser = {
  id: string;
  email: string;
  displayName: string;
  status: "ACTIVE" | "DISABLED" | "LOCKED" | "INVITED";
  roleCode: string | null;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  companyId: string;
  createdAt: string;
};

export type SaManagedUsersResponse = {
  companyId: string;
  companyName: string;
  items: SaManagedUser[];
  counts: {
    total: number;
    active: number;
    disabled: number;
    locked: number;
    mustChangePassword: number;
  };
};

export type SaProvisionOutcome = {
  email: string;
  roleCode: string;
  outcome: "created" | "attached" | "exists";
  provisionalPassword?: string;
  userId: string;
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
    const res = await fetch(`/api/super-admin/v1/users${path}`, {
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
      ...init,
    });
    if (!res.ok) return parseError(res);
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function fetchSaManagedUsers(companyId?: string) {
  const query = companyId ? `?companyId=${encodeURIComponent(companyId)}` : "";
  return call<SaManagedUsersResponse>(query);
}

export function createSaManagedUser(input: {
  email: string;
  displayName: string;
  roleCode: string;
  companyId?: string;
  stepUpCode?: string;
}) {
  return call<{ user: SaManagedUser; provisionalPassword: string }>("", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function provisionSaDefaults(input: {
  companyId?: string;
  stepUpCode?: string;
}) {
  return call<{ companyId: string; items: SaProvisionOutcome[] }>(
    "/provision-defaults",
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function setSaManagedUserStatus(
  userId: string,
  input: {
    status: "ACTIVE" | "DISABLED" | "LOCKED";
    reason?: string;
    stepUpCode?: string;
  },
) {
  return call<{ id: string; status: string }>(
    `/${encodeURIComponent(userId)}/status`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export function resetSaManagedUserPassword(
  userId: string,
  input: { stepUpCode?: string },
) {
  return call<{ id: string; provisionalPassword: string }>(
    `/${encodeURIComponent(userId)}/reset-password`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export function setSaManagedUserRole(
  userId: string,
  input: { roleCode: string; companyId?: string; stepUpCode?: string },
) {
  return call<{ userId: string; companyId: string; roleCode: string }>(
    `/${encodeURIComponent(userId)}/role`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}
