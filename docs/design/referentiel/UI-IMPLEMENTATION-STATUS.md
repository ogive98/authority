# UI Implementation Status — suivi réel

**Statut :** état constaté au 2026-12-21 (Lots 0 + 1 + 2 + **Lot 3**) — **une règle documentée n'est pas une fonctionnalité implémentée**
**Date :** 2026-12-21
**Périmètre :** AUTHORITY legacy
**Dépend de :** [UI-INVENTORY.md](UI-INVENTORY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)
**Utilisé par :** revues, rapports de lot

## 1. État par surface vs cible Graphite

Cible Graphite = **fondations complètes : tokens (Lot 1) + surfaces Premium Glass (Lot 2) + typographie Geist (Lot 3) implémentées** : primitives `--g-*`, sémantiques `--a-*` Graphite, accent lime + cyan, palettes Spectra retirées, recette verre graphite clair/sombre avec repli opaque (`--a-glass-*`, `.a-glass-strong`, `.a-glass-veil`), **Geist + Geist Mono auto-hébergées** (`--a-font-sans` / `--a-font-mono`, repli système arabe, Outfit réservée à `/login` gelé), `.a-tabular` vérifié, montants KPI Accueil formatés par `Intl` selon la locale. **Moteur de fenêtres, iconographie, shell, composants, graphiques et modules : non commencés** (Lots 4+).

