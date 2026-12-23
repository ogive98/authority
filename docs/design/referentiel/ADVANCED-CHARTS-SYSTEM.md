# Advanced Charts System

**Statut :** implémenté (Lot 7, 2026-12-22) — contrat commun, palette par rôle, états et galerie `/dev/charts` ; trois types restent **spécifiés non implémentés** (aucun consommateur : voir § 5)
**Date :** 2026-12-22 (création 2026-12-21)
**Périmètre :** graphiques et visualisations de `apps/web` (`components/analytics/charts.tsx`, jauges du dock, widgets Thunder, jauge carburant) ; portails non traités (Lot 11)
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md), [ACCESSIBILITY-STANDARDS.md](ACCESSIBILITY-STANDARDS.md), [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md), [UI-DECISIONS.md](UI-DECISIONS.md) (UI-D-029 à UI-D-031)

## 1. État réel du code (2026-12-22)

- **Aucune bibliothèque de graphiques installée** (ni recharts, ni chart.js, ni d3) : rendu **SVG fait main** dans `apps/web/src/components/analytics/charts.tsx` (un seul module, ~2 150 lignes), jauges circulaires du dock d'actions (`components/shell/smart-action-dock.tsx`), `MiniGauge` des widgets Thunder (`components/thunder/widget-shell.tsx`), jauge carburant (`components/fleet/fuel-gauge.tsx`).
- **Palette par rôle (UI-D-029)** : `SERIES_COLORS` / `seriesColor(index)` = lime `--a-accent` → cyan `--a-chart-sky` → graphite `--a-fg-muted` → `--a-fg-subtle` → `--a-fg`. Plus aucune constante `DONUT_COLORS` ni `tone` sur les séries (`MultiTrendSeries`, `RadarSeries`) : la couleur d'une série est décidée par son rang, jamais par l'appelant. Les tons sémantiques (`ChartTone` : accent, success, warning, danger) restent réservés aux **seuils** (jauges, colonnes par statut, anneau KPI, ligne d'objectif, zones).
- **Galerie** : `/dev/charts` (15e route `/dev`, 14e carte du hub) expose tous les types, la palette et les quatre états.
- **Page analytique** : `(shell)/analytics` + `components/analytics/*` (11 fichiers) ; consommateurs nettoyés de leurs tons de série (0 appelant ne passe plus `tone` à une série).

## 2. Règles obligatoires (contrat commun)

1. **Tenue dans le conteneur** : chaque racine graphique porte `data-chart-root="<type>"`, `min-w-0 max-w-full overflow-hidden`, largeur 100 % et hauteur réservée ; aucun débordement aux largeurs 390 / 768 / 1280 / 1440 ; pas de défilement horizontal de page ni interne (la grille de chaleur est fluide, sans défilement).
2. **Couleurs par rôle** : séries dans l'ordre `seriesColor(0..4)` = lime, cyan, puis nuances graphite ; **pas d'arc-en-ciel** ; jamais plus de 2 accents colorés dans un même graphique ; légende textuelle obligatoire (donut, multi-séries, radar, comparées, barres, zones).
3. **Lisibilité** : valeurs en chiffres tabulaires (`a-mono a-tabular`) ; libellés tronqués proprement (`truncate`) ; axes et ticks échantillonnés (`tickIndexes`) ; devise, séparateurs et écarts selon la locale (`useUiT()` → `fr-FR` / `it-IT` dans `ComparativeBars`).
4. **États (UI-D-030)** : tout composant graphique accepte `state?: "ready" | "loading" | "empty" | "error" | "unavailable"` (défaut `ready`) + libellés `emptyLabel` / `errorLabel` / `unavailableLabel`. `ChartStateNotice` rend : `loading` → squelette à hauteur réservée (`role="status"`, `aria-busy="true"`, 7 barres pulsées `animate-pulse motion-reduce:animate-none`), `empty` / `unavailable` → message centré (`role="status"`, bordure pointillée), `error` → `role="alert"`, bordure et texte `--a-danger`. Les données vides (`points=[]`, `items=[]`, `labels=[]`) retombent sur l'état `empty`. **Jamais de chiffres inventés** : valeur absente → `—`.
5. **Accessibilité** : chaque graphique porte un titre/résumé accessible (`aria-label` sur la racine ou le SVG, `role="img"` + `<title>` sur les jauges/anneaux) ; tableaux de données masqués `sr-only` (`data-chart-table="trend|multi-trend|columns|radar"`) avec `<caption>`, en-têtes et une ligne par point ; l'information n'est jamais portée par la seule couleur ; traits ≥ 3:1 sur le fond de surface.
6. **Info-bulles** : `role="tooltip"` + `data-chart-tooltip="<type>"`, accessibles au clavier (racine `role="group" tabIndex={0}` : flèches ←/→, `Origine`/`Fin`, `Échap` pour fermer), positionnées par pourcentage avec ancrage borné (0 % sous 22 % de largeur, −100 % au-delà de 78 %, −50 % au centre) et `max-w-full` : jamais coupées par le bord.
7. **Performance** : SVG léger, aucun paquet ajouté ; animations CSS `a-chart-draw/fade/grow/rise/donut` ≤ 240 ms, désactivées sous `prefers-reduced-motion: reduce`.
8. **Impression** : les graphiques sont des SVG sans fond opaque propre ; le fond papier est porté par la page (passe finale au Lot 12).

## 3. Palette et tokens

| Rôle | Token | Usage |
|---|---|---|
| Série mise en avant | `--a-accent` (lime) | 1re série (`seriesColor(0)`), barre « Actuel », arcs de zone, anneau accent |
| Série secondaire / contextuelle | `--a-chart-sky` (cyan) | 2e série (`seriesColor(1)`), courbe `TrendChart`, sparkline |
| Séries suivantes | `--a-fg-muted`, `--a-fg-subtle`, `--a-fg` | 3e–5e série (`seriesColor(2..4)`) |
| Seuils sémantiques | `--a-success`, `--a-warning`, `--a-danger` | Jauges, anneaux (ton), colonnes par statut, ligne d'objectif, zones pointe/creux |
| Pistes et grilles | `--a-surface-2/3/4`, `--a-border-subtle`, `--a-fg-subtle` | Fond de piste, anneau vide, grille, ticks |
| Texte | `--a-fg`, `--a-fg-muted`, `--a-fg-subtle` | Valeurs, libellés, axes |

## 4. Spécification par type (implémentés)

| Type | Composant (exports) | Données / props | Rendu et comportement | États |
|---|---|---|---|---|
| **KPI + delta** | `AKpiCard` (`components/a/a-kpi-card.tsx`, UI-D-028) | `label`, `value`, `delta`, `deltaTone`, `variant="default"\|"hero"`, `masked`, `unavailable` | Montant tabulaire à taille fluide par conteneur (`13.5cqi`), delta sémantique texte + couleur, masqué `••••`, indisponible `—` | masqué / indisponible natifs |
| **Ligne / aire + objectif pointillé** | `TrendChart` (+ `ZoneBands`, `ZoneLegend`) | `points`, `formatValue`, `reference {value,label,tone}`, `sawtooth`, `detail(index)`, `zones` | Courbe lissée ou dents de scie en cyan (`--a-chart-sky`), aire dégradée, ligne d'objectif **pointillée** en ton sémantique, bandes pointe/creux, curseur clavier, info-bulle bornée + détail, tableau `sr-only` | 4 états + `points=[]` |
| **Multi-séries** | `MultiTrendChart` | `labels`, `series[{id,label,values}]`, `normalize`, `zones` | Une couleur par rang (`seriesColor`), curseur partagé, légende textuelle tronquée, info-bulle à pastilles, tableau `sr-only` | 4 états + vide |
| **Barres horizontales** | `BarList` | `items[{label,value,hint}]` | Piste pleine `.a-chart-bar` (lime), libellé tronqué, valeur tabulaire à droite | 4 états + vide |
| **Barres verticales** | `ColumnChart` | `points[{label,value,tone?}]`, `contrast` | Colonnes en dents de scie (cyan clair/foncé) ou tons sémantiques ; curseur clavier, info-bulle bornée, tableau `sr-only` | 4 états + vide |
| **Donut** | `DonutChart` | `items`, `centerLabel`, `size` | Arcs `seriesColor(index)` (lime, cyan, graphite), légende texte + valeur par item | 4 états + vide |
| **Anneaux / jauges** | `GaugeChart`, `CircularKpi` | `value: number\|null`, `label`, `display`, `tone`, `size`, `formatValue` | Demi-anneau 0–100 à ton unique ; anneau radial complet ; **`null` → « — » sans arc** ; `display` long réduit (14 / 12 / 10 px) pour rester dans l'anneau | 4 états (jauges) |
| **Radar** | `RadarChart` | `axes[{label,max?}]`, `series[{id,label,values}]` | Deux séries max conseillées (lime puis cyan), échelle propre par axe, libellés tronqués, légende, tableau `sr-only` | 4 états + vide |
| **Comparées** | `ComparativeBars` | `items[{label,current,reference,format,invert,hint}]`, `currentLabel`, `referenceLabel` | Barre « Actuel » lime vs « Réf. » graphite ; écart % localisé (`toLocaleString`), `aria-label` « Écart … », `invert` pour les indicateurs « moins c'est mieux » | 4 états + vide |
| **Sparkline** | `Sparkline` | `values`, `width`, `height` | Micro-courbe cyan sans axes ; **valeurs absentes → `—`** (aucun SVG) | vide → `—` |
| **Grille de chaleur** | `HeatmapChart` | `cells[{weekday,hour,count}]`, `weekdayLabels` | Grille fluide jours × heures (7 × 24), intensité en lime uniquement, `role="img"` + `aria-label`, aucun défilement interne | 4 états + vide |
| **Jauges applicatives** | `ResourceGauge` (dock), `MiniGauge` (Thunder), `FuelGaugeInput` (flotte) | ratio / % / null | Transition `stroke-dasharray` 500 ms `motion-reduce:transition-none`, chiffre `tabular-nums`, valeur absente `—` (UI-D-031) | `null` → `—` |

## 5. Types spécifiés, non implémentés (aucun consommateur au Lot 7)

| Type | Spécification retenue | Raison |
|---|---|---|
| **Barres empilées** | Colonnes/barres composées : segments dans l'ordre `seriesColor`, séparateur `--a-surface-2` 1 px, légende textuelle obligatoire, info-bulle par segment avec total, tableau `sr-only` à colonnes par série | Aucun écran mesuré n'empile deux séries dans une même barre ; à créer avec le premier consommateur |
| **Barre hachurée d'objectif** | Barre de fond à motif hachuré (`repeating-linear-gradient` en `--a-fg-subtle` sur `--a-surface-3`, jamais de couleur seule) + barre de réalisation pleine ; l'objectif est aussi écrit en texte (`Objectif 70`) | L'objectif est aujourd'hui porté par la **ligne pointillée** de `TrendChart` ; pas de besoin de barre hachurée mesuré |
| **Tableau croisé** | Tableau de contingence : en-têtes de ligne/colonne en `th scope`, cellules tabulaires, valeurs manquantes `—`, total de ligne/colonne en pied, pas de dégradé couleur seul (intensité + valeur texte) | Les croisements existants (`cross-metrics.tsx`) sont rendus par `MultiTrendChart` + `RadarChart` ; aucun tableau croisé demandé par un écran |

Toute implémentation future reprend le contrat commun § 2 (racine `data-chart-root`, 4 états, tableau `sr-only`, palette par rôle) et ouvre une décision dans [UI-DECISIONS.md](UI-DECISIONS.md) si elle ajoute un nouveau type de marque.

## 6. Limites et réserves

- **Galeries** : les états `loading/empty/error/unavailable` sont démontrés sur `/dev/charts` (section « États ») ; les écrans métier passent aujourd'hui `state="ready"` par défaut — leur branchement sur l'état réel des requêtes relève du Lot 10.
- **Hydratation i18n (IT)** : réserve préexistante (Lot 2) non traitée ici.
- **Validation** : mode dev (Turbopack, Playwright headless) ; build de production validé au Lot 12 (`next build` OK, galerie `/dev/charts` capturée sur serveur dev car `/dev/*` est 404 en production par conception).
