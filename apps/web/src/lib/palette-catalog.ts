import type { ShellLocale } from "@/stores/locale-store";
import type { MeRegistry } from "@/lib/registry";
import {
  licenseAllowsModule,
  type LicenseModuleKeys,
} from "@/lib/license-modules";
import { getActionRegistry } from "@/lib/action-registry";
import {
  normalizeSearchText,
  type CommandGroupId,
  type CommandItem,
} from "@/lib/command-catalog";

type PaletteRoute = {
  id: string;
  label: string;
  labelIt: string;
  href: string;
  keywords: string[];
  group?: CommandGroupId;
  requiresModule?: string;
  requiresAnyModule?: string[];
  /** Licensed module key for routes whose module exposes no registry feature. */
  licenseModuleKey?: string;
  permissionKey?: string;
};

/**
 * Routes, tabs, settings sections and tool pages not carried by the static
 * action registry nor always present in /me/registry. Everything here is
 * gated by module so disabled modules stay out of Ctrl+K.
 */
const PALETTE_ROUTES: PaletteRoute[] = [
  {
    id: "route-audit-journal",
    label: "Journal d'audit",
    labelIt: "Giornale di audit",
    href: "/audit",
    requiresModule: "audit",
    keywords: [
      "audit",
      "journal",
      "logs",
      "journalisation",
      "événements",
      "evenements",
      "historique",
      "traçabilité",
      "forensique",
    ],
  },
  {
    id: "route-costing",
    label: "Coûts de revient",
    labelIt: "Costi di prodotto",
    href: "/costing",
    requiresModule: "costing",
    keywords: [
      "coût",
      "coûts",
      "coût de revient",
      "revient",
      "marge",
      "rentabilité",
      "rollup",
      "valorisation",
    ],
  },
  {
    id: "route-bom",
    label: "Recettes de production (nomenclatures)",
    labelIt: "Ricette di produzione (distinte base)",
    href: "/bom",
    requiresModule: "bom",
    keywords: [
      "recette",
      "recettes",
      "nomenclature",
      "nomenclatures",
      "bom",
      "composition",
      "assemblage",
    ],
  },
  {
    id: "route-quality",
    label: "Contrôles qualité",
    labelIt: "Controlli qualità",
    href: "/quality",
    requiresModule: "quality",
    keywords: [
      "qualité",
      "controle qualite",
      "contrôle qualité",
      "non-conformité",
      "non-conformites",
      "nc",
      "qc",
      "inspection",
    ],
  },
  {
    id: "route-traceability",
    label: "Rappels de lots & traçabilité",
    labelIt: "Richiami lotti e tracciabilità",
    href: "/traceability",
    requiresModule: "traceability",
    keywords: [
      "rappel",
      "rappels",
      "rappel de lot",
      "recall",
      "traçabilité",
      "lots",
      "suivi lot",
    ],
  },
  {
    id: "route-haccp",
    label: "HACCP — points critiques & relevés",
    labelIt: "HACCP — punti critici e rilevamenti",
    href: "/haccp",
    requiresModule: "haccp",
    keywords: [
      "haccp",
      "ccp",
      "points critiques",
      "hygiène",
      "hygiene",
      "température",
      "relevés haccp",
      "audits haccp",
      "sécurité alimentaire",
    ],
  },
  {
    id: "route-labels",
    label: "Label Engine — étiquettes & impressions",
    labelIt: "Label Engine — etichette e stampe",
    href: "/labels",
    requiresModule: "labels",
    keywords: [
      "label engine",
      "impression",
      "imprimante",
      "étiquettes",
      "etiquettes",
      "code-barres",
      "barcode",
      "queue impression",
    ],
  },
  {
    id: "route-documents",
    label: "GED — bibliothèque documents",
    labelIt: "GED — biblioteca documenti",
    href: "/documents",
    requiresModule: "documents",
    keywords: [
      "ged",
      "bibliothèque",
      "bibliotheque",
      "archives",
      "fichiers",
      "documents",
      "pièces jointes",
    ],
  },
  {
    id: "route-delivery-preparation",
    label: "Feuille préparateur",
    labelIt: "Scheda preparatore",
    href: "/delivery/preparation",
    requiresModule: "delivery",
    keywords: ["préparation", "preparation", "préparateur", "picking", "cueillette"],
  },
  {
    id: "route-delivery-control",
    label: "Feuille contrôleur",
    labelIt: "Scheda controllore",
    href: "/delivery/control",
    requiresModule: "delivery",
    keywords: ["contrôle", "controle", "contrôleur", "embarquement", "chargement"],
  },
  {
    id: "route-fleet-daily",
    label: "Relevés du matin",
    labelIt: "Letture del mattino",
    href: "/fleet/daily",
    requiresModule: "fleet",
    keywords: ["relevé", "relevés", "matin", "kilométrage", "consommation", "daily"],
  },
  {
    id: "route-sales-cycle",
    label: "Cycle de vente",
    labelIt: "Ciclo di vendita",
    href: "/sales/cycle",
    requiresModule: "sales",
    keywords: ["cycle", "feuille livreur", "contrôle marchandises", "flux vente"],
  },
  {
    id: "route-tax-supplements",
    label: "Suppléments produit",
    labelIt: "Supplementi prodotto",
    href: "/tax/supplements",
    requiresModule: "tax",
    keywords: ["supplément", "suppléments", "supplement", "taxe", "produit"],
  },
  {
    id: "route-inventory-new-lot",
    label: "Nouveau lot",
    labelIt: "Nuovo lotto",
    href: "/inventory/lots/nouveau",
    requiresAnyModule: ["production", "inventory"],
    keywords: ["nouveau lot", "créer lot", "lot", "lots"],
  },
  {
    id: "route-reports-bilan",
    label: "Bilan de la période",
    labelIt: "Bilancio del periodo",
    href: "/reports",
    requiresAnyModule: ["analytics", "finance"],
    keywords: ["bilan", "rapports", "états financiers", "compte de résultat"],
  },
  {
    id: "route-search",
    label: "Recherche globale",
    labelIt: "Ricerca globale",
    href: "/search",
    requiresModule: "platform",
    keywords: ["recherche", "search", "global", "entités"],
  },
  {
    id: "route-help-center",
    label: "Centre d'aide",
    labelIt: "Centro assistenza",
    href: "/help",
    keywords: [
      "aide",
      "help",
      "documentation",
      "support",
      "raccourcis",
      "nouveautés",
      "faq",
    ],
  },
  {
    id: "route-help-guide",
    label: "Guide utilisateur",
    labelIt: "Guida utente",
    href: "/help/guide",
    keywords: ["guide", "manuel", "tutoriel", "onboarding", "parcours"],
  },
  {
    id: "route-messaging",
    label: "Messagerie",
    labelIt: "Messaggistica",
    href: "/messaging",
    keywords: ["messages", "chat", "back-office", "conversations"],
  },
  {
    id: "route-editor",
    label: "Éditeur graphique",
    labelIt: "Editor grafico",
    href: "/editor",
    licenseModuleKey: "print",
    keywords: ["éditeur", "editeur", "documents", "modèles", "mise en page", "graphique"],
  },
  {
    id: "route-hr-kinds",
    label: "RH — Types de documents",
    labelIt: "RU — Tipi di documenti",
    href: "/hr?tab=kinds",
    requiresModule: "hr",
    keywords: ["types", "kinds", "documents rh", "contrat", "attestation", "rh"],
  },
  {
    id: "route-hr-templates",
    label: "RH — Modèles de documents",
    labelIt: "RU — Modelli di documenti",
    href: "/hr?tab=templates",
    requiresModule: "hr",
    keywords: ["templates", "modèles", "modeles", "impression", "contrat", "attestation"],
  },
  {
    id: "route-hr-campagne",
    label: "RH — Campagne de paie",
    labelIt: "RU — Campagna paghe",
    href: "/hr?tab=campagne",
    requiresModule: "hr",
    keywords: ["campagne", "paie", "bulletins", "lot", "génération", "payroll"],
  },
  {
    id: "route-hr-declarations",
    label: "RH — Déclarations sociales",
    labelIt: "RU — Dichiarazioni sociali",
    href: "/hr?tab=declarations",
    requiresModule: "hr",
    keywords: [
      "déclarations",
      "declarations",
      "cnss",
      "irpp",
      "tfp",
      "foprolos",
      "sociale",
      "fiscale",
    ],
  },
  {
    id: "route-analytics-overview",
    label: "Statistiques — Aperçu",
    labelIt: "Statistiche — Panoramica",
    href: "/analytics?tab=overview",
    requiresModule: "analytics",
    keywords: ["aperçu", "overview", "kpi", "statistiques"],
  },
  {
    id: "route-analytics-bilan",
    label: "Statistiques — Bilan",
    labelIt: "Statistiche — Bilancio",
    href: "/analytics?tab=bilan",
    requiresModule: "analytics",
    keywords: ["bilan", "statistiques", "rapports"],
  },
  {
    id: "route-analytics-orders",
    label: "Statistiques — Commandes",
    labelIt: "Statistiche — Ordini",
    href: "/analytics?tab=orders",
    requiresModule: "analytics",
    keywords: ["commandes", "orders", "ventes"],
  },
  {
    id: "route-analytics-inventory",
    label: "Statistiques — Stock",
    labelIt: "Statistiche — Magazzino",
    href: "/analytics?tab=inventory",
    requiresModule: "analytics",
    keywords: ["stock", "inventaire", "magasin"],
  },
  {
    id: "route-analytics-materials",
    label: "Statistiques — Matières",
    labelIt: "Statistiche — Materie prime",
    href: "/analytics?tab=materials",
    requiresModule: "analytics",
    keywords: ["matières", "matieres", "matières premières", "stock"],
  },
  {
    id: "route-analytics-products",
    label: "Statistiques — Produits",
    labelIt: "Statistiche — Prodotti",
    href: "/analytics?tab=products",
    requiresModule: "analytics",
    keywords: ["produits", "articles", "catalogue"],
  },
  {
    id: "route-analytics-payments",
    label: "Statistiques — Paiements",
    labelIt: "Statistiche — Pagamenti",
    href: "/analytics?tab=payments",
    requiresModule: "analytics",
    keywords: ["paiements", "encaissements", "règlements"],
  },
  {
    id: "route-analytics-customer-products",
    label: "Statistiques — Clients × produits",
    labelIt: "Statistiche — Clienti × prodotti",
    href: "/analytics?tab=customer-products",
    requiresModule: "analytics",
    keywords: ["clients", "produits", "croisé", "matrice"],
  },
  {
    id: "route-analytics-consumables",
    label: "Statistiques — Consommables",
    labelIt: "Statistiche — Consumabili",
    href: "/analytics?tab=consumables",
    requiresModule: "analytics",
    keywords: ["consommables", "emballages", "matières"],
  },
  {
    id: "route-analytics-cash",
    label: "Statistiques — Caisse",
    labelIt: "Statistiche — Cassa",
    href: "/analytics?tab=cash",
    requiresModule: "analytics",
    keywords: ["caisse", "cash", "encaissements"],
  },
  {
    id: "route-analytics-hr",
    label: "Statistiques — RH",
    labelIt: "Statistiche — RU",
    href: "/analytics?tab=hr",
    requiresModule: "analytics",
    keywords: ["rh", "hr", "paie", "employés", "masse salariale"],
  },
  {
    id: "pref-expertise",
    label: "Préférences — Fiscalité & paie",
    labelIt: "Impostazioni — Fiscalità e paghe",
    href: "/settings#expertise",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: [
      "fiscalité",
      "paie",
      "fodec",
      "timbre",
      "ras",
      "tej",
      "cnss",
      "irpp",
      "abattements",
      "tfp",
      "foprolos",
    ],
  },
  {
    id: "pref-envois",
    label: "Préférences — Communication",
    labelIt: "Impostazioni — Comunicazione",
    href: "/settings#envois",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["communication", "envois", "invitations", "smtp", "relances", "whatsapp", "meta", "email"],
  },
  {
    id: "pref-finance",
    label: "Préférences — Finance",
    labelIt: "Impostazioni — Finanza",
    href: "/settings#finance",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["finance", "recouvrement", "relances", "pression crédit", "crédit"],
  },
  {
    id: "pref-comptabilite",
    label: "Préférences — Comptabilité (mapping GL)",
    labelIt: "Impostazioni — Contabilità (mapping GL)",
    href: "/settings#comptabilite",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["comptabilité", "comptabilite", "mapping", "gl", "plan comptable"],
  },
  {
    id: "pref-ventes",
    label: "Préférences — Ventes & stock",
    labelIt: "Impostazioni — Vendite e magazzino",
    href: "/settings#ventes",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["ventes", "stock", "inventaire", "seuils"],
  },
  {
    id: "pref-livraison",
    label: "Préférences — Livraison & caisses",
    labelIt: "Impostazioni — Consegne e casse",
    href: "/settings#livraison",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["livraison", "caisses", "tournées", "carburant"],
  },
  {
    id: "pref-poste",
    label: "Préférences — Poste de travail",
    labelIt: "Impostazioni — Postazione",
    href: "/settings#poste",
    group: "settings",
    requiresModule: "settings",
    keywords: [
      "poste",
      "poste de travail",
      "apparence",
      "langue",
      "sidebar",
      "authority x",
      "notifications",
      "thème",
      "theme",
    ],
  },
  {
    id: "pref-societe",
    label: "Préférences — Société",
    labelIt: "Impostazioni — Società",
    href: "/settings#societe",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["société", "societe", "entreprise", "identité", "pays", "devise", "fuseau", "tva", "logo"],
  },
  {
    id: "pref-roles",
    label: "Préférences — Rôles & permissions",
    labelIt: "Impostazioni — Ruoli e permessi",
    href: "/settings#roles",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["rôles", "roles", "permissions", "accès", "rbac", "utilisateurs"],
  },
  {
    id: "pref-portails",
    label: "Préférences — Portails PWA",
    labelIt: "Impostazioni — Portali PWA",
    href: "/settings#portails",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["portails", "pwa", "client", "employé", "sections"],
  },
  {
    id: "pref-backup",
    label: "Préférences — Sauvegarde",
    labelIt: "Impostazioni — Backup",
    href: "/settings#backup",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["sauvegarde", "rétention", "auto-backup", "restore", "backup"],
  },
  {
    id: "pref-registration",
    label: "Préférences — Clé et enregistrement",
    labelIt: "Impostazioni — Chiave e registrazione",
    href: "/settings#registration",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["licence", "clé", "cle", "enregistrement", "jours restants"],
  },
  {
    id: "pref-updates",
    label: "Préférences — Mises à jour",
    labelIt: "Impostazioni — Aggiornamenti",
    href: "/settings#updates",
    group: "settings",
    requiresModule: "settings",
    permissionKey: "settings.company.write",
    keywords: ["mises à jour", "mise a jour", "update", "sha-256", "historique"],
  },
  {
    id: "route-shield-audit",
    label: "SHIELD — Intégrité forensique",
    labelIt: "SHIELD — Integrità forense",
    href: "/shield/audit",
    requiresModule: "shield",
    keywords: ["forensique", "intégrité", "integrite", "audit", "preuve", "chaîne"],
  },
  {
    id: "route-shield-keys",
    label: "SHIELD — Clés & sessions",
    labelIt: "SHIELD — Chiavi e sessioni",
    href: "/shield/keys",
    requiresModule: "shield",
    keywords: ["clés", "cles", "sessions", "tokens", "api keys", "rotation"],
  },
  {
    id: "route-shield-open",
    label: "SHIELD — Ouvrir un conteneur",
    labelIt: "SHIELD — Apri contenitore",
    href: "/shield/open",
    requiresModule: "shield",
    keywords: ["conteneur", "ouvrir", "déverrouiller", "deverrouiller", "coffre"],
  },
  {
    id: "route-shield-recovery",
    label: "SHIELD — Tests de récupération",
    labelIt: "SHIELD — Test di recupero",
    href: "/shield/recovery",
    requiresModule: "shield",
    keywords: ["récupération", "recuperation", "recovery", "restauration", "tests"],
  },
  {
    id: "route-shield-settings",
    label: "SHIELD — Paramètres",
    labelIt: "SHIELD — Impostazioni",
    href: "/shield/settings",
    requiresModule: "shield",
    keywords: ["paramètres", "parametres", "configuration", "shield"],
  },
];

