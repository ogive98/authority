# Typography System

**Statut :** implémenté (Lot 3, 2026-12-21 ; étendu à la PWA et à l'app X au Lot 11) — Geist + Geist Mono auto-hébergées en vigueur ; Outfit réservée à `/login` gelé
**Date :** 2026-12-23 (création 2026-12-21 ; Lot 11 : `apps/portal-pwa`, `apps/authority-x`)
**Périmètre :** `apps/web`, `apps/portal-pwa`, `apps/authority-x`, `apps/electron` (splash gelé)
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [RESPONSIVE-AND-RTL-STANDARDS.md](RESPONSIVE-AND-RTL-STANDARDS.md)

## 1. Cible retenue (décision propriétaire UI-D-003, réalisée au Lot 3)

- **Geist** (variable, latin) pour toute l'interface.
- **Geist Mono** pour les références techniques (codes article, numéros de document, montants alignés en colonne) et les données numériques adaptées.
- **Auto-hébergement obligatoire** : fichiers `.woff2` dans `apps/web/src/app/fonts/`, chargés via `next/font/local` (`apps/web/src/app/layout.tsx`). **Zéro requête externe** (pas de CDN, pas de Google Fonts).
- **Arabe** : pas de police arabe embarquée — **repli système** arabe (`"Noto Sans Arabic", Tahoma`) si une langue RTL est ajoutée un jour. Les locales actives restent **fr et it** (UI-D-007).
- Licence des polices consignée dans `apps/web/src/app/fonts/NOTICE.txt` (OFL 1.1).
- Le splash Electron gelé conserve ses polices actuelles jusqu'à l'arbitrage UI-D-006.

## 2. État actuel du code (Lot 3)

| Fichier | Rôle actuel | Sort |
|---|---|---|
| `apps/web/src/app/fonts/geist-latin-var.woff2` | Geist variable 100–900 (69 764 o, sha256 `67bf41ef…c2ef`) — paquet npm `geist@1.10.0`, redistribué sans modification | En usage — `--font-sans` (UI-D-014) |
| `apps/web/src/app/fonts/geist-mono-latin-var.woff2` | Geist Mono variable 100–900 (71 196 o, sha256 `a3046bc7…4c6e`) — même paquet | En usage — `--font-mono` (UI-D-014) |
| `apps/web/src/app/fonts/outfit-latin-var.woff2` | Outfit 400–700 | Conservé pour `/login` gelé uniquement (`--font-outfit`, bloc `.a-auth-*`) |
| `apps/web/src/app/fonts/NOTICE.txt` | Licences OFL 1.1 Geist, Geist Mono, Outfit + provenance | Suivi par git depuis le Lot 3 |
| `apps/web/src/app/fonts.css` | Polices de prévisualisation de l'éditeur d'étiquettes (Roboto OFL) | Hors interface (éditeur) — conservé |
| `apps/portal-pwa/src/app/fonts/` | Geist + Geist Mono (`geist-latin-var.woff2`, `geist-mono-latin-var.woff2`, `NOTICE.txt`) — depuis le **Lot 11** (Outfit + JetBrains Mono supprimées) ; copiées dans `out/` par `copy-assets.mjs` | En usage PWA (UI-D-045) |
| `apps/authority-x/public/fonts/` | Geist + Geist Mono (`geist-latin-var.woff2`, `geist-mono-latin-var.woff2`, `NOTICE.txt`) — depuis le **Lot 11** (Outfit + JetBrains Mono supprimées) | En usage app X (UI-D-044) |

Retirés au Lot 3 : `inter-latin-var.woff2` (non suivi, supprimé du disque), `jetbrains-mono-latin-var.woff2` (supprimé du dépôt).

Chaînes calculées dans le navigateur (probes Lot 3, `docs/design/captures/referentiel/lot-3/probes.json`) :
- `--a-font-sans` : `geist, "geist Fallback", "Segoe UI", "Noto Sans Arabic", Tahoma, system-ui, sans-serif`
- `--a-font-mono` : `geistMono, "geistMono Fallback", ui-monospace, Menlo, Consolas, monospace`
- `/login` (contexte anonyme) : `.a-auth-split` → `outfit, "outfit Fallback", "Segoe UI", system-ui, sans-serif` (inchangé).

Note : `next/font/local` précharge les trois variables déclarées dans `layout.tsx` ; sur `/login`, Geist et Geist Mono sont donc requêtées localement (`/_next/static/media/*.woff2`) sans jamais s'appliquer au rendu gelé. Aucune requête ne sort de l'origine.

## 3. Hiérarchie typographique (implémentée, mesurée au Lot 3)

| Rôle | Taille | Graisse | Mesure / remarque |
|---|---|---|---|
| Titre de page (Accueil `/`) | `h1` 30 px à 1440 (26 px à 390) | 600 | « Mission Control », `--a-tracking-title` −0,03em |
| Titre de page (`AScreenHeader`) | `--a-title-size` 26 px (1,625 rem) | 600 | « Préférences », « Ventes », « Documents » |
| KPI héro | `clamp(1.5rem, 2vw, 1.875rem)` | 600 | `tabular-nums`, `whitespace-nowrap` |
| KPI secondaire | 30 px | 600 | `tabular-nums` |
| KPI compact (cartes cockpit) | 20 px mesuré (`/sales`) | 600 | `lining-nums tabular-nums` |
| Corps | 13 px / 400, interligne 18,85 px (1,45), tracking −0,02em | 400 | `body` |
| Échelle tokens | `--a-text-xs` 11 px → `--a-text-2xl` 24 px | — | `globals.css` |

Aucune taille n'a été modifiée au Lot 3 : l'échelle existante était déjà portée par les tokens ; le Lot 3 change la **police** et les **formats**.

## 4. Règles de texte

- **Chiffres** : `font-variant-numeric: tabular-nums lining-nums` (classe `a-tabular`, inchangée, utilisée dans 115 fichiers TSX ; mesurée `lining-nums tabular-nums` sur `/`, `/sales`, `/documents`, `/analytics`, `/delivery/crates`, `/dev/tokens`) ; mono (Geist Mono, `.a-mono`) pour les codes/références.
- **Formats** : dates, nombres et devises via l'API `Intl` avec la locale active (fr / it) ; devise affichée selon les données (`TND`, `EUR`…) ; jamais de format codé en dur.
- **Débordement** : libellé tronqué → `truncate` + conteneur `min-w-0` ; texte multi-ligne → `line-clamp` ; jamais de chevauchement d'icône sur libellé ; boutons dont le libellé grandit (IT plus long que FR) : pas de saut de largeur.
- **Casse** : phrase normale (pas de capitales décoratives) ; verbes à l'infinitif pour les actions ; pas de jargon technique dans l'interface.
- **Traductions** : aucune chaîne en dur dans un composant — passer par le catalogue i18n ; tester FR et IT sur chaque écran.
- **Chaînes numériques ou techniques** (codes, IBAN, e-mails) : direction LTR forcée même dans un futur contexte RTL (`dir="ltr"` isolé).

## 5. Formats localisés (Lot 3)

- **Montants KPI Accueil** : `formatTnd()` dans `apps/web/src/lib/home-kpis.ts` — `Intl.NumberFormat` (`it-IT` / `fr-TN`), 3 décimales, devise issue des données (`TND`). La locale est lue depuis `useLocaleStore` (`apps/web/src/hooks/use-home-kpis.ts`) et entre dans la clé React Query.
  - Mesuré : FR `1 764,640 TND` · IT `1.764,640 TND` (même montant, séparateurs de la locale).
- **Analytics** : `apps/web/src/lib/analytics-format.ts` (`localeTag()`, `it-IT` / `fr-TN`) déjà localisé — mesuré `/sales` FR `124 752 TND` / IT `124.752 TND`, `186,24 TND` dans les deux locales (virgule décimale IT).

## 6. Dette connue (hors Lot 3, tracée Lot 10)

- **Dates et nombres codés en dur `fr-TN` dans les modules métier** : 60 occurrences `toLocaleDateString`/`toLocaleString` avec `"fr-TN"` littéral (caisse, coûts, documents, HACCP, factures…) et ~126 `toFixed(` — non localisés au changement de langue IT. Le Lot 3 a posé les fondations (polices, tabular nums, KPI Accueil) sans parcourir les ~96 pages ; à reprendre par vagues au Lot 10 (règle §4 « jamais de format codé en dur »).
- **Course d'hydratation i18n IT préexistante** (voir [RAPPORT-LOT-2-2026-12-21.md](RAPPORT-LOT-2-2026-12-21.md)) : 0 occurrence sur les 64 captures et 28 probes du Lot 3, mais le mécanisme (`AButton`/`useUiT`) est inchangé. → **traitée au Lot 9** (UI-D-035 `useHydratedLocale()`, UI-D-037 garde `ItalianOverlay`).
- **Formats restants `fr-TN`/`fr-FR`** — résorbés au Lot 10 (modules), au Lot 11 (éditeurs, portail, employé) et au **Lot 12** (UI-D-049 : `invite/[token]/invite-client.tsx`, `verify/verify-client.tsx`, `dev/charts/page.tsx`, `apps/authority-x/src/engine/parser.ts`) ; audit i18n final : 0 chaîne sans IT.
