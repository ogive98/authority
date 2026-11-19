export const SHIELD_MODULE_KEY = 'shield';
export const SHIELD_HEALTH_CHECK_ID = 'shield.kernel';

export const SHIELD_PATHS = {
  dashboard: '/shield',
  health: '/shield/health',
  backup: '/backup',
  audit: '/audit',
  repair: '/repair',
  integrity: '/shield/audit',
  keys: '/shield/keys',
} as const;

/** Phases déclarées dans le module ; 6–7 restent à construire. */
export const SHIELD_PHASE = {
  current: 5,
  label: 'Intégrité forensique — chaîne de hachage, vérification, checkpoints',
  documentEncryption: 'pending',
  keyRotation: 'available',
} as const;
