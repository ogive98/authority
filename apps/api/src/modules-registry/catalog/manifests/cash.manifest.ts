import type { ModuleManifest } from '../manifest.types';

export const cashManifest: ModuleManifest = {
  id: 'cash',
  name: 'Caisse',
  version: '1.0.0',
  apiVersion: '1',
  description:
    'Encaissements, décaissements, clôtures de caisse et écarts (approbation au-delà du seuil)',
  capabilities: [
    {
      key: 'cash.collect',
      moduleId: 'cash',
      version: '1',
      description: 'Record a cash collection and list collections/variances',
      permissionKey: 'cash.collect',
      riskLevel: 'medium',
      requiresAudit: true,
    },
    {
      key: 'cash.close',
      moduleId: 'cash',
      version: '1',
      description: 'Close a cash register with expected/actual amounts',
      permissionKey: 'cash.close',
      riskLevel: 'high',
      requiresAudit: true,
    },
    {
      key: 'cash.variance.approve',
      moduleId: 'cash',
      version: '1',
      description: 'Approve a close whose variance exceeds the threshold',
      permissionKey: 'cash.variance.approve',
      riskLevel: 'high',
      requiresAudit: true,
    },
  ],
  commands: [
    'cash.collection.create',
    'cash.collection.confirm',
    'cash.close.create',
    'cash.close.approve',
  ],
  queries: ['cash.collections.list', 'cash.closes.list', 'cash.variances.list'],
  permissions: ['cash.collect', 'cash.close', 'cash.variance.approve'],
  dependencies: ['platform', 'organization', 'finance', 'delivery'],
  publishedEvents: [],
  navigationEntries: [
    {
      id: 'collect',
      label: 'Encaissements',
      href: '/cash',
      permissionKey: 'cash.collect',
    },
    {
      id: 'home',
      label: 'Accueil caisse',
      href: '/',
      permissionKey: 'cash.collect',
    },
    {
      id: 'disburse',
      label: 'Décaissements',
      href: '/cash?tab=disbursements',
      permissionKey: 'cash.collect',
    },
    {
      id: 'close',
      label: 'Clôture caisse',
      href: '/cash?tab=close',
      permissionKey: 'cash.close',
    },
    {
      id: 'variances',
      label: 'Écarts de caisse',
      href: '/cash?tab=variances',
      permissionKey: 'cash.collect',
    },
  ],
};
