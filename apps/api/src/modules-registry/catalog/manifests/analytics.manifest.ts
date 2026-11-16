import type { ModuleManifest } from '../manifest.types';

export const analyticsManifest: ModuleManifest = {
  id: 'analytics',
  name: 'Statistiques',
  version: '1.0.0',
  apiVersion: '1',
  description:
    'Statistiques — agrégats réels Carburant/Ventes/Commandes/Finance/Stock/Livraison/Achats/Produits, filtres, seuils et comparaison (D293 · aucun KPI inventé)',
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
  queries: [
    'analytics.summary.get',
    'analytics.overview.get',
    'analytics.filters.get',
    'analytics.fuel.get',
    'analytics.sales.get',
    'analytics.orders.get',
    'analytics.finance.get',
    'analytics.inventory.get',
    'analytics.delivery.get',
    'analytics.procurement.get',
    'analytics.materials.get',
    'analytics.labels.get',
    'analytics.bilan.get',
  ],
  permissions: ['analytics.read'],
  dependencies: ['platform', 'organization'],
  publishedEvents: [],
  consumedEvents: [],
  navigationEntries: [
    { id: 'analytics-home', label: 'Statistiques', href: '/analytics' },
    { id: 'reports-bilan', label: 'Rapports — Bilan', href: '/reports' },
  ],
};
