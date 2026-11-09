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
  | "backup";

export type PrefsCompartmentDef = {
  id: PrefsCompartmentId;
  label: string;
  subtitle: string;
  /** Requires settings.company.write */
  adminOnly?: boolean;
};

export const PREFS_COMPARTMENTS: readonly PrefsCompartmentDef[] = [
  {
    id: "poste",
    label: "Poste",
    subtitle: "Densité, surface, AUTHORITY X, sidebar, notifications",
  },
  {
    id: "societe",
    label: "Société",
    subtitle: "Contexte société (fuseau, devise, sites)",
  },
  {
    id: "modes",
    label: "Modes ops",
    subtitle: "PATCH · GHOST · code calculatrice (SPECTRE inchangé)",
    adminOnly: true,
  },
  {
    id: "expertise",
    label: "Expertise légale",
    subtitle: "FODEC, timbre, RAS, TEJ, CNSS, IRPP, abattements, TFP, FOPROLOS",
    adminOnly: true,
  },
  {
    id: "envois",
    label: "Envois",
    subtitle: "Invitations, SMTP, Relances WA / Meta",
    adminOnly: true,
  },
  {
    id: "finance",
    label: "Finance",
    subtitle: "Jalons recouvrement, pression crédit",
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
    label: "Livraison",
    subtitle: "Prix des caisses petit / grand format",
    adminOnly: true,
  },
  {
    id: "backup",
    label: "Sauvegarde",
    subtitle: "Rétention, auto-backup Tunis, safety restore",
    adminOnly: true,
  },
  {
    id: "roles",
    label: "Rôles",
    subtitle: "Overrides ops / features par rôle (Admin société)",
    adminOnly: true,
  },
] as const;
