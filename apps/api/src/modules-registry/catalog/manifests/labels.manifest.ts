import type { ModuleManifest } from '../manifest.types';

export const labelsManifest: ModuleManifest = {
  id: 'labels',
  name: 'Étiquettes',
  version: '1.0.0',
  apiVersion: '1',
  description: 'Étiquettes V0 — templates ZPL, rendu, logs impression (D327)',
  capabilities: [
    {
      key: 'labels.read',
      moduleId: 'labels',
      version: '1',
      description: 'List templates and print logs',
      permissionKey: 'labels.print',
      riskLevel: 'low',
    },
    {
      key: 'labels.write',
      moduleId: 'labels',
      version: '1',
      description: 'Create templates and render labels',
      permissionKey: 'labels.template.write',
      riskLevel: 'medium',
    },
  ],
  commands: ['labels.template.create', 'labels.render'],
  queries: ['labels.templates.list', 'labels.logs.list'],
  permissions: ['labels.print', 'labels.template.write'],
  dependencies: ['platform', 'organization'],
  publishedEvents: [],
  navigationEntries: [{ id: 'labels', label: 'Étiquettes', href: '/labels' }],
};
