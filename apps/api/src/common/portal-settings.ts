/**
 * Fonctionnalités visibles dans les portails (client B2B / employé).
 * Clés = premier segment d'URL après /portal ou /employee-portal, ce qui
 * permet au serveur d'exposer la configuration et au client de filtrer la
 * navigation et les routes avec la même référence.
 */

export const CUSTOMER_PORTAL_FEATURES = [
  'orders',
  'deliveries',
  'finance',
  'salubrita',
  'claims',
  'messages',
  'documents',
] as const;

export const EMPLOYEE_PORTAL_FEATURES = [
  'preparation',
  'caisses',
  'messages',
  'conges',
  'equipements',
  'avances',
  'bulletins',
  'documents',
  'profil',
] as const;

export type CustomerPortalFeature = (typeof CUSTOMER_PORTAL_FEATURES)[number];
export type EmployeePortalFeature = (typeof EMPLOYEE_PORTAL_FEATURES)[number];
export type CustomerPortalFeatures = Record<CustomerPortalFeature, boolean>;
export type EmployeePortalFeatures = Record<EmployeePortalFeature, boolean>;

export type PortalSettings = {
  customer: CustomerPortalFeatures;
  employee: EmployeePortalFeatures;
};

export type PortalSettingsPatch = {
  customer?: Record<string, unknown>;
  employee?: Record<string, unknown>;
};

function defaults<K extends string>(keys: readonly K[]): Record<K, boolean> {
  return Object.fromEntries(keys.map((key) => [key, true])) as Record<
    K,
    boolean
  >;
}

export function defaultPortalSettings(): PortalSettings {
  return {
    customer: defaults(CUSTOMER_PORTAL_FEATURES),
    employee: defaults(EMPLOYEE_PORTAL_FEATURES),
  };
}

function pick<K extends string>(
  keys: readonly K[],
  value: unknown,
): Record<K, boolean> {
  const result = defaults(keys);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return result;
  }
  const source = value as Record<string, unknown>;
  for (const key of keys) {
    if (typeof source[key] === 'boolean') {
      result[key] = source[key];
    }
  }
  return result;
}

/** Lecture tolérante du JSON stocké : inconnues ignorées, défauts = activé. */
export function parsePortalSettings(value: unknown): PortalSettings {
  const source =
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    customer: pick(CUSTOMER_PORTAL_FEATURES, source.customer),
    employee: pick(EMPLOYEE_PORTAL_FEATURES, source.employee),
  };
}

export function mergePortalSettings(
  current: PortalSettings,
  patch: PortalSettingsPatch,
): PortalSettings {
  return {
    customer: pick(CUSTOMER_PORTAL_FEATURES, {
      ...current.customer,
      ...(patch.customer ?? {}),
    }),
    employee: pick(EMPLOYEE_PORTAL_FEATURES, {
      ...current.employee,
      ...(patch.employee ?? {}),
    }),
  };
}
