"use client";

import { useParams } from "next/navigation";
import { createContext, useContext } from "react";

/**
 * Paramètres de route fournis par un routeur client (portal-pwa) : quand le
 * contexte est présent il prime sur useParams() (qui ne retourne que { slug }
 * sous une route catch-all). Dans apps/web le contexte est absent et le hook
 * se comporte exactement comme useParams().
 */
export const RouteParamContext = createContext<Record<string, string> | null>(
  null,
);

export function useRouteParam(name: string): string {
  const ctx = useContext(RouteParamContext);
  const params = useParams();
  if (ctx && name in ctx) return ctx[name];
  const value = params?.[name];
  return typeof value === "string" ? value : "";
}
