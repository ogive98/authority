# Rapport Lot 2 — Surfaces Premium Glass — 2026-12-21

**Statut :** terminé (2026-12-21) — sous réserve héritée (course d'hydratation i18n préexistante, voir § Écarts restants)
**Périmètre :** AUTHORITY legacy (`apps/web` + référentiel)
**Dépend de :** [RAPPORT-LOT-1-2026-12-21.md](RAPPORT-LOT-1-2026-12-21.md), [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## Fait

- **Recette Premium Glass graphite** dans `globals.css`, pilotée par tokens `--a-glass-*` :
  - clair : dégradé `160deg` `rgb(255 255 255 / .88 → .76 → 250 250 251 / .84)`, strong `.97`, bordures `rgb(255 255 255 / .72/.82)`, reflet `rgb(255 255 255 / .9)`, `blur 18 px` / `strong 28 px` / `veil 8 px`, `saturate 150 %`, ombres `--a-shadow-glass` (contact + cadre) et `--a-shadow-glass-tile` ;
  - sombre : dégradé `rgb(39 39 44 / .86 → 24 24 27 / .78 → 19 19 22 / .86)`, strong `.97/.96/.97`, bordures `rgb(255 255 255 / .10/.13)`, reflet `rgb(255 255 255 / .08)`, `saturate 140 %`, ombres noires ;
  - voile de fenêtre : assombrit **et** floute — `rgb(14 14 16 / .42)` + `blur(8px)` en clair, `rgb(4 4 6 / .56)` + `blur(8px)` en sombre ; voile de repli `.56` / `.68`.
- **Surfaces flottantes uniquement, zéro calque de flou sur le contenu dense** (UI-D-012) : `.a-glass-tile`, `.a-glass-card` (tuiles d'accueil, cartes Mission Control) et `.a-pill` (pastilles de navigation) portent la recette verre **sans `backdrop-filter`** (dégradé + reflet + bord + ombre, mesurés AA) ; le token `--a-glass-blur-tile` est supprimé. Seuls `.a-glass` (standard, 18 px), `.a-glass-strong` (menus, dialogues, tiroirs, combobox, nav basse mobile, 28 px), `.a-glass-veil` (voile, 8 px) et `.a-appbar` hors scène portent un flou. Cap mobile ≤ 767 px : `10 / 16 / 6 px`.
- **Header desktop sans voile ni flou** : correctif du piège de déduplication Turbopack/Lightning — `.a-spectra-stage .a-appbar` ne contenait plus que `-webkit-backdrop-filter: none` (la déclaration standard était supprimée au build), le header héritait donc `blur(28px) saturate(1.5)` sur toute la largeur. Jumeau `-webkit-` retiré → `backdrop-filter: none` calculé.
- **Modes de surface assainis** : modes morts `ghost` / `patch` supprimés (variables et blocs) ; `glass` (défaut) porte la recette, `solid` et `minimal` héritent des tokens opaques du thème et forcent `backdrop-filter: none` sur toutes les classes verre ; les défauts hors mode `glass` sont opaques (`#ffffff` / `#18181b`).
- **Repli opaque** hors `@layer` (couvre aussi `.a-pill`, non layerisé) pour `@supports not (backdrop-filter…)` et `@media (prefers-reduced-transparency: reduce)` : surfaces `--a-glass-fallback` (`--a-surface-2`), voile `--a-glass-veil-solid`, aucun flou.
- **Fallback visuel des modes** : `.a-rail-group { background }` mort retiré ; `.a-pill` réécrit avec les tokens verre.
- **Overlays** : `ADialog` → overlay `a-glass-veil` + contenu `a-glass-strong` (sans `shadow-[...]` utilitaire, l'ombre vient du token) ; `AConfirmDialog`, `ADrawer`, `ACombobox`, `UserMenu` retirent l'ombre utilitaire redondante ; `MobileBottomNav` passe en `a-glass-strong` (flotte au-dessus du contenu qui défile).
- **Accueil** : tuiles KPI non-héro en `.a-glass-tile` (la tuile héro reste le dégradé graphite `--a-kpi-hero-*`) ; `HomeDeliveryWidget` : pastilles de suivi migrées des tokens supprimés `--a-c*` vers `--a-accent / --a-info / --a-fg-subtle / --a-fg-muted` (reliquat Lot 1 corrigé).
- **Contraste sur verre** : `--a-accent-muted` clair ramené de `.26` à `.22` (réserve Lot 1 soldée) → accent ≥ 4,75:1 mesuré sur toutes les surfaces de verre.
- **Galerie `/dev/tokens`** : section « Premium Glass » (démo tuile / strong / standard / pilule, voile + strong, liste des tokens).
- **Non touchés volontairement** : bloc gelé `.a-auth-*` (UI-D-006), `[data-portal="sa"]`, polices (Lot 3), structure shell (Lot 9), moteur de focus des overlays (Lot 4), `.a-card` / `.a-glass-*` hors périmètre.

## Fichiers

- Créés : `docs/design/captures/referentiel/lot-2/` (64 captures PNG + `probes.json` + `hydration-race.json` + `perf-sales-recheck.json`), `docs/design/referentiel/RAPPORT-LOT-2-2026-12-21.md`.
- Modifiés (code) : `apps/web/src/app/globals.css`, `apps/web/src/app/dev/tokens/page.tsx`, `apps/web/src/components/a/a-dialog.tsx`, `apps/web/src/components/a/a-confirm-dialog.tsx`, `apps/web/src/components/a/a-drawer.tsx`, `apps/web/src/components/a/a-combobox.tsx`, `apps/web/src/components/shell/user-menu.tsx`, `apps/web/src/components/shell/mobile-bottom-nav.tsx`, `apps/web/src/components/shell/home-widgets.tsx`, `apps/web/src/components/shell/home-delivery-widget.tsx`.
- Modifiés (docs) : `docs/design/referentiel/DESIGN-TOKENS.md`, `PREMIUM-GLASS-SYSTEM.md`, `UI-DECISIONS.md`, `UI-TRANSFORMATION-ROADMAP.md`, `UI-IMPLEMENTATION-STATUS.md`, `README.md`.
- Supprimés : aucun.

## Décisions

- UI-D-011 (owner-delegated, Lot 2) : recette Premium Glass chiffrée (dégradés, bordures, reflets, ombres, flous, saturate) et `--a-accent-muted` clair `.22`.
- UI-D-012 (owner-delegated, Lot 2) : tuiles/cartes/pastilles **sans** `backdrop-filter` (coque plate) ; suppression de `--a-glass-blur-tile` ; cap mobile `10/16/6 px` ; modes morts `ghost`/`patch` retirés ; header desktop sans voile.
- UI-D-013 (owner-delegated, Lot 2) : voile = assombrit + floute ; repli opaque hors `@layer` (`@supports` + `prefers-reduced-transparency`) ; règle de build « jamais de jumeau `-webkit-backdrop-filter` à côté de `backdrop-filter` » ; méthode de preuve par échantillonnage de pixels rendus.

## Preuves (gates G1–G7)

| Gate | Vérification | Résultat |
|---|---|---|
| G1 | `cd apps/web && npx tsc --noEmit -p tsconfig.json` ; `npx eslint` sur les 9 fichiers TSX modifiés ; `node scripts/design-lint-hex.mjs` (depuis `apps/web`) | 0 erreur ; `design-lint-hex: OK — no raw hex / forbidden chrome tokens in a+shell` |
| G2 | Docs / décisions / statut / roadmap / README | à jour au 2026-12-21 |
| G3 | 64 captures réelles `docs/design/captures/referentiel/lot-2/lot-2-<écran>-<clair\|sombre>-<fr\|it>-<largeur>.png` : accueil / paramètres / tokens / dialogue (ADialog ouvert) × clair+sombre × FR+IT × 1440×900, 1280×720, 768×1024, 390×844 | 64/64 thème et langue réellement appliqués (`data-theme`, `lang`), 0 débordement horizontal, 0 chevauchement header/aside/main, dégradé verre présent, 63/64 sans aucune erreur console/page/hydratation |
| G3 | Réserve 768 px (préexistante) | 4 captures accueil 768 (`kpiCut=4`) : rail + dock Spectra ouverts écrasent la colonne — dette shell Lot 9, non aggravée par le verre |
| G3 | Réserve héritée i18n | 1 capture (`lot-2-accueil-clair-it-768.png`) : `pageerror` « Hydration failed… server rendered text didn't match the client » (AButton traduit FR→IT, voir Écarts) — course d'hydratation préexistante, hors verre |
| G4 | 28 probes `probes.json` : 7 routes (`/`, `/settings`, `/delivery/crates`, `/sales`, `/analytics`, `/documents`, `/dev/tokens`) × 4 contextes (clair FR 1440, sombre FR 1440, clair IT 1440, sombre IT 390) | 0 erreur console/hydratation, `scrollWidth = clientWidth`, 0 chevauchement, 0 KPI coupé ; 27/28 sans `pageerror` — 1 `/documents` clair IT 1440 : même course d'hydratation i18n préexistante |
| G4 | Tableaux denses | `/documents` : 1 `<table>`, 32 lignes — `tablesBlur = 0` dans les 4 contextes ; aucun élément visible flouté sur `/`, `/settings`, `/delivery/crates`, `/sales`, `/analytics`, `/documents` (desktop ET 390 hors nav basse mobile `a-glass-strong` 16 px) |
| G4 | Éléments floutés visibles (captures) | 0 sur accueil/paramètres desktop ; dialogue : voile 8 px + dialogue 28 px ; `/dev/tokens` : démo (strong 28, standard 18, voile 8, puce strong 28) ; accueil 390 : nav basse 16 px |
| G5 | Contraste **mesuré sur pixels rendus** (verre réel, descendants masqués, fond échantillonné, palette résolue comparée) | clair : pastille 4,79 (accent) · tuile 4,78 · carte 4,75 · dialogue strong 4,78 ; sombre : pastille 5,46 (`fg-subtle`) · tuile 5,27 · carte 5,26 · dialogue strong 5,07 — **8/8 AA** (table complète dans DESIGN-TOKENS §3.3) |
| G5 | Modes de surface (probe `glassModes`) | `glass` : dégradé + reflet, pastille/tuile/carte `backdrop-filter: none`, strong `blur(28px) saturate(1.5)` ; `solid` : `rgb(255,255,255)` opaque, aucun dégradé, aucun filtre ; `minimal` : `rgb(244,244,245)`, reflet off ; tokens `blur 18/28/8 px`, `saturate 150 % / 140 %`, fallback `#fff` / `#18181b` |
| G5 | `prefers-reduced-transparency: reduce` (CDP `Emulation.setEmulatedMedia`) | `matches=true` ; clair : pastille/tuile/carte/strong `rgb(255,255,255)`, dégradé `none`, filtre `none`, voile `rgba(14,14,16,.56)` sans flou ; sombre : `rgb(24,24,27)`, voile `rgba(4,4,6,.68)` — opaques |
| G5 | Repli `@supports not` (CSSOM) | deux blocs présents : `@supports not ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px)))` et `@media (prefers-reduced-transparency: reduce)`, sélecteurs `.a-glass, .a-glass-strong, .a-appbar, .a-glass-tile, .a-glass-card, .a-pill` → `background: var(--a-glass-fallback); backdrop-filter: none;` et `.a-glass-veil` → `--a-glass-veil-solid` |
| G5 | Clavier / dialogue (`/dev/primitives` 1440) | ouverture : `dialog=true`, focus à l'intérieur, `backdrop blur(28px) saturate(1.5)`, reflet + ombre strong, voile `rgba(14,14,16,.42)` + `blur(8px)` ; Échap : dialogue et voile démontés ; focus rendu à `BODY` (comportement Radix contrôlé sans `Dialog.Trigger` — préexistant, moteur de focus au Lot 4) ; 0 erreur console (clair et sombre) |
| G5 | Défilement (poste cible 7,6 Go, Chromium headless, **serveur dev**, 1440×900, `scrollTop += 48`/frame) | `/documents` (32 lignes, 3 251 px, 68 frames) : clair 16,66 ms moy. / p95 17,8 / max 18,2 / 0 frame > 33 ms ; sombre 16,66 / 17,7 / 21,8 / 0 ; 0 élément flouté visible pendant le défilement. `/sales` sombre 16,21 ms ; clair : 1 outlier 1 287 ms (compilation dev) non reproduit — re-mesure 3 passes `perf-sales-recheck.json` : 15,9 / 16,7 / 22,0 ms moy., 0–1 frame > 33 ms |
| G6 | Routes témoins (7 routes × 4 contextes) + rôle/permissions inchangés (aucun changement backend, aucun changement de route) | OK (28 probes) |
| G7 | Rapport daté + statut mis à jour + prochain « go » explicite | ce document ; statut à jour ; CI GitHub non vérifiable (facturation) — aucune CI déclarée verte |

## Écarts restants

- **Course d'hydratation i18n préexistante (IT)** : `AButton` traduit ses enfants texte via `useUiT()` (`lib/i18n/route-labels.ts:171`) qui lit `useLocaleStore` ; le SSR rend toujours le FR par défaut, `LocaleHydrator` (`components/i18n/locale-hydrator.tsx:15`) réhydrate la locale après hydratation et `prefs-hydrator` applique `ui.locale` USER. Si une frontière Suspense interne s'hydrate après ces effets, le client rend l'IT sur un HTML serveur FR → « Hydration failed… » puis régénération client. Taux mesuré (`hydration-race.json`, rechargements complets) : FR 0/8, IT `/documents` 1/12, IT `/` 768 0/10, IT `/` sombre 390 0/10. **Antérieur au Lot 2** (aucun fichier i18n/hydratation touché ; le Lot 2 ne modifie que CSS/classes ; 63/64 captures et 27/28 probes sans erreur). À traiter dans un lot dédié i18n/hydratation (ou au Lot 6/9), pas en Lot 2.
- Focus rendu à `BODY` après Échap sur `ADialog` contrôlé sans `Dialog.Trigger` : comportement Radix existant, reporté au Lot 4 (moteur de fenêtres).
- Dette shell 768–1279 px (rail + dock ouverts) : hors Lot 2, Lot 9.
- Défilement mesuré en mode dev (Turbopack) : un outlier de compilation sur `/sales` n'est pas reproduit en re-mesure ; une passe sur build de production reste souhaitable (hors périmètre Lot 2).
- `--a-warning` (`#f0b400`) en texte direct sur blanc reste à éviter (`--a-warning-fg`).
- CI GitHub non vérifiable (facturation compte) — aucune CI déclarée verte.
- `prefers-reduced-transparency` non testé sur Firefox/Safari réels (émulation CDP Chromium + inspection CSSOM).

## Statut mis à jour dans UI-IMPLEMENTATION-STATUS.md

oui.

## Go Lot 3 attendu

oui — typographie Geist / Geist Mono auto-hébergées, échelle, chiffres tabulaires, sur « go » explicite du propriétaire.
