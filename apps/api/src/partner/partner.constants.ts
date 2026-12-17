export const PARTNER_HEADERS = {
  keyId: 'x-authority-key-id',
  timestamp: 'x-authority-timestamp',
  nonce: 'x-authority-nonce',
  signature: 'x-authority-signature',
} as const;

export const PARTNER_AUTH = {
  /** Fenêtre acceptée autour de l'horodatage signé (± 5 min). */
  maxSkewMs: 5 * 60 * 1000,
  /** Durée de conservation d'un nonce pour empêcher le rejeu. */
  nonceTtlMs: 10 * 60 * 1000,
  noncePattern: /^[A-Za-z0-9_-]{16,128}$/,
} as const;

export const PARTNER_HTTP_CODE = {
  unauthenticated: 'PARTNER.UNAUTHENTICATED',
  companyNotFound: 'PARTNER.COMPANY_NOT_FOUND',
} as const;
