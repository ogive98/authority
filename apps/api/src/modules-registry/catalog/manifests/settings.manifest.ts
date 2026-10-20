import type { ModuleManifest } from '../manifest.types';

export const settingsManifest: ModuleManifest = {
  id: 'settings',
  name: 'Paramètres',
  version: '1.0.0',
  apiVersion: '1',
  description: 'Hierarchical settings resolution',
  capabilities: [
    {
      key: 'settings.effective.read',
      moduleId: 'settings',
      version: '1',
      description: 'Read effective settings for the actor',
      riskLevel: 'low',
    },
  ],
  commands: [],
  queries: ['settings.effective'],
  permissions: [],
  dependencies: ['platform', 'identity', 'organization'],
  publishedEvents: [
    'settings.value.updated.v1',
    'settings.expertise.validated.v1',
    'settings.plan.created.v1',
    'settings.plan.approved.v1',
    'settings.plan.second_approved.v1',
    'settings.plan.rejected.v1',
    'settings.plan.applied.v1',
    'settings.plan.rolled_back.v1',
  ],
  navigationEntries: [
    { id: 'account', label: 'Mon compte', href: '/account' },
    {
      id: 'users',
      label: 'Utilisateurs',
      href: '/users',
      permissionKey: 'identity.user.manage',
    },
    {
      id: 'prefs',
      label: 'Préférences',
      href: '/settings',
      permissionKey: 'settings.company.write',
    },
    {
      id: 'expertise',
      label: 'Expertise légale',
      href: '/settings#expertise',
      permissionKey: 'settings.company.write',
    },
  ],
};
