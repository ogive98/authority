import { AsyncLocalStorage } from 'node:async_hooks';

export type DocSealVisibilityOverride = 'PUBLIC' | 'AUTHENTICATED';

const storage = new AsyncLocalStorage<DocSealVisibilityOverride | null>();

/** Lit `?seal=PUBLIC|AUTHENTICATED` — choix de visibilité par génération. */
export function docSealOverrideFromRequest(req: {
  query?: Record<string, unknown>;
}): DocSealVisibilityOverride | null {
  const raw = req.query?.seal;
  const value: unknown = Array.isArray(raw) ? (raw as unknown[])[0] : raw;
  return value === 'PUBLIC' || value === 'AUTHENTICATED' ? value : null;
}

export function runWithDocSealOverride<T>(
  override: DocSealVisibilityOverride | null,
  fn: () => T,
): T {
  return storage.run(override, fn);
}

export function currentDocSealOverride(): DocSealVisibilityOverride | null {
  return storage.getStore() ?? null;
}
