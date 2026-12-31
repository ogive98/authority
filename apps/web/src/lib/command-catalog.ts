import type { ShellLocale } from "@/stores/locale-store";
import { COMMAND_GROUP_LABELS_I18N } from "@/lib/i18n/command-group-labels";

export type CommandGroupId =
  | "navigation"
  | "search"
  | "actions"
  | "settings"
  | "help";

export type CommandShortcut = {
  /** Display label, e.g. "Ctrl+," — use metaLabel for Mac swap */
  keys: string[];
  key: string;
  ctrl?: boolean;
  shift?: boolean;
  alt?: boolean;
};

export type CommandItem = {
  id: string;
  label: string;
  group: CommandGroupId;
  /** Hide if user lacks this grant */
  permissionKey?: string;
  href?: string;
  keywords?: string[];
  /** Module must be conceptually ON — UI-04 registry later */
  requiresModule?: string;
  /** Alternative to requiresModule when several modules expose the same page. */
  requiresAnyModule?: string[];
  /** Module key attached by the palette catalog (registry-driven entries). */
  moduleKey?: string;
  /** Palette activation selects the module hub (Mission Control) instead of a page. */
  selectsModule?: boolean;
  /** Keyboard shortcut (shown in palette + optionally global) */
  shortcut?: CommandShortcut;
};

export const COMMAND_GROUP_LABELS: Record<CommandGroupId, string> =
  COMMAND_GROUP_LABELS_I18N.fr;

function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
}

/** Format shortcut keys for current OS (Ctrl ↔ ⌘). */
export function formatShortcutKeys(keys: string[]): string[] {
  const mac = isMacPlatform();
  return keys.map((k) => {
    if (k === "Ctrl") return mac ? "⌘" : "Ctrl";
    if (k === "Alt") return mac ? "⌥" : "Alt";
    if (k === "Shift") return mac ? "⇧" : "Shift";
    return k;
  });
}

/**
 * Static command catalog for UI-08.
 * Items with permissionKey are filtered out when grant missing.
 */