| Surface | État réel du code (2026-12-21) | Écart avec la cible Graphite | Lot |
|---|---|---|---|
| Shell web (header, rail, fil d'Ariane, dock) | **Spectra brique 1** (`20c2400`) + **tokens Graphite Lot 1** + **verre Lot 2** + **typo Geist Lot 3** : pastilles de navigation et header desktop en verre sans flou (`a-pill`), header transparent sans voile | Structure shell Spectra (rail/dock en cartes), refonte shell | 9 |
| Accueil `/` (Mission Control) | **Spectra brique 2** (`3a2f12a`) + **tokens Graphite Lot 1** + **verre Lot 2** + **typo Geist Lot 3** (montants `TND` localisés FR/IT) : tuiles KPI en `.a-glass-tile` (sans flou), cartes/widgets `.a-glass-card`, tuile héro graphite, pastilles de suivi migrées sur `--a-*` | Refonte shell | 9 |
| Autres pages `(shell)/*` (96 pages) | Héritent des tokens Graphite (Lot 1), du verre **seulement sur les overlays** (Lot 2 : `ADialog`, `AConfirmDialog`, `ADrawer`, `ACombobox`, `UserMenu`, `MobileBottomNav`) et de la **typo Geist** (Lot 3 : polices + `.a-tabular`, formats codés en dur `fr-TN` non repris) via `--a-*` — **pas de refonte de layout** ; 21 modules visibles au rail sur 34 activés | Refonte complète par vagues | 10 |
| `/login` + intro de marque + boule | Legacy Outfit/teal (décision 2026-11-25), **gelé** | Gel (UI-D-006) | 10 ? |
| Splash Electron | Legacy boule + étapes de boot, **gelé** | Gel (UI-D-006) | 10 ? |
| `/setup/license`, `/invite`, `/verify` | Styles hérités, non audités | À refondre | 10 |
| Portail web client/fournisseur (22 pages) | Styles hérités (`components/portal/*`), non audités | À refondre | 11 |
| Portail employé web (12 pages) | Styles hérités (`employee-portal-shell.tsx`), non audités | À refondre | 11 |
| PWA `apps/portal-pwa` | Styles propres (Outfit + JetBrains), Radix dialog | À aligner | 11 |
| AUTHORITY X | App Vite/React + overlay web, styles propres (`styles.css`) | À aligner | 11 |
| Thunder Core `/thunder` | 7 composants, overlay de boot, menu santé | À refondre | 9 |
| Ctrl+K / palette | `ACommandPalette` + hôte, fonctionnel | À refondre | 11 |
| Overlays (`ADrawer` 65 fichiers, `ADialog` 12, `AConfirmDialog` 9, `AContextPanel` 18 + 7 manuels) | Plusieurs moteurs coexistent, non audités (focus, voile, scroll) ; **verre Lot 2** : voile flouté 8 px + panneau `a-glass-strong` 28 px sur `ADialog`, `AConfirmDialog`, `ADrawer`, `ACombobox`, `UserMenu`, nav basse mobile | Moteur unique | 4 |
| Galerie `/dev/*` (13 pages) | Existe — `/dev/tokens` migré **Graphite** au Lot 1 + section **Premium Glass** au Lot 2 + spécimen **Geist / Geist Mono** au Lot 3 | À mettre à jour à chaque lot | 6 |
| Graphiques | SVG faits main (`analytics/charts.tsx`, jauges, donuts) ; `--a-chart-sky` = cyan (Lot 1) | Palette + contrats | 7 |
| Iconographie | Lucide uniquement | Audit tailles/aria | 5 |
| Typographie | **Geist + Geist Mono auto-hébergées** (Lot 3, `next/font/local`, paquet npm `geist@1.10.0`, licence `fonts/NOTICE.txt`) ; Outfit réservée à `/login` gelé ; Inter et JetBrains Mono retirés ; `.a-tabular` vérifié ; montants KPI Accueil localisés (`Intl` FR/IT) | Dette : formats `fr-TN` codés en dur dans les modules (60 occurrences) | 10 |

## 2. Journal des preuves (vérifiées)

| Date | Preuve | Résultat |
|---|---|---|
| 2026-12-19 | `20c2400` — shell + accueil Spectra | commit sur `main` |
| 2026-12-21 | `3a2f12a` — audit Spectra (livraison visible par défaut, KPI accueil, dock, fil d'Ariane FR/IT, hydratation) | `tsc` 0, ESLint 0, 12 routes sans erreur console/hydratation, captures clair/sombre accueil/Livraison/Paramètres |
| 2026-12-21 | Correctif livraison : réglage société DEMO `ops.*.hide_delivery=false` via API gardée + seed | `/me/registry` inclut Livraison, `/delivery/crates` OK |
| 2026-12-21 | Lot 0 — audit + référentiel | 19 documents créés, 2 mis à jour, 0 ligne de code applicatif modifiée |
| 2026-12-21 | **Lot 1 — fondations tokens Graphite** (`globals.css`, `prefs-store.ts` v6, `sidebar.tsx`, `home-widgets.tsx`, `layout.tsx`, `/dev/tokens`, docs) | `tsc` 0, ESLint 0, `design-lint-hex` OK ; 48 captures réelles (3 écrans × 2 thèmes × 2 langues × 4 largeurs, thème/langue vérifiés) dans `docs/design/captures/referentiel/lot-1/` ; 24 probes (6 routes × 4 contextes) : 0 erreur console/page/hydratation, 0 débordement horizontal, 0 chevauchement header/aside/main, 0 KPI coupé, `data-palette` absent, accent `#4d7c0f` (clair) / `#c7f33c` (sombre) ; clavier Ctrl+K (focus entrée, Échap, retour) OK ; `prefers-reduced-motion` neutralise `.a-stagger-in` — [RAPPORT-LOT-1](RAPPORT-LOT-1-2026-12-21.md) |

| 2026-12-21 | **Lot 2 — surfaces Premium Glass** (`globals.css`, `home-widgets.tsx`, `home-delivery-widget.tsx`, `a-dialog.tsx`, `a-confirm-dialog.tsx`, `a-drawer.tsx`, `a-combobox.tsx`, `user-menu.tsx`, `mobile-bottom-nav.tsx`, `/dev/tokens`, docs) | `tsc` 0, ESLint 0, `design-lint-hex` OK ; 64 captures réelles (4 écrans × 2 thèmes × 2 langues × 4 largeurs) dans `docs/design/captures/referentiel/lot-2/` ; 28 probes : 0 erreur console/hydratation, 0 débordement, 0 chevauchement, 0 KPI coupé, `/documents` 32 lignes `tablesBlur=0`, 0 élément flouté visible sur les routes de contenu ; contraste verre mesuré sur pixels rendus 8/8 AA (4,75–5,46) ; modes `glass/solid/minimal` + repli `@supports` + `prefers-reduced-transparency` vérifiés ; dialogue clavier OK (focus à l'ouverture, Échap ferme, retour `BODY` préexistant) ; défilement `/documents` ~16,7 ms/frame (dev) ; réserves : course d'hydratation i18n IT préexistante (1/12 `/documents`), outlier dev `/sales` non reproduit — [RAPPORT-LOT-2](RAPPORT-LOT-2-2026-12-21.md) |

| 2026-12-21 | **Lot 3 — typographie Geist** (`layout.tsx`, `globals.css`, `fonts/geist-latin-var.woff2`, `fonts/geist-mono-latin-var.woff2`, `fonts/jetbrains-mono-latin-var.woff2` supprimé, `fonts/NOTICE.txt`, `lib/home-kpis.ts`, `hooks/use-home-kpis.ts`, `/dev/tokens`, docs) | `tsc` 0, ESLint 0, `design-lint-hex` OK ; 64 captures réelles (4 écrans × 2 thèmes × 2 langues × 4 largeurs) dans `docs/design/captures/referentiel/lot-3/` : 0 erreur console/page/hydratation, 0 débordement horizontal, 0 texte tronqué, `fonts.loaded` + `check(400/600)` sur 64/64 ; 28 probes : 0 erreur, 0 KPI coupé, `tablesBlur=0` ; 3 requêtes de police, toutes locales (`geist`, `geistMono`, `outfit`), **0 requête externe**, 0 `@font-face` distante ; `.a-tabular` = `lining-nums tabular-nums` partout ; FR `1 764,640 TND` / IT `1.764,640 TND` ; `/login` anonyme : Outfit conservée, 0 erreur ; réserves : dette shell 768 px (7 captures `/sales`/`/documents` 768), formats `fr-TN` codés en dur dans les modules (60) — [RAPPORT-LOT-3](RAPPORT-LOT-3-2026-12-21.md) |

## 3. Réserves connues

- CI GitHub bloquée par la facturation du compte (validation distante impossible) — ne jamais déclarer une CI verte sans `gh run watch`.
- Aucune vérification visuelle n'a encore été faite sur : portails web/PWA, X, Electron, Thunder, modules hors accueil/Livraison/Paramètres.
- **Dette shell 768 px (préexistante, hors Lots 1–3)** : entre 768 et 1279 px, le rail Spectra et le dock Smart Actions restent tous deux ouverts (`md:flex`) et écrasent la colonne principale (KPI coupés sur `/`, et au Lot 3 sur `/sales` et `/documents` : 7 captures 768 avec `kpiCut = 4`). Aucun layout n'a été modifié aux Lots 1–3 ; à traiter au Lot 9 (navigation/shell).
- **Formats de dates et nombres codés en dur `fr-TN` (dette modules, Lot 10)** : 60 occurrences `toLocaleDateString`/`toLocaleString("fr-TN")` et ~126 `toFixed(` dans les modules métier (caisse, coûts, documents, HACCP, factures…), non localisés à l'IT. Le Lot 3 n'a converti que les KPI Accueil (`formatTnd` dans `lib/home-kpis.ts`) ; Analytics l'était déjà (`lib/analytics-format.ts`). Reprise par vagues au Lot 10.
- **Course d'hydratation i18n (IT, préexistante, révélée par le Lot 2)** : `AButton` traduit ses libellés via `useUiT()` (`lib/i18n/route-labels.ts`) alors que le SSR rend le FR par défaut et que `LocaleHydrator`/`prefs-hydrator` basculent en IT après hydratation ; une frontière Suspense tardive peut hydrater en IT sur un HTML FR → « Hydration failed… » puis régénération client. Mesuré : FR 0/8, IT `/documents` 1/12 (`docs/design/captures/referentiel/lot-2/hydration-race.json`) ; 0 occurrence sur les 64 captures et 28 probes du Lot 3. Aucun fichier i18n/hydratation touché par les Lots 2–3 ; à traiter dans un lot i18n/hydratation ou au Lot 6/9.
- **Focus des overlays** : `ADialog` contrôlé sans `Dialog.Trigger` rend le focus à `BODY` après Échap (comportement Radix existant, moteur de fenêtres au Lot 4).
- **Défilement mesuré en mode dev** (Turbopack, headless) au Lot 2 : `/documents` ~16,7 ms/frame, 0 élément flouté visible ; un outlier de compilation dev sur `/sales` (1 287 ms) n'est pas reproduit en re-mesure ; une passe sur build de production reste à faire.
- Préférences serveur `ui.theme` / `ui.locale` (source USER) : elles priment sur le localStorage à chaque chargement de page (comportement voulu par `prefs-hydrator.tsx`). Les bascules de thème/langue en session modifient donc ces réglages utilisateur (API `PUT /api/v1/settings`) ; les preuves des Lots 1 à 3 les ont pilotées puis restaurées à `light` / `fr-TN`.
- Fichiers hors périmètre UI laissés non stagés à l'état pré-existant : `apps/electron/src/main.js`, `apps/web/src/components/brand/brand-login-frame.tsx`, 3 icônes `apps/portal-pwa/public/icons/*`. (`apps/web/src/app/fonts/NOTICE.txt` est désormais suivi volontairement depuis le Lot 3 — licence des polices exigée par TYPOGRAPHY-SYSTEM §1 ; `inter-latin-var.woff2` non suivi a été retiré du disque.)
