import type { LucideIcon } from "lucide-react";
import {
  Accessibility,
  ArrowDownToLine,
  Activity,
  Anvil,
  Archive,
  ArchiveRestore,
  Award,
  BadgeCent,
  BadgeCheck,
  BadgeDollarSign,
  BadgeEuro,
  BadgePercent,
  Banknote,
  BanknoteArrowDown,
  BanknoteArrowUp,
  Barcode,
  Blocks,
  BookMarked,
  BookOpen,
  BookText,
  BookUser,
  Bookmark,
  Box,
  Boxes,
  Braces,
  Briefcase,
  Building,
  Building2,
  Cable,
  Calculator,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  Car,
  CarFront,
  ChartBar,
  ChartColumn,
  ChartColumnBig,
  ChartLine,
  ChartNoAxesColumn,
  ChartNoAxesCombined,
  ChartScatter,
  ChartSpline,
  CircleDollarSign,
  CircleUserRound,
  CircuitBoard,
  Clipboard,
  ClipboardCheck,
  ClipboardList,
  ClipboardPaste,
  Clock,
  Cloud,
  Cog,
  Coins,
  Compass,
  Construction,
  Contact,
  ContactRound,
  Container,
  Contrast,
  CreditCard,
  Cuboid,
  Database,
  DatabaseBackup,
  Drone,
  Eye,
  Factory,
  FileBadge,
  FileChartColumn,
  FileCheck,
  FileCheck2,
  FileClock,
  FileDown,
  FileMinus2,
  FileOutput,
  FilePenLine,
  FileSearch,
  FileSearch2,
  FileSpreadsheet,
  FileText,
  Files,
  Filter,
  Flag,
  FolderOpen,
  FolderSearch,
  Fuel,
  Gauge,
  Gavel,
  GitBranch,
  GitPullRequest,
  Globe,
  GlobeLock,
  Grab,
  Hammer,
  HandCoins,
  HandHeart,
  Handshake,
  HardDriveDownload,
  HardHat,
  HeartPulse,
  History,
  Home,
  IdCard,
  Inbox,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  LayoutList,
  Library,
  LifeBuoy,
  Lightbulb,
  Link,
  ListChecks,
  ListTodo,
  ListTree,
  Lock,
  LockKeyhole,
  MapPinned,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  MessageSquareMore,
  Network,
  NotebookPen,
  NotepadText,
  Orbit,
  Package,
  PackageCheck,
  PackageOpen,
  PackageSearch,
  PackageX,
  Palette,
  Paperclip,
  PenTool,
  Percent,
  PieChart,
  PiggyBank,
  Pin,
  Plug,
  PrinterCheck,
  Puzzle,
  Radar,
  RadioTower,
  Receipt,
  ReceiptText,
  RefreshCcw,
  Repeat,
  RotateCcw,
  Route,
  ScanBarcode,
  ScanLine,
  ScanSearch,
  ScanText,
  Scale,
  ScrollText,
  Settings,
  Shapes,
  Shield,
  ShieldCheck,
  ShieldHalf,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Shuffle,
  Signpost,
  Siren,
  SlidersHorizontal,
  SquareKanban,
  SquarePen,
  Stamp,
  Stethoscope,
  Sticker,
  Store,
  Table2,
  TableProperties,
  Tags,
  Telescope,
  TextCursorInput,
  Thermometer,
  TowerControl,
  Truck,
  TruckElectric,
  Undo2,
  University,
  Upload,
  UserCheck,
  UserCog,
  UserRoundCog,
  UserRoundSearch,
  Users,
  UsersRound,
  Vault,
  Wallet,
  WalletMinimal,
  Warehouse,
  Webhook,
  Workflow,
  Wrench,
} from "lucide-react";

/**
 * Module icons — Contiental set (elegant stroke).
 * Keys match registry module.key (lowercase). Every key owns a distinct glyph.
 */
const ICONS: Record<string, LucideIcon> = {
  home: Home,
  dashboard: Gauge,
  settings: Settings,
  platform: Layers,
  identity: Contact,
  organization: Network,
  monitoring: Activity,
  sales: ShoppingBag,
  commercial: Megaphone,
  purchases: ClipboardPaste,
  procurement: ShoppingCart,
  inventory: Warehouse,
  stock: Package,
  delivery: Truck,
  fleet: CarFront,
  maintenance: Construction,
  supply: Container,
  production: Factory,
  usine: Drone,
  payroll: BadgeDollarSign,
  hr: IdCard,
  rh: UserCog,
  tax: Landmark,
  cash: Banknote,
  caisse: Coins,
  repair: Wrench,
  shield: ShieldCheck,
  finance: Wallet,
  accounting: BookText,
  audit: FileSearch,
  customers: UsersRound,
  suppliers: Building,
  labels: Tags,
  backup: DatabaseBackup,
  analytics: ChartColumn,
  master_data: Boxes,
  reports: PieChart,
  pilotage: Radar,
  comms: MessageSquareMore,
  documents: Files,
  orders: NotepadText,
  automation: CircuitBoard,
  forge: Hammer,
};

