/**
 * Préférences D294 — rail compartiments (D203 lock 1C).
 * Sous-titres only · zero frames.
 */

export type PrefsCompartmentId =
  | "poste"
  | "societe"
  | "modes"
  | "expertise"
  | "envois"
  | "finance"
  | "comptabilite"
  | "ventes"
  | "livraison"
  | "roles"
  | "portails"
  | "backup"
  | "registration"
  | "updates";

export type PrefsCompartmentDef = {
  id: PrefsCompartmentId;
  label: string;
  subtitle: string;
  /** Requires settings.company.write */
  adminOnly?: boolean;
};

export const PREFS_COMPARTMENTS: readonly PrefsCompartmentDef[] = [
  {
    id: "expertise",
    label: "Fiscalité & paie",
    subtitle: "FODEC, timbre, RAS, TEJ, CNSS, IRPP, abattements, TFP, FOPROLOS",
    adminOnly: true,
  },
  {
    id: "envois",
    label: "Communication",
    subtitle: "Invitations, SMTP, relances WhatsApp / Meta",
    adminOnly: true,
  },
  {
    id: "finance",
    label: "Finance",
    subtitle: "Recouvrement, relances, pression crédit",
    adminOnly: true,
  },
  {
    id: "comptabilite",
    label: "Comptabilité",
    subtitle: "Mapping Finance → GL",
    adminOnly: true,
  },
  {
    id: "ventes",
    label: "Ventes & stock",
    subtitle: "Préférences modules ventes / inventaire",
    adminOnly: true,
  },
  {
    id: "livraison",
    label: "Livraison & caisses",
    subtitle: "Prix des caisses, tournées, carburant",
    adminOnly: true,
  },
  {
    id: "poste",
    label: "Poste",
    subtitle: "Apparence, langue, sidebar, AUTHORITY X, notifications",
  },
  {
    id: "societe",
    label: "Société",
    subtitle: "Identité, pays, devise, fuseau, TVA, logo",
  },
  {
    id: "modes",
    label: "Modes ops",
    subtitle: "GHOST, PATCH et code de sortie calculatrice (admin)",
    adminOnly: true,
  },
  {
    id: "roles",
    label: "Rôles",
    subtitle: "Permissions par fonctionnalité",
    adminOnly: true,
  },
  {
    id: "portails",
    label: "Portails PWA",
    subtitle: "Client & employé — sections visibles, accès bloqués",
    adminOnly: true,
  },
  {
    id: "backup",
    label: "Sauvegarde",
    subtitle: "Rétention, auto-backup Tunis, safety restore",
    adminOnly: true,
  },
  {
    id: "registration",
    label: "Clé et enregistrement",
    subtitle: "Licence, jours restants, clés de licence, compte provisoire",
    adminOnly: true,
  },
  {
    id: "updates",
    label: "Mises à jour",
    subtitle: "Fichier .authupdate, vérification SHA-256, historique",
  },
] as const;
