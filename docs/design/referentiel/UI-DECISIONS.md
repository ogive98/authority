# UI Decisions — registre des arbitrages graphiques

**Statut :** registre vivant
**Date :** 2026-12-21 (création)
**Périmètre :** AUTHORITY legacy
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md)
**Utilisé par :** tous les documents du référentiel et tout lot de transformation

Règle : une décision n'est jamais effacée ; une décision remplacée est marquée `remplacée par UI-D-xxx`. Les décisions de code existantes (D294 mouvement/densité, D166 i18n, D203, D208, D310…) restent valides dans [../../architecture/REGISTRE-DECISIONS-DXXX.md](../../architecture/REGISTRE-DECISIONS-DXXX.md) tant qu'elles ne contredisent pas une décision ci-dessous.

## Décisions du 2026-12-21 (mission référentiel)

| ID | Statut | Décision | Source | Conséquences |
|---|---|---|---|---|
| **UI-D-001** | tranchée (propriétaire) | Le référentiel couvre **AUTHORITY legacy uniquement** (ce dépôt). authority-pro et le Control Center sont hors périmètre. | Réponse propriétaire 2026-12-21 | Aucun document n'est créé dans `Documents\authority-pro` ; les propositions UI-CONSTITUTION/DESIGN-SYSTEM de Pro ne sont pas touchées. |
| **UI-D-002** | tranchée (propriétaire) | Direction cible : **Premium Glass Graphite** (graphite/gris dominant, **lime** accent principal, **cyan** secondaire, surfaces vitrées maîtrisées). Elle **remplace** la direction Orvion/Spectra comme cible. | Réponse propriétaire 2026-12-21 | [../DIRECTION-ARTISTIQUE-2026-12-18.md](../DIRECTION-ARTISTIQUE-2026-12-18.md) passe en **archive** (Orvion rev. 4 + Spectra) ; le shell et l'accueil Spectra livrés (`20c2400`, `3a2f12a`) sont l'**état actuel** à migrer aux Lots 1+. |
| **UI-D-003** | tranchée (propriétaire) | Typographie : **Geist** + **Geist Mono** auto-hébergées (latin), **repli système arabe**, zéro requête externe. | Réponse propriétaire 2026-12-21 | Remplace Inter/JetBrains (Lot 3) ; Outfit reste pour `/login` gelé. |
| **UI-D-004** | tranchée (propriétaire) | Structure documentaire : **étendre `docs/` existant** — référentiel dans `docs/design/referentiel/`, index ajouté à `docs/README.md` ; pas de fichiers à la racine `docs/`. | Réponse propriétaire 2026-12-21 | Les 17 documents cibles du brief sont mappés dans ce dossier ; les documents existants sont référencés, pas dupliqués. |
| **UI-D-005** | **confirmée** (propriétaire, « suite logique go » du 2026-12-21) | Les **4 palettes Spectra** (spectrum/citrus/lagoon/berry, `data-palette`, `--a-c*`, `--a-pv-*`) ne font pas partie de Graphite : retrait au Lot 1, remplacées par le couple unique lime + cyan. | Proposition Lot 0 + go propriétaire Lot 1 | **Réalisé au Lot 1** : `authority-prefs` v6 supprime `palette`, popover palette retiré du rail, `[data-palette]`/`--a-c*`/`--a-pv-*` supprimés, accueil migré. |
| **UI-D-006** | **ouverte** (propriétaire) | `/login` + splash Electron sont **gelés** depuis le 2026-12-18 alors que la Constitution couvre aussi l'authentification et le système. **Proposition** : conserver le gel pour les Lots 0 à 9, migrer auth + splash en Lot 10 seulement après maquette Graphite validée. | Contradiction C-04 (Lot 0) | Tant que non tranchée : le gel reste en vigueur, aucun lot ne touche `/login` ni le splash. |
| **UI-D-007** | **ouverte** (propriétaire) | L'arabe/RTL est cité par le brief mais l'application ne supporte que **fr** et **it** (aucun code RTL). **Proposition** : règles RTL documentées en prospectif, aucun lot RTL tant que l'arabe n'est pas une langue cible. | Contradiction C-05 (Lot 0) | Les critères de rendu ne testent que FR/IT ; une activation future de l'arabe ouvre un lot dédié. |
| **UI-D-008** | tranchée (owner-delegated) | Correspondance des termes du brief : « Thunder Control » / « Control Center » = hors dépôt (projet séparé) ; « Thunder Core » = `/thunder` Command Center ; « X » = `apps/authority-x` + overlay ; « Studio / Builders » = Éditeur graphique, Automatisation, FORGE, Aperçus, éditeur d'étiquettes. | Constat de code (Lot 0) | Inventaire et roadmap utilisent les noms réels du dépôt. |

## Décisions du Lot 1 (tokens Graphite — 2026-12-21)

