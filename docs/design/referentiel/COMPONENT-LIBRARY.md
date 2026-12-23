# Component Library

**Statut :** implémenté (Lot 6, 2026-12-22) — kit canonique `a/*`, contrats et états couverts, galerie complète (15 routes `/dev/*`, page graphiques `/dev/charts` au Lot 7) ; pages métier repris par vague transverse au Lot 10 ; portails/PWA/employé alignés au **Lot 11** (coques Graphite, `PwaInstall` sans sonde `/manifest-erp.json`, 18 champs labels liés `htmlFor`/`id` aux points d'appel)
**Date :** 2026-12-23 (mise à jour Lot 11 ; Lot 7 et création 2026-12-21)
**Périmètre :** composants partagés de `apps/web`, de l'app X et de la PWA (+ équivalents portails/PWA alignés au Lot 11)
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md), [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md), [UI-DECISIONS.md](UI-DECISIONS.md)
**Utilisé par :** [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md), [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md)

## 1. Inventaire réel (vérifié par présence fichier au 2026-12-22)

| Kit | Emplacement | Contenu |
|---|---|---|
| **AUTHORITY UI (`a/*`) — API publique** | `apps/web/src/components/a/` — 43 fichiers `.tsx`, 41 exports dans `index.ts` | kit canonique : `AButton`, `AInput`, `ABadge`, `ADecimalField`, `ASwitch`, `ACombobox`, `AEmptyState`, `AErrorState`, `AForbiddenState`, `ASkeleton`, `ADataTableLots`, `ASoftTable*`, `ADrawer`, `ADialog`, `AConfirmDialog`, `ACommandPalette`, `AContextPanel`, `AForm`, `ATabs`, `APagination`, `AFilterBar`, `ADetailGrid`, `AKpiCard`, `AScreenHeader`, `APageBody`, `APageSection`, `ASkipLink`, `APrintButton`, `AJobProgress`, `AOverflowMenu`, `AActivityCenter`, `AWidgetHost`, `ALazySlot`, `ASensitiveValue`, `ADemoWatermark`, `AWorkflowLayout`, `a-window-engine`, `a-dev-page`, widgets |
| **Primitives `ui/*` — internes** | `apps/web/src/components/ui/` — 3 fichiers | `badge.tsx` (cva tons), `button.tsx` (cva variantes/tailles + état occupé `loading` + `asChild` Slot), `input.tsx` (`.a-input`). Consommées **uniquement** par `a/*` |
| **Shell** | `apps/web/src/components/shell/` — 30 fichiers | header, sidebar, breadcrumbs, dock d'actions, palette de commandes, overlays X/ops, mode thème, bell, user-menu, widgets d'accueil… |
| **Par domaine** | `components/{analytics,backup,brand,delivery,editor,employee-portal,fleet,hr,portal,print,procurement,pwa,repair,sales,salubrita,settings,shield,thunder}` | composants métier (~90 fichiers) |
| **Galerie vivante** | `apps/web/src/app/dev/` — **15 routes** (`layout.tsx` commun) | hub `/dev` + 14 pages : `tokens`, `primitives`, `charts`, `forms`, `datatable`, `palette`, `notifications`, `print`, `registry`, `a11y`, `dashboard`, `layout-gate`, `field-acl`, `states` |

### 1.1 Convergence `a/*` vs `ui/*` (UI-D-024)

`a/*` est l'**API publique unique** ; `ui/*` reste le socle d'implémentation interne (cva, Slot, `.a-input`). Aucun fichier hors `components/a/` et `components/ui/` n'importe plus `@/components/ui/*` (vérifié : 0 occurrence). L'unique écart — `buttonVariants` importé directement par `app/(shell)/fleet/page.tsx` — a été migré vers `<AButton asChild variant="secondary" size="sm">` autour de `<Link>` (les deux CTA « Relevés du matin » et « Cartes carburant » restent des ancres, avec icône Lucide).

## 2. Contrats par famille (état implémenté)

