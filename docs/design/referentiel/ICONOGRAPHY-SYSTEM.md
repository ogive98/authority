# Iconography System

**Statut :** implémenté (Lot 5, 2026-12-22 ; flèches de portails résorbées au Lot 11)
**Date :** 2026-12-21 · mis à jour 2026-12-22 (Lot 5) et 2026-12-23 (Lot 11)
**Périmètre :** toutes les interfaces AUTHORITY legacy
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [NAVIGATION-AND-INTERACTION-SYSTEM.md](NAVIGATION-AND-INTERACTION-SYSTEM.md)

## 1. État actuel du code (après Lot 5)

- Bibliothèque unique : **Lucide** (`lucide-react`, `^1.40.0`) dans `apps/web` et `apps/portal-pwa`. Aucune autre bibliothèque importée.
- **Inventaire statique** (scan des imports `lucide-react` de `apps/web/src`, 2026-12-22) : **141 icônes Lucide distinctes**, **411 usages JSX**, **78 fichiers** (table complète § 5.3). Ce scan ne compte que les noms importés en tête de fichier ; les icônes résolues dynamiquement passent par `module-icons.ts` (§ 5.1).
- Icônes de modules : table `apps/web/src/components/shell/module-icons.ts` (30 imports Lucide, 29 noms distincts — `Users` sert à plusieurs modules) ; personnalité d'icônes : `apps/web/src/components/shell/icon-personality.ts` (registre `FEATURE_RULES` / `MODULE_RULES`, couleurs et mouvements). Toutes les tonalités (`violet` / `sky` / `orange`) retombent sur l'accent unique `--a-accent` (décision D294).
- Marques : `apps/web/src/components/brand/` (logos AUTHORITY et société cliente) ; X : `AuthorityWordmark.tsx` ; splash Electron : ressources dédiées (gelé, UI-D-006).
- **Trait unifié** : toutes les icônes Lucide rendues dans l'application partagent un trait de **1,75 px** (`--a-icon-stroke`, UI-D-020), posé en CSS hors `@layer` pour primer sur l'attribut de présentation `stroke-width` de Lucide. Exception unique : la coche de contrôle d'état (`Check` 12 px + classe `.a-icon-bold`) à **2,5 px** (`--a-icon-stroke-strong`).
- **Garde anti-compression** : `svg.lucide { flex-shrink: 0 }` (même bloc CSS) — une icône ne se déforme plus dans un conteneur flex (cas constaté avant Lot 5 : icônes écrasées dans `shield-overview.tsx` et `doc-editor.tsx`).
- **Accessibilité** : `lucide-react` pose `aria-hidden="true"` par défaut sans enfants/a11y props ; les boutons icône-seuls portent un nom accessible (`aria-label` ou `title` + `aria-label`, ex. avoir des factures « Créer un avoir »). Audit runtime Lot 5 : 0 contrôle sans nom accessible sur les écrans capturés.
- **Aucune bibliothèque d'illustration, aucun pictogramme stock, aucun emoji-comme-icône** (audit runtime : 0 emoji dans le texte rendu des écrans capturés).
- Galerie de référence : `/dev/tokens` (§ « Iconographie — Lucide ») montre l'échelle et les deux traits.

## 2. Règles

