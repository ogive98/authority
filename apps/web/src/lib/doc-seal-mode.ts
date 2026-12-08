"use client";

/**
 * Visibilité de scellement choisie pour les PDF générés depuis ce poste.
 * `null` = utiliser le défaut société (réglé dans Documents > Sceaux).
 */
export type DocSealGenerationMode = "DEFAULT" | "PUBLIC" | "AUTHENTICATED";

export const DOC_SEAL_MODE_KEY = "authority.doc-seal.generation";
const DOC_SEAL_MODE_EVENT = "authority:doc-seal-mode";

export function getDocSealGenerationMode(): DocSealGenerationMode {
  if (typeof window === "undefined") return "DEFAULT";
  const raw = window.localStorage.getItem(DOC_SEAL_MODE_KEY);
  return raw === "PUBLIC" || raw === "AUTHENTICATED" ? raw : "DEFAULT";
}

export function setDocSealGenerationMode(mode: DocSealGenerationMode): void {
  if (typeof window === "undefined") return;
  if (mode === "DEFAULT") {
    window.localStorage.removeItem(DOC_SEAL_MODE_KEY);
  } else {
    window.localStorage.setItem(DOC_SEAL_MODE_KEY, mode);
  }
  window.dispatchEvent(new Event(DOC_SEAL_MODE_EVENT));
}

export function subscribeDocSealGenerationMode(onChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(DOC_SEAL_MODE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(DOC_SEAL_MODE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Ajoute `seal=` aux URLs PDF pour appliquer le choix à la génération. */
export function withDocSealMode(url: string): string {
  const mode = getDocSealGenerationMode();
  if (mode === "DEFAULT") return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}seal=${mode}`;
}
