/**
 * Per-module pilotage blocks — KPI + trend + breakdown.
 * Live analytics feed the six instrumented domains; every other module gets
 * deterministic client-side fixtures badged « Démo » (no database write).
 */

export type InsightUnit =
  "int" | "money" | "pct" | "liters" | "l100" | "km" | "hours" | "days";

export type InsightTone = "success" | "warning" | "danger" | "neutral";

export type InsightMetric = {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: InsightTone;
  spark?: number[];
  hint?: string;
};

export type InsightPoint = { label: string; value: number };
export type InsightBreakdownItem = { label: string; value: number };

export type InsightTrend = {
  title: string;
  unit: InsightUnit;
  points: InsightPoint[];
};

export type InsightBreakdown = {
  title: string;
  kind: "donut" | "bars";
  unit: InsightUnit;
  items: InsightBreakdownItem[];
};

export type ModuleInsightView = {
  moduleKey: string;
  title: string;
  href: string;
  demo: boolean;
  periodLabel: string;
  metrics: InsightMetric[];
  trend: InsightTrend;
  breakdown: InsightBreakdown;
};

function localeTag(locale: string): string {
  return locale === "it" ? "it-IT" : "fr-TN";
}

/** Compact display — TND keeps 3 decimals under 1 000, none above. */
export function formatInsightValue(
  value: number,
  unit: InsightUnit,
  locale: string,
): string {
  if (!Number.isFinite(value)) return "—";
  const tag = localeTag(locale);
  const int = value.toLocaleString(tag, { maximumFractionDigits: 0 });
  switch (unit) {
    case "money":
      return `${value.toLocaleString(tag, {
        maximumFractionDigits: Math.abs(value) >= 1000 ? 0 : 3,
      })} TND`;
    case "pct":
      return `${value.toLocaleString(tag, { maximumFractionDigits: 1 })} %`;
    case "liters":
      return `${value.toLocaleString(tag, { maximumFractionDigits: 1 })} L`;
    case "l100":
      return `${value.toLocaleString(tag, { maximumFractionDigits: 1 })} L/100`;
    case "km":
      return `${int} km`;
    case "hours":
      return `${value.toLocaleString(tag, { maximumFractionDigits: 1 })} h`;
    case "days":
      return `${value.toLocaleString(tag, { maximumFractionDigits: 1 })} j`;
    default:
      return value.toLocaleString(tag, { maximumFractionDigits: 0 });
  }
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type DemoMetric = {
  label: string;
  unit: InsightUnit;
  base: number;
  /** Lower is better (delays, failures, ruptures). */
  lowerIsBetter?: boolean;
};

type DemoSpec = {
  title: string;
  href: string;
  trend: { title: string; unit: InsightUnit; base: number; amplitude: number };
  breakdown: {
    title: string;
    kind: "donut" | "bars";
    unit?: InsightUnit;
    items: string[];
  };
  metrics: [DemoMetric, DemoMetric, DemoMetric, DemoMetric];
};

const DEMO_SPECS: Record<string, DemoSpec> = {
  home: {
    title: "Vue d’ensemble",
    href: "/analytics",
    trend: {
      title: "Chiffre d’affaires",
      unit: "money",
      base: 4200,
      amplitude: 0.22,
    },
    breakdown: {
      title: "Répartition par module",
      kind: "donut",
      items: ["Ventes", "Stock", "Livraison", "Finance"],
    },
    metrics: [
      { label: "CA 30 jours", unit: "money", base: 118_400 },
      { label: "Commandes", unit: "int", base: 342 },
      { label: "Livraisons", unit: "int", base: 402 },
      {
        label: "Encours client",
        unit: "money",
        base: 96_500,
        lowerIsBetter: true,
      },
    ],
  },
  sales: {
    title: "Ventes",
    href: "/sales",
    trend: {
      title: "Chiffre d’affaires",
      unit: "money",
      base: 3900,
      amplitude: 0.24,
    },
    breakdown: {
      title: "Top familles",
      kind: "donut",
      items: ["Crèmerie", "Épicerie", "Boulangerie", "Autres"],
    },
    metrics: [
      { label: "CA HT", unit: "money", base: 118_400 },
      { label: "Commandes", unit: "int", base: 342 },
      { label: "Panier moyen", unit: "money", base: 186 },
      { label: "Clients servis", unit: "int", base: 64 },
    ],
  },
  fleet: {
    title: "Flotte",
    href: "/fleet",
    trend: { title: "Carburant", unit: "money", base: 168, amplitude: 0.2 },
    breakdown: {
      title: "Litres par véhicule",
      kind: "bars",
      unit: "liters",
      items: ["Camion 12T", "Fourgon", "Pick-up", "Voiture"],
    },
    metrics: [
      { label: "Carburant", unit: "money", base: 4_350 },
      { label: "Kilométrage", unit: "km", base: 12_840 },
      { label: "Litres consommés", unit: "liters", base: 2_086 },
      { label: "Consommation", unit: "l100", base: 16.4, lowerIsBetter: true },
    ],
  },
  delivery: {
    title: "Livraison",
    href: "/delivery",
    trend: { title: "Livraisons", unit: "int", base: 15, amplitude: 0.28 },
    breakdown: {
      title: "Statut des tournées",
      kind: "donut",
      items: ["Livrées", "En route", "Prêtes", "Échouées"],
    },
    metrics: [
      { label: "Tournées", unit: "int", base: 210 },
      { label: "Livrées", unit: "int", base: 402 },
      { label: "En cours", unit: "int", base: 18, lowerIsBetter: true },
      { label: "Ponctualité", unit: "pct", base: 94 },
    ],
  },
  finance: {
    title: "Finance",
    href: "/finance",
    trend: {
      title: "Encaissements",
      unit: "money",
      base: 2_400,
      amplitude: 0.26,
    },
    breakdown: {
      title: "Balance âgée",
      kind: "donut",
      items: ["Non échu", "1–30 j", "31–60 j", "60+ j"],
    },
    metrics: [
      {
        label: "Encours ouvert",
        unit: "money",
        base: 96_500,
        lowerIsBetter: true,
      },
      { label: "Recouvré 30 j", unit: "money", base: 61_200 },
      {
        label: "Factures en retard",
        unit: "int",
        base: 12,
        lowerIsBetter: true,
      },
      { label: "Taux d’allocation", unit: "pct", base: 87 },
    ],
  },
  inventory: {
    title: "Stock",
    href: "/inventory",
    trend: {
      title: "Sorties de stock",
      unit: "int",
      base: 720,
      amplitude: 0.22,
    },
    breakdown: {
      title: "Disponible par entrepôt",
      kind: "bars",
      items: ["Dépôt central", "Froid", "Quai", "Retours"],
    },
    metrics: [
      { label: "Stock disponible", unit: "int", base: 18_420 },
      { label: "Réservé", unit: "int", base: 2_350, lowerIsBetter: true },
      { label: "Lots ouverts", unit: "int", base: 128 },
      { label: "Couverture", unit: "days", base: 24 },
    ],
  },
  procurement: {
    title: "Achats",
    href: "/procurement",
    trend: {
      title: "Achats engagés",
      unit: "money",
      base: 2_600,
      amplitude: 0.25,
    },
    breakdown: {
      title: "Top fournisseurs",
      kind: "bars",
      items: ["Laiterie Nord", "Pack Sud", "Frais Express", "Autres"],
    },
    metrics: [
      { label: "Commandes fournisseurs", unit: "int", base: 58 },
      { label: "Montant commandé", unit: "money", base: 74_800 },
      { label: "Réceptionné", unit: "money", base: 61_200 },
      { label: "En retard", unit: "int", base: 6, lowerIsBetter: true },
    ],
  },
  production: {
    title: "Production",
    href: "/production",
    trend: {
      title: "Unités produites",
      unit: "int",
      base: 460,
      amplitude: 0.2,
    },
    breakdown: {
      title: "Charge par atelier",
      kind: "donut",
      items: ["Pasteurisation", "Conditionnement", "Fromagerie", "Stock"],
    },
    metrics: [
      { label: "OF ouverts", unit: "int", base: 34 },
      { label: "Unités produites", unit: "int", base: 12_640 },
      { label: "Taux de service", unit: "pct", base: 96 },
      { label: "Rendement", unit: "pct", base: 88 },
    ],
  },
  hr: {
    title: "Ressources humaines",
    href: "/hr",
    trend: {
      title: "Effectif présent",
      unit: "int",
      base: 44,
      amplitude: 0.08,
    },
    breakdown: {
      title: "Effectif par service",
      kind: "donut",
      items: ["Production", "Logistique", "Commerce", "Administration"],
    },
    metrics: [
      { label: "Effectif actif", unit: "int", base: 48 },
      { label: "Contrats actifs", unit: "int", base: 52 },
      { label: "Congés en attente", unit: "int", base: 9, lowerIsBetter: true },
      { label: "Bulletins du mois", unit: "int", base: 48 },
    ],
  },
  tax: {
    title: "Fiscalité",
    href: "/tax",
    trend: {
      title: "TVA collectée",
      unit: "money",
      base: 760,
      amplitude: 0.22,
    },
    breakdown: {
      title: "Ventilation par taux",
      kind: "donut",
      items: ["19 %", "13 %", "7 %", "Exonéré"],
    },
    metrics: [
      { label: "TVA collectée", unit: "money", base: 21_480 },
      { label: "TVA déductible", unit: "money", base: 14_230 },
      {
        label: "Solde à payer",
        unit: "money",
        base: 7_250,
        lowerIsBetter: true,
      },
      { label: "Déclarations à venir", unit: "int", base: 2 },
    ],
  },
  accounting: {
    title: "Comptabilité",
    href: "/accounting",
    trend: {
      title: "Écritures comptabilisées",
      unit: "int",
      base: 46,
      amplitude: 0.2,
    },
    breakdown: {
      title: "Volume par journal",
      kind: "bars",
      items: ["Ventes", "Achats", "Banque", "Caisse"],
    },
    metrics: [
      { label: "Écritures du mois", unit: "int", base: 1_240 },
      { label: "Journaux actifs", unit: "int", base: 6 },
      { label: "Comptes mouvementés", unit: "int", base: 118 },
      {
        label: "Écart de balance",
        unit: "money",
        base: 0,
        lowerIsBetter: true,
      },
    ],
  },
  customers: {
    title: "Clients",
    href: "/customers",
    trend: { title: "Nouveaux clients", unit: "int", base: 2, amplitude: 0.45 },
    breakdown: {
      title: "Segment client",
      kind: "donut",
      items: ["Gros", "Demi-gros", "Détail", "HORECA"],
    },
    metrics: [
      { label: "Clients actifs", unit: "int", base: 164 },
      { label: "Nouveaux 30 j", unit: "int", base: 12 },
      {
        label: "Encours total",
        unit: "money",
        base: 96_500,
        lowerIsBetter: true,
      },
      { label: "Clients bloqués", unit: "int", base: 4, lowerIsBetter: true },
    ],
  },
  products: {
    title: "Produits",
    href: "/products",
    trend: {
      title: "Ventes catalogue",
      unit: "int",
      base: 340,
      amplitude: 0.22,
    },
    breakdown: {
      title: "Familles produits",
      kind: "donut",
      items: ["Crèmerie", "Épicerie", "Boissons", "Frais"],
    },
    metrics: [
      { label: "Produits actifs", unit: "int", base: 312 },
      { label: "Références", unit: "int", base: 386 },
      { label: "Ruptures", unit: "int", base: 7, lowerIsBetter: true },
      { label: "Prix moyen", unit: "money", base: 78 },
    ],
  },
  suppliers: {
    title: "Fournisseurs",
    href: "/suppliers",
    trend: {
      title: "Achats fournisseurs",
      unit: "money",
      base: 2_600,
      amplitude: 0.24,
    },
    breakdown: {
      title: "Top fournisseurs",
      kind: "bars",
      items: ["Laiterie Nord", "Pack Sud", "Frais Express", "Autres"],
    },
    metrics: [
      { label: "Fournisseurs actifs", unit: "int", base: 42 },
      { label: "Achats 30 j", unit: "money", base: 74_800 },
      {
        label: "Livraisons en retard",
        unit: "int",
        base: 6,
        lowerIsBetter: true,
      },
      { label: "Délai moyen", unit: "days", base: 9.4, lowerIsBetter: true },
    ],
  },
  maintenance: {
    title: "Maintenance",
    href: "/maintenance",
    trend: { title: "Interventions", unit: "int", base: 3, amplitude: 0.35 },
    breakdown: {
      title: "Nature des interventions",
      kind: "donut",
      items: ["Préventif", "Correctif", "Contrôle", "Réglage"],
    },
    metrics: [
      { label: "Interventions", unit: "int", base: 46 },
      { label: "Préventif", unit: "int", base: 28 },
      { label: "Correctif", unit: "int", base: 18, lowerIsBetter: true },
      { label: "MTTR", unit: "hours", base: 4.2, lowerIsBetter: true },
    ],
  },
  quality: {
    title: "Qualité",
    href: "/quality",
    trend: {
      title: "Contrôles réalisés",
      unit: "int",
      base: 8,
      amplitude: 0.3,
    },
    breakdown: {
      title: "Résultat des contrôles",
      kind: "donut",
      items: ["Conforme", "Mineure", "Majeure", "Critique"],
    },
    metrics: [
      { label: "Contrôles", unit: "int", base: 128 },
      { label: "Conformes", unit: "int", base: 119 },
      { label: "Taux de conformité", unit: "pct", base: 93 },
      { label: "Non-conformités", unit: "int", base: 9, lowerIsBetter: true },
    ],
  },
  haccp: {
    title: "HACCP",
    href: "/haccp",
    trend: {
      title: "Relevés de température",
      unit: "int",
      base: 16,
      amplitude: 0.25,
    },
    breakdown: {
      title: "Conformité par zone",
      kind: "donut",
      items: ["Réception", "Froid +", "Froid -", "Expédition"],
    },
    metrics: [
      { label: "Points de contrôle", unit: "int", base: 64 },
      { label: "Hors seuil", unit: "int", base: 3, lowerIsBetter: true },
      { label: "Alertes ouvertes", unit: "int", base: 2, lowerIsBetter: true },
      { label: "Conformité", unit: "pct", base: 95 },
    ],
  },
  traceability: {
    title: "Traçabilité",
    href: "/traceability",
    trend: { title: "Lots suivis", unit: "int", base: 12, amplitude: 0.25 },
    breakdown: {
      title: "Étapes de traçage",
      kind: "donut",
      items: ["Réception", "Production", "Stockage", "Expédition"],
    },
    metrics: [
      { label: "Lots suivis", unit: "int", base: 186 },
      { label: "Traçages complets", unit: "int", base: 172 },
      {
        label: "Ruptures de chaîne",
        unit: "int",
        base: 5,
        lowerIsBetter: true,
      },
      { label: "Expéditions tracées", unit: "int", base: 240 },
    ],
  },
  documents: {
    title: "Documents",
    href: "/documents",
    trend: { title: "Documents déposés", unit: "int", base: 8, amplitude: 0.3 },
    breakdown: {
      title: "Types de documents",
      kind: "donut",
      items: ["Factures", "Bons", "Contrats", "Qualité"],
    },
    metrics: [
      { label: "Documents", unit: "int", base: 638 },
      { label: "Signés", unit: "int", base: 512 },
      { label: "En attente", unit: "int", base: 84, lowerIsBetter: true },
      { label: "Expirés", unit: "int", base: 12, lowerIsBetter: true },
    ],
  },
  repair: {
    title: "Réparation",
    href: "/repair",
    trend: { title: "Réparations", unit: "int", base: 2, amplitude: 0.35 },
    breakdown: {
      title: "Pannes par famille",
      kind: "donut",
      items: ["Mécanique", "Électrique", "Hydraulique", "Carrosserie"],
    },
    metrics: [
      { label: "Réparations", unit: "int", base: 38 },
      { label: "En atelier", unit: "int", base: 7, lowerIsBetter: true },
      { label: "Terminées", unit: "int", base: 29 },
      { label: "Délai moyen", unit: "hours", base: 26, lowerIsBetter: true },
    ],
  },
  cash: {
    title: "Caisse",
    href: "/cash",
    trend: {
      title: "Mouvements de caisse",
      unit: "money",
      base: 780,
      amplitude: 0.25,
    },
    breakdown: {
      title: "Moyens d’encaissement",
      kind: "donut",
      items: ["Espèces", "Chèque", "Virement", "Traite"],
    },
    metrics: [
      { label: "Encaissements", unit: "money", base: 18_240 },
      {
        label: "Décaissements",
        unit: "money",
        base: 7_480,
        lowerIsBetter: true,
      },
      { label: "Solde caisse", unit: "money", base: 10_760 },
      { label: "Écarts signalés", unit: "int", base: 2, lowerIsBetter: true },
    ],
  },
  analytics: {
    title: "Statistiques",
    href: "/analytics",
    trend: {
      title: "Vues des rapports",
      unit: "int",
      base: 62,
      amplitude: 0.25,
    },
    breakdown: {
      title: "Sources consultées",
      kind: "donut",
      items: ["Ventes", "Stock", "Finance", "Livraison"],
    },
    metrics: [
      { label: "Rapports disponibles", unit: "int", base: 24 },
      { label: "Vues 30 j", unit: "int", base: 1_860 },
      { label: "Exports", unit: "int", base: 96 },
      { label: "Fraîcheur", unit: "int", base: 4 },
    ],
  },
  backup: {
    title: "Sauvegardes",
    href: "/backup",
    trend: {
      title: "Sauvegardes exécutées",
      unit: "int",
      base: 1.1,
      amplitude: 0.3,
    },
    breakdown: {
      title: "État des sauvegardes",
      kind: "donut",
      items: ["Vérifiées", "Restaurables", "En cours", "Échecs"],
    },
    metrics: [
      { label: "Sauvegardes", unit: "int", base: 32 },
      { label: "Vérifiées", unit: "int", base: 30 },
      { label: "Restaurables", unit: "int", base: 30 },
      { label: "Échecs", unit: "int", base: 2, lowerIsBetter: true },
    ],
  },
  automation: {
    title: "Automatisation",
    href: "/automation",
    trend: {
      title: "Exécutions de règles",
      unit: "int",
      base: 21,
      amplitude: 0.3,
    },
    breakdown: {
      title: "Déclencheurs",
      kind: "donut",
      items: ["Planifié", "Événement", "Webhook", "Manuel"],
    },
    metrics: [
      { label: "Règles actives", unit: "int", base: 18 },
      { label: "Exécutions", unit: "int", base: 640 },
      { label: "Succès", unit: "int", base: 626 },
      { label: "Échecs", unit: "int", base: 14, lowerIsBetter: true },
    ],
  },
  audit: {
    title: "Audit",
    href: "/audit",
    trend: {
      title: "Événements audités",
      unit: "int",
      base: 83,
      amplitude: 0.25,
    },
    breakdown: {
      title: "Domaines audités",
      kind: "donut",
      items: ["Auth", "Documents", "Stock", "Finance"],
    },
    metrics: [
      { label: "Événements 30 j", unit: "int", base: 2_480 },
      { label: "Acteurs distincts", unit: "int", base: 22 },
      { label: "Anomalies", unit: "int", base: 3, lowerIsBetter: true },
      { label: "Rétention", unit: "days", base: 90 },
    ],
  },
  attendance: {
    title: "Pointage",
    href: "/hr?tab=conges",
    trend: {
      title: "Présences enregistrées",
      unit: "int",
      base: 44,
      amplitude: 0.08,
    },
    breakdown: {
      title: "Présences par service",
      kind: "donut",
      items: ["Production", "Logistique", "Commerce", "Admin"],
    },
    metrics: [
      { label: "Présents", unit: "int", base: 44 },
      { label: "Retards", unit: "int", base: 6, lowerIsBetter: true },
      { label: "Absences", unit: "int", base: 3, lowerIsBetter: true },
      { label: "Heures pointées", unit: "hours", base: 1_760 },
    ],
  },
  payroll: {
    title: "Paie",
    href: "/hr?tab=bulletins",
    trend: { title: "Bulletins traités", unit: "int", base: 2, amplitude: 0.4 },
    breakdown: {
      title: "Rubriques de paie",
      kind: "bars",
      items: ["Salaire de base", "Primes", "Avances", "Charges"],
    },
    metrics: [
      { label: "Bulletins", unit: "int", base: 48 },
      { label: "Masse salariale", unit: "money", base: 96_000 },
      { label: "Avances", unit: "int", base: 4 },
      {
        label: "Charges sociales",
        unit: "money",
        base: 28_400,
        lowerIsBetter: true,
      },
    ],
  },
  forge: {
    title: "Forge",
    href: "/forge",
    trend: {
      title: "Installations d’extensions",
      unit: "int",
      base: 0.4,
      amplitude: 0.5,
    },
    breakdown: {
      title: "Types d’extensions",
      kind: "donut",
      items: ["Connecteurs", "Widgets", "Règles", "Rapports"],
    },
    metrics: [
      { label: "Extensions", unit: "int", base: 12 },
      { label: "Actives", unit: "int", base: 9 },
      { label: "Erreurs", unit: "int", base: 1, lowerIsBetter: true },
      { label: "Latence médiane", unit: "int", base: 120 },
    ],
  },
  labels: {
    title: "Étiquettes",
    href: "/labels",
    trend: { title: "Impressions", unit: "int", base: 42, amplitude: 0.3 },
    breakdown: {
      title: "Formats imprimés",
      kind: "donut",
      items: ["A4", "Étiquettes", "Codes-barres", "Lots"],
    },
    metrics: [
      { label: "Étiquettes générées", unit: "int", base: 1_240 },
      { label: "Imprimées", unit: "int", base: 1_196 },
      { label: "En file", unit: "int", base: 4, lowerIsBetter: true },
      { label: "Erreurs", unit: "int", base: 2, lowerIsBetter: true },
    ],
  },
  bom: {
    title: "Nomenclatures",
    href: "/bom",
    trend: {
      title: "Nomenclatures actives",
      unit: "int",
      base: 1.2,
      amplitude: 0.3,
    },
    breakdown: {
      title: "Structure de coût",
      kind: "bars",
      items: ["Matières", "Emballage", "Sous-total", "Main d’œuvre"],
    },
    metrics: [
      { label: "Nomenclatures", unit: "int", base: 36 },
      { label: "Composants", unit: "int", base: 412 },
      { label: "Coût moyen", unit: "money", base: 24 },
      { label: "Variantes", unit: "int", base: 18 },
    ],
  },
  costing: {
    title: "Coûts",
    href: "/costing",
    trend: { title: "Calculs de coût", unit: "int", base: 4, amplitude: 0.3 },
    breakdown: {
      title: "Postes de coût",
      kind: "bars",
      items: ["Matières", "Main d’œuvre", "Frais", "Marge"],
    },
    metrics: [
      { label: "Coûts calculés", unit: "int", base: 120 },
      { label: "Écarts", unit: "int", base: 8, lowerIsBetter: true },
      { label: "Marge moyenne", unit: "pct", base: 32 },
      { label: "Valorisations", unit: "int", base: 48 },
    ],
  },
  messaging: {
    title: "Messagerie",
    href: "/messaging",
    trend: { title: "Messages échangés", unit: "int", base: 6, amplitude: 0.3 },
    breakdown: {
      title: "Canaux",
      kind: "donut",
      items: ["WhatsApp", "Interne", "Email", "SMS"],
    },
    metrics: [
      { label: "Messages", unit: "int", base: 186 },
      { label: "Lus", unit: "int", base: 164 },
      { label: "En attente", unit: "int", base: 22, lowerIsBetter: true },
      { label: "Réponse moyenne", unit: "int", base: 14 },
    ],
  },
  settings: {
    title: "Paramètres",
    href: "/settings",
    trend: { title: "Connexions", unit: "int", base: 9, amplitude: 0.25 },
    breakdown: {
      title: "Rôles utilisateurs",
      kind: "donut",
      items: ["Admin", "Éditeur", "Lecteur", "Invités"],
    },
    metrics: [
      { label: "Utilisateurs", unit: "int", base: 24 },
      { label: "Rôles", unit: "int", base: 7 },
      { label: "Actifs 7 j", unit: "int", base: 18 },
      { label: "Invitations", unit: "int", base: 2, lowerIsBetter: true },
    ],
  },
  users: {
    title: "Utilisateurs",
    href: "/users",
    trend: { title: "Connexions", unit: "int", base: 9, amplitude: 0.25 },
    breakdown: {
      title: "Rôles utilisateurs",
      kind: "donut",
      items: ["Admin", "Éditeur", "Lecteur", "Invités"],
    },
    metrics: [
      { label: "Utilisateurs", unit: "int", base: 24 },
      { label: "Rôles", unit: "int", base: 7 },
      { label: "Actifs 7 j", unit: "int", base: 18 },
      { label: "Invitations", unit: "int", base: 2, lowerIsBetter: true },
    ],
  },
};

const FALLBACK_SPEC: DemoSpec = {
  title: "Module",
  href: "/",
  trend: { title: "Activité", unit: "int", base: 12, amplitude: 0.3 },
  breakdown: {
    title: "Répartition",
    kind: "donut",
    items: ["Principal", "Secondaire", "Autres"],
  },
  metrics: [
    { label: "Volumes traités", unit: "int", base: 120 },
    { label: "En cours", unit: "int", base: 8, lowerIsBetter: true },
    { label: "Terminés", unit: "int", base: 112 },
    { label: "Qualité", unit: "pct", base: 94 },
  ],
};

export const INSIGHT_MODULE_KEYS = Object.keys(DEMO_SPECS);

/** True when the live feed carries at least one non-zero figure. */
export function insightIsFilled(view: ModuleInsightView): boolean {
  return (
    view.trend.points.some((point) => point.value > 0) ||
    view.breakdown.items.some((item) => item.value > 0)
  );
}

function dayLabels(count: number, locale: string): string[] {
  const tag = localeTag(locale);
  const now = new Date();
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - (count - 1 - index),
    );
    return date.toLocaleDateString(tag, {
      day: "2-digit",
      month: "2-digit",
    });
  });
}