| Famille | États requis | État réel du code (2026-12-22) | Preuve galerie |
|---|---|---|---|
| Bouton | défaut, survol, actif, focus, désactivé, occupé (pas de saut de largeur) | `AButton` → `Button` cva : variantes `primary` / `secondary` / `outline` / `ghost` / `danger`, tailles `sm` (32 px) / `md` (36 px) / `lg` (40 px), anneau focus `--a-focus-ring`, `disabled:opacity-50`. **Occupé (UI-D-025)** : prop `loading` — libellé conservé en `invisible` (largeur stable, `aria-busy="true"`), spinner `Loader2` centré `animate-spin motion-reduce:animate-none`, bouton désactivé ; ignoré avec `asChild`. | `/dev/primitives` (section AButton, sonde largeur avant/pendant/après) |
| Champ / saisie | vide, rempli, focus, erreur, désactivé | `AInput` (`.a-input`) + `AField` (label visible au-dessus, hint). **Erreur (UI-D-026)** : `aria-invalid="true"` porte l'anneau danger (`.a-input[aria-invalid="true"]` / `:focus`, `color-mix` de `--a-danger`, CSS de `globals.css`) ; le message d'erreur est lié par `aria-describedby` et porte `role="alert"` (`a-dynamic-form.tsx`, `/dev/primitives`) ; `min-w-0` sur les conteneurs (`AField`/champs dynamiques, `ADecimalField`). `ADecimalField` : mono tabulaire, unité en suffixe, plus de classes d'erreur ad hoc. | `/dev/primitives` (section AInput / ADecimalField), `/dev/forms` |
| Tableau | chargement, vide, erreur, données ; tri stable ; pagination | `ASoftTable*` (enveloppe `a-underlay overflow-x-auto rounded-*` — défilement **dans** le conteneur) ; `ADataTableLots` : pagination par curseur (`limit 50`), filtres, colonnes, sélection de page, vues sauvegardées locales, état vide `AEmptyState`, statuts en `ABadge` **texte + icône** (`CheckCircle2` / `AlertTriangle` / `Minus` — UI-D-027). | `/dev/datatable`, `/dev/primitives` (ASoftTable) |
| Badge / statut | info, succès, avertissement, danger, neutre | `ABadge` tons `neutral` / `accent` / `success` / `warning` / `danger` / `info` / `spectre` ; **slot `icon` (UI-D-027)** : icône décorative masquée (`aria-hidden`, `shrink-0`), le libellé texte reste toujours présent — jamais la couleur seule. | `/dev/primitives` (section ABadge), `/dev/datatable` |
| Onglets | actif clairement identifiable | `ATabs` (`role="tablist"`, `aria-selected`, navigation clavier) ; libellés FR/IT courts. | `/dev/primitives` (section ATabs) |
| Carte KPI | normal, héro, indisponible (+ masqué ACL) | `AKpiCard` (**UI-D-028**) : variante `default` (`.a-card`, montant `--a-text-2xl` 24 px) et `hero` (`.a-glass-tile`, montant `--a-title-size` 26 px), `masked` (ACL : `••••` + `aria-label` « … masqué »), `unavailable` (`—`, delta masqué, `aria-label` « … indisponible ») ; montant `a-mono a-tabular whitespace-nowrap`, carte `min-w-0` et **taille fluide par conteneur** (`.a-kpi-card` `container-type: inline-size`, `.a-kpi-value` `min(token, max(plancher, 13.5cqi))`) : réduit au lieu d'être coupé dans les grilles 4 colonnes étroites (`/analytics` 1440 → 18,2 px, 1280 → 13,1 px, `scrollWidth = clientWidth`), jamais de retour à la ligne. | `/dev/primitives` (section AKpiCard), `/analytics` (contrôle 1440/1280) |
| Interrupteur & bannières | états et tons | `ASwitch` (`role="switch"`, `aria-checked`, tailles `sm`/`md`, focus anneau, désactivé) ; `AStatusBanner` tons `info` / `warning` / `danger` / `spectre` (`role="status"`, icône décorative) + `AOfflineBanner`, `ADegradedBanner`, `AMaintenanceBanner`. | `/dev/primitives`, `/dev/states` |
| État vide / erreur / interdit | message + action | `AEmptyState` (CTA masqué si permission refusée), `AErrorState`, `AForbiddenState` (403), `ASkeleton`, `ADemoWatermark` — jamais de données inventées. | `/dev/states`, `/dev/field-acl` |
| Fenêtre / tiroir | voir [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md) | Moteur unique Lot 4 (`a-window-engine.tsx`) : pile, voile flouté, verre, focus, Échap prioritaire, verrou. | `/dev/primitives` (section Moteur de fenêtres), `/dev/a11y` |
| Graphique | voir [ADVANCED-CHARTS-SYSTEM.md](ADVANCED-CHARTS-SYSTEM.md) | **Lot 7 (UI-D-029 à UI-D-031)** : `components/analytics/charts.tsx` — `TrendChart`, `MultiTrendChart`, `BarList`, `ColumnChart`, `DonutChart`, `GaugeChart`, `CircularKpi`, `RadarChart`, `ComparativeBars`, `Sparkline`, `HeatmapChart` + `ChartStateNotice` (états `loading`/`empty`/`error`/`unavailable`), palette par rôle `SERIES_COLORS`/`seriesColor` (lime → cyan → graphite), tableaux `sr-only`, info-bulles clavier bornées ; jauges applicatives `ResourceGauge`, `MiniGauge`, `FuelGaugeInput` alignées (`null` → `—`, `tabular-nums`, `motion-reduce:transition-none`). | `/dev/charts` (13 sections, tous types + 4 états), `/analytics` |

Règles transverses : aucun composant ne porte de logique métier ; aucune couleur brute dans le chrome (`design-lint-hex` vert) ; tout composant interactif a un état focus visible ; libellés via i18n ; icônes via Lucide (trait 1,75 px, échelle 12/14/16/18/20/24 — Lot 5).

## 3. Galerie `/dev/*` — carte des preuves

