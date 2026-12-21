# UI Implementation Status — suivi réel

**Statut :** état constaté au 2026-12-21 (Lot 0) — **une règle documentée n'est pas une fonctionnalité implémentée**
**Date :** 2026-12-21
**Périmètre :** AUTHORITY legacy
**Dépend de :** [UI-INVENTORY.md](UI-INVENTORY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)
**Utilisé par :** revues, rapports de lot

## 1. État par surface vs cible Graphite

Cible Graphite = **0 % implémentée** (aucun token, aucune police, aucune surface Graphite dans le code).

| Surface | État réel du code (2026-12-21) | Écart avec la cible Graphite | Lot |
|---|---|---|---|
| Shell web (header, rail, fil d'Ariane, dock) | **Spectra brique 1** livrée (`20c2400`) : canevas gris, coque arrondie, header 3 pilules, rail en cartes, 4 palettes | Direction, palettes, typo, verre | 1–3, 9 |
| Accueil `/` (Mission Control) | **Spectra brique 2** livrée : carte identité, bandeau KPI (héro 2 col. + 3 tuiles), widget Caisses & carburant ; correctifs audit `3a2f12a` | Idem + glass accueil | 1–3, 9 |
| Autres pages `(shell)/*` (96 pages) | Héritent des tokens Spectra (rayons, surfaces, accents) — **pas de refonte de layout** ; 21 modules visibles au rail sur 34 activés | Refonte complète par vagues | 10 |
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
| Galerie `/dev/*` (13 pages) | Existe — vitrine `a/*` | À mettre à jour à chaque lot | 6 |
| Graphiques | SVG faits main (`analytics/charts.tsx`, jauges, donuts) | Palette + contrats | 7 |
| Iconographie | Lucide uniquement | Audit tailles/aria | 5 |
| Typographie | Inter + JetBrains Mono + Outfit (login) ; `inter-latin-var.woff2` non suivi par git | Geist + Geist Mono | 3 |

## 2. Journal des preuves (vérifiées)

| Date | Preuve | Résultat |
|---|---|---|
| 2026-12-19 | `20c2400` — shell + accueil Spectra | commit sur `main` |
| 2026-12-21 | `3a2f12a` — audit Spectra (livraison visible par défaut, KPI accueil, dock, fil d'Ariane FR/IT, hydratation) | `tsc` 0, ESLint 0, 12 routes sans erreur console/hydratation, captures clair/sombre accueil/Livraison/Paramètres |
| 2026-12-21 | Correctif livraison : réglage société DEMO `ops.*.hide_delivery=false` via API gardée + seed | `/me/registry` inclut Livraison, `/delivery/crates` OK |
| 2026-12-21 | Lot 0 — audit + référentiel | 19 documents créés, 2 mis à jour, 0 ligne de code applicatif modifiée |

## 3. Réserves connues

- CI GitHub bloquée par la facturation du compte (validation distante impossible) — ne jamais déclarer une CI verte sans `gh run watch`.
- Aucune vérification visuelle n'a encore été faite sur : portails web/PWA, X, Electron, Thunder, modules hors accueil/Livraison/Paramètres.
- Fichiers hors périmètre UI laissés non stagés à l'état pré-existant : `apps/electron/src/main.js`, `apps/web/src/app/fonts/NOTICE.txt`, `apps/web/src/components/brand/brand-login-frame.tsx`, `apps/web/src/app/fonts/inter-latin-var.woff2` (non suivi), 3 icônes `apps/portal-pwa/public/icons/*`.