export const COMMAND_CATALOG: CommandItem[] = [
  {
    id: "nav-home",
    label: "Tableau de bord",
    group: "navigation",
    href: "/",
    keywords: ["accueil", "home", "dashboard"],
    shortcut: { keys: ["Ctrl", "Shift", "H"], key: "h", ctrl: true, shift: true },
  },
  {
    id: "nav-settings",
    label: "Préférences",
    group: "navigation",
    href: "/settings",
    keywords: ["settings", "config", "apparence", "préférences"],
  },
  {
    id: "nav-products",
    label: "Produits",
    group: "navigation",
    href: "/products",
    keywords: ["produits", "products", "catalogue", "sku"],
    requiresModule: "products",
    permissionKey: "products.read",
  },
  {
    id: "nav-customers",
    label: "Clients",
    group: "navigation",
    href: "/customers",
    keywords: ["clients", "customers", "party"],
    requiresModule: "customers",
    permissionKey: "customers.read",
  },
  {
    id: "nav-inventory",
    label: "Stock",
    group: "navigation",
    href: "/inventory",
    keywords: ["stock", "inventory", "entrepôt", "solde"],
    requiresModule: "inventory",
    permissionKey: "inventory.read",
  },
  {
    id: "nav-production",
    label: "Production",
    group: "navigation",
    href: "/production",
    keywords: ["production", "of", "fabrication", "atelier"],
    requiresModule: "production",
    permissionKey: "production.read",
  },
  {
    id: "nav-production-worksheets",
    label: "Fiches digitales",
    group: "navigation",
    href: "/production/worksheets",
    keywords: ["fiche", "prep", "pesage", "contrôle", "worksheet", "weigh"],
    requiresModule: "production",
    permissionKey: "production.read",
  },
  {
    id: "nav-analytics",
    label: "Statistiques",
    group: "navigation",
    href: "/analytics",
    keywords: [
      "analytics",
      "kpi",
      "synthèse",
      "statistiques",
      "statistiche",
      "carburant",
      "achats",
      "produits",
      "commandes",
      "ordini",
      "seuils",
      "pics",
      "csv",
    ],
    requiresModule: "analytics",
    permissionKey: "analytics.read",
  },
  {
    id: "nav-hr",
    label: "Employés",
    group: "navigation",
    href: "/hr",
    keywords: ["rh", "hr", "employé", "contrat", "cnss"],
    requiresModule: "hr",
    permissionKey: "hr.employee.read",
  },
  {
    id: "nav-sales",
    label: "Commandes",
    group: "navigation",
    href: "/sales",
    keywords: ["commandes", "sales", "order", "vente"],
    requiresModule: "sales",
    permissionKey: "sales.read",
  },
  {
    id: "nav-sales-quotes",
    label: "Devis",
    group: "navigation",
    href: "/sales/quotes",
    keywords: ["devis", "quote", "preventivo", "proposition", "vente"],
    requiresModule: "sales",
    permissionKey: "sales.read",
  },
  {
    id: "nav-delivery",
    label: "Livraisons",
    group: "navigation",
    href: "/delivery",
    keywords: ["livraison", "delivery", "shipment", "livreur"],
    requiresModule: "delivery",
    permissionKey: "delivery.read",
  },
  {
    id: "nav-returns",
    label: "Retours",
    group: "navigation",
    href: "/sales/returns",
    keywords: ["retour", "rma", "return", "avoir", "restock"],
    requiresModule: "sales",
    permissionKey: "sales.read",
  },
  {
    id: "nav-finance",
    label: "Finance",
    group: "navigation",
    href: "/finance",
    keywords: ["finance", "ar", "créances", "cash"],
    requiresModule: "finance",
    permissionKey: "finance.ar.read",
  },
  {
    id: "nav-ap-bills",
    label: "Factures fournisseurs",
    group: "navigation",
    href: "/finance/ap-bills",
    keywords: [
      "ap",
      "facture fournisseur",
      "ap bill",
      "fournisseur",
      "achats",
    ],
    requiresModule: "finance",
    permissionKey: "finance.ar.write",
  },
  {
    id: "nav-automation",
    label: "Automatisation",
    group: "navigation",
    href: "/automation",
    keywords: ["automation", "assisté", "profil"],
    requiresModule: "automation",
    permissionKey: "automation.read",
  },
  {
    id: "nav-forge",
    label: "FORGE",
    group: "navigation",
    href: "/forge",
    keywords: ["forge", "extension", "personnalisation", "tenant"],
    requiresModule: "forge",
    permissionKey: "forge.read",
  },
  {
    id: "nav-thunder",
    label: "Thunder Core",
    group: "navigation",
    href: "/thunder",
    keywords: [
      "thunder",
      "monitor",
      "command center",
      "workers",
      "queues",
      "outbox",
    ],
    requiresModule: "repair",
    permissionKey: "system_monitoring.view",
  },
  {
    id: "nav-backup",
    label: "Sauvegardes",
    group: "navigation",
    href: "/backup",
    keywords: [
      "backup",
      "sauvegarde",
      "restore",
      "rétention",
      "recovery",
      "dump",
    ],
    requiresModule: "backup",
    permissionKey: "backup.view",
  },
  {
    id: "nav-suppliers",
    label: "Fournisseurs",
    group: "navigation",
    href: "/suppliers",
    keywords: ["fournisseurs", "suppliers", "vendor", "achats"],
    requiresModule: "suppliers",
    permissionKey: "suppliers.read",
  },
  {
    id: "nav-procurement",
    label: "Achats",
    group: "navigation",
    href: "/procurement",
    keywords: [
      "achats",
      "procurement",
      "bon de commande",
      "bc",
      "réception",
      "fournisseur",
      "approvisionnement",
    ],
    requiresModule: "procurement",
    permissionKey: "procurement.po.read",
  },
  {
    id: "nav-procurement-suggestions",
    label: "Achats — Suggestions",
    group: "navigation",
    href: "/procurement?tab=suggestions",
    keywords: ["suggestion", "seuil", "réapprovisionnement", "min"],
    requiresModule: "procurement",
    permissionKey: "procurement.suggestion.read",
  },
  {
    id: "nav-procurement-receipts",
    label: "Achats — Réceptions",
    group: "navigation",
    href: "/procurement?tab=receipts",
    keywords: ["réception", "bl", "retour fournisseur", "ap"],
    requiresModule: "procurement",
    permissionKey: "procurement.receipt.read",
  },
  {
    id: "nav-tax",
    label: "Fiscalité",
    group: "navigation",
    href: "/tax",
    keywords: ["fiscalité", "tva", "tax", "fodec", "timbre"],
    requiresModule: "tax",
    permissionKey: "tax.read",
  },
  {
    id: "nav-tej-center",
    label: "TEJ Center",
    group: "navigation",
    href: "/tax/tej-center",
    keywords: ["tej", "ras", "retenue", "withholding", "xml"],
    requiresModule: "tax",
    permissionKey: "tax.read",
  },
  {
    id: "nav-tokens",
    label: "Dev — Tokens",
    group: "navigation",
    href: "/dev/tokens",
    keywords: ["design", "theme"],
    shortcut: { keys: ["Ctrl", "Shift", "T"], key: "t", ctrl: true, shift: true },
  },
  {
    id: "nav-field-acl",
    label: "Dev — Field ACL",
    group: "navigation",
    href: "/dev/field-acl",
    keywords: ["wage", "salaire", "acl", "mask"],
  },
  {
    id: "nav-print",
    label: "Dev — Impression",
    group: "navigation",
    href: "/dev/print",
    keywords: ["print", "job", "bl", "document"],
  },
  {
    id: "nav-a11y",
    label: "Dev — Accessibilité",
    group: "navigation",
    href: "/dev/a11y",
    keywords: ["a11y", "skip", "contrast", "clavier"],
  },
  {
    id: "nav-datatable",
    label: "Dev — DataTable lots",
    group: "navigation",
    href: "/dev/datatable",
    keywords: ["lots", "table"],
    shortcut: { keys: ["Ctrl", "Shift", "L"], key: "l", ctrl: true, shift: true },
  },
  {
    id: "nav-forms",
    label: "Dev — Forms",
    group: "navigation",
    href: "/dev/forms",
    keywords: ["confirm", "drawer"],
    shortcut: { keys: ["Ctrl", "Shift", "F"], key: "f", ctrl: true, shift: true },
  },
  {
    id: "search-lot",
    label: "LOT-2026-0042 — Brie 250",
    group: "search",
    href: "/dev/datatable",
    keywords: ["lot", "brie", "stock"],
    requiresModule: "inventory",
  },
  {
    id: "search-so",
    label: "SO-2026-0042 — Commande Sfax",
    group: "search",
    href: "/sales",
    keywords: ["commande", "sales", "order"],
    requiresModule: "sales",
    permissionKey: "sales.read",
  },
  {
    id: "search-shipment",
    label: "SH-2026-0001 — Livraison Atlas",
    group: "search",
    href: "/delivery",
    keywords: ["livraison", "shipment", "delivery"],
    requiresModule: "delivery",
    permissionKey: "delivery.read",
  },
  {
    id: "search-customer",
    label: "Client — Fromagerie Atlas",
    group: "search",
    href: "/customers",
    keywords: ["client", "customer"],
    requiresModule: "customers",
    permissionKey: "customers.read",
  },
  {
    id: "act-theme",
    label: "Basculer thème clair / sombre",
    group: "actions",
    keywords: ["theme", "dark", "light"],
    shortcut: { keys: ["Ctrl", "Shift", "D"], key: "d", ctrl: true, shift: true },
  },
  {
    id: "act-payroll-export",
    label: "Exporter la paie",
    group: "actions",
    keywords: ["payroll", "export", "salaire"],
    permissionKey: "payroll.export",
    requiresModule: "payroll",
    shortcut: { keys: ["Ctrl", "Shift", "P"], key: "p", ctrl: true, shift: true },
  },
];