| Route | Kicker | Contenu démontré |
|---|---|---|
| `/dev` | Galerie · Lots 6–7 | **Hub** : 14 cartes de référence (une famille par page) + accès « Ouvrir » ; lien « Galerie » ajouté à l'en-tête de chaque page `/dev/*` (`ADevGateActions`) |
| `/dev/tokens` | Fondations | Tokens Graphite clair/sombre, Premium Glass, Geist, Iconographie Lucide (Lot 5) |
| `/dev/primitives` | UI-02 · Stage 2 | `AButton` (variantes, tailles, désactivé, occupé `loading`), `AInput`/`AField` (vide, rempli, désactivé, erreur liée), `ADecimalField`, `ABadge` (tons + icônes), `AKpiCard` (défaut, héro, masqué, indisponible), `ASwitch`, `AStatusBanner` (4 tons), `ATabs`, `ADialog`, `APagination`, `ASoftTable`, moteur de fenêtres (chargement, pile, confirmation, panneau latéral) |
| `/dev/charts` | Lot 7 · Graphiques | `AKpiCard` (défaut + héro), `TrendChart` (objectif pointillé, zones pointe/creux, détail), `MultiTrendChart` (3 séries), `BarList`, `Sparkline` (dont vide `—`), `ColumnChart` (dents de scie + tons), `DonutChart`, `GaugeChart` (dont `null`), `CircularKpi` (dont `display` long), `RadarChart`, `ComparativeBars`, `HeatmapChart`, section États (`loading`, `empty`, `error`, `unavailable`) |
| `/dev/forms` | UI-07 | Formulaires & confirmations, wording stock/argent, `Idempotency-Key`, drawer fiche |
| `/dev/datatable` | UI-06 | `ADataTableLots` — 1 000 lots mock, curseur, filtres, colonnes, bulk, vues locales |
| `/dev/states` | UI-05 | Bannières, skeleton, vide, erreur, 403, filigrane DEMO |
| `/dev/palette` | UI-08 | Palette de commandes + recherche (Ctrl+K, clavier, commandes masquées) |
| `/dev/notifications` | UI-09 | Centre d'activité + flux SSE, bannière « Flux temps réel coupé » |
| `/dev/print` | UI-12 | `APrintButton` → job file print, aperçu, suivi du job |
| `/dev/registry` | UI-04 | `/api/v1/me/registry` — flags et modules de navigation |
| `/dev/a11y` | UI-13 | Skip link, piège de focus, contraste AA, clavier |
| `/dev/dashboard` | UI-10 | `AWidgetHost` + isolation (`AWidgetBoundary`) : le widget en erreur (« boom ») n'abat pas la page |
| `/dev/layout-gate` | L0 · Layout D225 | List / Detail / Form / Workflow — pas de second design system |
| `/dev/field-acl` | UI-11 | Field ACL : l'UI masque, le serveur refuse ; densité, champs protégés |

Chaque page partage le même châssis `ADevPage` / `ADevGateActions` (`ThemeToggle`, « Galerie », « Shell »).

## 4. Processus de changement

1. Toute évolution d'un composant partagé passe par la galerie `/dev/*` (preuve visuelle clair/sombre, FR/IT) — la page concernée est mise à jour dans le même lot.
2. Un composant ajouté est déclaré ici (table § 2) et exporté par `components/a/index.ts` s'il rejoint le kit canonique.
3. Les composants métier qui embarquent un motif réutilisable sont remontés vers `a/*` seulement quand un deuxième consommateur existe.
4. Aucun import direct de `@/components/ui/*` hors `a/*` (UI-D-024).

## 5. Limites et réserves connues

- **Pages métier** : elles consomment déjà `a/*` en grande partie, mais leur reprise graphique par vagues reste au **Lot 10** ; le Lot 6 livre le kit, ses contrats et sa galerie.
- **Course d'hydratation i18n (IT)** : `AButton` localise ses libellés via `useUiT()` (`lib/i18n/route-labels.ts`, store client `skipHydration`) — réserve préexistante (Lot 2), non traitée ici, à traiter avec l'i18n (Lot 9/10).
- **Graphiques** : implémentés au **Lot 7** (galerie `/dev/charts`) ; barres empilées, barre hachurée d'objectif et tableau croisé restent **spécifiés non implémentés** (aucun consommateur — ADVANCED-CHARTS-SYSTEM § 5) ; le branchement des écrans métier sur `state` relève du Lot 10.
- **Portails web / PWA / employé** : alignés au **Lot 11** (UI-D-045/046/048 — coques `portal-shell.tsx`/`employee-portal-shell.tsx` en pilules Graphite avec nav nommée et `aria-current="page"`, formulaires `portal-new-*` sur `AField`/`AInput`, `useAConfirm()` pour les confirmations portail/éditeur, `AField` partagé inchangé — `htmlFor`/`id` posés aux points d'appel labels) ; PWA : `PwaInstall` n'interroge plus `/manifest-erp.json` quand `data-pwa="1"`.
- **Build production** : preuves des Lots 6 à 11 recueillies en mode dev (Turbopack) ; build de production web validé au Lot 12 (`next build` OK, balayage 138 routes × 3 contextes sur serveur `next start`).
