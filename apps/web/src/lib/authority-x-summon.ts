/**
 * Web shell → AUTHORITY X UI URL (loopback).
 * The Electron companion answers on /resolve; dev falls back to the Vite server.
 */
export const AUTHORITY_X_SUMMON_URL = "http://127.0.0.1:17898/open";
export const AUTHORITY_X_RESOLVE_URL = "http://127.0.0.1:17898/resolve";
export const AUTHORITY_X_UI_URL = "http://127.0.0.1:5173";

export type AuthorityXResolveResult =
  | { ok: true; url: string; source: "pack" | "dev" }
  | { ok: false };

/** Resolve the loopback URL of the X UI without opening a native window. */
export async function resolveAuthorityXUrl(): Promise<AuthorityXResolveResult> {
  try {
    const res = await fetch(AUTHORITY_X_RESOLVE_URL, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const data = (await res.json()) as { url?: unknown };
      if (
        typeof data.url === "string" &&
        /^http:\/\/127\.0\.0\.1:\d+\/?$/.test(data.url)
      ) {
        return { ok: true, url: data.url.replace(/\/+$/, ""), source: "pack" };
      }
    }
  } catch {
    /* companion not running */
  }

  try {
    await fetch(AUTHORITY_X_UI_URL, { mode: "no-cors", cache: "no-store" });
    return { ok: true, url: AUTHORITY_X_UI_URL, source: "dev" };
  } catch {
    return { ok: false };
  }
}
