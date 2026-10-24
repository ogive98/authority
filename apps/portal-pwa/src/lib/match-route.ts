import type { ComponentType } from "react";

export type RouteDef = {
  /** Segments attendus après la base, ex. ["finance", ":id"]. */
  segments: string[];
  /** Route accessible sans session (login, mot de passe oublié). */
  public?: boolean;
  component: ComponentType;
};

export type RouteMatch = {
  def: RouteDef;
  key: string;
  params: Record<string, string>;
};

function normalize(pathname: string): string[] {
  return pathname
    .replace(/\/+$/, "")
    .split("/")
    .filter((s) => s.length > 0);
}

/**
 * Routeur minimal pour l'export statique : une route catch-all par portail,
 * les correspondances sont testées dans l'ordre (les segments statiques
 * doivent donc précéder les segments dynamiques « :param »).
 */
export function matchRoute(
  pathname: string,
  base: string,
  routes: RouteDef[],
): RouteMatch | null {
  const baseSegs = normalize(base);
  const segs = normalize(pathname);
  if (segs.length < baseSegs.length) return null;
  for (let i = 0; i < baseSegs.length; i++) {
    if (segs[i] !== baseSegs[i]) return null;
  }
  const rest = segs.slice(baseSegs.length);

  for (const def of routes) {
    if (def.segments.length !== rest.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < rest.length; i++) {
      const expected = def.segments[i];
      if (expected.startsWith(":")) {
        params[expected.slice(1)] = decodeURIComponent(rest[i]);
      } else if (expected !== rest[i]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return { def, key: `${base}/${def.segments.join("/")}`, params };
    }
  }
  return null;
}
