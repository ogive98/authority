# Rapport Lot 1 — Fondations tokens Graphite — 2026-12-21

**Statut :** terminé (2026-12-21)
**Périmètre :** AUTHORITY legacy (`apps/web` + référentiel)
**Dépend de :** [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md), [DESIGN-TOKENS.md](DESIGN-TOKENS.md), [UI-DECISIONS.md](UI-DECISIONS.md)
**Utilisé par :** [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md), [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md)

## Fait

- Tokens Graphite en 3 couches dans `globals.css` : primitives `--g-*` (graphite, encre, lime, cyan, sémantiques, graphite profond) → sémantiques `--a-*` (clair + sombre) → token composant `--a-kpi-hero-from/to`.
- Accent : `--a-accent` = lime fonctionnel (`#4d7c0f` clair AA / `#c7f33c` sombre), `--a-accent-fg` `#ffffff` / `#111113` ; cyan = `--a-info` + `--a-chart-sky` ; focus encre en clair, lime en sombre ; `--a-lime` pour les repères sur graphite profond (UI-D-009).
- Retrait complet des 4 palettes Spectra (UI-D-005 confirmée) : blocs `[data-palette]`, `--a-c1..c4`, `--a-pv-*`, état `palette` + popover du rail, attribut `data-palette` du layout, nettoyage du script de boot.
- `authority-prefs` version 6 : migration `delete s.palette`, thème clair par défaut conservé.
- Accueil : tuile héro graphite profond (`--a-kpi-hero-*`), pastilles lime/cyan/neutre, avatar accent.
- Galerie `/dev/tokens` : primitives Graphite, accent lime/cyan/neutre, mention cible Geist (Lot 3).
- Ajustements AA : `--a-fg-subtle` clair `#64646c` (≥ 4,71:1 sur toutes les surfaces), `--a-danger-fg` `#c12b30`, `--a-warning-fg` `#8a5200`.
- Non touchés volontairement : bloc gelé `.a-auth-*` (UI-D-006), `[data-portal="sa"]`, rayons/ombres/tokens de verre (Lot 2), polices (Lot 3), classes `.a-spectra-*` et noms `--a-title-blue*` (dette de nommage, UI-D-010).

## Fichiers

- Créés : `docs/design/captures/referentiel/lot-1/*` (48 captures PNG + `probes.json`), `docs/design/referentiel/RAPPORT-LOT-1-2026-12-21.md`.
- Modifiés (code) : `apps/web/src/app/globals.css`, `apps/web/src/stores/prefs-store.ts`, `apps/web/src/components/shell/sidebar.tsx`, `apps/web/src/components/shell/home-widgets.tsx`, `apps/web/src/app/layout.tsx`, `apps/web/src/app/dev/tokens/page.tsx`.
- Modifiés (docs) : `docs/design/referentiel/DESIGN-TOKENS.md`, `UI-DECISIONS.md`, `UI-TRANSFORMATION-ROADMAP.md`, `UI-IMPLEMENTATION-STATUS.md`, `README.md`.
- Supprimés : aucun.

## Décisions

- UI-D-005 : **confirmée** par le « go » propriétaire du 2026-12-21 (retrait des palettes).
- UI-D-009 (owner-delegated, Lot 1) : rôle des accents lime / cyan / neutre, focus par thème.
- UI-D-010 (owner-delegated, Lot 1) : primitives `--g-*`, token héro, dette de nommage différée.

## Preuves (gates G1–G7)

| Gate | Vérification | Résultat |
|---|---|---|
| G1 | `npx tsc --noEmit -p tsconfig.json` ; ESLint sur les 5 fichiers TS modifiés ; `node scripts/design-lint-hex.mjs` | 0 erreur ; lint « no raw hex / forbidden chrome tokens in a+shell » OK |
| G1 | Grep résiduel `data-palette`, `--a-c1`, `--a-pv-`, `PALETTE_SWATCHES`, `PaletteRing` | aucun résidu (hors `delete s.palette` de migration et homonymes command-palette) |
| G2 | Docs / décisions / statut / roadmap / README | à jour au 2026-12-21 |
| G3 | 48 captures réelles `docs/design/captures/referentiel/lot-1/lot-1-<écran>-<clair\|sombre>-<fr\|it>-<largeur>.png` : accueil / paramètres / tokens × clair+sombre × FR+IT × 1440×900, 1280×720, 768×1024, 390×844 | 48/48 thème et langue réellement appliqués (`data-theme`, `lang`), 0 erreur console/page/hydratation, 0 débordement horizontal, 0 chevauchement header/aside/main, `data-palette` absent |
| G3 | Réserve 768 px | 4 captures accueil 768 (`kpiCut=4`) : rail + dock Spectra ouverts simultanément écrasent la colonne principale — **dette shell préexistante, layout non modifié au Lot 1**, reportée au Lot 9 (voir réserves) |
| G4 | 24 probes `probes.json` : 6 routes (`/`, `/settings`, `/delivery/crates`, `/sales`, `/analytics`, `/dev/tokens`) × 4 contextes (clair FR 1440, sombre FR 1440, clair IT 1440, sombre IT 390) | 0 erreur console/page/hydratation, `scrollWidth = clientWidth`, 0 chevauchement, 0 KPI coupé ; accent calculé `#4d7c0f` / `#c7f33c`, focus `#141416` / `#c7f33c` |
| G5 | Contrastes WCAG 2.2 | table complète dans [DESIGN-TOKENS.md](DESIGN-TOKENS.md) §3.3 — toutes les paires texte/fond ≥ 4,5:1, indicateurs ≥ 3:1 |
| G5 | Clavier : Ctrl+K → dialog ouvert, `.a-palette-input` focus, Échap → fermé, focus rendu au body | OK, 0 erreur console |
| G5 | `prefers-reduced-motion: reduce` | `matches=true`, `.a-stagger-in` durée `1e-05s` (animation neutralisée) |
| G6 | Routes clés sans erreur ni régression ; rôle/permissions inchangés (aucun changement backend) | OK (24 probes) |
| G7 | Rapport daté + statut mis à jour + prochain « go » explicite | ce document ; statut à jour |

## Écarts restants

- Dette shell 768–1279 px (rail + dock ouverts) : hors périmètre Lot 1, à traiter au Lot 9.
- Dette de nommage : classes `.a-spectra-*`, `--a-title-blue*` conservées ; `--a-spectre*` conservé comme teinte neutre.
- `--a-warning` (`#f0b400`) reste à éviter en texte direct sur blanc (utiliser `--a-warning-fg`).
- CI GitHub non vérifiable (facturation compte) — aucune CI déclarée verte.
- `prefers-reduced-transparency` et recette du verre : Lot 2.

## Statut mis à jour dans UI-IMPLEMENTATION-STATUS.md

oui.

## Go Lot 2 attendu

oui — surfaces Premium Glass (recette verre graphite clair/sombre, surfaces flottantes uniquement, fallback opaque, `prefers-reduced-transparency`), sur « go » explicite du propriétaire.
