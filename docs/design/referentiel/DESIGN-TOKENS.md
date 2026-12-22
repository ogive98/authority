# Design tokens

**Statut :** implémenté (Lots 1–3, 2026-12-21) — tokens Graphite, verre et typographie Geist en vigueur dans `globals.css`
**Date :** 2026-12-21
**Périmètre :** `apps/web` (shell et pages), `apps/portal-pwa`, `apps/authority-x` ; `apps/electron` pour le splash
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md)
**Utilisé par :** [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [TYPOGRAPHY-SYSTEM.md](TYPOGRAPHY-SYSTEM.md), [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [ADVANCED-CHARTS-SYSTEM.md](ADVANCED-CHARTS-SYSTEM.md)

## 1. Modèle à trois couches (obligatoire)

1. **Primitives** — valeurs brutes `--g-*` (échelle graphite, lime, cyan, sémantiques, graphite profond).
2. **Sémantiques** — alias `--a-*` (surface, texte, action, bordure, focus, états) qui changent avec le thème.
3. **Composants** — tokens propres à un composant, référencés par les composants eux-mêmes (ex. `--a-kpi-hero-from/to`).

Règles : un composant référence une sémantique ou un token de composant, **jamais une primitive ni une couleur brute** (règle ESLint `design-lint-hex` en vigueur sur le chrome). Le changement de thème surcharge les sémantiques, il ne duplique pas le CSS des composants. Graphe d'alias acyclique. On n'ajoute un token que si un composant réel en a besoin.

## 2. Emplacement et source de vérité

- **Code (SoT)** : `apps/web/src/app/globals.css` — primitives `:root { --g-* }`, sémantiques `:root, [data-theme="light"]` et `[data-theme="dark"]`, densité par `data-density` (`compact` / `spacious`), surface par `data-surface` (`glass` / `solid` / `minimal`), mapping Tailwind v4 `@theme inline`.
- **Documentation** : ce fichier décrit les règles et l'inventaire ; il ne remplace pas le CSS.
- **Galerie** : `/dev/tokens` (sémantiques, primitives Graphite, surfaces, typo) et `/dev/primitives` (composants).
- Aucun token n'est officiel tant qu'il n'est pas dans `globals.css` **et** décrit ici.

## 3. État implémenté (Lot 1, direction Graphite)

### 3.1 Couche 1 — primitives `--g-*` (2026-12-21)

| Famille | Valeurs |
|---|---|
| Graphite clair | `0 #ffffff`, `50 #f7f7f8`, `100 #f4f4f5`, `150 #efeff1`, `200 #e9e9eb`, `300 #e6e6e9` |
| Graphite sombre | `700 #303036`, `750 #27272c`, `800 #202024`, `850 #18181b`, `900 #131316`, `950 #0b0b0d` |
| Encre claire | `ink #141416`, `muted #55555c`, `subtle #64646c` |
| Encre sombre | `invert #f2f2f4`, `invert-muted #a8a8b0`, `invert-subtle #94949d` |
| Lime (accent fonctionnel) | `300 #d6f86a`, `400 #c7f33c`, `600 #4d7c0f`, `700 #3b6009` |
| Cyan (secondaire) | `300 #67e8f9`, `400 #22d3ee`, `700 #0e7490`, `800 #155e75`, `950 #083344` |
| Sémantiques | succès `300/400/500/600`, avertissement `300/500/700`, danger `300/400/500/600` |
| Graphite profond (fixe) | `hero-from #1d1d21`, `hero-to #111113` |

### 3.2 Couche 2 — sémantiques `--a-*`

| Rôle | Clair | Sombre |
|---|---|---|
| Page / coque | `graphite-200` / `graphite-100` | `graphite-950` / `graphite-900` |
| Surfaces 1→5 | `100`, `0`, `50`, `150`, `300` | `900`, `850`, `800`, `750`, `700` |
| Texte / secondaire / discret | `ink`, `muted`, `subtle` | `invert`, `invert-muted`, `invert-subtle` |
| Bordures | `rgb(20 20 22 / .07)` / `.14` | `rgb(255 255 255 / .07)` / `.14` |
| `--a-accent` (action, nav active, liens) | `lime-600 #4d7c0f` | `lime-400 #c7f33c` |
| `--a-accent-hover` | `lime-700 #3b6009` | `lime-300 #d6f86a` |
| `--a-accent-fg` | `#ffffff` | `#111113` |
| `--a-accent-muted` | `rgb(199 243 60 / .22)` | `rgb(199 243 60 / .14)` |
| `--a-lime` / `--a-lime-hover` | `lime-400` / `lime-300` | `lime-400` / `lime-300` |
| `--a-info` / `-fg` / `-soft` | `cyan-700` / `#ffffff` / `rgb(14 116 144 / .10)` | `cyan-400` / `cyan-950` / `rgb(34 211 238 / .14)` |
| `--a-chart-sky` / `-deep` / `-soft` | `cyan-700` / `cyan-800` / `rgb(14 116 144 / .14)` | `cyan-400` / `cyan-300` / `rgb(34 211 238 / .18)` |
| `--a-title-blue` / `-soft` / `--a-title-icon` | `ink` / `rgb(199 243 60 / .26)` / `lime-600` | `invert` / `rgb(199 243 60 / .14)` / `lime-400` |
| `--a-focus-ring` | `ink #141416` | `lime-400 #c7f33c` |
| `--a-kpi-hero-from` / `-to` | `#1d1d21` / `#111113` (les deux thèmes) | idem |
| Sémantiques | succès `500`/fg `600` ; avert. `500`/fg `700` ; danger `500`/fg `600` | succès `400`/fg `300` ; avert. `500`/fg `300` ; danger `400`/fg `300` |

Notes :
- **Règle lime** : sur fond clair, le lime plein `#c7f33c` n'est pas lisible en texte (1,29:1 sur blanc) ; `--a-accent` utilise donc `lime-600` en clair (texte + boutons + liens AA) et `lime-400` en sombre. Le lime plein reste disponible via `--a-lime` pour les repères graphiques sur fond sombre (tuile héro, pastille).
- `--a-focus-ring` est encre en clair (visible sur blanc comme sur lime) et lime en sombre ; l'offset 2 px le sépare de la surface du contrôle.
- `--a-spectre*` est conservé comme **teinte neutre héritée** (badges/bannières « spectre ») ; ce n'est plus un accent.
- `--a-violet`, `--a-sky`, `--a-orange*` restent des alias de compatibilité interdits par `design-lint-hex`.
- **Retirés au Lot 1** : `[data-palette]`, `--a-c1..c4` (`-ink`, `-soft`), `--a-pv-*`, état `palette` de `authority-prefs` (migration v6) et popover palette du rail (UI-D-005 confirmée par le « go » du 2026-12-21).
- **Lot 2** : `--a-accent-muted` clair ramené à `.22` pour tenir 4,5:1 sur le verre (mesure ci-dessous) ; modes de surface morts `ghost` / `patch` retirés ; tokens de verre en vigueur (table suivante).
- **Lot 3** : `--a-font-sans: var(--font-sans), "Segoe UI", "Noto Sans Arabic", Tahoma, system-ui, sans-serif` et `--a-font-mono: var(--font-mono), ui-monospace, Menlo, Consolas, monospace`, alimentés par Geist et Geist Mono auto-hébergées (`next/font/local`, `layout.tsx`) ; `--font-outfit` reste lié au bloc gelé `.a-auth-*` (UI-D-006).
- **Inchangés volontairement** : bloc `.a-auth-split/.a-auth-frozen` (login gelé, UI-D-006), `[data-portal="sa"]` (accent ardoise portails), rayons (12/16/22/36 px), classes `.a-spectra-*` du shell (renommage hors périmètre Lot 1 ; **renommées `.a-shell-stage` / `.a-shell-frame` au Lot 9**, UI-D-038).

### 3.2 ter Typographie (Lot 3, 2026-12-21)

| Token | Valeur | Rôle |
|---|---|---|
| `--a-font-sans` | `var(--font-sans)` (Geist variable 100–900) + repli système, arabe compris | Interface entière |
| `--a-font-mono` | `var(--font-mono)` (Geist Mono variable 100–900) + repli mono système | `.a-mono` : références techniques, codes |
| `--a-text-xs` → `--a-text-2xl` | 0,6875 / 0,8125 / 0,875 / 1 / 1,25 / 1,5 rem (11 / 13 / 14 / 16 / 20 / 24 px) | Échelle |
| `--a-title-size` | 1,625 rem (26 px) | `h1` de page (`AScreenHeader`) |
| `--a-leading-tight` / `-normal` | 1,15 / 1,45 | Interlignage |
| `--a-tracking-title` / `-nav` | −0,03em / −0,02em | Serrage titres / corps et navigation |
| Corps | 13 px, 400, `--a-tracking-nav` | `body` |
| `.a-tabular` | `font-variant-numeric: tabular-nums lining-nums` | Montants, compteurs, dates en colonne |

Détail et formats : [TYPOGRAPHY-SYSTEM.md](TYPOGRAPHY-SYSTEM.md).

### 3.2 quater Icônes (Lot 5, 2026-12-22)

| Token | Valeur | Rôle |
|---|---|---|
| `--a-icon-stroke` | `1.75` | Trait unique de toutes les icônes Lucide (`svg.lucide { stroke-width: var(--a-icon-stroke) }`, hors `@layer`) |
| `--a-icon-stroke-strong` | `2.5` | Coche de contrôle forte (`svg.lucide.a-icon-bold`, 12 px) |

Détail, échelle 12/14/16/18/20/24 px et inventaire : [ICONOGRAPHY-SYSTEM.md](ICONOGRAPHY-SYSTEM.md).

### 3.2 bis Couche 3 — tokens de verre `--a-glass-*` / `--a-shadow-glass*` (Lot 2, 2026-12-21)

Définis dans `globals.css` ; recette et règles dans [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md) §4.

| Token | Clair `[data-surface="glass"]` | Sombre `[data-surface="glass"]` | Hors `glass` (`solid` / `minimal`) |
|---|---|---|---|
| `--a-glass-bg` | dégradé `160deg` `rgb(255 255 255 / .88 → .76 → 250 250 251 / .84)` | dégradé `rgb(39 39 44 / .86 → 24 24 27 / .78 → 19 19 22 / .86)` | `--a-surface-2` / `--a-surface-1` |
| `--a-glass-bg-strong` | dégradé `rgb(255 255 255 / .97 → 253 253 254 / .97 → 252 252 253 / .97)` | dégradé `rgb(39 39 44 / .97 → 27 27 31 / .96 → 19 19 22 / .97)` | `--a-surface-2` |
| `--a-glass-border` / `-strong` | `rgb(255 255 255 / .72)` / `.82` | `rgb(255 255 255 / .10)` / `.13` | `--a-border-subtle` |
| `--a-glass-blur` / `-strong` / `-veil` | `18px` / `28px` / `8px` | `18px` / `28px` / `8px` | `0px` (aucun filtre) |
| `--a-glass-saturate` | `150%` | `140%` | `100%` |
| `--a-glass-highlight` | `rgb(255 255 255 / .9)` | `rgb(255 255 255 / .08)` | `transparent` |
| `--a-shadow-glass` | `0 1px 2px rgb(20 20 22 / .05), 0 18px 40px -22px rgb(20 20 22 / .26)` | `0 1px 2px rgb(0 0 0 / .45), 0 22px 48px -22px rgb(0 0 0 / .6)` | `--a-shadow-panel` / `none` |
| `--a-shadow-glass-tile` | `0 1px 2px rgb(20 20 22 / .04), 0 12px 28px -20px rgb(20 20 22 / .22)` | `0 1px 2px rgb(0 0 0 / .4), 0 16px 32px -22px rgb(0 0 0 / .55)` | `--a-shadow-card` / `none` |
| `--a-glass-fallback` / `-strong` | `var(--a-surface-2)` | `var(--a-surface-2)` | `var(--a-surface-2)` |
| `--a-glass-veil` / `-solid` | `rgb(14 14 16 / .42)` / `.56` | `rgb(4 4 6 / .56)` / `.68` | idem |

Notes : `--a-glass-blur-tile` supprimé (UI-D-012) — tuiles, cartes et pastilles n'ont **aucun `backdrop-filter`** ; cap mobile ≤ 767 px : `blur 10px`, `strong 16px`, `veil 6px`. `--a-lightning-bg` / `--a-lightning-border` / `--a-lightning-blur` rapprochés des défauts opaques.

### 3.3 Contrastes mesurés (WCAG 2.2, calcul sRGB — 2026-12-21)

Seuil : ≥ 4,5:1 texte courant, ≥ 3:1 grand texte et indicateurs non textuels.

| Thème | Paire | Ratio | Verdict |
|---|---|---|---|
| Clair | `fg` sur surface 1 / blanc / surface 3 | 16,74 / 18,40 / 17,18 | AA |
| Clair | `fg-muted` sur blanc / surface 1 | 7,39 / 6,73 | AA |
| Clair | `fg-subtle` sur blanc / surface 1 / page / surface 5 | 5,86 / 5,33 / 4,84 / 4,71 | AA |
| Clair | `accent` sur blanc / surface 1 | 4,99 / 4,54 | AA |
| Clair | `accent-fg` sur `accent` / `accent-hover` | 4,99 / 7,33 | AA |
| Clair | `lime` : encre `#141416` sur lime plein | 14,29 | AA |
| Clair | `title-icon` sur `title-blue-soft` | 4,64 | AA |
| Clair | `focus-ring` sur blanc / surface 1 / lime | 18,40 / 16,74 / 14,29 | AA (non textuel) |
| Clair | `info` sur blanc / surface 1 ; `info-fg` sur `info` | 5,36 / 4,87 ; 5,36 | AA |
| Clair | `success-fg` / `warning-fg` / `danger-fg` sur leur `soft` | 4,80 / 5,81 / 4,93 | AA |
| Sombre | `fg` sur surfaces 850 / 900 / 950 / 800 | 15,85 / 16,59 / 17,59 / 14,52 | AA |
| Sombre | `fg-muted` sur 850 / 800 | 7,50 / 6,88 | AA |
| Sombre | `fg-subtle` sur 850 / 800 | 5,89 / 5,40 | AA |
| Sombre | `accent` sur 850 / 800 | 13,76 / 12,61 | AA |
| Sombre | `accent-fg` sur `accent` | 14,65 | AA |
| Sombre | `focus-ring` sur 850 / 900 | 13,76 / 14,41 | AA (non textuel) |
| Sombre | `info` sur 850 ; `info-fg` sur `info` | 9,80 ; 7,41 | AA |
| Sombre | `success-fg` / `warning-fg` / `danger-fg` sur leur `soft` | 7,62 / 8,09 / 5,67 | AA |
| **Verre** Clair | pastille `.a-pill` (Accueil, fond échantillonné `#fafafb`–`#fefefe`) vs pire couleur `accent` | 4,79 | AA (mesuré Lot 2) |
| **Verre** Clair | tuile `.a-glass-tile` (`#fafafa`–`#fefefe`) vs `accent` | 4,78 | AA (mesuré Lot 2) |
| **Verre** Clair | carte `.a-glass-card` (`#f9f9fb`–`#fefefe`) vs `accent` | 4,75 | AA (mesuré Lot 2) |
| **Verre** Clair | dialogue `.a-glass-strong` (`#fafafa`–`#fcfcfc`) vs `accent` | 4,78 | AA (mesuré Lot 2) |
| **Verre** Sombre | pastille `.a-pill` (`#141417`–`#1f1f23`) vs `fg-subtle` | 5,46 | AA (mesuré Lot 2) |
| **Verre** Sombre | tuile `.a-glass-tile` (`#141416`–`#222226`) vs `fg-subtle` | 5,27 | AA (mesuré Lot 2) |
| **Verre** Sombre | carte `.a-glass-card` (`#131317`–`#222227`) vs `fg-subtle` | 5,26 | AA (mesuré Lot 2) |
| **Verre** Sombre | dialogue `.a-glass-strong` (`#141417`–`#25252a`) vs `fg-subtle` | 5,07 | AA (mesuré Lot 2) |

Méthode « verre » (Lot 2, `docs/design/captures/referentiel/lot-2/probes.json`) : descendants masqués, capture du rendu réel, échantillonnage de tous les pixels de la surface (inset bordure), comparaison de la pire luminance échantillonnée à la palette résolue (`--a-fg`, `--a-fg-muted`, `--a-fg-subtle`, `--a-accent`, `--a-info`, `--a-success-fg`, `--a-warning-fg`, `--a-danger-fg`). Le pire cas est `--a-accent` en clair (4,75–4,79) et `--a-fg-subtle` en sombre (5,07–5,46).

Réserve soldée au Lot 2 : `--a-accent-muted` clair ramené à `.22` et re-mesuré sur verre (≥ 4,75:1). Reste : `--a-warning` (`#f0b400`) en texte direct sur blanc est un usage à éviter (la sémantique texte est `warning-fg`).

## 4. Décisions de bascule Lot 1 (soldées)

- ~~Retrait des 4 palettes Spectra au profit du couple lime/cyan~~ → **fait** (UI-D-005 confirmée par le « go » Lot 1 ; `authority-prefs` v6 supprime `palette`).
- ~~Bascule `--a-accent` vers le rôle d'action Graphite~~ → **tranché** : lime fonctionnel (teinte 600 en clair pour l'AA, 400 en sombre), encre `#ffffff` / `#111113` ; cyan réservé à `--a-info` et aux courbes (`--a-chart-sky`).
- Structure `data-theme` / `data-density` et thème clair par défaut **conservés**.

## 5. Prochaines étapes tokens

- Lot 3 (polices Geist / Geist Mono, échelle, tabular nums) : **soldé** — voir [RAPPORT-LOT-3-2026-12-21.md](RAPPORT-LOT-3-2026-12-21.md).
- ~~Renommage éventuel des classes `.a-spectra-*` et `--a-title-blue*` (dette de nommage) lors des lots shell/composants.~~ → **`.a-spectra-stage` / `.a-spectra-frame` renommées `.a-shell-stage` / `.a-shell-frame` au Lot 9** (2026-12-22, UI-D-038) ; `--a-title-blue*` reste en dette de nommage (aucune classe `.a-spectra-*` restante dans le code).
- Lot 2 (verre) : **soldé** — voir [RAPPORT-LOT-2-2026-12-21.md](RAPPORT-LOT-2-2026-12-21.md).
