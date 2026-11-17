import type { ModuleManifest } from '../manifest.types';

/**
 * AUTHORITY SHIELD — sécurité, sauvegarde, audit, diagnostic, état logiciel.
 * Phase 1: agrégateur + orchestration Thunder; chiffrement .authvault en phase 2.
 */
export const shieldManifest: ModuleManifest = {
  id: 'shield',
  name: 'SHIELD',
  version: '1.0.0',
  apiVersion: '1',
  description:
    'Centre de sécurité AUTHORITY — sauvegardes, journal d’audit, diagnostic et état logiciel orchestrés par Thunder Core',
  capabilities: [
    {
      key: 'shield.dashboard.read',
      moduleId: 'shield',
      version: '1',
      description: 'Read aggregated security dashboard',
      permissionKey: 'shield.read',
      riskLevel: 'low',
    },
    {
      key: 'shield.health.read',
      moduleId: 'shield',
      version: '1',
      description: 'Read software state / integrity health report',
      permissionKey: 'shield.health',
      riskLevel: 'low',
    },
    {
      key: 'shield.scan.run',
      moduleId: 'shield',
      version: '1',
      description: 'Queue an orchestrated SHIELD health scan',
      permissionKey: 'shield.manage',
      riskLevel: 'medium',
      requiresAudit: true,
      requiresIdempotency: true,
    },
    {
      key: 'shield.audit.export',
      moduleId: 'shield',
      version: '1',
      description: 'Export security journal through audit module',
      permissionKey: 'shield.audit',
      riskLevel: 'medium',
      requiresAudit: true,
    },
    {
      key: 'shield.backup.oversight',
      moduleId: 'shield',
      version: '1',
      description: 'Supervise backup state and restore requests',
      permissionKey: 'shield.backup',
      riskLevel: 'medium',
    },
    {
      key: 'shield.repair.oversight',
      moduleId: 'shield',
      version: '1',
      description: 'Supervise diagnostics, plans and repair executions',
      permissionKey: 'shield.repair',
      riskLevel: 'medium',
    },
    {
      key: 'shield.grants.sync',
      moduleId: 'shield',
      version: '1',
      description: 'Idempotent admin grant sync for SHIELD permissions',
      permissionKey: 'shield.manage',
      riskLevel: 'high',
      requiresAudit: true,
      requiresIdempotency: true,
    },
  ],
  commands: ['shield.scan.run', 'shield.grants.sync'],
  queries: [
    'shield.dashboard',
    'shield.health',
    'shield.scans.latest',
    'shield.access.summary',
    'shield.vault.items',
  ],
  permissions: [
    'shield.read',
    'shield.manage',
    'shield.audit',
    'shield.backup',
    'shield.repair',
    'shield.health',
  ],
  publishedEvents: ['shield.scan.completed.v1'],
  consumedEvents: [],
  dependencies: [
    'platform',
    'organization',
    'monitoring',
    'audit',
    'backup',
    'repair',
  ],
  healthChecks: ['shield.kernel'],
  navigationEntries: [
    {
      id: 'shield-home',
      label: 'SHIELD',
      href: '/shield',
      permissionKey: 'shield.read',
    },
    {
      id: 'shield-health',
      label: 'Santé logiciel',
      href: '/shield/health',
      permissionKey: 'shield.health',
    },
    {
      id: 'shield-vault',
      label: 'Coffre chiffré',
      href: '/shield/vault',
      permissionKey: 'shield.read',
    },
  ],
};
