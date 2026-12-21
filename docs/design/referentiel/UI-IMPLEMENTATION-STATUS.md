# UI Implementation Status — suivi réel

**Statut :** état constaté au 2026-12-21 (Lot 0 + **Lot 1**) — **une règle documentée n'est pas une fonctionnalité implémentée**
**Date :** 2026-12-21
**Périmètre :** AUTHORITY legacy
**Dépend de :** [UI-INVENTORY.md](UI-INVENTORY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)
**Utilisé par :** revues, rapports de lot

## 1. État par surface vs cible Graphite

Cible Graphite = **fondations tokens implémentées (Lot 1)** : primitives `--g-*`, sémantiques `--a-*` Graphite, accent lime + cyan, palettes Spectra retirées. **Polices, surfaces verre, shell et modules : non commencés** (Lots 2+).

| Surface | État réel du code (2026-12-21) | Écart avec la cible Graphite | Lot |
|---|---|---|---|
| Shell web (header, rail, fil d'Ariane, dock) | **Spectra brique 1** (`20c2400`) + **tokens Graphite Lot 1** : accent lime/cyan appliqué, 4 palettes et popover palettes retirés (`authority-prefs` v6) | Structure shell Spectra, typo, verre | 2–3, 9 |
| Accueil `/` (Mission Control) | **Spectra brique 2** (`3a2f12a`) + **tokens Graphite Lot 1** : tuile héro graphite (`--a-kpi-hero-*`), pastilles lime/cyan, avatars accent | Verre, typo, refonte shell | 2–3, 9 |
| Autres pages `(shell)/*` (96 pages) | Héritent des tokens Graphite (Lot 1) via `--a-*` — **pas de refonte de layout** ; 21 modules visibles au rail sur 34 activés | Refonte complète par vagues | 10 |
| `/login` + intro de marque + boule | Legacy Outfit/teal (décision 2026-11-25), **gelé** | Gel (UI-D-006) | 10 ? |
| Splash Electron | Legacy boule + étapes de boot, **gelé** | Gel (UI-D-006) | 10 ? |
| `/setup/license`, `/invite`, `/verify` | Styles hérités, non audités | À refondre | 10 |
| Portail web client/fournisseur (22 pages) | Styles hérités (`components/portal/*`), non audités | À refondre | 11 |
| Portail employé web (12 pages) | Styles hérités (`employee-portal-shell.tsx`), non audités | À refondre | 11 |
| PWA `apps/portal-pwa` | Styles propres (Outfit + JetBrains), Radix dialog | À aligner | 11 |
| AUTHORITY X | App Vite/React + overlay web, styles propres (`styles.css`) | À aligner | 11 |
| Thunder Core `/thunder` | 7 composants, overlay de boot, menu santé | À refondre | 9 |
| Ctrl+K / palette | `ACommandPalette` + hôte, fonctionnel | À refondre | 11 |
| Overlays (`ADrawer` 65 fichiers, `ADialog` 12, `AConfirmDialog` 9, `AContextPanel` 18 + 7 manuels) | Plusieurs moteurs coexistent, non audités (focus, voile, scroll) | Moteur unique | 4 |
| Galerie `/dev/*` (13 pages) | Existe — `/dev/tokens` migré **Graphite** au Lot 1 (primitives, accent lime/cyan/neutre, mention cible Geist) | À mettre à jour à chaque lot | 6 |
| Graphiques | SVG faits main (`analytics/charts.tsx`, jauges, donuts) ; `--a-chart-sky` = cyan (Lot 1) | Palette + contrats | 7 |
| Iconographie | Lucide uniquement | Audit tailles/aria | 5 |
| Typographie | Inter + JetBrains Mono + Outfit (login) ; `inter-latin-var.woff2` non suivi par git | Geist + Geist Mono | 3 |

## 2. Journal des preuves (vérifiées)

| Date | Preuve | Résultat |
|---|---|---|
| 2026-12-19 | `20c2400` — shell + accueil Spectra | commit sur `main` |
| 2026-12-21 | `3a2f12a` — audit Spectra (livraison visible par défaut, KPI accueil, dock, fil d'Ariane FR/IT, hydratation) | `tsc` 0, ESLint 0, 12 routes sans erreur console/hydratation, captures clair/sombre accueil/Livraison/Paramètres |
| 2026-12-21 | Correctif livraison : réglage société DEMO `ops.*.hide_delivery=false` via API gardée + seed | `/me/registry` inclut Livraison, `/delivery/crates` OK |
| 2026-12-21 | Lot 0 — audit + référentiel | 19 documents créés, 2 mis à jour, 0 ligne de code applicatif modifiée |
| 2026-12-21 | **Lot 1 — fondations tokens Graphite** (`globals.css`, `prefs-store.ts` v6, `sidebar.tsx`, `home-widgets.tsx`, `layout.tsx`, `/dev/tokens`, docs) | `tsc` 0, ESLint 0, `design-lint-hex` OK ; 48 captures réelles (3 écrans × 2 thèmes × 2 langues × 4 largeurs, thème/langue vérifiés) dans `docs/design/captures/referentiel/lot-1/` ; 24 probes (6 routes × 4 contextes) : 0 erreur console/page/hydratation, 0 débordement horizontal, 0 chevauchement header/aside/main, 0 KPI coupé, `data-palette` absent, accent `#4d7c0f` (clair) / `#c7f33c` (sombre) ; clavier Ctrl+K (focus entrée, Échap, retour) OK ; `prefers-reduced-motion` neutralise `.a-stagger-in` — [RAPPORT-LOT-1](RAPPORT-LOT-1-2026-12-21.md) |

## 3. Réserves connues

- CI GitHub bloquée par la facturation du compte (validation distante impossible) — ne jamais déclarer une CI verte sans `gh run watch`.
- Aucune vérification visuelle n'a encore été faite sur : portails web/PWA, X, Electron, Thunder, modules hors accueil/Livraison/Paramètres.
- **Dette shell 768 px (préexistante, hors Lot 1)** : entre 768 et 1279 px, le rail Spectra et le dock Smart Actions restent tous deux ouverts (`md:flex`) et écrasent la colonne principale (KPI coupés sur `/`). Aucun layout n'a été modifié au Lot 1 ; à traiter au Lot 9 (navigation/shell) ou lors du Lot 2 si le verre aggrave le symptôme.
- Préférences serveur `ui.theme` / `ui.locale` (source USER) : elles priment sur le localStorage à chaque chargement de page (comportement voulu par `prefs-hydrator.tsx`). Les bascules de thème/langue en session modifient donc ces réglages utilisateur (API `PUT /api/v1/settings`) ; les preuves du Lot 1 les ont pilotées puis restaurées à `light` / `fr-TN`.
- Fichiers hors périmètre UI laissés non stagés à l'état pré-existant : `apps/electron/src/main.js`, `apps/web/src/app/fonts/NOTICE.txt`, `apps/web/src/components/brand/brand-login-frame.tsx`, `apps/web/src/app/fonts/inter-latin-var.woff2` (non suivi), 3 icônes `apps/portal-pwa/public/icons/*`.
