"use client";

import type { ShellLocale } from "@/stores/locale-store";
import { useHydratedLocale } from "@/stores/locale-store";
import { IT_CATALOG } from "./catalog";
import { normalizeUiText } from "./normalize";
import { translatePattern } from "./patterns";

/**
 * Route / UI string overlays (D184+D188) — FR is source; IT client overlay.
 */

export const ROUTE_LABELS_FR: Record<string, string> = {
  "": "Accueil",
  settings: "Paramètres",
  preferences: "Préférences",
  preview: "Aperçu",
  products: "Produits",
  customers: "Clients",
  suppliers: "Fournisseurs",
  procurement: "Achats",
  sales: "Ventes",
  quotes: "Devis",
  returns: "Retours",
  "wa-inbox": "Inbox WhatsApp",
  inventory: "Stock",
  lots: "Lots",
  "certificat-salubrite": "Certificat de salubrité",
  articles: "Certificat de salubrité",
  delivery: "Livraison",
  crates: "Caisses",
  fleet: "Flotte",
  daily: "Relevés du matin",
  cards: "Cartes carburant",
  maintenance: "Maintenance",
  finance: "Finance",
  invoices: "Factures",
  "credit-notes": "Avoirs",
  payments: "Encaissements",
  instruments: "Instruments",
  promises: "Promesses",
  "payment-declarations": "Déclarations portail",
  accounting: "Comptabilité",
  banking: "Banque",
  "ap-bills": "Factures fournisseurs",
  automation: "Automatisation",
  forge: "FORGE",
  tax: "Fiscalité",
  hr: "Ressources humaines",
  employees: "Employés",
  production: "Production",
  "production/worksheets": "Fiches digitales",
  analytics: "Statistiques",
  repair: "Réparation",
  documents: "Documents",
  help: "Aide",
  guide: "Guide",
  commandes: "Commandes",
  search: "Recherche",
  portal: "Portail",
  account: "Mon compte",
  users: "Utilisateurs",
  identity: "Identité",
  detail: "Détail",
  fiche: "Fiche",
  nouveau: "Nouveau",
  extensions: "Extensions",
  metadata: "Métadonnées",
  "feature-requests": "Demandes",
  messaging: "Messagerie",
  editor: "Éditeur graphique",
  thunder: "Thunder Core",
};

export const ROUTE_LABELS_IT: Record<string, string> = {
  "": "Home",
  settings: "Impostazioni",
  preferences: "Preferenze",
  preview: "Anteprima",
  products: "Prodotti",
  customers: "Clienti",
  suppliers: "Fornitori",
  procurement: "Acquisti",
  sales: "Vendite",
  quotes: "Preventivi",
  returns: "Resi",
  inventory: "Scorte",
  lots: "Lotti",
  "certificat-salubrite": "Certificato di salubrità",
  articles: "Certificato di salubrità",
  delivery: "Consegne",
  crates: "Casse",
  fleet: "Flotta",
  daily: "Letture del mattino",
  maintenance: "Manutenzione",
  finance: "Finanza",
  invoices: "Fatture",
  "credit-notes": "Note di credito",
  payments: "Incassi",
  instruments: "Strumenti",
  promises: "Promesse",
  "payment-declarations": "Dichiarazioni portale",
  accounting: "Contabilità",
  banking: "Banca",
  "ap-bills": "Fatture fornitori",
  automation: "Automazione",
  forge: "FORGE",
  tax: "Fiscalità",
  hr: "Risorse umane",
  employees: "Dipendenti",
  production: "Produzione",
  "production/worksheets": "Schede digitali",
  analytics: "Statistiche",
  repair: "Riparazione",
  documents: "Documenti",
  help: "Aiuto",
  guide: "Guida",
  commandes: "Ordini",
  search: "Ricerca",
  portal: "Portale",
  account: "Il mio account",
  users: "Utenti",
  identity: "Identità",
  detail: "Dettaglio",
  fiche: "Scheda",
  nouveau: "Nuovo",
  extensions: "Estensioni",
  metadata: "Metadati",
  "feature-requests": "Richieste",
  messaging: "Messaggistica",
  editor: "Editor grafico",
  thunder: "Thunder Core",
};

/** Exact FR → IT for chrome, actions, empty states (D188). */
export const UI_STRINGS_IT = IT_CATALOG;
const NORMALIZED_UI_IT = new Map(
  Object.entries(IT_CATALOG).map(([fr, it]) => [normalizeUiText(fr), it]),
);
export function routeLabel(
  part: string,
  locale: ShellLocale,
  fallbackKey?: "detail" | "fiche",
): string {
  if (locale === "it") {
    if (ROUTE_LABELS_IT[part]) return ROUTE_LABELS_IT[part]!;
    if (fallbackKey && ROUTE_LABELS_IT[fallbackKey]) {
      return ROUTE_LABELS_IT[fallbackKey]!;
    }
  }
  if (ROUTE_LABELS_FR[part]) return ROUTE_LABELS_FR[part]!;
  if (fallbackKey && ROUTE_LABELS_FR[fallbackKey]) {
    return ROUTE_LABELS_FR[fallbackKey]!;
  }
  return part;
}

export function localizeUiString(
  value: string | undefined,
  locale: ShellLocale,
): string | undefined {
  if (!value) return value;
  if (locale !== "it") return value;
  return (
    UI_STRINGS_IT[value] ??
    NORMALIZED_UI_IT.get(normalizeUiText(value)) ??
    translatePattern(value) ??
    value
  );
}

/** Hook — localize known FR chrome strings for the active locale. */
export function useUiT() {
  const locale = useHydratedLocale();
  return {
    locale,
    t: (fr: string) => localizeUiString(fr, locale) ?? fr,
  };
}