function waveSeries(
  rand: () => number,
  count: number,
  base: number,
  amplitude: number,
): number[] {
  const phase = rand() * Math.PI * 2;
  const drift = (rand() - 0.4) * 0.35;
  return Array.from({ length: count }, (_, index) => {
    const wave = Math.sin(phase + (index / count) * Math.PI * 1.7) * amplitude;
    const noise = (rand() - 0.5) * amplitude * 0.8;
    const growth = 1 + drift * (index / Math.max(1, count - 1));
    return Math.max(0, base * growth * (1 + wave + noise));
  });
}

function deltaBadge(
  series: number[],
  lowerIsBetter: boolean,
  locale: string,
): Pick<InsightMetric, "delta" | "deltaTone"> {
  const first = series[0];
  const last = series[series.length - 1];
  if (first == null || last == null || first <= 0) {
    return { deltaTone: "neutral" };
  }
  const pct = Math.round(((last - first) / first) * 1000) / 10;
  if (pct === 0) return { delta: "0 %", deltaTone: "neutral" };
  const improved = lowerIsBetter ? pct < 0 : pct > 0;
  return {
    delta: `${pct > 0 ? "+" : ""}${pct.toLocaleString(localeTag(locale), {
      maximumFractionDigits: 1,
    })} %`,
    deltaTone: improved ? "success" : "warning",
  };
}

