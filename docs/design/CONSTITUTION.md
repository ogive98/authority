# AUTHORITY — Constitution d’interface v1.0

**Statut :** adoptée (propriétaire, 2026-12-25 — UI-D-051) · remplace la direction *Premium Glass Graphite* (UI-D-002, UI-D-003, UI-D-006, UI-D-014)
**Date :** 2026-12-25 (pack reçu le 2026-12-25)
**Périmètre :** AUTHORITY legacy (`apps/web` en premier lieu ; **tout écran**, y compris `/login` et le splash Electron — harmonisés dans un lot ultérieur, UI-D-052)
**Dépend de :** [`design/tokens.css`](../../design/tokens.css)
**Utilisé par :** [COMPONENTS.md](COMPONENTS.md), [SCREENS.md](SCREENS.md), [MODULE.md](MODULE.md), [PROMPT-MAITRE.md](PROMPT-MAITRE.md), `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/authority-constitution.mdc`

Ce document s’impose à tout écran, module et composant. En cas de conflit avec une demande, signaler le conflit avant de coder.

## Contexte
ERP B2B dense, agroalimentaire (produits laitiers) puis commercial. Opérateurs, gestionnaires, comptables, responsables, administrateurs, 8 h/jour. NestJS + Next.js. Français, traduction prévue. Desktop web (1440×900), clavier et souris. Tablette et mobile non supportés en V1.

## Direction artistique
Moderne, sobre, précise : « instrument industriel », pas tableau de bord décoratif. Graphite + lime. Sidebar sombre, contenu clair. Mode sombre hors V1 — la V1 est claire uniquement (UI-D-052).

## Principes
1. **Densité maîtrisée** : la donnée d’abord, avec un alignement strict.
2. **Hiérarchie par position, taille et espace** avant la couleur.
3. **Surfaces plates** : profondeur seulement sur champs (inset), panneaux (ombre légère), modales.
4. **Lime rare** : action principale, sélection, navigation active. Une seule action primaire par vue.
5. **Familiarité** : même geste, même place, même mot dans tous les modules.
6. **Clavier complet** : tout est faisable sans souris.
7. **Accessibilité WCAG 2.2 AA** et mouvement fonctionnel uniquement.

## Interdits
Molettes, bascules physiques, boutons à LED, dégradés, verre dépoli, lueurs, grands arrondis, cartes empilées sans raison, animations d’entrée, hex en dur, titre > 21 px, texte < 12 px.

## Couleur
Tokens dans [`design/tokens.css`](../../design/tokens.css) — source unique, ne jamais écrire un hex ailleurs. Le lime vif n’est jamais un texte ni un indicateur sur fond clair : texte graphite dessus. Sur clair, liens et focus en lime foncé. Le succès est sarcelle, pas lime. Un statut = couleur + icône + libellé.

**Rôles (UI-D-052) :** lime = action, actif, focus. **Orange `--signal-bg/fg/border` = signal opérationnel** (retard, échéance, KPI à surveiller). Ambre = avertissement de statut, rouge = danger/erreur, bleu = information.

## Typographie
**Space Grotesk** (auto-hébergée, OFL ; repli `system-ui`). Chiffres tabulaires (`tnum`) pour montants, quantités, dates. Titre 21/600, section 15/600, corps et cellules 13/400, labels et boutons 12,5, en-têtes et métadonnées 12. Casse normale partout, y compris les en-têtes de tableau (600, texte secondaire).

## Disposition
Sidebar 238/62 · Topbar 54 · En-tête de page 56 (titre + actions) · Filtres 44 · Tableau · Pagination.
Titre et actions partagent une ligne pour donner la hauteur aux données. Avec une sélection, la barre de sélection remplace la ligne des filtres (aucun saut de mise en page). Jamais d’action sur sélection sans sélection.

**Shell (extension UI-D-052, décisions du 2026-12-24 conservées) :** rail gauche repliable 238 / 62 px, shell bar 54 px, **rail droit à onglets Actions / Widgets**, fond **dot-grid statique discret** (jamais animé). Le rail droit accompagne le modèle A/B/C de [SCREENS.md](SCREENS.md) sans le remplacer ; dimensions du rail droit et pas du motif fixés au lot pilote.

## Sidebar
3 niveaux maximum, retrait 22 px, chevron séparé du libellé, un seul module ouvert, état mémorisé, ellipsis + info-bulle, actif = fond `--sidebar-active` + trait lime 3 px.

## Clavier
| Touche | Action |
|---|---|
| Ctrl+K | Recherche globale |
| / | Recherche locale |
| Alt+N | Créer |
| Ctrl+S | Enregistrer |
| Ctrl+Entrée | Enregistrer et nouveau |
| ↑ ↓ | Ligne précédente / suivante |
| Espace | Sélectionner |
| Entrée | Ouvrir |
| Échap | Fermer (confirmer si saisie non enregistrée) |

Les raccourcis à un caractère sont inactifs dans un champ. Focus : anneau 2 px `--border-focus`, offset 2 px (lime 400 dans la sidebar).

## Cibles
24×24 minimum, 32×32 recommandé. Les tailles 29 et 32 px sont admises en V1 souris ; une V2 tactile passera à 44 px.

## Mouvement
`--motion` (140 ms, ease-out) et `0 ms` sous `prefers-reduced-motion` ; survols et micro-interactions sobres (budget 140–200 ms, UI-D-052) ; aucune animation d’entrée.

## Gouvernance
- Cette constitution, [COMPONENTS.md](COMPONENTS.md), [SCREENS.md](SCREENS.md), [MODULE.md](MODULE.md) et [`design/tokens.css`](../../design/tokens.css) ne se modifient que sur accord explicite du propriétaire, consigné dans [referentiel/UI-DECISIONS.md](referentiel/UI-DECISIONS.md).
- Avant de livrer : `python scripts/check-design.py` (contrastes des tokens + hex en dur dans le kit).
- Le référentiel *Premium Glass Graphite* (`docs/design/referentiel/`, Lots 0–12) est une **archive** ; ses tokens `--a-*` restent dans `apps/web/src/app/globals.css` jusqu’à leur migration (lot pilote, UI-D-052).
