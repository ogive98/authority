import type { ModuleManifest } from '../manifest.types';

export const auditManifest: ModuleManifest = {
  id: 'audit',
  name: 'Audit',
  version: '1.0.0',
  apiVersion: '1',
  description: 'Journal d’audit consultable — recherche, filtres, export CSV',
  capabilities: [
    {
      key: 'audit.read',
      moduleId: 'audit',
      version: '1',
      description: 'List audit events of the company',
      permissionKey: 'audit.read',
      riskLevel: 'medium',
    },
    {
      key: 'audit.export',
      moduleId: 'audit',
      version: '1',
      description: 'Export filtered audit events as CSV',
      permissionKey: 'audit.export',
      riskLevel: 'high',
      requiresAudit: true,
    },
  ],
  commands: ['audit.export'],
  queries: ['audit.events.list'],
  permissions: ['audit.read', 'audit.export'],
  dependencies: ['platform', 'identity'],
  publishedEvents: [],
  navigationEntries: [
    {
      id: 'explorer',
      label: 'Audit',
      href: '/audit',
      permissionKey: 'audit.read',
    },
  ],
};
