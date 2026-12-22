# Rapport Lot 5 — Iconographie — 2026-12-22

**Statut :** terminé (2026-12-22) — sous réserves : 768 px (dette shell préexistante, Lot 9), asides internes aux éditeurs (faux positif du contrôle aside/main), 3 messages 403 API ponctuels (autorisation de compte), portails/PWA hors périmètre (Lot 11), validation en mode dev uniquement (voir § Écarts restants)
**Périmètre :** AUTHORITY legacy (`apps/web`, référentiel)
**Dépend de :** [RAPPORT-LOT-4-2026-12-21.md](RAPPORT-LOT-4-2026-12-21.md), [ICONOGRAPHY-SYSTEM.md](ICONOGRAPHY-SYSTEM.md), [DESIGN-TOKENS.md](DESIGN-TOKENS.md), [UI-DECISIONS.md](UI-DECISIONS.md)
**Utilisé par :** [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## Fait

- **Inventaire complet** des icônes Lucide de `apps/web/src` (scan statique des imports `lucide-react`, 2026-12-22) : **141 icônes distinctes**, **411 usages JSX**, **78 fichiers** ; complété par la table dynamique `components/shell/module-icons.ts` (30 imports, 29 noms distincts ; `ICONS`, `FEATURE_ICON_BY_ID`, `FEATURE_ICONS`) et `icon-personality.ts` (couleurs, mouvements). Table intégrale dans [ICONOGRAPHY-SYSTEM.md](ICONOGRAPHY-SYSTEM.md) § 5.
- **Trait unifié** : `svg.lucide { stroke-width: var(--a-icon-stroke); flex-shrink: 0 }` et `svg.lucide.a-icon-bold { stroke-width: var(--a-icon-stroke-strong) }`, posés en CSS **hors `@layer`** dans `globals.css` pour primer sur l'attribut de présentation `stroke-width` de `lucide-react` ; tokens `--a-icon-stroke: 1.75` et `--a-icon-stroke-strong: 2.5` (UI-D-020). Toutes les props `strokeWidth={…}` JSX retirées (`a-screen-header`, `repair-mission-rail`, `feed-icons`, `order-cycle-wizard`, `company-brand-plate`).
- **Échelle bornée 12 / 14 / 16 / 18 / 20 / 24 px et garde anti-compression** (UI-D-021) : 25 groupes de tailles hors échelle corrigés (10, 12, 15, 28, 32, 40 px) ; icônes écrasées dans des conteneurs flex réparées par `flex-shrink: 0` (`shield-overview.tsx`, `doc-editor.tsx`) ; poignée de rotation de `label-editor` 15 → 20 px avec icône `RotateCw` 12 px ; `feed-icons.tsx` (`FeedGlyph`) simplifié (taille par défaut 16 px, plus de prop `strokeWidth`).
- **Glyphes typographiques remplacés par des icônes Lucide** (UI-D-022) : `✓` → `Check` (`delivery/control` en-tête + `sr-only` « Contrôlé », `backup-company-files-browser`, `smart-actions-prefs-panel` en coche forte `.a-icon-bold`, `thunder-widgets` par étape), `+` → `Plus` (présence de fichier), `⚠` → `AlertTriangle` (étape en échec thunder), `→` inter-étapes → `ChevronRight`, `↑/↓` de tri → `ArrowUp`/`ArrowDown` (`cash-disbursements-tab`), et flèches `←`/`→` de CTA → `ArrowLeft`/`ArrowRight` dans 12 écrans (`customers`, `fleet/daily`, `fleet/[id]`, `forge` ×3, `help` ×3, `labels`, `maintenance/[id]`, `products/[id]`, `sales/wa-inbox`, `suppliers/[id]` ×2, `tax`, `dev/tokens`). Exceptions documentées : flèches de prose/plages de dates/rappel clavier, et flèches des portails (`app/portal/**`, ~25) réservées au Lot 11.
- **Accessibilité** : bouton avoir de `finance/invoices` doté de `title` + `aria-label` « Créer un avoir » ; infobulle d'étape de `sales` enrichie (« — terminé » / « — en attente ») ; en-tête `Contrôlé` en `sr-only` ; 0 contrôle sans nom accessible mesuré au runtime.
- **Miroir RTL prospectif** (UI-D-023) : sélecteur `[dir="rtl"] svg.lucide.lucide-{arrow-left, arrow-right, chevron-left, chevron-right, undo-2, redo-2} { transform: scaleX(-1) }` (UI-D-007 : aucune langue RTL active) ; règle vérifiée par sonde.
- **Galerie `/dev/tokens`** : section « Iconographie — Lucide » (échelle 6 pas, trait standard 1,75 px, coche forte 2,5 px, directionnelle miroir RTL) ; lien retour « Accueil » avec `ArrowLeft`.
- **Documentation** : ICONOGRAPHY-SYSTEM réécrit (statut **implémenté**, règles, implémentation, exceptions limitatives, inventaire complet, table des corrections) ; DESIGN-TOKENS § 3.2 quater (2 tokens) ; UI-D-020 à UI-D-023 ; roadmap, statut, README.

## Fichiers

- Créés : `docs/design/captures/referentiel/lot-5/` (96 PNG matrice + `probes.json` = 97 fichiers), `docs/design/referentiel/RAPPORT-LOT-5-2026-12-22.md`.
- Modifiés (code, 28 fichiers) : `apps/web/src/app/globals.css` ; `components/shell/company-brand-plate.tsx`, `components/shell/feed-icons.tsx`, `components/shell/home-widgets-deferred.tsx`, `components/a/a-screen-header.tsx`, `components/a/a-activity-center.tsx`, `components/repair/repair-mission-rail.tsx`, `components/editor/doc-editor.tsx`, `components/sales/order-cycle-wizard.tsx`, `components/backup/backup-company-files-browser.tsx`, `components/settings/smart-actions-prefs-panel.tsx`, `components/thunder/thunder-widgets.tsx` ; `app/(shell)/labels/label-editor.tsx`, `app/(shell)/labels/page.tsx`, `app/(shell)/finance/invoices/page.tsx`, `app/(shell)/delivery/control/page.tsx`, `app/(shell)/sales/page.tsx`, `app/(shell)/sales/wa-inbox/page.tsx`, `app/(shell)/customers/page.tsx`, `app/(shell)/cash/cash-disbursements-tab.tsx`, `app/(shell)/fleet/daily/page.tsx`, `app/(shell)/fleet/[id]/page.tsx`, `app/(shell)/forge/page.tsx`, `app/(shell)/help/page.tsx`, `app/(shell)/maintenance/[id]/page.tsx`, `app/(shell)/products/[id]/page.tsx`, `app/(shell)/suppliers/[id]/page.tsx`, `app/(shell)/tax/page.tsx`, `app/dev/tokens/page.tsx`.
- Supprimés : aucun.
- Modifiés (docs) : `docs/design/referentiel/ICONOGRAPHY-SYSTEM.md` (réécrit, statut **implémenté**), `DESIGN-TOKENS.md` (§ 3.2 quater), `UI-DECISIONS.md` (UI-D-020 à UI-D-023), `UI-TRANSFORMATION-ROADMAP.md`, `UI-IMPLEMENTATION-STATUS.md`, `README.md`.
- Hors périmètre laissés non stagés (état préexistant) : `apps/electron/src/main.js`, `apps/portal-pwa/public/icons/*.png`, `apps/web/src/components/brand/brand-login-frame.tsx`.

## Décisions

- **UI-D-020** (owner-delegated, Lot 5) : trait unifié Lucide 1,75 px (`--a-icon-stroke`) + coche forte 2,5 px (`--a-icon-stroke-strong`, `.a-icon-bold`, 12 px), CSS hors `@layer`, aucune prop `strokeWidth` en JSX.
- **UI-D-021** (owner-delegated, Lot 5) : échelle bornée 12/14/16/18/20/24 px + garde `svg.lucide { flex-shrink: 0 }` ; tailles hors échelle corrigées ; galerie `/dev/tokens`.
- **UI-D-022** (owner-delegated, Lot 5) : glyphes `✓ ⚠ + → ← ↑/↓` → icônes Lucide dans le shell ; exceptions limitatives (prose, plages de dates, rappel clavier, symboles mathématiques) ; flèches des portails réservées au Lot 11.
- **UI-D-023** (owner-delegated, Lot 5) : nom accessible sur tout contrôle icône-seul (avoir, en-tête Contrôlé, infobulle d'étape) ; miroir RTL prospectif limité aux 6 icônes directionnelles horizontales.

## Preuves (gates G1–G7)

| Gate | Vérification | Résultat |
|---|---|---|
| G1 | `cd apps/web && npx tsc --noEmit -p tsconfig.json` ; `npx eslint` sur les fichiers TS/TSX modifiés ; `node scripts/design-lint-hex.mjs` | `tsc` 0 erreur (exit 0) ; ESLint 0 erreur (exit 0) ; `design-lint-hex: OK — no raw hex / forbidden chrome tokens in a+shell` |
| G2 | Docs applicables lus ; décisions ; statut ; roadmap ; README | à jour au 2026-12-22 : ICONOGRAPHY-SYSTEM **implémenté** (inventaire 141 icônes, tables modules/features, exceptions, corrections), DESIGN-TOKENS § 3.2 quater, UI-D-020 à UI-D-023, roadmap/statut/README |
| G3 | 96 captures matrice `docs/design/captures/referentiel/lot-5/lot-5-<écran>-<clair\|sombre>-<fr\|it>-<largeur>.png` : 6 écrans (`accueil` `/`, `factures` `/finance/invoices`, `etiquettes` `/labels?tab=editor`, `editeur` `/editor`, `thunder` `/thunder`, `aide` `/help`) × clair+sombre × FR+IT × 1440×900, 1280×720, 768×1024, 390×844 | 96 PNG réels + `probes.json` ; `themeOk` 96/96, `langOk` 96/96 ; 0 erreur console / page / hydratation ; `horizontalScroll` 0/96 ; `oddSizes` 0/96 ; `nameless` 0/96 ; `emoji` 0/96 ; `unhidden` 0/96 ; tailles mesurées strictement dans {12, 14, 16, 18, 20, 24} px ; **trait mesuré : 8 202 icônes, toutes `1.75px`** ; `nonLucide` : 2 classes décoratives (`h-12 w-12`, `h-14 w-14`) sans icône |
| G4 | Balayage icônes 43 routes (`1440`, clair, FR) — `probes.json` → `routesSweep` | 43/43 naviguées : 2 583 icônes, traits `{1.75px, 2.5px}` uniquement (2,5 px = coche forte de `/dev/tokens`), `oddSizes` 0, `badStrokes` 0, `nameless` 0, `emoji` 0, `unhidden` 0, débordement horizontal 0 ; 3 routes (`/quality`, `/traceability`, `/costing`) émettent 1 message console `403 (Forbidden)` (voir Écarts restants — hors icônes) |
| G4 | Sonde tokens (`probes.json` → `tokens`) | `--a-icon-stroke` = `1.75`, `--a-icon-stroke-strong` = `2.5` ; `svg.lucide` avec attribut `stroke-width="1.5"` → calculé `1.75px` (la règle CSS prime) ; `.a-icon-bold` → `2.5px` |
| G5 | A11y / RTL — sonde `probes.json` → `rtl` (contexte injecté `dir="rtl"`) | LTR : transform `none` sur les 8 icônes testées ; RTL : `matrix(-1, 0, 0, 1, 0, 0)` sur `arrow-right`, `arrow-left`, `chevron-right`, `chevron-left`, `undo-2`, `redo-2` ; `none` sur `check` et `house` — miroir limité aux directionnelles |
| G5 | Panneau Smart Actions (`/settings`, bouton « Poste ») — `probes.json` → `settingsPoste` | Panneau visible, compteur épinglés `0/5` (aucune coche forte rendue dans ce panneau) ; vérification par injection : `Check` + `.a-icon-bold` → 12 px / trait `2.5px` ; `Check` standard → 12 px / `1.75px` |
| G5 | Contrastes | **Aucune nouvelle paire texte/fond** : les icônes héritent de `currentColor` / tokens sémantiques déjà mesurés AA aux Lots 1–2 ; aucun token de couleur ajouté |
| G6 | Non-régression 28/28 : 7 routes (`/`, `/settings`, `/delivery/crates`, `/sales`, `/analytics`, `/documents`, `/dev/tokens`) × 4 contextes (clair FR 1440, sombre FR 1440, clair IT 1440, sombre IT 390) | 28/28 : 0 erreur console/page/hydratation, 0 débordement horizontal, 0 chevauchement, 0 KPI coupé, `themeOk`/`langOk` 28/28 ; aucun changement backend, registre, route ni rôle |
| G6 | Contrôle 390 px (17 routes, complément) | 0 débordement horizontal, 0 taille hors échelle |
| G7 | Rapport daté + statut mis à jour + autorisation | ce document ; statut à jour ; autorisation « go pour le reste des lots » (2026-12-22) ; CI GitHub non vérifiable (facturation) — aucune CI déclarée verte |

## Écarts restants

- **36 captures `capBad` sur 96, toutes hors icônes** :
  - **28 captures `/editor` et `/labels?tab=editor`** : le contrôle générique « aside/main » signale un chevauchement, mais les `<aside>` en cause (`.a-editor-pane`, panneaux de réglage) sont des **enfants de `<main>`** — colonnes du contenu, strictement à l'intérieur du rectangle de `main` (1440 px : `main` 324→1116, volets 348→596 et 732→1092). Aucun chevauchement de chrome (`header/main` = 0 partout). Faux positif du contrôle, à affiner au Lot 9/11.
  - **8 captures 768 px** : `/` (4 captures, `kpiCut = 4` : montants KPI coupés dans une colonne `main` réduite à 157 px par le rail + le dock ouverts simultanément) et `/thunder` (4 captures, 1 horodatage ISO `.a-tabular` coupé pour la même raison) — **dette shell 768–1279 px préexistante** (Lots 3 et 4), à traiter au Lot 9. Aucun layout modifié au Lot 5.
- **3 messages 403 API** au balayage (`/quality`, `/traceability`, `/costing`) : 1 message console `Failed to load resource: 403 (Forbidden)` chacun, 0 anomalie d'icône sur ces routes. Re-vérifié en isolation : `/costing` → `GET /api/v1/costing/rolls` 403 (autorisation du compte de test) ; `/quality` et `/traceability` non reproduits en isolation (transitoire). Préexistant, hors périmètre icônes, à traiter avec les modules (Lot 10).
- **SVG bruts non-Lucide conservés** (hors icône : jauges, graphiques, marques, parcours) : `analytics/charts.tsx`, `sales/cycle/page.tsx`, `fleet/fuel-gauge.tsx`, `repair/repair-health-gauge.tsx`, `repair/repair-stepper.tsx`, `portal/portal-package-journey.tsx`, `brand/entry-experience.tsx`, `shell/module-feature-list.tsx`, `shell/smart-action-dock.tsx`, `thunder/widget-shell.tsx` — traités aux Lots 7/11.
- **Flèches des portails web** (`app/portal/**`, ~25 glyphes `←`/`→`) : conservées, réservées au Lot 11.
- **Flèches typographiques de prose** (séquences, plages de dates, rappel clavier `↑ / ↓`) : conservées volontairement.
- **Validation en mode dev uniquement** (Turbopack, headless Playwright) ; build de production non rejoué au Lot 5.
- Réserves héritées non aggravées : déclencheur X masqué <640 px (Lot 9), app X legacy (Lot 11), portails/PWA (Lot 11), formats `fr-TN` codés en dur (Lot 10), course d'hydratation i18n IT (0 occurrence sur ce lot).
- CI GitHub non vérifiable (facturation compte) — aucune CI déclarée verte.

## Statut mis à jour dans UI-IMPLEMENTATION-STATUS.md

oui.

## Go Lot 6 attendu

couvert par le « go pour le reste des lots » du 2026-12-22 — Lot 6 (bibliothèque de composants, galerie `/dev/*`) traité séquentiellement après clôture du Lot 5.
