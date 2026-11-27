export const LICENSE_SOURCES = {
  signed: 'SIGNED',
  demo: 'DEMO',
} as const;

export type LicenseSource =
  (typeof LICENSE_SOURCES)[keyof typeof LICENSE_SOURCES];

export type LicenseEditionId = 'demo' | 'starter' | 'pro' | 'enterprise';

export interface LicenseEdition {
  id: LicenseEditionId;
  label: string;
  description: string;
  maxSites: number;
  maxUsers: number;
  /** Trial length for self-service activation; signed editions are annual. */
  durationDays: number;
  paid: boolean;
  moduleKeys: readonly string[];
}

/** Never gated by the edition, otherwise the instance becomes unmanageable. */
export const LICENSE_ALWAYS_ON_MODULES: readonly string[] = [
  'identity',
  'platform',
  'settings',
  'backup',
  'audit',
];

const DEMO_MODULES = [
  'master_data',
  'products',
  'customers',
  'suppliers',
  'inventory',
  'sales',
  'delivery',
  'cash',
  'finance',
  'accounting',
  'tax',
  'documents',
  'messaging',
] as const;

const STARTER_MODULES = [
  ...DEMO_MODULES,
  'procurement',
  'production',
  'labels',
  'print',
  'maintenance',
] as const;

const PRO_MODULES = [
  ...STARTER_MODULES,
  'quality',
  'haccp',
  'traceability',
  'hr',
  'attendance',
  'fleet',
  'repair',
  'bom',
  'costing',
  'analytics',
  'automation',
  'forge',
] as const;

export const LICENSE_EDITIONS: readonly LicenseEdition[] = [
  {
    id: 'demo',
    label: 'Démo',
    description:
      'Évaluation 30 jours, 1 site, 5 comptes — cœur commercial et comptable.',
    maxSites: 1,
    maxUsers: 5,
    durationDays: 30,
    paid: false,
    moduleKeys: DEMO_MODULES,
  },
  {
    id: 'starter',
    label: 'Starter',
    description:
      'TPE : 1 site, 10 comptes — commerce, achats et production de base.',
    maxSites: 1,
    maxUsers: 10,
    durationDays: 365,
    paid: true,
    moduleKeys: STARTER_MODULES,
  },
  {
    id: 'pro',
    label: 'Pro',
    description:
      'PME : 3 sites, 50 comptes — tous les modules sauf infrastructure avancée.',
    maxSites: 3,
    maxUsers: 50,
    durationDays: 365,
    paid: true,
    moduleKeys: PRO_MODULES,
  },
  {
    id: 'enterprise',
    label: 'Entreprise',
    description:
      'Multi-sites, comptes étendus, tous les modules et packs métier.',
    maxSites: 999,
    maxUsers: 9999,
    durationDays: 3650,
    paid: true,
    moduleKeys: [...PRO_MODULES, 'shield'],
  },
];

export function findLicenseEdition(plan: string): LicenseEdition | undefined {
  const normalized = plan.trim().toLowerCase();
  return LICENSE_EDITIONS.find((edition) => edition.id === normalized);
}

export function editionModuleKeys(edition: LicenseEdition): readonly string[] {
  return Array.from(
    new Set([...LICENSE_ALWAYS_ON_MODULES, ...edition.moduleKeys]),
  );
}
