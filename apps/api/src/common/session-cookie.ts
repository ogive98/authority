import type { CookieOptions } from 'express';

/**
 * Options des cookies de session AUTHORITY.
 *
 * Par défaut : SameSite=Lax (protection CSRF standard). Quand le portail
 * statique est hébergé sur un domaine tiers et appelle l'API via le tunnel
 * (cross-origin), régler AUTHORITY_COOKIE_SAMESITE=none bascule en
 * SameSite=None;Secure — le seul mode accepté par les navigateurs pour un
 * cookie transmis dans une requête cross-origin avec credentials.
 */
export function sessionCookieOptions(
  expires: Date,
  overrides: CookieOptions = {},
): CookieOptions {
  const crossSite = process.env.AUTHORITY_COOKIE_SAMESITE === 'none';
  return {
    httpOnly: true,
    sameSite: crossSite ? 'none' : 'lax',
    secure: crossSite || process.env.NODE_ENV === 'production',
    path: '/',
    expires,
    ...overrides,
  };
}
