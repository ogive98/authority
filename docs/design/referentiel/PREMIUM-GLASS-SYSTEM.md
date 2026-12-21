# Premium Glass System

**Statut :** proposé
**Date :** 2026-12-21
**Périmètre :** surfaces vitrées de toutes les interfaces AUTHORITY legacy
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md), [NAVIGATION-AND-INTERACTION-SYSTEM.md](NAVIGATION-AND-INTERACTION-SYSTEM.md)

## 1. Principe

Le verre (graphite) donne la **profondeur** sans sacrifier la lisibilité : gradients subtils, reflets contrôlés (liseré clair en haut), transparence maîtrisée, flou limité. Objectif : élégant, moderne, minimaliste, premium — jamais décoratif au détriment de la lecture.

## 2. Règles obligatoires

1. **Surfaces flottantes uniquement** : header en pilules, rail latéral en cartes, overlays/fenêtres, menus, panneaux contextuels, tuiles d'accueil. **Jamais de verre derrière un tableau dense** ni sous un texte dense sans preuve de contraste.
2. **Recette type** : fond en dégradé linéaire doux (2–3 arrêts, opacité ~0,6–0,9), `backdrop-filter: blur()` borné, liseré interne clair, ombre portée discrète en deux niveaux (cadre + contact). Les valeurs chiffrées vivent dans les tokens, pas dans les composants.
3. **Fallback opaque** : chaque surface vitrée doit rester lisible si `backdrop-filter` est indisponible ou désactivé (surface solide équivalente). `prefers-reduced-transparency` → fallback.
4. **Budget performance** : poste cible ~7,6 Go de RAM — flou limité aux surfaces flottantes, jamais sur des listes/tableaux qui défilent ; mesurer le défilement sur le poste réel avant de généraliser (règle héritée de `globals.css`/D294).
5. **Thèmes** : recette claire et recette sombre distinctes ; le verre sombre garde un texte à contraste mesuré.
6. **Pas de sur-empilement** : pas plus de deux niveaux de verre superposés visibles à la fois (ex. overlay de verre sur un header de verre déjà flouté : préférer un voile sombre uniforme pour le backdrop).
7. Pas de grandes zones colorées ; le lime/cyan restent des accents, jamais un fond de verre pleine page.

## 3. Backdrop des fenêtres

Le voile derrière une fenêtre active assombrit **et** floute (comportement de référence : Thunder Control — à étudier avant de figer, voir [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md)). La fenêtre active reste nette, lisible et détachée.

## 4. État actuel (2026-12-21)

- Le shell et l'accueil livrés sont en **Spectra** : surfaces opaques, pas de verre (seule la maquette archive [../maquettes/signal.css](../maquettes/signal.css) contient une recette de verre Orvion, non appliquée).
- `globals.css` conserve des classes historiques `a-glass*` utilisées par `ADialog` (`a-glass-strong`) ; leur rendu doit être audité au Lot 2.
- Aucune surface Graphite n'est implémentée : statut **non implémenté**.
