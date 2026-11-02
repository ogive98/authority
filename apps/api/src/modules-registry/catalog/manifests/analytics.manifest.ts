import type { ModuleManifest } from '../manifest.types';

export const analyticsManifest: ModuleManifest = {
  id: 'analytics',
  name: 'Statistiques',
  version: '1.0.0',
  apiVersion: '1',
  description:
    'Statistiques — agrégats réels Ventes/Finance/Stock/Livraison (D293 · aucun KPI inventé)',
  capabilities: [
    {
      key: 'analytics.read',
      moduleId: 'analytics',
      version: '1',
      description: 'Read analytics summary',
      permissionKey: 'analytics.read',
      riskLevel: 'low',
    },
  ],
  commands: [],
  queries: ['analytics.summary.get'],
  permissions: ['analytics.read'],
  dependencies: ['platform', 'organization'],
  publishedEvents: [],
  consumedEvents: [],
  navigationEntries: [
    { id: 'analytics-home', label: 'Statistiques', href: '/analytics' },
  ],
};