/** Demo grants — selftests /dev only. Production shell uses registry-trusted (omit grants). */
export const DEMO_PERMISSION_GRANTS = new Set([
  "sales.read",
  "sales.write",
  "sales.confirm",
  "sales.order.wizard",
  "customers.read",
  "products.read",
  "inventory.read",
  "delivery.read",
  "delivery.prepare",
  "delivery.complete",
  "delivery.fail",
  "finance.ar.read",
  "finance.ar.write",
  "suppliers.read",
  "procurement.po.read",
  "procurement.suggestion.read",
  "procurement.receipt.read",
  "tax.read",
  "forge.read",
  "forge.write",
  "forge.approve",
  "automation.read",
  "settings.read",
  "system_monitoring.view",
  "thunder.intel.read",
  "backup.view",
  "backup.create",
  "backup.verify",
  "backup.restore",
  "backup.manage_settings",
]);

/** Demo enabled modules — payroll OFF so related commands hide. */
export const DEMO_ENABLED_MODULES = new Set([
  "home",
  "settings",
  "platform",
  "sales",
  "inventory",
  "delivery",
  "customers",
  "products",
  "production",
  "hr",
  "tax",
  "repair",
  "backup",
  "finance",
  "documents",
  "accounting",
  "automation",
  "suppliers",
  "procurement",
  "forge",
]);

