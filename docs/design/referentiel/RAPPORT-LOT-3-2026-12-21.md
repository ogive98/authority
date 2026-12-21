# Rapport Lot 3 — Typographie et mise en page — 2026-12-21

**Statut :** terminé (2026-12-21) — sous réserve héritée (dette shell 768 px, course d'hydratation i18n IT préexistante, formats codés en dur dans les modules — voir § Écarts restants)
**Périmètre :** AUTHORITY legacy (`apps/web` + référentiel)
**Dépend de :** [RAPPORT-LOT-2-2026-12-21.md](RAPPORT-LOT-2-2026-12-21.md), [TYPOGRAPHY-SYSTEM.md](TYPOGRAPHY-SYSTEM.md), [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## Fait

- **Geist + Geist Mono auto-hébergées** (UI-D-003, UI-D-014) :
  - fichiers extraits **sans modification** du paquet npm `geist@1.10.0` (OFL 1.1) : `Geist-Variable.woff2` → `apps/web/src/app/fonts/geist-latin-var.woff2` (69 764 o, sha256 `67bf41ef6cef0fc7d3e1e5abe1e04e1e1d4ba0792ae2da13658b72c1b6b7c2ef`) et `GeistMono-Variable.woff2` → `geist-mono-latin-var.woff2` (71 196 o, sha256 `a3046bc79f8898944237f1a313717eb814d269de934e00f8ab9501d473f84c6e`) — magic `wOF2` vérifié ;
  - `apps/web/src/app/layout.tsx` : `next/font/local` déclare `geist` (`weight: "100 900"`, variable `--font-sans`), `geistMono` (`weight: "100 900"`, `--font-mono`), `outfit` (`400 700`, `--font-outfit`, réservée à `/login` gelé) ; `display: "swap"` ; reste du layout (script de thème, métadonnées, providers) inchangé ;
  - `apps/web/src/app/globals.css` : `--a-font-sans: var(--font-sans), "Segoe UI", "Noto Sans Arabic", Tahoma, system-ui, sans-serif` (repli système arabe, UI-D-003/UI-D-007) et `--a-font-mono: var(--font-mono), ui-monospace, Menlo, Consolas, monospace` ; bloc gelé `.a-auth-split/.a-auth-frozen` (`var(--font-outfit)`) **non touché** ;
  - `apps/web/src/app/fonts/NOTICE.txt` réécrit : licences OFL 1.1 Geist, Geist Mono, Outfit, provenance npm `geist` 1.10.0, mention du retrait d'Inter et JetBrains Mono ;
  - **Retraits** : `inter-latin-var.woff2` (non suivi, supprimé du disque), `jetbrains-mono-latin-var.woff2` (supprimé du dépôt) ; `outfit-latin-var.woff2` conservé.
- **Échelle typographique** (UI-D-015) : inchangée, déjà portée par les tokens (`--a-title-size` 1,625 rem, `--a-text-xs` → `--a-text-2xl`, corps 13 px / 400 / interligne 1,45, tracking −0,03em titres / −0,02em corps) ; mesures confirmées (titre `h1` 26 px / 600 sur `/settings`, `/sales`, `/documents` ; 30 px / 600 sur l'accueil à 1440, 26 px à 390 ; KPI compacts 20 px / 600).
- **Chiffres tabulaires** : `.a-tabular { font-variant-numeric: tabular-nums lining-nums }` inchangé et vérifié sur le rendu (`lining-nums tabular-nums` calculé sur `/`, `/sales`, `/documents`, `/analytics`, `/delivery/crates`, `/dev/tokens`, `/settings` ; 12 éléments tabulaires sur `/`, 8 sur `/sales` et `/documents`) ; `.a-mono` calculé avec Geist Mono.
- **Formats localisés** : les montants KPI d'accueil passaient par `toLocaleString("fr-TN")` figé → `formatTnd(raw, locale)` dans `apps/web/src/lib/home-kpis.ts` (`Intl.NumberFormat` `it-IT` / `fr-TN`, 3 décimales, devise issue des données) ; `locale` ajoutée à la clé React Query dans `apps/web/src/hooks/use-home-kpis.ts` (re-fetch au changement de langue). Mesuré : FR `1 764,640 TND` · IT `1.764,640 TND`.
- **Galerie `/dev/tokens`** : description Typographie mise à jour (Geist + Geist Mono · auto-hébergées · tabular nums) et spécimen complété (`Geist 100–900 · Geist Mono 100–900 · woff2 auto-hébergés`).
- **Non touchés volontairement** : `/login` et splash Electron (UI-D-006), `[data-portal="sa"]`, échelle de tailles, structure shell (Lot 9), overlays (Lot 4), backend.

## Fichiers

- Créés : `apps/web/src/app/fonts/geist-latin-var.woff2`, `apps/web/src/app/fonts/geist-mono-latin-var.woff2`, `docs/design/captures/referentiel/lot-3/` (64 captures PNG + `probes.json`), `docs/design/referentiel/RAPPORT-LOT-3-2026-12-21.md`.
- Modifiés (code) : `apps/web/src/app/layout.tsx`, `apps/web/src/app/globals.css`, `apps/web/src/app/dev/tokens/page.tsx`, `apps/web/src/lib/home-kpis.ts`, `apps/web/src/hooks/use-home-kpis.ts`, `apps/web/src/app/fonts/NOTICE.txt` (licence exigée par TYPOGRAPHY-SYSTEM §1).
- Supprimés : `apps/web/src/app/fonts/jetbrains-mono-latin-var.woff2` ; `apps/web/src/app/fonts/inter-latin-var.woff2` (non suivi par git, retiré du disque).
- Modifiés (docs) : `docs/design/referentiel/TYPOGRAPHY-SYSTEM.md`, `DESIGN-TOKENS.md`, `UI-DECISIONS.md`, `UI-TRANSFORMATION-ROADMAP.md`, `UI-IMPLEMENTATION-STATUS.md`, `README.md`.

## Décisions

- UI-D-014 (owner-delegated, Lot 3) : paquet Geist auto-hébergé (fichiers npm `geist@1.10.0` sans modification, tailles + sha256, `weight: "100 900"`, variables `--font-sans` / `--font-mono`), chaîne de repli avec `"Noto Sans Arabic", Tahoma`, Outfit conservée pour `/login` gelé, Inter/JetBrains retirés, `NOTICE.txt` stagé.
- UI-D-015 (owner-delegated, Lot 3) : échelle existante confirmée sans changement de taille ; `.a-tabular` inchangé ; montants KPI Accueil formatés par `Intl` selon la locale active (clé React Query par locale) ; dette des formats codés en dur `fr-TN` tracée au Lot 10.

## Preuves (gates G1–G7)

| Gate | Vérification | Résultat |
|---|---|---|
| G1 | `cd apps/web && npx tsc --noEmit -p tsconfig.json` ; `npx eslint src/app/layout.tsx src/lib/home-kpis.ts src/hooks/use-home-kpis.ts src/app/dev/tokens/page.tsx` ; `node scripts/design-lint-hex.mjs` (depuis `apps/web`) | 0 erreur ; `design-lint-hex: OK — no raw hex / forbidden chrome tokens in a+shell` |
| G2 | Docs / décisions / statut / roadmap / README | à jour au 2026-12-21 (UI-D-014, UI-D-015, TYPOGRAPHY-SYSTEM implémenté, DESIGN-TOKENS §3.2 ter) |
| G3 | 64 captures réelles `docs/design/captures/referentiel/lot-3/lot-3-<écran>-<clair\|sombre>-<fr\|it>-<largeur>.png` : accueil / ventes / documents / tokens × clair+sombre × FR+IT × 1440×900, 1280×720, 768×1024, 390×844 | 64/64 thème et langue réellement appliqués (`data-theme`, `lang`), 0 erreur console / page / hydratation, 0 débordement horizontal, 0 chevauchement header/aside/main, 0 texte tronqué sans ellipse, `fonts.status = loaded` et `fonts.check(400/600)` vrais sur 64/64, 0 requête de police externe, 0 tableau flouté |
| G3 | Réserve 768 px (préexistante, dette shell Lot 9) | 7 captures 768 signalées (`/sales` ×4 et `/documents` ×3, clair/sombre FR/IT) : `kpiCut = 4` — rail Spectra + dock Smart Actions ouverts écrasent la colonne principale, identique à l'accueil 768 du Lot 2 (11 captures 768 avec coupures au total : accueil ×4, ventes ×4, documents ×3 ; `/dev/tokens` 768 sans coupure) ; aucune coupure à 390, 1280 et 1440 |
| G4 | 28 probes `probes.json` : 7 routes (`/`, `/settings`, `/delivery/crates`, `/sales`, `/analytics`, `/documents`, `/dev/tokens`) × 4 contextes (clair FR 1440, sombre FR 1440, clair IT 1440, sombre IT 390) | 28/28 sans erreur console/page/hydratation, `scrollWidth = clientWidth`, 0 chevauchement, 0 KPI coupé, 0 texte tronqué, `fonts.status = loaded`, `externalFont = 0`, `tablesBlur = 0` (dont `/documents` 32 lignes) |
| G4 | **Zéro requête réseau externe de police** | `uniqueFontRequests` = 3 URL, toutes `http://localhost:3000/_next/static/media/…` : `geist_latin_var-s.p.0aa0de6a.woff2`, `geist_mono_latin_var-s.p.e5fbce6e.woff2`, `outfit_latin_var-s.p.77c0d914.woff2` ; `externalFontRequests = []` ; CSSOM : 0 `@font-face` avec `url(http…)` |
| G4 | Polices réellement chargées | `document.fonts` : `geist` 100–900 `loaded`, `geistMono` 100–900 `loaded` ; `outfit` 400–700 `unloaded` sur les pages shell (jamais appliquée hors `/login`) ; familles calculées `geist, "geist Fallback", "Segoe UI", "Noto Sans Arabic", Tahoma, system-ui, sans-serif` et `geistMono, "geistMono Fallback", ui-monospace, Menlo, Consolas, monospace` |
| G4 | `/login` gelé (contexte anonyme, 1440, FR) | `.a-auth-split` présent, `font-family` calculé `outfit, "outfit Fallback", "Segoe UI", system-ui, sans-serif` (inchangé), 0 erreur console/page, 0 requête externe (Geist/Geist Mono préchargées localement par `next/font` sans s'appliquer au rendu gelé) |
| G5 | Chiffres tabulaires | `/` 12 `.a-tabular` (FR `1 764,640 TND` · IT `1.764,640 TND`), `/sales` 8 (FR `124 752 TND` · IT `124.752 TND`, `22 977 TND` · `22.977 TND`), `/documents` 8, `/analytics` 8, `/delivery/crates` 8, `/dev/tokens` 6 ; `font-variant-numeric` calculé `lining-nums tabular-nums` partout ; tailles 20 px sur `/sales` |
| G5 | FR/IT sans débordement | 0 `clipped` (titres `h1`–`h3`, boutons, liens, `th`, `td` visibles) sur les 64 captures et 28 probes ; 0 débordement horizontal à 390, 1280, 1440 ; captures 390 IT (`/sales`) inspectées : libellés IT plus longs contenus |
| G5 | Hiérarchie mesurée | `h1` `AScreenHeader` : 26 px / 600 (`/settings`, `/sales`, `/documents`) ; accueil : 30 px / 600 à 1440, 26 px / 600 à 390 ; `body` 13 px, interligne 18,85 px, 400 |
| G6 | Routes témoins (7 routes × 4 contextes) + rôle/permissions inchangés (aucun changement backend, aucune route modifiée) | OK (28 probes) |
| G7 | Rapport daté + statut mis à jour + prochain « go » explicite | ce document ; statut à jour ; CI GitHub non vérifiable (facturation) — aucune CI déclarée verte |

## Écarts restants

- **Dette shell 768–1279 px (préexistante, Lot 9)** : entre 768 et 1279 px, rail Spectra et dock Smart Actions restent ouverts (`md:flex`) et écrasent la colonne principale → 7 captures 768 avec `kpiCut = 4` (`/sales`, `/documents`). Aucun layout modifié au Lot 3 ; même réserve que le Lot 2 sur l'accueil.
- **Formats de dates et nombres codés en dur `fr-TN` dans les modules métier** : 60 occurrences `toLocaleDateString`/`toLocaleString("fr-TN")` (caisse, coûts, documents, HACCP, factures…) et ~126 `toFixed(` — non localisés à l'IT au-delà des KPI Accueil et d'Analytics. Fondations posées au Lot 3 ; reprise par vagues au Lot 10 (règle TYPOGRAPHY-SYSTEM §4/§6).
- **Course d'hydratation i18n IT (préexistante)** : 0 occurrence sur les 64 captures et 28 probes du Lot 3 (y compris `/documents` IT), mais le mécanisme `AButton`/`useUiT`/`LocaleHydrator` est inchangé ; réserve toujours ouverte (lot i18n/hydratation ou Lot 6/9).
- **Préchargement `next/font`** : sur `/login`, Geist et Geist Mono sont téléchargées localement (préchargement des variables déclarées) sans être appliquées ; coût local négligeable, aucune fuite réseau.
- **Arabe/RTL** : repli système seulement (`"Noto Sans Arabic", Tahoma`) — non testé, aucune locale RTL active (UI-D-007 ouverte).
- **Autres applications** : `apps/portal-pwa` (Outfit + JetBrains), `apps/authority-x` et splash Electron restent sur leurs polices — Lots 11 pour PWA/X, UI-D-006 pour le splash.
- Focus rendu à `BODY` après Échap sur `ADialog` (préexistant, Lot 4).
- CI GitHub non vérifiable (facturation compte) — aucune CI déclarée verte.

## Statut mis à jour dans UI-IMPLEMENTATION-STATUS.md

oui.

## Go Lot 4 attendu

oui — moteur central des fenêtres (voile flouté, focus, pile, Échap, scroll lock, migration des overlays manuels), sur « go » explicite du propriétaire.
