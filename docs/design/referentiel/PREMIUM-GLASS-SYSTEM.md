# Premium Glass System

**Statut :** implémenté (Lot 2, 2026-12-21) — recette verre en vigueur dans `globals.css` (tokens `--a-glass-*`) ; classes du shell renommées `.a-shell-*` au Lot 9 (2026-12-22)
**Date :** 2026-12-21
**Périmètre :** surfaces vitrées de toutes les interfaces AUTHORITY legacy
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md), [NAVIGATION-AND-INTERACTION-SYSTEM.md](NAVIGATION-AND-INTERACTION-SYSTEM.md)

## 1. Principe

Le verre (graphite) donne la **profondeur** sans sacrifier la lisibilité : gradients subtils, reflets contrôlés (liseré clair en haut), transparence maîtrisée, flou limité. Objectif : élégant, moderne, minimaliste, premium — jamais décoratif au détriment de la lecture.

## 2. Règles obligatoires

1. **Surfaces flottantes uniquement** : header en pilules, rail latéral en cartes, overlays/fenêtres, menus, panneaux contextuels, tuiles d'accueil. **Jamais de verre derrière un tableau dense** ni sous un texte dense sans preuve de contraste.
2. **Recette type** : fond en dégradé linéaire doux (2–3 arrêts, opacité ~0,6–0,9), `backdrop-filter: blur()` borné, liseré interne clair, ombre portée discrète en deux niveaux (cadre + contact). Les valeurs chiffrées vivent dans les tokens, pas dans les composants.
3. **Fallback opaque** : chaque surface vitrée doit rester lisible si `backdrop-filter` est indisponible ou désactivé (surface solide équivalente). `prefers-reduced-transparency` → fallback.
4. **Budget performance** : poste cible ~7,6 Go de RAM — flou limité aux surfaces flottantes, jamais sur des listes/tableaux qui défilent ; mesurer le défilement sur le poste réel avant de généraliser (règle héritée de `globals.css`/D294).
5. **Thèmes** : recette claire et recette sombre distinctes ; le verre sombre garde un texte à contraste mesuré.
6. **Pas de sur-empilement** : pas plus de deux niveaux de verre superposés visibles à la fois (ex. overlay de verre sur un header de verre déjà flouté : préférer un voile sombre uniforme pour le backdrop).
7. Pas de grandes zones colorées ; le lime/cyan restent des accents, jamais un fond de verre pleine page.

## 3. Backdrop des fenêtres

Le voile derrière une fenêtre active assombrit **et** floute (comportement de référence : Thunder Control — à étudier avant de figer, voir [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md)). La fenêtre active reste nette, lisible et détachée.

Implémenté au Lot 2 : `.a-glass-veil` = teinte `--a-glass-veil` (`rgb(14 14 16 / .42)` clair, `rgb(4 4 6 / .56)` sombre) + `blur(var(--a-glass-blur-veil))` (8 px, 6 px ≤ 767 px) ; la fenêtre porte `.a-glass-strong` (28 px, opaque à 97 %). Le moteur commun de fenêtres (pile, focus, scroll lock) reste le Lot 4.

## 4. État actuel (Lot 2, 2026-12-21)

- **Tokens** (dans `globals.css`, source de vérité) :
  - défauts hors mode `glass` : opaques (`#ffffff` clair / `#18181b` sombre), `blur 0`, `saturate 100 %`, reflet transparent, fallback `--a-surface-2` ;
  - `[data-theme="light"][data-surface="glass"]` : dégradé `160deg` `rgb(255 255 255 / .88 → .76 → 250 250 251 / .84)`, strong `.97`, bordures `rgb(255 255 255 / .72/.82)`, reflet `rgb(255 255 255 / .9)`, `blur 18 / strong 28 / veil 8 px`, `saturate 150 %`, voile `.42` / repli `.56`, `--a-shadow-glass` et `--a-shadow-glass-tile` ;
  - `[data-theme="dark"][data-surface="glass"]` : dégradé `rgb(39 39 44 / .86 → 24 24 27 / .78 → 19 19 22 / .86)`, strong `.97/.96/.97`, bordures `.10/.13`, reflet `.08`, `saturate 140 %`, voile `.56` / repli `.68`, ombres noires deux niveaux ;
  - `solid` : `--a-glass-bg* = --a-surface-2`, `--a-shadow-glass = --a-shadow-panel`, `--a-shadow-glass-tile = --a-shadow-card`, aucun filtre ; `minimal` : `--a-surface-1/2`, ombres `none`, aucun filtre, aucun reflet. Modes `ghost` / `patch` supprimés (morts).
  - Cap mobile ≤ 767 px : `--a-glass-blur 10 px`, `-strong 16 px`, `-veil 6 px`.
- **Classes** :
  - `.a-glass-tile`, `.a-glass-card`, `.a-pill` : verre **sans `backdrop-filter`** (dégradé + reflet + bord + ombre) — posés sur coque plate, un flou y serait invisible et coûterait un backdrop root par surface ;
  - `.a-glass` : standard 18 px (surfaces flottantes sur coque plate, démo `/dev/tokens`) ;
  - `.a-glass-strong` : 28 px + ombre `--a-shadow-glass` — `ADialog`, `AConfirmDialog`, `ADrawer`, `ACombobox`, `UserMenu`, `MobileBottomNav` ;
  - `.a-glass-veil` : voile de modale (assombrit + floute) — `ADialog.Overlay` ;
  - `.a-appbar` : verre dans `.a-shell-stage` (ex-`.a-spectra-stage`, renommé au Lot 9), neutralisé par `.a-shell-stage .a-appbar { backdrop-filter: none }` (header desktop transparent, sans voile).
- **Repli** (fin de `globals.css`, hors `@layer` pour primer sur `.a-pill`) : `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` et `@media (prefers-reduced-transparency: reduce)` → surfaces `--a-glass-fallback` (`--a-surface-2`), voile `--a-glass-veil-solid`, `backdrop-filter: none`. Vérifié par émulation CDP et inspection CSSOM (`probes.json`).
- **Piège de build** : ne jamais écrire `backdrop-filter` et `-webkit-backdrop-filter` dans la même règle (Turbopack/Lightning déduplique et ne garde que le préfixé, ignoré ensuite par la cascade) — commenté dans `globals.css`.
- **Contraste mesuré sur pixels rendus** (Lot 2, `probes.json`) : toutes les paires texte/verre ≥ 4,5:1 (détail dans [DESIGN-TOKENS.md](DESIGN-TOKENS.md) §3.3).
- **Performance** : 0 élément flouté visible sur `/documents` (tableau 32 lignes), `/sales`, `/analytics`, `/settings`, `/delivery/crates` ; défilement `/documents` ~16,7 ms/frame (dev, headless) ; seul le contenu flottant (menus, dialogues, nav basse mobile, démo tokens) porte un flou.
- **Hors périmètre (lots suivants)** : recette verre du shell = **Lot 9** (coque `.a-shell-stage` / `.a-shell-frame` : stage `--a-canvas` + padding 20/28 px ≥ 768, cadre `.a-surface-2` rayon 36 px → 28 px < 768 ; header `.a-appbar` toujours sans flou ; dock tiroir et rail en cartes `a-pill`/verre sans `backdrop-filter`) ; moteur unique de fenêtres = Lot 4 (livré) ; portails/PWA/X = Lot 11.