/**
 * Deterministic demo view — same day + module ⇒ identical figures.
 * Never persisted: pure client-side preview until the module has real data.
 */
export function buildDemoInsight(
  moduleKey: string,
  locale: string,
): ModuleInsightView {
  const spec = DEMO_SPECS[moduleKey] ?? FALLBACK_SPEC;
  const day = new Date();
  const seed = hashSeed(
    `${moduleKey}:${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`,
  );
  const rand = mulberry32(seed);
  const labels = dayLabels(14, locale);

  const metrics = spec.metrics.map((metric) => {
    const spark = waveSeries(rand, 12, metric.base, 0.12);
    const value = spark[spark.length - 1] ?? metric.base;
    return {
      label: metric.label,
      value: formatInsightValue(value, metric.unit, locale),
      spark,
      ...deltaBadge(spark, metric.lowerIsBetter ?? false, locale),
    } satisfies InsightMetric;
  });

  const trendSeries = waveSeries(
    rand,
    labels.length,
    spec.trend.base,
    spec.trend.amplitude,
  );
  const points = trendSeries.map((value, index) => ({
    label: labels[index] ?? "",
    value: Math.round(value * 100) / 100,
  }));

  const breakdownItems = spec.breakdown.items.map((label) => {
    const weight = 0.55 + rand() * 0.9;
    return {
      label,
      value: Math.max(1, Math.round(spec.trend.base * 8 * weight)),
    };
  });

  return {
    moduleKey,
    title: spec.title,
    href: spec.href,
    demo: true,
    periodLabel: "14 derniers jours",
    metrics,
    trend: {
      title: spec.trend.title,
      unit: spec.trend.unit,
      points,
    },
    breakdown: {
      title: spec.breakdown.title,
      kind: spec.breakdown.kind,
      unit: spec.breakdown.unit ?? spec.trend.unit,
      items: breakdownItems,
    },
  };
}
