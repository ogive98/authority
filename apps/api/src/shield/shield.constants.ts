export const SHIELD_MODULE_KEY = 'shield';
export const SHIELD_HEALTH_CHECK_ID = 'shield.kernel';

export const SHIELD_PATHS = {
  dashboard: '/shield',
  health: '/shield/health',
  backup: '/backup',
  audit: '/audit',
  repair: '/repair',
} as const;

/** Phase 1 foundation — crypto/file-shield phases are declared, not simulated. */
export const SHIELD_PHASE = {
  current: 1,
  label: 'Fondation — agrégation & orchestration',
  documentEncryption: 'pending',
  keyRotation: 'pending',
  auditHashChain: 'not_configured',
} as const;