/**
 * Extra search aliases keyed by pathname (query/hash ignored) so registry
 * labels stay the registry labels while everyday words still match.
 */
const HREF_KEYWORDS: Record<string, string[]> = {
  "/": ["mission control", "hub", "accueil"],
  "/finance/banking": [
    "rapprochement",
    "rapprochement bancaire",
    "relevé bancaire",
    "lignes bancaires",
    "pointage",
    "banque",
  ],
  "/finance/invoices": ["facturation", "créances clients", "facture de vente", "factures"],
  "/finance/credit-notes": ["note de crédit", "avoir client", "annulation", "avoirs"],
  "/finance/payments": ["paiement", "paiements", "règlement", "encaissement client"],
  "/finance/payment-declarations": ["déclaration", "déclarations", "portail", "relevé de paiement"],
  "/finance/instruments": ["traite", "chèque", "cheque", "effet", "billet", "instrument de paiement"],
  "/finance/promises": ["promesse", "engagement", "échéance", "recouvrement"],
  "/finance/ap-bills": ["facture fournisseur", "factures fournisseurs", "dette fournisseur", "ap"],
  "/cash": ["caisse", "encaissement", "espèces", "especes", "cash"],
  "/cash/decaissements": ["décaissement", "decaissement", "dépense", "depense", "sortie caisse"],
  "/accounting": [
    "comptabilité",
    "comptabilite",
    "compta",
    "gl",
    "grand livre",
    "plan comptable",
    "écritures",
    "ecritures",
    "journaux",
    "balance",
    "périodes",
    "mapping gl",
  ],
  "/labels": [
    "label engine",
    "impression",
    "imprimante",
    "tsc",
    "agents",
    "code-barres",
    "barcode",
    "étiquettes",
    "etiquettes",
  ],
  "/haccp": [
    "ccp",
    "points critiques",
    "hygiène",
    "hygiene",
    "température",
    "relevés haccp",
    "audits haccp",
    "sécurité alimentaire",
  ],
  "/quality": ["contrôle qualité", "controle qualite", "non-conformité", "non-conformite", "nc", "qc", "inspection"],
  "/traceability": ["rappel", "rappel de lot", "recall", "traçabilité lots", "suivi lot"],
  "/bom": ["recette", "recettes", "nomenclature", "nomenclatures", "bom", "composition"],
  "/costing": ["coût", "coûts", "cout", "coût de revient", "marge", "rentabilité", "rollup", "valorisation"],
  "/documents": ["ged", "bibliothèque", "bibliotheque", "archives", "fichiers", "pièces jointes"],
  "/audit": ["journal d'audit", "logs", "journalisation", "historique", "événements", "evenements", "forensique"],
  "/forge/extensions": ["plugins", "personnalisation", "extension"],
  "/forge/feature-requests": ["feature request", "demande de fonctionnalité", "demandes", "évolution", "idée"],
  "/forge/metadata": ["métadonnées", "metadonnees", "metadata", "schéma", "alias", "tags", "pont forge"],
  "/maintenance": ["maintenance", "équipement", "equipement", "équipements", "ot", "ordre de travail", "panne", "intervention"],
  "/fleet": ["flotte", "véhicules", "vehicules", "camion", "camions"],
  "/fleet/cards": ["carte carburant", "cartes carburant", "carburant", "gasoil"],
  "/fleet/daily": ["relevé", "relevés", "matin", "kilométrage", "consommation", "daily"],
  "/delivery": ["tournée", "tournees", "livraison", "livraisons", "bl", "expédition", "livreur"],
  "/delivery/crates": ["caisses", "crates", "consignes"],
  "/delivery/preparation": ["préparation", "preparation", "préparateur", "picking", "cueillette"],
  "/delivery/control": ["contrôle", "controle", "contrôleur", "embarquement", "chargement"],
  "/sales": ["vente", "ventes", "commande", "commandes", "order"],
  "/sales/quotes": ["devis", "quote", "proposition"],
  "/sales/returns": ["retour", "retours", "rma", "avoir", "restock"],
  "/sales/wa-inbox": ["whatsapp", "inbox", "messages whatsapp", "wa"],
  "/sales/cycle": ["cycle", "feuille livreur", "contrôle marchandises", "flux vente"],
  "/procurement": ["achat", "achats", "bon de commande", "bc", "réception", "fournisseur", "approvisionnement"],
  "/hr": ["rh", "employés", "employes", "personnel", "salariés", "salaries", "contrats", "paie", "cnss", "irpp"],
  "/production": ["of", "ordres de fabrication", "fabrication", "atelier", "production"],
  "/production/worksheets": ["fiche digitale", "fiches digitales", "pesage", "préparation", "contrôle"],
  "/inventory": ["stock", "inventaire", "articles", "entrepôt", "entrepot", "solde"],
  "/inventory/lots": ["lot", "lots", "traçabilité", "tracabilite", "stock"],
  "/inventory/certificat-salubrite": ["certificat", "salubrité", "salubrite", "certificat de salubrité"],
  "/products": ["produit", "produits", "catalogue", "sku", "article"],
  "/customers": ["client", "clients", "customer", "tiers"],
  "/suppliers": ["fournisseur", "fournisseurs", "supplier", "vendor"],
  "/analytics": ["statistiques", "stats", "kpi", "analytics", "tableau de bord"],
  "/reports": ["rapports", "bilan", "états financiers", "compte de résultat"],
  "/tax": ["fiscalité", "fiscalite", "tva", "fodec", "timbre", "taxe", "taxes"],
  "/tax/tej-center": ["tej", "ras", "retenue", "retenues", "withholding", "certificat"],
  "/tax/supplements": ["supplément", "suppléments", "supplement", "taxe"],
  "/backup": ["sauvegarde", "sauvegardes", "backup", "restore", "restauration", "rétention", "dump"],
  "/repair": ["réparation", "reparation", "diagnostic", "diagnostics", "maintenance"],
  "/settings": ["paramètres", "parametres", "preferences", "préférences", "configuration", "réglages"],
  "/account": ["compte", "mon compte", "profil", "profile"],
  "/users": ["utilisateurs", "users", "comptes", "équipe", "equipe"],
  "/shield": ["shield", "sécurité", "securite", "cybersécurité"],
  "/thunder": ["thunder", "monitor", "monitoring", "workers", "queues", "outbox", "command center", "moteur"],
  "/automation": ["automatisation", "automation", "assisté", "assiste", "profil"],
  "/forge": ["forge", "extension", "extensions", "personnalisation", "tenant"],
};

