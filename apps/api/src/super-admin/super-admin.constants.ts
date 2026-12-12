export const SUPER_ADMIN_COOKIE_NAME = 'authority_super_admin_session';

export const SUPER_ADMIN_DEFAULTS = {
  sessionTtlMinutes: 15,
  mfaChallengeTtlMinutes: 5,
} as const;

export const SUPER_ADMIN_ERROR_CODES = {
  UNAUTHORIZED: 'SA.UNAUTHORIZED',
  MFA_NOT_ENROLLED: 'SA.MFA_NOT_ENROLLED',
  MFA_INVALID: 'SA.MFA_INVALID',
  RECOVERY_INVALID: 'SA.RECOVERY_INVALID',
  STEP_UP_REQUIRED: 'SA.STEP_UP_REQUIRED',
  NOT_FOUND: 'SA.NOT_FOUND',
  VALIDATION: 'SA.VALIDATION',
  FORBIDDEN: 'SA.FORBIDDEN',
  PASSKEY_NOT_ENROLLED: 'SA.PASSKEY_NOT_ENROLLED',
  PASSKEY_INVALID: 'SA.PASSKEY_INVALID',
  PASSKEY_CHALLENGE: 'SA.PASSKEY_CHALLENGE',
  PASSKEY_ENROLLMENT: 'SA.PASSKEY_ENROLLMENT',
} as const;

export const SUPER_ADMIN_PASSKEY_DEFAULTS = {
  /** Durée de vie du code d'enrôlement affiché sur la console locale. */
  enrollmentTtlMinutes: 10,
  /** Durée de vie d'un défi WebAuthn (création ou connexion). */
  challengeTtlMinutes: 5,
  /** Nombre maximal de tentatives d'ouverture du même code. */
  enrollmentMaxAttempts: 8,
  remoteRpName: 'AUTHORITY',
} as const;

export type SuperAdminErrorCode =
  (typeof SUPER_ADMIN_ERROR_CODES)[keyof typeof SUPER_ADMIN_ERROR_CODES];

/** Production always enforces TOTP. Non-prod only if AUTHORITY_SUPER_ADMIN_MFA_ENFORCED=true. */
export function isSuperAdminMfaEnforced(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return true;
  }
  return process.env.AUTHORITY_SUPER_ADMIN_MFA_ENFORCED === 'true';
}
