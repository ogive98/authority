import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertTriangle,
  Banknote,
  BanknoteArrowDown,
  BanknoteArrowUp,
  BarChart3,
  Boxes,
  Briefcase,
  Building2,
  CheckSquare,
  ClipboardList,
  Factory,
  FileText,
  Home,
  Landmark,
  LayoutGrid,
  LockKeyhole,
  MessageSquare,
  Package,
  PencilLine,
  Puzzle,
  Scale,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";

/**
 * Module icons — Contiental set (elegant stroke).
 * Keys match registry module.key (lowercase).
 */
const ICONS: Record<string, LucideIcon> = {
  home: Home,
  dashboard: Home,
  settings: Settings,
  platform: LayoutGrid,
  identity: Users,
  organization: Building2,
  monitoring: Activity,
  sales: ShoppingBag,
  commercial: ShoppingBag,
  purchases: ShoppingCart,
  procurement: ShoppingCart,
  inventory: Package,
  stock: Package,
  delivery: Truck,
  fleet: Truck,
  maintenance: Wrench,
  supply: Truck,
  production: Factory,
  usine: Factory,
  payroll: Users,
  hr: Users,
  rh: Users,
  tax: Landmark,
  cash: Banknote,
  caisse: Banknote,
  repair: Wrench,
  shield: ShieldCheck,
  finance: Wallet,
  accounting: Landmark,
  customers: Users,
  suppliers: Truck,
  master_data: Boxes,
  reports: BarChart3,
  pilotage: BarChart3,
  comms: MessageSquare,
  documents: FileText,
  orders: ClipboardList,
  automation: Sparkles,
  forge: Puzzle,
};

const FEATURE_ICON_BY_ID: Record<string, LucideIcon> = {
  collect: BanknoteArrowDown,
  collection: BanknoteArrowDown,
  disburse: BanknoteArrowUp,
  disbursement: BanknoteArrowUp,
  close: LockKeyhole,
  closing: LockKeyhole,
  variances: Scale,
  variance: Scale,
};

const FEATURE_ICONS: { match: RegExp; icon: LucideIcon }[] = [
  { match: /task|tâche|todo/i, icon: CheckSquare },
  { match: /alert|alerte|signal/i, icon: AlertTriangle },
  { match: /dash|accueil|home|board/i, icon: Home },
  { match: /order|commande/i, icon: ClipboardList },
  { match: /purchase|procurement|achat|appro/i, icon: ShoppingCart },
  { match: /décaiss|decaiss|disburs/i, icon: BanknoteArrowUp },
  { match: /encaiss|collect/i, icon: BanknoteArrowDown },
  { match: /clôture|cloture|closing/i, icon: LockKeyhole },
  { match: /écart|ecart|variance/i, icon: Scale },
  { match: /caisse|cash/i, icon: Banknote },
  { match: /invoice|facture/i, icon: FileText },
  { match: /payment|paiement|promise|créance/i, icon: Wallet },
  { match: /customer|client/i, icon: Users },
  { match: /supplier|fournisseur|vendor/i, icon: Truck },
  { match: /stock|lot|invent/i, icon: Package },
  { match: /deliver|livr|truck/i, icon: Truck },
  { match: /prod|wo|usine/i, icon: Factory },
  { match: /job.?title|poste|mansioni/i, icon: Briefcase },
  { match: /bulletin|payslip|buste/i, icon: FileText },
  { match: /hr|employé|contrat|rh/i, icon: Users },
  { match: /tax|tva|fiscal|tej/i, icon: Landmark },
  { match: /repair|répar/i, icon: Wrench },
  { match: /setting|préf|param/i, icon: Settings },
  { match: /report|rapport|kpi|statist|analytics/i, icon: BarChart3 },
  { match: /éditeur|editeur|graphique/i, icon: PencilLine },
];

export type NavTone = "violet" | "sky" | "orange";

const TONES: NavTone[] = ["violet", "sky", "orange"];

export function iconForModule(key: string): LucideIcon {
  return ICONS[key.toLowerCase()] ?? LayoutGrid;
}

export function iconForFeature(id: string, label: string): LucideIcon {
  const byId = FEATURE_ICON_BY_ID[id.toLowerCase()];
  if (byId) return byId;
  const hay = `${id} ${label}`;
  for (const row of FEATURE_ICONS) {
    if (row.match.test(hay)) return row.icon;
  }
  return Sparkles;
}

export function toneForIndex(index: number): NavTone {
  return TONES[index % TONES.length]!;
}

export function toneClasses(tone: NavTone, active: boolean) {
  if (tone === "sky") {
    return {
      chip: active
        ? "bg-a-accent text-a-accent-fg"
        : "bg-a-accent-muted text-a-accent",
      text: active ? "text-a-accent" : "text-a-fg-muted",
      ring: "",
    };
  }
  if (tone === "orange") {
    /* D294 — one accent; legacy tone keys map to accent */
    return {
      chip: active
        ? "bg-a-accent text-a-accent-fg"
        : "bg-a-accent-muted text-a-accent",
      text: active ? "text-a-accent" : "text-a-fg-muted",
      ring: "",
    };
  }
  return {
    chip: active
      ? "bg-a-accent text-a-accent-fg"
      : "bg-a-accent-muted text-a-accent",
    text: active ? "text-a-accent" : "text-a-fg-muted",
    ring: "",
  };
}

/** Short legend under a feature badge (max ~14 chars). */
export function featureLegend(label: string): string {
  const trimmed = label.trim();
  if (trimmed.length <= 14) return trimmed;
  const first = trimmed.split(/[\s/·–—-]+/)[0] ?? trimmed;
  if (first.length <= 14) return first;
  return `${trimmed.slice(0, 12)}…`;
}