| ID | Statut | Décision | Source | Conséquences |
|---|---|---|---|---|
| **UI-D-009** | tranchée (owner-delegated, Lot 1) | **Rôle des accents** : `--a-accent` = lime fonctionnel — `lime-600 #4d7c0f` en clair (texte/boutons/liens AA), `lime-400 #c7f33c` en sombre ; `--a-accent-fg` `#ffffff` / `#111113` ; lime plein exposé via `--a-lime` (repères sur graphite profond). Cyan = `--a-info`, `--a-chart-sky` (information, viz). Focus : `#141416` en clair, `#c7f33c` en sombre. | Mesures AA (DESIGN-TOKENS §3.3) ; réversible après revue visuelle propriétaire | Écart assumé au brief littéral (lime partout) pour garantir 4,5:1 sur fond clair ; le lime plein reste visible en mode sombre et sur la tuile héro. |
| **UI-D-010** | tranchée (owner-delegated, Lot 1) | **Primitives `--g-*`** introduites (couche 1) + token de composant `--a-kpi-hero-from/to` (tuile héro graphite profond dans les deux thèmes). `--a-spectre*` conservé comme teinte neutre héritée. Classes `.a-spectra-*` du shell et noms `--a-title-blue*` conservés (dette de nommage, renommage différé). | Lot 1 (structure 3 couches du référentiel) | `globals.css` expose désormais primitives → sémantiques → composant ; `design-lint-hex` reste vert. |

## Décisions du Lot 2 (surfaces Premium Glass — 2026-12-21)

| ID | Statut | Décision | Source | Conséquences |
|---|---|---|---|---|
| **UI-D-011** | tranchée (owner-delegated, Lot 2) | **Recette Premium Glass chiffrée** : clair dégradé `160deg` `rgb(255 255 255 / .88 → .76 → 250 250 251 / .84)`, strong `.97`, bordures `rgb(255 255 255 / .72/.82)`, reflet `.9`, `saturate 150 %` ; sombre `rgb(39 39 44 / .86 → 24 24 27 / .78 → 19 19 22 / .86)`, strong `.97/.96/.97`, bordures `.10/.13`, reflet `.08`, `saturate 140 %` ; ombres `--a-shadow-glass` / `--a-shadow-glass-tile` (contact + cadre). `--a-accent-muted` clair `.26 → .22`. | Mesures de contraste sur pixels rendus (DESIGN-TOKENS §3.3) ; réversible après revue visuelle propriétaire | Toutes les paires texte/verre ≥ 4,5:1 mesurées ; les valeurs vivent dans les tokens, aucun composant ne code de couleur. |
| **UI-D-012** | tranchée (owner-delegated, Lot 2) | **Pas de `backdrop-filter` sur les surfaces posées sur coque plate** : `.a-glass-tile`, `.a-glass-card`, `.a-pill` = dégradé + reflet + bord + ombre uniquement ; token `--a-glass-blur-tile` supprimé. Flou réservé à `.a-glass` (18 px), `.a-glass-strong` (28 px : menus, dialogues, tiroirs, combobox, nav basse mobile), `.a-glass-veil` (8 px). Cap mobile ≤ 767 px : `10/16/6 px`. Header desktop `.a-spectra-stage .a-appbar` sans voile ni flou. Modes morts `ghost` / `patch` supprimés. | Budget performance poste cible 7,6 Go (règle 4 PREMIUM-GLASS) ; le flou sur fond plat est invisible mais crée un backdrop root par surface | 0 élément flouté visible sur les pages de contenu et le tableau dense `/documents` (32 lignes) ; `tablesBlur = 0` sur toutes les routes probées ; seuls la nav basse mobile, les overlays et la démo `/dev/tokens` portent un flou. |
| **UI-D-013** | tranchée (owner-delegated, Lot 2) | **Voile + repli + règle de build + preuve** : voile de fenêtre = assombrit **et** floute (`--a-glass-veil` + `blur(8px)` ; repli `--a-glass-veil-solid` sans flou) ; repli opaque hors `@layer` (`@supports not (backdrop-filter…)` et `@media (prefers-reduced-transparency: reduce)` → `--a-glass-fallback` = `--a-surface-2`) pour couvrir aussi `.a-pill` non layerisé ; **ne jamais écrire `backdrop-filter` et `-webkit-backdrop-filter` dans la même règle** (Turbopack/Lightning déduplique et ne garde que le préfixé, que la cascade ignore ensuite) ; contraste du verre prouvé par échantillonnage des pixels rendus. | Diagnostic réel du Lot 2 (header resté flouté 28 px ; build dédupliqué) | Repli vérifié par émulation CDP + inspection CSSOM ; méthode de contraste reproductible dans `docs/design/captures/referentiel/lot-2/probes.json` ; commentaire de garde dans `globals.css`. |

## Décisions du Lot 3 (typographie Geist — 2026-12-21)