1. **Une seule famille** : Lucide (trait cohérent). Aucune importation d'une autre bibliothèque d'icônes ; pas d'emoji comme icône. Les glyphes typographiques `✓`, `⚠`, `→`, `←` ne servent jamais d'icône de contrôle ou de navigation : ils sont remplacés par l'icône Lucide correspondante (UI-D-022).
2. **Un pictogramme par action** ; une icône n'accompagne jamais un libellé si elle n'apporte pas de sens.
3. **Tailles** : échelle bornée **12 / 14 / 16 / 18 / 20 / 24 px** (`size-3`, `size-3.5`, `size-4`, `size-[18px]`, `size-5`, `size-6`) ; les icônes de tuile peuvent atteindre 24 px ; jamais d'icône plus haute que la ligne de texte qu'elle accompagne. Vérifié au runtime (Lot 5) : aucune icône visible hors échelle sur les écrans capturés.
4. **Trait** : un seul trait, **1,75 px** (`--a-icon-stroke`), appliqué globalement — ne jamais passer `strokeWidth={…}` en prop JSX (l'attribut de présentation serait écrasé par la règle CSS et créerait une double source de vérité). Exception unique : coche de contrôle « forte » `.a-icon-bold` (12 px, 2,5 px, `--a-icon-stroke-strong`).
5. **Couleur** : héritée du texte (`currentColor`) ou token sémantique ; une icône d'état double toujours un texte de statut (jamais la couleur seule).
6. **Personnalisation AUTHORITY** : uniquement via les marques existantes (`components/brand`) ; pas d'illustration dessinée à la main sans document dédié.
7. **RTL (prospectif, UI-D-007)** : seules les icônes directionnelles horizontales sont miroir en RTL — flèches (`lucide-arrow-left`, `lucide-arrow-right`), chevrons (`lucide-chevron-left`, `lucide-chevron-right`), annuler/rétablir (`lucide-undo-2`, `lucide-redo-2`) ; les autres restent. Règle CSS déjà en place, testée par sonde (transform `matrix(-1, 0, 0, 1, 0, 0)` sur les icônes directionnelles, `none` sur `check`/`house`).
8. **Survol/actif** : icône d'item actif du rail en couleur de rôle (`bg-a-accent text-a-accent-fg` actif, `bg-a-accent-muted text-a-accent` inactif), jamais lime sur lime.
9. **Audit** : toute nouvelle icône entre dans la table du § 5 ; les exceptions du § 4 sont limitatives.

## 3. Implémentation (Lot 5)

### 3.1 Tokens (`apps/web/src/app/globals.css`)

| Token | Valeur | Usage |
|---|---|---|
| `--a-icon-stroke` | `1.75` | Trait de toutes les icônes Lucide (règle `svg.lucide`) |
| `--a-icon-stroke-strong` | `2.5` | Coche de contrôle forte (`svg.lucide.a-icon-bold`) |

### 3.2 Règles CSS globales (hors `@layer`, fin de `globals.css`)

```css
svg.lucide { stroke-width: var(--a-icon-stroke); flex-shrink: 0; }
svg.lucide.a-icon-bold { stroke-width: var(--a-icon-stroke-strong); }
[dir="rtl"] svg.lucide.lucide-arrow-left,
[dir="rtl"] svg.lucide.lucide-arrow-right,
[dir="rtl"] svg.lucide.lucide-chevron-left,
[dir="rtl"] svg.lucide.lucide-chevron-right,
[dir="rtl"] svg.lucide.lucide-undo-2,
[dir="rtl"] svg.lucide.lucide-redo-2 { transform: scaleX(-1); }
```

### 3.3 Props et composants

- `a-screen-header.tsx` : icône de titre en `h-6 w-6` (24 px), plus de `sm:h-7` ni de `strokeWidth` inline.
- `repair-mission-rail.tsx` : icône active `h-6 w-6` (au lieu de `h-7`, 28 px hors échelle), plus de `strokeWidth={isActive ? 2 : 1.5}`.
- `feed-icons.tsx` (`FeedGlyph`) : plus de prop `strokeWidth`, taille par défaut 16 px.
- `doc-editor.tsx`, `order-cycle-wizard.tsx` : icônes d'état vides réduites de 32/40 px à 24 px (`size-6`).
- `company-brand-plate.tsx` : `Monitor` 10 px → 12 px (hors échelle → borne basse).
- `label-editor.tsx` : 25 usages `size={15}` → `size={16}` (hors échelle) ; poignée de rotation 15 px → 20 px avec icône `RotateCw` 12 px ; boutons d'outils `shrink-0`.

## 4. Exceptions documentées (limitatives)

### 4.1 SVG bruts non-Lucide (hors périmètre icône : jauges, graphiques, marques, parcours)

| Fichier | Nature |
|---|---|
| `apps/web/src/components/analytics/charts.tsx` | graphiques (Lot 7) |
| `apps/web/src/app/(shell)/sales/cycle/page.tsx` | anneau de cycle |
| `apps/web/src/components/fleet/fuel-gauge.tsx` | jauge carburant |
| `apps/web/src/components/repair/repair-health-gauge.tsx` | jauge santé |
| `apps/web/src/components/repair/repair-stepper.tsx` | parcours d'étapes |
| `apps/web/src/components/portal/portal-package-journey.tsx` | parcours colis (portail) |
| `apps/web/src/components/brand/entry-experience.tsx` | marque / splash |
| `apps/web/src/components/shell/module-feature-list.tsx` | connecteurs décoratifs |
| `apps/web/src/components/shell/smart-action-dock.tsx` | connecteurs décoratifs |
| `apps/web/src/components/thunder/widget-shell.tsx` | cadre de widget |

Ces SVG ne sont pas des icônes d'action ou de statut : ils ne relèvent pas de la famille Lucide. Les graphiques sont repris au Lot 7.

### 4.2 Glyphes conservés volontairement

- ~~**Flèches de portails** (`apps/web/src/app/portal/**`, ~25 glyphes `←` / `→` dans les libellés de liens) : réserve explicite pour le Lot 11~~ → **résorbées au Lot 11** (UI-D-046) : Lucide `ArrowLeft`/`ArrowRight` (`aria-hidden="true"`) dans `app/portal/**` et `app/employee-portal/**` ; flèches Lucide également dans la PWA (`page.tsx`, `portal-section.tsx`, `employee-section.tsx`).
- **Flèches typographiques de prose** : séquences de texte (`étape A → étape B`, plages de dates, `joint(" → ")`), rappel clavier `↑ / ↓` (`sales/page.tsx`), flèches d'évolution de version. Ce ne sont pas des icônes d'action.
- **Symboles mathématiques** (`Σ`, `%`) dans les ateliers de formule : contenu, pas icône.

## 5. Inventaire

### 5.1 Icônes de modules (`components/shell/module-icons.ts`)

30 imports Lucide (29 noms distincts). Table `ICONS` (module → icône) :

| Module | Icône Lucide |
|---|---|
| `home`, `dashboard` | `Home` |
| `settings` | `Settings` |
| `platform` | `LayoutGrid` |
| `identity` | `Users` |
| `organization` | `Building2` |
| `monitoring` | `Activity` |
| `sales`, `commercial` | `ShoppingBag` |
| `purchases`, `procurement` | `ShoppingCart` |
| `inventory`, `stock` | `Package` |
| `delivery`, `fleet`, `supply` | `Truck` |
| `maintenance`, `repair` | `Wrench` |
| `production`, `usine` | `Factory` |
| `payroll`, `hr`, `rh` | `Users` |
| `tax`, `accounting` | `Landmark` |
| `cash` | `Banknote` |
| `shield` | `ShieldCheck` |
| `finance` | `Wallet` |
| `customers` | `Users` |
| `suppliers` | `Truck` |
| `master_data` | `Boxes` |
| `reports`, `pilotage` | `BarChart3` |
| `comms` | `MessageSquare` |
| `documents` | `FileText` |
| `orders` | `ClipboardList` |
| `automation` | `Sparkles` |
| `forge` | `Puzzle` |

Table `FEATURE_ICON_BY_ID` (action vedette → icône) : `collect`/`collection` → `BanknoteArrowDown`, `disburse`/`disbursement` → `BanknoteArrowUp`, `close`/`closing` → `LockKeyhole`, `variances`/`variance` → `Scale`.

`FEATURE_ICONS` (correspondance par motif de libellé, premier motif trouvé) : tâche → `CheckSquare`, alerte → `AlertTriangle`, tableau de bord → `Home`, commande → `ClipboardList`, achat → `ShoppingCart`, décaissement → `BanknoteArrowUp`, encaissement → `BanknoteArrowDown`, clôture → `LockKeyhole`, écart → `Scale`, caisse → `Banknote`, facture → `FileText`, paiement → `Wallet`, client → `Users`, fournisseur → `Truck`, stock → `Package`, livraison → `Truck`, production → `Factory`, poste → `Briefcase`, bulletin → `FileText`, RH → `Users`, taxe → `Landmark`, réparation → `Wrench`, paramètre → `Settings`, rapport → `BarChart3`, éditeur → `PencilLine` ; repli `Sparkles` / `LayoutGrid`.

### 5.2 Personnalité d'icônes (`components/shell/icon-personality.ts`)

- `FEATURE_RULES` / `MODULE_RULES` : couleur principalement `text-a-accent` ; `factory` en `text-a-fg-muted`, `settings` en `text-a-fg-subtle`.
- Mouvements : classes de mouvement de l'icône (repli `pulse-soft`) — rattachés au Lot 8 (animations/micro-interactions).

### 5.3 Inventaire statique des icônes Lucide (141 noms, 411 usages, 78 fichiers — 2026-12-22)

| Icône | Usages | Fichiers |
|---|---:|---:|
| `Check` | 18 | 12 |
| `ArrowRight` | 17 | 9 |
| `Printer` | 16 | 12 |
| `Download` | 13 | 10 |
| `Eye` | 12 | 10 |
| `Sigma` | 11 | 5 |
| `MoreHorizontal` | 10 | 10 |
| `ShieldCheck` | 10 | 9 |
| `RefreshCw` | 9 | 8 |
| `Lock` | 8 | 6 |
| `X` | 8 | 8 |
| `ArrowLeft` | 7 | 7 |
| `Send` | 7 | 6 |
| `Trash2` | 7 | 3 |
| `Ban` | 6 | 4 |
| `CheckCircle2` | 6 | 6 |
| `FileText` | 6 | 5 |
| `Gauge` | 6 | 4 |
| `Loader2` | 6 | 2 |
| `Paperclip` | 6 | 2 |
| `CalendarDays` | 5 | 3 |
| `AlertTriangle` | 4 | 4 |
| `ArrowDown` | 4 | 3 |
| `ArrowUp` | 4 | 3 |
| `CheckSquare` | 4 | 4 |
| `FileLock2` | 4 | 2 |
| `Fuel` | 4 | 2 |
| `NotebookPen` | 4 | 2 |
| `Plus` | 4 | 3 |
| `Search` | 4 | 4 |
| `Truck` | 4 | 2 |
| `Wrench` | 4 | 3 |
| `ChevronRight` | 3 | 3 |
| `ClipboardList` | 3 | 3 |
| `Copy` | 3 | 2 |
| `ExternalLink` | 3 | 3 |
| `EyeOff` | 3 | 3 |
| `FileDown` | 3 | 2 |
| `KeyRound` | 3 | 3 |
| `Layers` | 3 | 3 |
| `Pencil` | 3 | 2 |
| `Play` | 3 | 2 |
| `ReceiptText` | 3 | 1 |
| `RotateCcw` | 3 | 2 |
| `RotateCw` | 3 | 2 |
| `Scale` | 3 | 3 |
| `ShieldAlert` | 3 | 3 |
| `Square` | 3 | 2 |
| `Unlock` | 3 | 1 |
| `XCircle` | 3 | 3 |
| `BadgeCheck` | 2 | 2 |
| `BarChart3` | 2 | 2 |
| `Bell` | 2 | 2 |
| `Bold` | 2 | 1 |
| `BookCheck` | 2 | 2 |
| `CalendarClock` | 2 | 2 |
| `ChevronDown` | 2 | 2 |
| `FileQuestion` | 2 | 1 |
| `Italic` | 2 | 1 |
| `LayoutTemplate` | 2 | 1 |
| `Mail` | 2 | 2 |
| `Minus` | 2 | 2 |
| `Moon` | 2 | 2 |
| `PackageCheck` | 2 | 2 |
| `PlayCircle` | 2 | 1 |
| `Redo2` | 2 | 2 |
| `Save` | 2 | 2 |
| `Settings2` | 2 | 2 |
| `Shield` | 2 | 1 |
| `Stamp` | 2 | 1 |
| `Sun` | 2 | 2 |
| `Tags` | 2 | 1 |
| `Type` | 2 | 2 |
| `Underline` | 2 | 1 |
| `Undo2` | 2 | 2 |
| `Users` | 2 | 1 |
| `Wifi` | 2 | 1 |
| `WifiOff` | 2 | 2 |
| `Activity` | 1 | 1 |
| `AlignCenterHorizontal` | 1 | 1 |
| `AlignCenterVertical` | 1 | 1 |
| `AlignEndVertical` | 1 | 1 |
| `AlignHorizontalDistributeCenter` | 1 | 1 |
| `AlignLeft` | 1 | 1 |
| `AlignRight` | 1 | 1 |
| `AlignStartVertical` | 1 | 1 |
| `AlignVerticalDistributeCenter` | 1 | 1 |
| `Archive` | 1 | 1 |
| `ArrowUpRight` | 1 | 1 |
| `Barcode` | 1 | 1 |
| `BookX` | 1 | 1 |
| `Braces` | 1 | 1 |
| `BringToFront` | 1 | 1 |
| `Camera` | 1 | 1 |
| `ChevronLeft` | 1 | 1 |
| `Circle` | 1 | 1 |
| `CircleDot` | 1 | 1 |
| `ClipboardCheck` | 1 | 1 |
| `CloudDownload` | 1 | 1 |
| `Coins` | 1 | 1 |
| `Columns3` | 1 | 1 |
| `CreditCard` | 1 | 1 |
| `Droplets` | 1 | 1 |
| `FileCheck2` | 1 | 1 |
| `FileClock` | 1 | 1 |
| `FileMinus2` | 1 | 1 |
| `Fingerprint` | 1 | 1 |
| `FolderTree` | 1 | 1 |
| `Globe` | 1 | 1 |
| `Hash` | 1 | 1 |
| `HelpCircle` | 1 | 1 |
| `History` | 1 | 1 |
| `ImageIcon` | 1 | 1 |
| `Inbox` | 1 | 1 |
| `Keyboard` | 1 | 1 |
| `Languages` | 1 | 1 |
| `LockOpen` | 1 | 1 |
| `LogOut` | 1 | 1 |
| `Maximize2` | 1 | 1 |
| `Menu` | 1 | 1 |
| `MessageCircle` | 1 | 1 |
| `MessageSquare` | 1 | 1 |
| `Monitor` | 1 | 1 |
| `PanelLeft` | 1 | 1 |
| `PanelLeftClose` | 1 | 1 |
| `PanelRightClose` | 1 | 1 |
| `PanelRightOpen` | 1 | 1 |
| `Rows3` | 1 | 1 |
| `SendToBack` | 1 | 1 |
| `Settings` | 1 | 1 |
| `ShieldQuestion` | 1 | 1 |
| `Signature` | 1 | 1 |
| `SlidersHorizontal` | 1 | 1 |
| `SquarePen` | 1 | 1 |
| `SquareSplitVertical` | 1 | 1 |
| `Table2` | 1 | 1 |
| `Upload` | 1 | 1 |
| `User` | 1 | 1 |
| `Zap` | 1 | 1 |
| `ZoomIn` | 1 | 1 |
| `ZoomOut` | 1 | 1 |

### 5.4 Corrections du Lot 5 (avant → après)

| Fichier | Avant | Après |
|---|---|---|
| `app/globals.css` | trait par défaut Lucide (2 px), aucun garde-fou flex, aucun miroir RTL | `--a-icon-stroke: 1.75`, `--a-icon-stroke-strong: 2.5`, `svg.lucide { stroke-width; flex-shrink: 0 }`, `.a-icon-bold`, sélecteurs miroir RTL (UI-D-020, UI-D-021, UI-D-023) |
| `components/shell/company-brand-plate.tsx` | `Monitor` 10 px + `strokeWidth={1.8}` | `Monitor` 12 px, sans `strokeWidth` |
| `components/a/a-screen-header.tsx` | icône `h-6 w-6 sm:h-7 sm:w-7` (28 px) + `strokeWidth={1.75}` | `h-6 w-6` (24 px), sans prop |
| `components/repair/repair-mission-rail.tsx` | icône active `h-7 w-7` (28 px), `strokeWidth` 2 / 1,5 | `h-6 w-6`, trait unifié |
| `components/shell/feed-icons.tsx` | prop `strokeWidth` (défaut 2), taille 14 | prop supprimée, défaut 16 px |
| `components/a/a-activity-center.tsx` | `FeedGlyph size={14}` | `size={16}` |
| `components/shell/home-widgets-deferred.tsx` | tailles 12 / 15 / 12 | 14 / 16 / 14 |
| `app/(shell)/labels/label-editor.tsx` | 25 icônes `size={15}` (hors échelle) ; poignée rotation 15 px | 25 icônes `size={16}` ; poignée 20 px + `RotateCw` 12 px ; boutons `shrink-0` |
| `components/editor/doc-editor.tsx` | icônes vides `size-8` (32 px) ; icônes compressées dans boutons flex | `size-6` (24 px) ; `flex-shrink: 0` global |
| `components/sales/order-cycle-wizard.tsx` | `CheckCircle2 size-10` (40 px) + `strokeWidth={1.5}` | `size-6` (24 px), trait unifié |
| `app/(shell)/finance/invoices/page.tsx` | bouton avoir sans nom accessible (icône seule) | `title` + `aria-label` « Créer un avoir » (UI-D-023) |
| `app/(shell)/delivery/control/page.tsx` | en-tête `<th>✓</th>` (glyphe) | `Check` 14 px + `<span class="sr-only">Contrôlé</span>` |
| `app/(shell)/sales/page.tsx` | infobulle étape sans état lisible | infobulle « — terminé » / « — en attente » |
| `components/backup/backup-company-files-browser.tsx` | glyphes `✓` / `+` dans les libellés | `Check` / `Plus` 16 px + libellé |
| `components/settings/smart-actions-prefs-panel.tsx` | `<span>✓</span>` 10 px | `Check` 12 px `.a-icon-bold` (trait 2,5 px) |
| `components/thunder/thunder-widgets.tsx` | `→` entre étapes, état par libellé seul | `ChevronRight` 16 px ; `Check` / `AlertTriangle` 14 px par étape |
| `app/(shell)/cash/cash-disbursements-tab.tsx` | libellés de tri sans indicateur visuel | `ArrowUp` / `ArrowDown` 14 px selon le tri |
| `app/(shell)/customers/page.tsx`, `fleet/daily/page.tsx`, `fleet/[id]/page.tsx`, `forge/page.tsx` (3 liens), `help/page.tsx` (3 liens), `labels/page.tsx`, `maintenance/[id]/page.tsx`, `products/[id]/page.tsx`, `sales/wa-inbox/page.tsx`, `suppliers/[id]/page.tsx` (2 liens), `tax/page.tsx`, `dev/tokens/page.tsx` | flèches glyphes `←` / `→` dans les CTA et retours | `ArrowLeft` / `ArrowRight` 14 px (16 px pour le bouton retour étiquettes), libellé conservé |
| `dev/tokens/page.tsx` | aucune galerie d'icônes | section « Iconographie — Lucide » (échelle 6 pas, trait standard, coche forte, directionnelle) |

## 6. Notes de mise en œuvre

- Ne pas réintroduire de `strokeWidth={…}` en JSX : la règle CSS hors `@layer` prime et la prop devient trompeuse. Pour une icône plus grasse, utiliser `.a-icon-bold` uniquement pour la coche de contrôle.
- Pour tout nouvel écran : importer l'icône depuis `lucide-react`, taille via une classe de l'échelle du § 2.3, `aria-hidden` explicite si l'icône est décorative (lucide-react le pose aussi automatiquement), nom accessible sur tout contrôle icône-seul.
- Miroir RTL : ajouter la nouvelle icône directionnelle horizontale à la liste du sélecteur `[dir="rtl"]` de `globals.css` au moment de son introduction.
- Les boutons icône-seuls utilisent `size-8 px-0` (32 px) ou `size-6` ; l'icône interne reste dans l'échelle (14 ou 16 px).