/** Accent/punctuation-insensitive form used by palette search. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function commandHaystack(item: CommandItem): string {
  const hrefWords = (item.href ?? "")
    .replace(/[\/?#=&\-_.]+/g, " ");
  return normalizeSearchText(
    [
      item.label,
      ...(item.keywords ?? []),
      ...(item.shortcut?.keys ?? []),
      item.moduleKey ?? "",
      hrefWords,
    ].join(" "),
  );
}

function hasModule(
  item: CommandItem,
  enabledModules: Set<string>,
): boolean {
  if (item.requiresModule && !enabledModules.has(item.requiresModule)) {
    return false;
  }
  if (
    item.requiresAnyModule?.length &&
    !item.requiresAnyModule.some((m) => enabledModules.has(m))
  ) {
    return false;
  }
  return true;
}

function scoreCommand(
  item: CommandItem,
  qNorm: string,
  qTokens: string[],
): number {
  const label = normalizeSearchText(item.label);
  let score = 0;
  if (label === qNorm) score += 200;
  else if (label.startsWith(qNorm)) score += 120;
  else if (label.includes(qNorm)) score += 80;
  else if (qTokens.every((tok) => label.includes(tok))) score += 50;
  for (const raw of item.keywords ?? []) {
    const k = normalizeSearchText(raw);
    if (!k) continue;
    if (k === qNorm) score += 60;
    else if (k.startsWith(qNorm)) score += 35;
    else if (k.includes(qNorm)) score += 20;
  }
  const href = normalizeSearchText(item.href ?? "");
  if (href.includes(qNorm)) score += 25;
  else if (qTokens.every((tok) => href.includes(tok))) score += 12;
  return score;
}

/**
 * Filter catalog by modules + optional grants.
 * - `grants` set → strict permissionKey check (demos / selftests).
 * - `grants` omitted/null → registry-trusted: permissionKey allowed only when
 *   `requiresModule` is in enabledModules (activation already ACL-filtered).
 *   permissionKey without requiresModule stays hidden until an explicit grant set.
 * Query matching is accent/punctuation-insensitive and token-based (all tokens).
 */
export function filterCommands(
  items: CommandItem[],
  opts: {
    query: string;
    grants?: Set<string> | null;
    enabledModules: Set<string>;
  },
): CommandItem[] {
  const qNorm = normalizeSearchText(opts.query);
  const qTokens = qNorm ? qNorm.split(" ").filter(Boolean) : [];
  const grants = opts.grants;

  const matched = items.filter((item) => {
    if (item.permissionKey) {
      if (grants != null) {
        if (!grants.has(item.permissionKey)) return false;
      } else if (
        !item.requiresModule ||
        !opts.enabledModules.has(item.requiresModule)
      ) {
        return false;
      }
    }
    if (!hasModule(item, opts.enabledModules)) return false;
    if (!qNorm) return true;
    const hay = commandHaystack(item);
    return qTokens.every((tok) => hay.includes(tok));
  });

  if (!qNorm) return matched;

  return matched
    .map((item, index) => ({
      item,
      index,
      score: scoreCommand(item, qNorm, qTokens),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.item);
}

export function groupCommands(
  items: CommandItem[],
  locale: ShellLocale = "fr",
): { group: CommandGroupId; label: string; items: CommandItem[] }[] {
  const labels = COMMAND_GROUP_LABELS_I18N[locale];
  const order: CommandGroupId[] = [
    "navigation",
    "search",
    "actions",
    "settings",
    "help",
  ];
  return order
    .map((group) => ({
      group,
      label: labels[group],
      items: items.filter((i) => i.group === group),
    }))
    .filter((g) => g.items.length > 0);
}

export function matchShortcut(
  e: KeyboardEvent,
  shortcut: CommandShortcut,
): boolean {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const want = shortcut.key.length === 1 ? shortcut.key.toLowerCase() : shortcut.key;
  if (key !== want) return false;
  const mod = e.metaKey || e.ctrlKey;
  if (Boolean(shortcut.ctrl) !== mod) return false;
  if (Boolean(shortcut.shift) !== e.shiftKey) return false;
  if (Boolean(shortcut.alt) !== e.altKey) return false;
  return true;
}