function mergeKeywords(existing: string[], extra: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const keyword of [...existing, ...extra]) {
    const key = normalizeSearchText(keyword);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(keyword);
  }
  return out;
}

function enrichHrefKeywords(item: CommandItem): CommandItem {
  if (!item.href) return item;
  const pathname = item.href.split(/[?#]/)[0];
  const extra = HREF_KEYWORDS[pathname];
  if (!extra?.length) return item;
  return { ...item, keywords: mergeKeywords(item.keywords ?? [], extra) };
}

function dedupeKey(item: CommandItem): string {
  const href = (item.href ?? "").trim().toLowerCase().replace(/\/+$/, "");
  return `${normalizeSearchText(item.label)}|${href}`;
}

export type PaletteCatalogOptions = {
  locale?: ShellLocale;
  registry?: MeRegistry | null;
  /** Licensed module keys (`null` = unknown → license-gated routes kept). */
  licenseModuleKeys?: LicenseModuleKeys | null;
  /** Lazily built catalog additions (e.g. help-guide features). */
  extra?: CommandItem[];
};

/**
 * Complete Ctrl+K catalog:
 * 1. static actions (shortcuts, theme, search samples) via the action registry
 * 2. curated routes/tabs/settings/SHIELD sections
 * 3. every module + feature exposed by the live /me/registry
 * 4. lazily loaded help-guide features
 * Duplicate label+href pairs are merged (keywords union) so results stay clean.
 */
export function buildPaletteCatalog({
  locale = "fr",
  registry = null,
  licenseModuleKeys = null,
  extra = [],
}: PaletteCatalogOptions = {}): CommandItem[] {
  const out: CommandItem[] = [];
  const indexByKey = new Map<string, number>();

  const register = (raw: CommandItem) => {
    const item = enrichHrefKeywords(raw);
    const key = dedupeKey(item);
    const existingIndex = indexByKey.get(key);
    if (existingIndex !== undefined) {
      const existing = out[existingIndex];
      out[existingIndex] = {
        ...existing,
        // A registry/help entry is already ACL-filtered server-side: never let
        // a legacy static permissionKey hide a page the server did expose.
        permissionKey: item.permissionKey ? existing.permissionKey : undefined,
        keywords: mergeKeywords(existing.keywords ?? [], item.keywords ?? []),
      };
      return;
    }
    indexByKey.set(key, out.length);
    out.push(item);
  };

  for (const action of getActionRegistry(locale)) {
    register({ ...action });
  }

  for (const route of PALETTE_ROUTES) {
    if (
      route.licenseModuleKey &&
      licenseAllowsModule(licenseModuleKeys, route.licenseModuleKey) === false
    ) {
      continue;
    }
    register({
      id: route.id,
      label: locale === "it" ? route.labelIt : route.label,
      group: route.group ?? "navigation",
      href: route.href,
      keywords: route.keywords,
      requiresModule: route.requiresModule,
      requiresAnyModule: route.requiresAnyModule,
      permissionKey: route.permissionKey,
    });
  }

  if (registry?.modules?.length) {
    const modulesByKey = new Map(registry.modules.map((m) => [m.key, m]));
    const childrenByParent = new Map<string, typeof registry.modules>();
    for (const mod of registry.modules) {
      if (!mod.parentKey) continue;
      const list = childrenByParent.get(mod.parentKey) ?? [];
      list.push(mod);
      childrenByParent.set(mod.parentKey, list);
    }
    for (const mod of registry.modules) {
      const parent = mod.parentKey ? modulesByKey.get(mod.parentKey) : undefined;
      for (const feature of mod.features ?? []) {
        register({
          id: `reg-${mod.key}-${feature.id}`,
          label: feature.label,
          group: "navigation",
          href: feature.href,
          keywords: [
            mod.name,
            mod.key,
            feature.id,
            ...(parent ? [parent.name, parent.key] : []),
          ],
          moduleKey: mod.key,
          requiresModule: mod.key,
        });
      }
    }

    const knownLabels = new Set(out.map((item) => normalizeSearchText(item.label)));
    for (const mod of registry.modules) {
      // Grouped sub-modules have no separate hub — their features belong to
      // the parent module on Mission Control.
      if (mod.parentKey) continue;
      const modName = normalizeSearchText(mod.name);
      if (!modName || knownLabels.has(modName)) continue;
      knownLabels.add(modName);
      const childLabels = (childrenByParent.get(mod.key) ?? []).flatMap((child) => [
        child.name,
        child.key,
      ]);
      register({
        id: `module-${mod.key}`,
        label: mod.name,
        group: "navigation",
        href: mod.key === "shield" ? "/shield" : "/",
        keywords: [
          mod.key,
          "module",
          ...(mod.features ?? []).map((f) => f.label),
          ...childLabels,
        ],
        moduleKey: mod.key,
        selectsModule: true,
        requiresModule: mod.key,
      });
    }
  }

  for (const item of extra) {
    register({ ...item });
  }

  return out;
}
