import assert from "node:assert/strict";
import { buildPaletteCatalog } from "./palette-catalog";
import { buildHelpCommands } from "./palette-help-commands";
import { filterCommands, normalizeSearchText } from "./command-catalog";
import { resolveModuleView, rootModuleKey, type MeRegistry } from "./registry";

const registry: MeRegistry = {
  companyId: "co-test",
  flags: [],
  modules: [
    {
      key: "home",
      name: "Accueil",
      features: [
        { id: "dashboard", label: "Tableau de bord", href: "/" },
        { id: "tasks", label: "Tâches", href: "/#tasks" },
      ],
    },
    {
      key: "sales",
      name: "Ventes",
      features: [
        { id: "orders", label: "Commandes", href: "/sales" },
        { id: "quotes", label: "Devis", href: "/sales/quotes" },
      ],
    },
    {
      key: "accounting",
      name: "Comptabilité",
      features: [
        { id: "gl", label: "Grand livre", href: "/accounting" },
        { id: "trial", label: "Balance", href: "/accounting?tab=trial" },
      ],
    },
    {
      key: "labels",
      name: "Étiquettes",
      features: [{ id: "labels", label: "Étiquettes", href: "/labels" }],
    },
    {
      key: "production",
      name: "Production",
      features: [
        { id: "production", label: "Ordres de fabrication", href: "/production" },
      ],
    },
    {
      key: "bom",
      name: "Nomenclatures",
      parentKey: "production",
      features: [{ id: "bom", label: "Nomenclatures", href: "/bom" }],
    },
    {
      key: "cash",
      name: "Caisse",
      features: [
        { id: "collect", label: "Encaissements", href: "/cash" },
        { id: "disburse", label: "Décaissements", href: "/cash/decaissements" },
      ],
    },
    {
      key: "shield",
      name: "SHIELD",
      features: [
        { id: "shield-home", label: "SHIELD", href: "/shield" },
        { id: "shield-vault", label: "Coffre chiffré", href: "/shield/vault" },
      ],
    },
  ],
};

const enabled = new Set([
  ...registry.modules.map((m) => m.key),
  "delivery",
  "analytics",
  "hr",
  "settings",
  "haccp",
]);
const help = buildHelpCommands("fr");
const catalog = buildPaletteCatalog({ locale: "fr", registry, extra: help });

function ids(query: string): string[] {
  return filterCommands(catalog, { query, enabledModules: enabled }).map(
    (item) => item.id,
  );
}

// Registry features + modules are indexed.
assert.ok(ids("grand livre").includes("reg-accounting-gl"));
assert.ok(ids("coffre chiffre").includes("reg-shield-shield-vault"));
// Static + registry duplicates merge into one entry (no double result).
assert.ok(ids("devis").includes("nav-sales-quotes"));
assert.equal(
  catalog.filter(
    (i) => i.href === "/sales/quotes" && normalizeSearchText(i.label) === "devis",
  ).length,
  1,
);
// Module hub entries appear when no page already carries that exact label.
const caisseHub = catalog.find((i) => i.id === "module-cash");
assert.ok(caisseHub?.selectsModule && caisseHub.moduleKey === "cash");
const salesHub = catalog.find((i) => i.id === "module-sales");
assert.ok(salesHub?.selectsModule && salesHub.moduleKey === "sales");
// Curated routes/tabs/settings/SHIELD sections are indexed.
assert.ok(catalog.some((i) => i.href === "/settings#expertise"));
assert.ok(catalog.some((i) => i.href === "/hr?tab=campagne"));
assert.ok(catalog.some((i) => i.href === "/analytics?tab=customer-products"));
assert.ok(catalog.some((i) => i.href === "/shield/recovery"));
// Accent/punctuation/token-insensitive search.
assert.ok(ids("etiquettes").includes("reg-labels-labels"));
assert.ok(ids("comptabilite").includes("reg-accounting-gl"));
assert.ok(ids("feuille controleur").includes("route-delivery-control"));
assert.ok(ids("factures fournisseurs").includes("reg-accounting-trial") === false);
// Help catalog is fully indexed with anchors.
assert.ok(help.length > 0);
assert.ok(help.every((i) => i.group === "help" && i.href?.startsWith("/help#")));
assert.ok(filterCommands(catalog, { query: "haccp", enabledModules: enabled }).length >= 1);
// Module gating hides disabled modules (registry + curated + module hub).
const homeOnly = new Set(["home"]);
const homeIds = filterCommands(catalog, {
  query: "devis",
  enabledModules: homeOnly,
}).map((i) => i.id);
assert.ok(!homeIds.includes("reg-sales-quotes"));
assert.ok(!homeIds.includes("nav-sales"));
assert.ok(
  !filterCommands(catalog, {
    query: "campagne paie",
    enabledModules: homeOnly,
  }).some((i) => i.id === "route-hr-campagne"),
);
// Grouped sub-modules stay searchable via features, without a duplicate hub
// and with parent keywords attached.
assert.ok(ids("nomenclatures").includes("reg-bom-bom"));
assert.ok(ids("production").includes("reg-bom-bom"));
assert.ok(!catalog.some((i) => i.id === "module-bom"));
assert.equal(rootModuleKey(registry, "bom"), "production");
const productionView = resolveModuleView(registry, "bom");
assert.equal(productionView.moduleKey, "production");
assert.deepEqual(
  productionView.features.map((f) => f.id),
  ["production", "bom"],
);
// Normalization keeps digits and strips accents.
assert.equal(normalizeSearchText("Étiquettes — Été 2026"), "etiquettes ete 2026");

console.log(`palette-catalog.selftest OK catalog=${catalog.length} help=${help.length}`);
