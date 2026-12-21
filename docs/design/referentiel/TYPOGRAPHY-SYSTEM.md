# Typography System

**Statut :** proposé (cible Geist validée par le propriétaire 2026-12-21, UI-D-003 ; intégration non commencée)
**Date :** 2026-12-21
**Périmètre :** `apps/web`, `apps/portal-pwa`, `apps/authority-x`, `apps/electron` (splash gelé)
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [RESPONSIVE-AND-RTL-STANDARDS.md](RESPONSIVE-AND-RTL-STANDARDS.md)

## 1. Cible retenue (décision propriétaire UI-D-003)

- **Geist** (variable, latin) pour toute l'interface.
- **Geist Mono** pour les références techniques (codes article, numéros de document, montants alignés en colonne) et les données numériques adaptées.
- **Auto-hébergement obligatoire** : fichiers `.woff2` dans `apps/web/src/app/fonts/`, chargés via `next/font/local` (même mécanisme qu'Outfit aujourd'hui). **Zéro requête externe** (pas de CDN, pas de Google Fonts).
- **Arabe** : pas de police arabe embarquée — **repli système** arabe si une langue RTL est ajoutée un jour. Les locales actives restent **fr et it** (UI-D-007).
- Licence des polices à consigner dans `apps/web/src/app/fonts/NOTICE.txt`.
- Le splash Electron gelé conserve ses polices actuelles jusqu'à l'arbitrage UI-D-006.

## 2. État actuel du code (à remplacer au Lot 3)

| Fichier | Rôle actuel | Sort cible |
|---|---|---|
| `apps/web/src/app/fonts/inter-latin-var.woff2` | Inter variable (Spectra) | Remplacement par Geist |
| `apps/web/src/app/fonts/jetbrains-mono-latin-var.woff2` | Mono chiffres/codes | Remplacement par Geist Mono |
| `apps/web/src/app/fonts/outfit-latin-var.woff2` | Outfit (login / héritage) | Conservé pour `/login` gelé ; retiré ailleurs |
| `apps/web/src/app/fonts.css` | Polices de prévisualisation de l'éditeur d'étiquettes (Roboto OFL) | Hors interface (éditeur) — conservé |
| `apps/portal-pwa/src/app/fonts/` | Outfit + JetBrains Mono | Aligné au Lot 11 |

Note d'audit : `inter-latin-var.woff2` est présent sur disque mais **non suivi par git** au 2026-12-21 — à régulariser (ou à remplacer par Geist) au Lot 3.

## 3. Hiérarchie typographique (proposition)

| Rôle | Taille | Graisse | Remarques |
|---|---|---|---|
| Titre de page | `--a-title-size` (1,625 rem) | 600 | tracking serré, une ligne + `truncate` |
| Titre de section | 11–12 px | 600 | capitales, tracking large (usage mesuré dans le dock) |
| KPI héro | `clamp(1.5rem, 2vw, 1.875rem)` | 600 | `tabular-nums`, `whitespace-nowrap` |
| KPI secondaire | 30 px | 600 | `tabular-nums` |
| Corps | 13–14 px | 400–500 | densité confortable / compacte |
| Navigation | 13 px | 500 | libellés courts |

Les tailles définitives sont fixées par maquette au Lot 3, pas par ce tableau.

## 4. Règles de texte

- **Chiffres** : `font-variant-numeric: tabular-nums` (classe `a-tabular`) pour tout montant, compteur, date en colonne ; mono (Geist Mono) pour les codes/références.
- **Formats** : dates, nombres et devises via l'API `Intl` avec la locale active (fr / it) ; devise affichée selon les données (`TND`, `EUR`…) ; jamais de format codé en dur.
- **Débordement** : libellé tronqué → `truncate` + conteneur `min-w-0` ; texte multi-ligne → `line-clamp` ; jamais de chevauchement d'icône sur libellé ; boutons dont le libellé grandit (IT plus long que FR) : pas de saut de largeur.
- **Casse** : phrase normale (pas de capitales décoratives) ; verbes à l'infinitif pour les actions ; pas de jargon technique dans l'interface.
- **Traductions** : aucune chaîne en dur dans un composant — passer par le catalogue i18n ; tester FR et IT sur chaque écran.
- **Chaînes numériques ou techniques** (codes, IBAN, e-mails) : direction LTR forcée même dans un futur contexte RTL (`dir="ltr"` isolé).