| ID | Statut | Décision | Source | Conséquences |
|---|---|---|---|---|
| **UI-D-014** | tranchée (owner-delegated, Lot 3) | **Paquet Geist auto-hébergé** : `Geist-Variable.woff2` (69 764 o, sha256 `67bf41ef…c2ef`) et `GeistMono-Variable.woff2` (71 196 o, sha256 `a3046bc7…4c6e`) extraits sans modification du paquet npm `geist@1.10.0` (OFL 1.1), renommés `geist-latin-var.woff2` / `geist-mono-latin-var.woff2` dans `apps/web/src/app/fonts/`, déclarés via `next/font/local` (`weight: "100 900"`, variables `--font-sans` / `--font-mono`). Chaîne de repli : `"Segoe UI", "Noto Sans Arabic", Tahoma, system-ui, sans-serif` (sans) et `ui-monospace, Menlo, Consolas, monospace` (mono) — repli système arabe, aucune police arabe embarquée. Outfit (`--font-outfit`) conservé pour `/login` gelé (UI-D-006) et jamais chargé ailleurs. Inter et JetBrains Mono retirés ; `fonts/NOTICE.txt` réécrit pour Geist et stagé (licence exigée par TYPOGRAPHY-SYSTEM §1). | UI-D-003 ; vérification des fichiers (magic `wOF2`, tailles, sha256, rebuild Turbopack) | Zéro requête de police externe ; licence consignée ; `inter-latin-var.woff2` (non suivi) supprimé du disque. |
| **UI-D-015** | tranchée (owner-delegated, Lot 3) | **Application typographique** : échelle existante confirmée (`--a-title-size` 1,625 rem / 600 pour les `h1` ; corps 13 px / 400 ; `.a-tabular` = `tabular-nums lining-nums` inchangé sur les ~115 composants TSX qui l'utilisent ; `.a-mono` pour les références). Les montants KPI d'accueil passent par `Intl.NumberFormat` avec la locale active (`fr-TN` / `it-IT`) et 3 décimales, devise issue des données (`TND`) — `lib/home-kpis.ts` (`formatTnd`), clé React Query par locale (`hooks/use-home-kpis.ts`). | Audit Lot 3 (échelle déjà en tokens ; seul le format des montants KPI ignorait la locale) | Aucun changement de taille de police en masse ; les formats de dates codés en dur `fr-TN` dans les modules restent une dette tracée au Lot 10 (TYPOGRAPHY-SYSTEM §6). |

## Conflits détectés au Lot 0 (issus du brief)

| Réf | Conflit brief ↔ réalité du dépôt | Traitement |
|---|---|---|
| C-01 | Direction Graphite (lime+cyan) vs direction **Spectra** implémentée dans le shell + accueil (accent noir, 4 palettes) | UI-D-002 — Graphite cible, Spectra archive/état actuel |
| C-02 | Police **Geist** vs Inter + JetBrains Mono embarquées + Outfit (login) | UI-D-003 — bascule au Lot 3, Outfit conservée pour le gel |
| C-03 | Accent unique lime+cyan vs **4 palettes** sélectionnables | UI-D-005 — retrait proposé au Lot 1 |
| C-04 | Brief « toutes les interfaces y compris authentification/système » vs **gel** login + splash | UI-D-006 — ouverte, proposition de gel jusqu'au Lot 10 |
| C-05 | Brief cite l'**arabe/RTL** vs locales fr/it, aucun code RTL | UI-D-007 — ouverte, règles prospectives |
| C-06 | Brief nomme « Thunder Control », « Studio », « Builders » vs noms réels du dépôt | UI-D-008 — correspondance documentée |
| C-07 | Brief veut une « constitution » vs [../DIRECTION-ARTISTIQUE-2026-12-18.md](../DIRECTION-ARTISTIQUE-2026-12-18.md) contient déjà des tokens/règles (Orvion) | Direction archivée, tokens actuels décrits dans [DESIGN-TOKENS.md](DESIGN-TOKENS.md) — la constitution est ce référentiel |
| C-08 | [../../UI-BRAND-MOTION.md](../../UI-BRAND-MOTION.md) décrit intro de marque + boule (gelées) vs [MOTION-SYSTEM.md](MOTION-SYSTEM.md) | UI-BRAND-MOTION annexée, pas dupliquée |

## Décisions antérieures citées

| Date | Réf | Contenu conservé |
|---|---|---|
| 2026-12-18 | [../DIRECTION-ARTISTIQUE-2026-12-18.md](../DIRECTION-ARTISTIQUE-2026-12-18.md) §6 | Thème clair par défaut, libellés en phrase normale / verbes à l'infinitif, gel auth + splash |
| 2026-12-19 | idem §8 | Spectra livré (brique 1 shell + brique 2 accueil), licence Enterprise DEMO, 34/34 modules activés |
| — | `REGISTRE-DECISIONS-DXXX` D294 | Mouvement ≤ 250 ms, densité, flou limité aux surfaces flottantes (poste 7,6 Go) |
