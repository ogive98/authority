# Motion System

**Statut :** proposé (règles existantes D294 conservées)
**Date :** 2026-12-21
**Périmètre :** toutes les interfaces AUTHORITY legacy ; intro de marque et splash Electron : annexe gelée [../../UI-BRAND-MOTION.md](../../UI-BRAND-MOTION.md)
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [DESIGN-TOKENS.md](DESIGN-TOKENS.md)
**Utilisé par :** [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md), [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [NAVIGATION-AND-INTERACTION-SYSTEM.md](NAVIGATION-AND-INTERACTION-SYSTEM.md)

## 1. Règles héritées (D294, toujours en vigueur)

- Durée des transitions fonctionnelles **≤ 250 ms** ; pas d'animation décorative dans les espaces de travail.
- **`prefers-reduced-motion` obligatoire** : toute animation doit avoir un état réduit ou statique utilisable (jamais de contenu masqué par une animation non jouée).
- Mouvement au service du sens : apparition, hiérarchie, confirmation — pas de gadget.

## 2. Cible Graphite (à préciser au Lot 8)

| Usage | Intention | Durée indicative |
|---|---|---|
| Survol / focus | changement d'état sobre | 120–160 ms |
| Ouverture / fermeture de fenêtre | fondu + léger décalage, subtil | 160–220 ms |
| Barre de chargement en tête de fenêtre | progression fine, non bloquante | continue |
| Pilule active de navigation | transition de fond | ≤ 200 ms |
| Graphiques | apparition sobre ou aucune | ≤ 250 ms |
| Chargement de page | squelettes (ASkeleton) plutôt que spinner plein écran | — |

## 3. Interdits

- Rebond, élastique, rotation continue décorative, parallaxe, défilement détourné, carrousel automatique.
- Animation qui masque un état d'erreur, d'échec ou de chargement infini sans indice textuel.
- Animation sur du verre/`backdrop-filter` en défilement dense (coût mémoire sur poste 7,6 Go).

## 4. État actuel

- Actif : intro de marque `/login` (`brand-reveal.tsx`), boule réactive (`dot-field.tsx`, `orb`), splash Electron — détail mesuré dans [../../UI-BRAND-MOTION.md](../../UI-BRAND-MOTION.md). **Gelés (UI-D-006).**
- Actif shell Spectra : points « pulse » décoratifs, bascule de thème/panneaux avec `transition` 200 ms.
- Aucune bibliothèque d'animation installée (pas de framer-motion) : CSS uniquement. Conserver cette sobriété sauf besoin démontré.

## 5. Vérification

Probe `prefers-reduced-motion: reduce` sur chaque écran modifié ; mesure qu'aucun contenu n'est invisible sans animation ; pas de saccade mesurable sur le poste cible au défilement des pages denses.
