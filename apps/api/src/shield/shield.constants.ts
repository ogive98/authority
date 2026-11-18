export const SHIELD_MODULE_KEY = 'shield';
export const SHIELD_HEALTH_CHECK_ID = 'shield.kernel';

export const SHIELD_PATHS = {
  dashboard: '/shield',
  health: '/shield/health',
  backup: '/backup',
  audit: '/audit',
  repair: '/repair',
} as const;

/** Phases déclarées dans le module ; 5–7 restent à construire. */
export const SHIELD_PHASE = {
  current: 4,
  label: 'Contrôle d’accès — clés, sessions, récupération',
  documentEncryption: 'pending',
  keyRotation: 'available',
  auditHashChain: 'not_configured',
} as const;
