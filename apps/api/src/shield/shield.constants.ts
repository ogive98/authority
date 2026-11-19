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

/** Phase 7 — tableau de bord finalisé, paramètres, monitoring et documentation. */
export const SHIELD_PHASE = {
  current: 7,
  label:
    'Finalisation — tableau de bord, paramètres, monitoring, documentation',
  documentEncryption: 'pending',
  keyRotation: 'available',
} as const;
