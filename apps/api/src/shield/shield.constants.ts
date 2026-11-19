export const SHIELD_MODULE_KEY = 'shield';
export const SHIELD_HEALTH_CHECK_ID = 'shield.kernel';

export const SHIELD_PATHS = {
  dashboard: '/shield',
  health: '/shield/health',
  backup: '/backup',
  audit: '/audit',
  repair: '/repair',
  integrity: '/shield/audit',
  recovery: '/shield/recovery',
  keys: '/shield/keys',
} as const;

/** Phases déclarées dans le module ; 7 reste à construire. */
export const SHIELD_PHASE = {
  current: 6,
  label: 'Reprise après sinistre — tests de récupération, seuils, historique',
  documentEncryption: 'pending',
  keyRotation: 'available',
} as const;
