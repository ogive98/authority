# Motion System

**Statut :** implémenté (Lot 8, 2026-12-22 ; clos au Lot 11 : `a-portal-dash` retiré, mouvement réduit de l'app X couvert) — règles existantes D294 conservées
**Date :** 2026-12-23 (création 2026-12-21 ; précisé et implémenté au Lot 8 ; clos au Lot 11)
**Périmètre :** toutes les interfaces AUTHORITY legacy ; intro de marque et splash Electron : annexe gelée [../../UI-BRAND-MOTION.md](../../UI-BRAND-MOTION.md)
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md), [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [NAVIGATION-AND-INTERACTION-SYSTEM.md](NAVIGATION-AND-INTERACTION-SYSTEM.md)

## 1. Règles héritées (D294, toujours en vigueur)

- Durée des transitions fonctionnelles **≤ 250 ms** ; pas d'animation décorative dans les espaces de travail.
- **`prefers-reduced-motion` obligatoire** : toute animation doit avoir un état réduit ou statique utilisable (jamais de contenu masqué par une animation non jouée).
- Mouvement au service du sens : apparition, hiérarchie, confirmation — pas de gadget.

## 2. Implémentation Graphite (Lot 8 — UI-D-032 à UI-D-034)

### 2.1 Tokens (`globals.css`, racine)

| Token | Valeur | Usage |
|---|---|---|
| `--a-dur-fast` | `140ms` | micro-changements d'état (survol, focus, puce) |
| `--a-dur-base` | `200ms` | entrée des fenêtres, panneaux, lignes de palette, notifications |
| `--a-dur-slow` | `240ms` | notification prioritaire, jauge, colonnes de graphique |
| `--a-ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | sortie douce (unique courbe des animations d'entrée) |

`--a-ease-spring` (rebond, dépassement 1,56) est **retiré** des tokens : aucun usage, contraire à l'interdit « rebond, élastique ».

### 2.2 Table cible → implémentation

| Usage | Intention | Implémentation | Durée mesurée |
|---|---|---|---|
| Survol / focus | changement d'état sobre | transitions Tailwind `duration-200` des composants (ex. `repair-mission-rail`, `repair-scan-level-cards`, `module-feature-pills`, `module-insights`, `thunder-cc-boot-overlay`) | 200 ms |
| Ouverture / fermeture de fenêtre | fondu + léger décalage, subtil | `.a-window-veil-in` (fondu), `.a-window-panel-in` (fondu + `translateY(6px)` + `scale(0.985)`), `.a-window-drawer-in` (fondu + `translateX(14px)`) appliqués dans `a-dialog.tsx`, `a-confirm-dialog.tsx`, `a-drawer.tsx`, voile de `a-command-palette.tsx` ; le panneau de palette garde `.a-spotlight-panel` (`a-palette-pop`) | 200 ms (palette 240 ms) |
| Barre de chargement en tête de fenêtre | progression fine, non bloquante | `.a-window-progress > span` (`a-window-progress`), état réduit : segment fixe 60 % | 1,1 s continue (chargement) |
| Pilule active de navigation | transition de fond | `module-feature-pills.tsx` indicateur `transition-[left,width,opacity] duration-200` | 200 ms |
| Graphiques | apparition sobre ou aucune | `a-chart-line/area/bar/donut` (base 200 ms), `a-chart-column` (slow 240 ms), jauges `duration-[240ms]` (UI-D-031 amendée) | 200–240 ms |
| Chargement de page | squelettes plutôt que spinner plein écran | `ASkeleton` (`animate-pulse`), `a-shimmer`, état `loading` des graphiques (`motion-reduce:animate-none`) | continu (chargement) |
| Notification | apparition courte, impulsion unique | `.a-notif-enter` (base), `.a-notif-enter-p0` (slow), `.a-notif-bell-pulse` **unique** (240 ms, 1 itération) | 200 / 240 / 240 ms |
| Console Réparation | transitions sobres | `.repair-panel` (base), `.repair-ops-detail` (base), `.repair-gauge-arc` (slow) | 200 / 200 / 240 ms |

### 2.3 États « chargement / actif » conservés (sens explicite)

Ces animations continues portent un **état** (jamais décoratives) et ont une alternative `prefers-reduced-motion` :

- `repair-dot-pulse`, `repair-ops-pulse`, `repair-spark`, `repair-spark-bar` (étape active, santé en alerte) ;
- `animate-spin` (spinner de chargement du bouton, des éditeurs, de la vérification), `animate-pulse` (squelettes, wifi en analyse, étape active en cours) ;
- `a-shimmer`, `a-window-progress` (chargement) ;
- ~~`a-portal-dash` (parcours colis du portail, 12 s) : hors périmètre Lot 8~~ → **retiré au Lot 11** (UI-D-047 : keyframe et règle supprimées de `globals.css`, usage retiré de `portal-package-journey.tsx`).

### 2.4 Retiré au Lot 8

- Animations décoratives au survol : blocs `.a-motion-drive|smoke|coin|lift|stamp|pulse-soft|people|cart|wrench|spark|home|alert|check|chart|gear|doc|idle` et keyframes `a-icon-*` (17), `.a-fx-smoke` / `a-smoke-rise`, `.a-app-glyph` (transitions 480/420/280 ms), `.a-liquid-icon`, `a-ops-idle`.
- Éclair ambiant Thunder Core : `.a-thunder-bolt__icon` (`a-thunder-idle` 2,8 s infinie) et `.a-thunder-bolt__flash` (`a-thunder-flash`) supprimés, y compris le span flash dans `smart-action-dock.tsx` → éclair **statique**.
- Règles Réparation mortes : `.repair-edge-flow`, `.repair-node-pulse`, `.repair-orbit`, `.repair-orbit-slow`, `.repair-flow-runner`, `.repair-flow-node`, `.repair-mission-sweep`, `.repair-mission-sweep-danger`, `.repair-underline-glow` (+ keyframes).
- Doublon `.a-palette-panel` / `.a-palette-overlay` (bloc tardif à 280 ms) : une seule règle de base par classe (la 2ᵉ occurrence dans les feuilles est l'annulation `prefers-reduced-motion`), durées par tokens ; `.a-page-enter` (`app/doc-editor.css`, entrée de page) 280 → 200 ms via `var(--a-dur-base)` / `var(--a-ease-out)` ;
- Pulsation répétée de la cloche (1,6 s × 2) et durées > 250 ms : `a-notif-enter` 480 → 200 ms, `a-notif-enter-p0` 620 → 240 ms, `.repair-panel` 280 → 200 ms, `.repair-ops-detail` 280 → 200 ms, `.repair-gauge-arc` 700 → 240 ms, `.repair-underline-glow` supprimé ; `duration-300/500` Tailwind normalisés en `duration-200` / `duration-[240ms]` (jauges `ResourceGauge`, `MiniGauge` : `duration-500` → `duration-[240ms]`, `motion-reduce:transition-none` conservé ; `FuelGauge` était déjà à 200 ms).

## 3. Interdits

- Rebond, élastique, rotation continue décorative, parallaxe, défilement détourné, carrousel automatique.
- Animation qui masque un état d'erreur, d'échec ou de chargement infini sans indice textuel.
- Animation sur du verre/`backdrop-filter` en défilement dense (coût mémoire sur poste 7,6 Go).

## 4. État actuel

- **Gelés (UI-D-006)** : intro de marque `/login` (`brand-reveal.tsx`, `.a-brand-*`, `.a-entry*` 520/1500 ms), aide `/login` (`.a-help-fade`/`.a-help-rise` 180/220 ms), boule réactive (`dot-field.tsx`, `orb`), splash Electron — détail mesuré dans [../../UI-BRAND-MOTION.md](../../UI-BRAND-MOTION.md).
- ~~**Hors périmètre** : `a-portal-dash` (portails, Lot 11).~~ → **retiré au Lot 11** (UI-D-047) : plus aucune animation décorative infinie hors états autorisés et annexe gelée (cf. §5, mise à jour Lot 11). App X : bloc `prefers-reduced-motion` propre (`.axx-spin`, `.axx-btn`, `.axx-icon-btn`, `.axx-search`, `.axx-chip`, `.axx-row` annulés).
- Aucune bibliothèque d'animation installée (pas de framer-motion) : CSS uniquement. Conserver cette sobriété sauf besoin démontré.
- Réduction : `@media (prefers-reduced-motion: reduce)` dans `globals.css` — blocs explicites par famille (`.a-window-*`, `.a-palette-*`, `.repair-*`, `.a-chart-*`, `.a-notif-*`, `.a-entry*`, outils) + filet global `*, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important }` ; les classes d'entrée sont annulées par `animation: none !important` (contenu immédiatement visible, aucune opacité 0 résiduelle).

## 5. Vérification (Lot 8)

- Sonde `prefers-reduced-motion: reduce` (Playwright `reducedMotion: "reduce"`) sur `/`, `/analytics`, `/repair`, `/thunder` + fenêtres (ADialog, ADrawer) : animations significatives (> 1 ms) en cours **0** sur les 4 écrans (`maxDurMs` 0, aucun infini, aucun texte masqué) ; fenêtres réduites : `animationName: none`, `animationDuration: 0s`, opacité 1, `visibility: visible`, aucun `animationstart`, 0 erreur. Captures `lot-8-reduced-*` dans `lot-8/`.
- Sonde contrat CSS (feuilles de style chargées) : **1 680 règles**, 0 sélecteur mort, 0 keyframe morte, **0 transition > 250 ms** ; `.a-window-veil-in` / `-panel-in` / `-drawer-in` = `0.2s` une itération ; animations finies > 250 ms = 20 règles, toutes dans l'annexe gelée `/login`/splash (`.a-entry*`, `.a-brand-*`, `.a-constellations`, `.a-field-line`, `.a-login-enter`, `.a-auth-boot`) ; animations infinies > 250 ms = 7 règles : 1 gelée (`.a-brand-reveal__inner` 7,5 s) + 5 états autorisés (`a-shimmer` 1,6 s, `repair-dot-pulse` 1,4 s, `repair-spark` 2,4 s, `repair-spark-bar` 1,4 s, `repair-ops-pulse` 2,2 s) + `a-portal-dash` 12 s (portails, Lot 11) ; `.a-palette-panel` / `.a-palette-overlay` = 2 règles chacun (base + annulation `prefers-reduced-motion`).
- Sonde fenêtres (mode normal) : `animationstart` capture `a-window-veil-in` + `a-window-panel-in` (0,2 s, `both` ; dialogue centré cx 720 / cy 450, opacité finale 1 ; confirmation centrée opacité 0→1) et `a-window-drawer-in` 0,2 s (tiroir au bord droit x 928→1440) ; palette : voile 0,2 s + `a-palette-pop` 0,24 s sur `.a-spotlight-panel` ; `Échap` ferme les 4 fenêtres ; 0 erreur.
- Éclair Thunder : sonde `thunderBolt` — 2 éclairs rendus, 0 flash, 0 classe d'icône animée, 0 animation en cours.
- Captures : matrice 4 écrans (`home`, `analytics`, `repair`, `thunder`) × 2 thèmes × 2 langues × 4 largeurs (64 PNG) + 4 captures fenêtres + 4 captures mouvement réduit + 2 captures fenêtres réduites dans `docs/design/captures/referentiel/lot-8/` ; `themeOk`/`langOk` 64/64, 0 débordement horizontal, 0 chevauchement, 0 animation infinie non autorisée sur les captures, 41/64 sans signal (23 `capBad` : 22 hydratation i18n préexistante, 1 KPI 768 px dette shell) ; résultats détaillés dans [RAPPORT-LOT-8-2026-12-22.md](RAPPORT-LOT-8-2026-12-22.md).
- **Mise à jour Lot 11 (UI-D-047)** — sonde contrat CSS re-mesurée après retrait de `a-portal-dash` : **1 686 règles**, 0 transition > 250 ms, statiques : `longTr` 0, `longFin` 19 (annexe gelée `/login` uniquement), **`longInf` 6 = 1 gelée (`a-brand-drift` 7,5 s) + 5 états autorisés** (`a-shimmer` 1,6 s, `repair-dot-pulse` 1,4 s, `repair-spark` 2,4 s, `repair-spark-bar` 1,4 s, `repair-ops-pulse` 2,2 s), `portalDash` false ; tokens `--a-dur-fast/base/slow` = 0,14 / 0,2 / 0,24 s ; mouvement réduit de l'app X (iframe `?embed=1`) : `.axx-spin`, `.axx-btn`, `.axx-icon-btn`, `.axx-search`, `.axx-chip`, `.axx-row` → `animationName: none`, durées 0 s (sonde `g5-probes.json`, `docs/design/captures/referentiel/lot-11/`).
- Limites : validation en mode dev (Turbopack) uniquement sauf build PWA (export statique vérifié au Lot 11) ; `a-portal-dash` ~~et annexe gelée~~ hors périmètre → `a-portal-dash` **retiré au Lot 11** (UI-D-047), annexe gelée `/login`/splash intacte (UI-D-006) ; la course d'hydratation i18n IT (réserve Lot 2) est **traitée au Lot 9** (UI-D-035 locale hydratation-sûre, UI-D-037 garde `ItalianOverlay`) — seuls les `screens` `home` et `thunder` sont re-mesurés au Lot 9 (`/analytics` et `/repair` non rejoués en mouvement réduit, aucun CSS mouvement modifié).
