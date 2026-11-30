import type { LicensePayload } from './license.constants';

export const LICENSE_KEY_PREFIX = 'AUTH1';

export interface ParsedLicenseKey {
  payload: LicensePayload;
  signature: string;
}

/**
 * Parses `AUTH1.<base64url(JSON payload)>.<hex HMAC signature>`.
 * Structural validation only; signature verification happens in LicenseService.
 */
export function parseLicenseKey(raw: string): ParsedLicenseKey | null {
  const parts = raw.trim().split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_KEY_PREFIX) {
    return null;
  }
  const [, encoded, signature] = parts;
  if (!/^[a-fA-F0-9]{64}$/.test(signature)) {
    return null;
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as unknown;
  } catch {
    return null;
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    return null;
  }

  const candidate = decoded as Record<string, unknown>;
  if (
    typeof candidate.plan !== 'string' ||
    candidate.plan.length === 0 ||
    typeof candidate.maxSites !== 'number' ||
    typeof candidate.maxUsers !== 'number' ||
    typeof candidate.expiresAt !== 'string' ||
    typeof candidate.issuedAt !== 'string' ||
    Number.isNaN(Date.parse(candidate.expiresAt)) ||
    Number.isNaN(Date.parse(candidate.issuedAt))
  ) {
    return null;
  }

  return {
    payload: {
      plan: candidate.plan,
      maxSites: candidate.maxSites,
      maxUsers: candidate.maxUsers,
      expiresAt: candidate.expiresAt,
      issuedAt: candidate.issuedAt,
    },
    signature: signature.toLowerCase(),
  };
}