/** Feature + action identities — one distinct glyph per id, never repeated. */
const FEATURE_ICON_BY_ID: Record<string, LucideIcon> = {
  // Home
  dashboard: LayoutDashboard,
  tasks: ListTodo,
  alerts: Siren,
  // Sales
  orders: ClipboardList,
  "sales-form": SquarePen,
  quotes: FileCheck2,
  returns: RotateCcw,
  "wa-inbox": MessageCircle,
  "sales-stats": ChartSpline,
  // Procurement
  procurement: Handshake,
  "procurement-stats": ChartBar,
  // Audit
  explorer: ScanSearch,
  // Cash
  collect: BanknoteArrowDown,
  home: PiggyBank,
  disburse: BanknoteArrowUp,
  close: LockKeyhole,
  variances: Scale,
  // Accounting
  gl: BookOpen,
  coa: Library,
  entries: BookMarked,
  journals: NotebookPen,
  "trial-balance": ListChecks,
  periods: CalendarRange,
  mapping: GitBranch,
  // Contacts
  customers: UserCheck,
  suppliers: Store,
  // Documents / Labels
  library: FolderOpen,
  labels: Sticker,
  // Finance
  "open-items": FileClock,
  invoices: FileText,
  "credit-notes": ReceiptText,
  payments: CircleDollarSign,
  "payment-declarations": Inbox,
  instruments: CreditCard,
  promises: HandCoins,
  banking: University,
  "ap-bills": ScrollText,
  "finance-bilan": Table2,
  "finance-stats": ChartLine,
  // Tax
  "tax-catalog": Percent,
  "tax-tej-center": FileBadge,
  "tax-expertise": Stamp,
  // Fleet
  "fleet-vehicles": Car,
  "fleet-planning": CalendarDays,
  "fleet-fuel-cards": Fuel,
  "fleet-fuel-stats": ChartColumnBig,
  // Forge / Automation
  "forge-home": Puzzle,
  "forge-extensions": Blocks,
  "forge-requests": GitPullRequest,
  "forge-metadata": Braces,
  "automation-home": Workflow,
  automation: Cable,
  forge: Shapes,
  // Delivery
  shipments: Route,
  crates: PackageCheck,
  "delivery-stats": ChartNoAxesColumn,
  // Settings
  account: CircleUserRound,
  users: Users,
  prefs: SlidersHorizontal,
  expertise: Gavel,
  // Production
  of: SquareKanban,
  worksheet: ClipboardCheck,
  stock: PackageOpen,
  lots: Barcode,
  salubrita: Award,
  catalogue: LayoutList,
  // Repair
  "repair-home": LifeBuoy,
  "repair-diagnostics": Stethoscope,
  // HR
  "hr-employees": ContactRound,
  "hr-job-titles": Briefcase,
  "hr-bulletins": FileSpreadsheet,
  "hr-conges": CalendarOff,
  "hr-advances": WalletMinimal,
  "hr-ppe": HardHat,
  // Backup / Shield / Analytics
  "backup-home": HardDriveDownload,
  "shield-home": Shield,
  "shield-health": HeartPulse,
  "shield-vault": Vault,
  "analytics-home": ChartNoAxesCombined,
  "reports-bilan": FileChartColumn,
  // Other manifests
  quality: BadgeCheck,
  haccp: Thermometer,
  traceability: Signpost,
  attendance: Clock,
  payroll: BadgeEuro,
  portals: Globe,
  bom: ListTree,
  costing: Calculator,
  master_data: Database,
  products: PackageSearch,
  // Shell actions (dock / palette) — distinct from features and modules
  "nav-home": Compass,
  "nav-settings": Cog,
  "nav-products": Cuboid,
  "nav-customers": BookUser,
  "nav-inventory": Archive,
  "nav-production": Anvil,
  "nav-production-worksheets": FilePenLine,
  "nav-analytics": ChartScatter,
  "nav-hr": UserRoundCog,
  "nav-sales": Receipt,
  "nav-sales-quotes": FileCheck,
  "nav-delivery": TruckElectric,
  "nav-returns": Undo2,
  "nav-finance": BadgeCent,
  "nav-ap-bills": FileMinus2,
  "nav-automation": Webhook,
  "nav-forge": TowerControl,
  "nav-thunder": RadioTower,
  "nav-backup": ArchiveRestore,
  "nav-suppliers": Building2,
  "nav-procurement": ShoppingBasket,
  "nav-procurement-suggestions": Lightbulb,
  "nav-procurement-receipts": FileDown,
  "nav-tax": BadgePercent,
  "nav-tej-center": FileSearch2,
  "nav-tokens": Palette,
  "nav-field-acl": KeyRound,
  "nav-print": PrinterCheck,
  "nav-a11y": Accessibility,
  "nav-datatable": TableProperties,
  "nav-forms": TextCursorInput,
  "search-lot": ScanBarcode,
  "search-so": ScanText,
  "search-shipment": MapPinned,
  "search-customer": UserRoundSearch,
  "act-theme": Contrast,
  "act-payroll-export": FileOutput,
};

