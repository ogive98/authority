/** Fonctionnalités des portails PWA (client B2B / employé). */

export type PortalFeatureMap = Record<string, boolean>;

export function portalFeatureEnabled(
  features: PortalFeatureMap | undefined,
  key: string,
): boolean {
  if (!features) return true;
  return features[key] !== false;
}

export const CUSTOMER_PORTAL_FEATURES = [
  { key: "orders", label: "Commandes" },
  { key: "deliveries", label: "Livraisons" },
  { key: "finance", label: "Finance (factures, relevés, déclarations)" },
  { key: "salubrita", label: "Salubrité (packs)" },
  { key: "claims", label: "Réclamations" },
  { key: "messages", label: "Messages" },
  { key: "documents", label: "Documents" },
] as const;

export const EMPLOYEE_PORTAL_FEATURES = [
  { key: "preparation", label: "Ma préparation" },
  { key: "caisses", label: "Mes caisses" },
  { key: "messages", label: "Messages" },
  { key: "conges", label: "Congés" },
  { key: "equipements", label: "Équipements (EPI)" },
  { key: "avances", label: "Avances" },
  { key: "bulletins", label: "Bulletins de paie" },
  { key: "documents", label: "Documents" },
  { key: "profil", label: "Profil" },
] as const;
