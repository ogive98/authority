import { createHash } from 'node:crypto';

/**
 * Clé HMAC de scellement propre à l'installation. Priorité :
 * 1. AUTHORITY_DOC_SEAL_KEY (64 hex — dépôt : jamais, .env d'installation) ;
 * 2. dérivation depuis AUTHORITY_MFA_ENCRYPTION_KEY (déjà par installation) ;
 * 3. valeur de repli déterministe (dev sans .env).
 * Dérivée à chaque usage : coût négligeable, et les tests peuvent changer
 * les variables d'environnement entre cas.
 */
export function resolveDocSealKey(): Buffer {
  const direct = process.env.AUTHORITY_DOC_SEAL_KEY?.trim();
  if (direct && /^[0-9a-fA-F]{64}$/.test(direct)) {
    return Buffer.from(direct, 'hex');
  }
  const mfa = process.env.AUTHORITY_MFA_ENCRYPTION_KEY?.trim() ?? '';
  const seed = `doc-seal|${mfa || 'authority-installation'}`;
  return createHash('sha256').update(seed).digest();
}