const FEATURE_ICONS: { match: RegExp; icon: LucideIcon }[] = [
  { match: /task|tâche|todo/i, icon: ListTodo },
  { match: /alert|alerte|signal/i, icon: Siren },
  { match: /dash|accueil|home|board/i, icon: LayoutDashboard },
  { match: /order|commande/i, icon: ClipboardList },
  { match: /purchase|procurement|achat|appro/i, icon: Handshake },
  { match: /décaiss|decaiss|disburs/i, icon: BanknoteArrowUp },
  { match: /encaiss|collect/i, icon: BanknoteArrowDown },
  { match: /clôture|cloture|closing/i, icon: LockKeyhole },
  { match: /écart|ecart|variance/i, icon: Scale },
  { match: /caisse|cash/i, icon: PiggyBank },
  { match: /invoice|facture/i, icon: FileText },
  { match: /payment|paiement|promise|créance/i, icon: CircleDollarSign },
  { match: /customer|client/i, icon: UserCheck },
  { match: /supplier|fournisseur|vendor/i, icon: Store },
  { match: /stock|lot|invent/i, icon: PackageOpen },
  { match: /deliver|livr|tournée|truck/i, icon: Route },
  { match: /prod|wo|usine|fabrication/i, icon: SquareKanban },
  { match: /job.?title|poste|mansioni/i, icon: Briefcase },
  { match: /bulletin|payslip|buste/i, icon: FileSpreadsheet },
  { match: /hr|employé|contrat|rh/i, icon: ContactRound },
  { match: /tax|tva|fiscal|tej/i, icon: Percent },
  { match: /audit/i, icon: ScanSearch },
  { match: /label|étiquette|etiquette/i, icon: Sticker },
  { match: /backup|sauvegarde/i, icon: HardDriveDownload },
  { match: /repair|répar/i, icon: LifeBuoy },
  { match: /setting|préf|param/i, icon: SlidersHorizontal },
  { match: /report|rapport|kpi|statist|analytics/i, icon: ChartNoAxesCombined },
  { match: /finance/i, icon: ChartLine },
  { match: /compte|account|profile/i, icon: CircleUserRound },
  { match: /éditeur|editeur|graphique/i, icon: PenTool },
];

/** Icons reserved for unknown / composite lookups — no generic-AI star. */
const FALLBACK_POOL: LucideIcon[] = [
  Flag,
  ArrowDownToLine,
  Bookmark,
  Eye,
  Lock,
  Cloud,
  Upload,
  History,
  Clipboard,
  Paperclip,
  Pin,
  Filter,
  Repeat,
  Shuffle,
  GlobeLock,
  FolderSearch,
  Grab,
  HandHeart,
  Plug,
  RefreshCcw,
  ScanLine,
];

function hashKey(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function iconForModule(key: string): LucideIcon {
  return ICONS[key.toLowerCase()] ?? Box;
}

export function iconForFeature(id: string, label: string): LucideIcon {
  const key = id.toLowerCase();
  const byId =
    FEATURE_ICON_BY_ID[key] ?? FEATURE_ICON_BY_ID[key.split(/\s+/)[0] ?? ""];
  if (byId) return byId;
  const hay = `${id} ${label}`;
  for (const row of FEATURE_ICONS) {
    if (row.match.test(hay)) return row.icon;
  }
  return FALLBACK_POOL[hashKey(hay) % FALLBACK_POOL.length] ?? Flag;
}

export function isKnownFeatureIcon(id: string): boolean {
  return Boolean(FEATURE_ICON_BY_ID[id.toLowerCase()]);
}

export type NavTone = "violet" | "sky" | "orange";

const TONES: NavTone[] = ["violet", "sky", "orange"];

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
