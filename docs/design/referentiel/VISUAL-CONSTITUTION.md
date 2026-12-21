# Constitution graphique AUTHORITY

**Statut :** validé (direction, propriétaire 2026-12-21) — implémentation cible : non commencée
**Date :** 2026-12-21
**Périmètre :** toutes les interfaces d'AUTHORITY legacy (web, portails, PWA, X, Electron, Thunder) — présent et futur
**Dépend de :** décisions propriétaire (UI-D-001 à UI-D-004 dans [UI-DECISIONS.md](UI-DECISIONS.md))
**Utilisé par :** tous les documents du référentiel

## 1. Direction retenue : Premium Glass Graphite

- **Graphite et gris** comme base dominante (surfaces, textes, structure).
- **Lime** comme accent fonctionnel principal (action, état actif, repère de donnée).
- **Cyan** comme accent secondaire (information, lien, visualisation secondaire).
- Surfaces avec **gradients subtils, reflets contrôlés, transparence maîtrisée, profondeur**.
- Esthétique élégante, moderne, minimaliste, premium ; **densité compacte** ; hiérarchie visuelle claire.
- Typographie : **Geist** (latin) + **Geist Mono** (références techniques, données numériques adaptées) ; repli système pour l'arabe (UI-D-003).

Les proportions chromatiques sont des **orientations**, pas des quotas de remplissage.

## 2. Interdits fondamentaux

- Pas de surfaces plates et fades ; pas de grandes zones colorées inutiles.
- Pas d'accumulation de bordures, d'icônes ou d'arrondis ; pas d'espaces vides excessifs.
- Aucune couleur hors tokens ; aucun texte courant coloré sans rôle sémantique.
- Aucun chevauchement : textes, titres, boutons, icônes, badges, cellules, graphiques doivent tenir dans leur conteneur à toutes les largeurs testées, dans toutes les langues actives, clair et sombre.
- Aucune valeur inventée pour remplir un écran (états loading / vide / erreur / interdit / indisponible distincts).
- Aucune logique métier dans un composant graphique ; aucun contournement des contrats API.
- Aucun emoji dans l'interface.

## 3. Portée

Le référentiel couvre **toutes** les surfaces : pages et modules métier, fenêtres/modales/overlays, Thunder Core, interfaces X, Ctrl+K et commandes, portails (client, fournisseur, employé, PWA), éditeurs et Builders (Éditeur graphique, Automatisation, FORGE), tableaux de bord, formulaires, tableaux, graphiques, authentification et interfaces système.

**Exception en vigueur (UI-D-006, à arbitrer)** : l'écran `/login` et le splash Electron sont **gelés** depuis le 2026-12-18 (décision propriétaire). La cible Graphite les couvre à terme, mais aucun lot ne les modifie avant un arbitrage explicite.

## 4. Protection absolue du socle

Mission **frontend + documentation** uniquement. Interdit sans autorisation explicite de modifier : le backend (`apps/api`), les frontières de modules, l'identité, les permissions et la sécurité, la tenancy, les contrats API et événements, l'audit et la gouvernance, les migrations et données métier. Les composants graphiques restent sans logique métier.

## 5. Hiérarchie et résolution des contradictions

1. Constitution (ce document) → 2. systèmes spécialisés → 3. spécifications de composants → 4. feuille de route → 5. registre de décisions → 6. suivi d'implémentation.

Une contradiction n'est jamais tranchée en silence : elle est inscrite dans [UI-DECISIONS.md](UI-DECISIONS.md) avec ses conséquences et une proposition d'arbitrage. Pas de duplication : une règle a un seul document propriétaire, les autres y renvoient.

## 6. Preuve avant conformité

Aucune interface n'est déclarée conforme sur la seule lecture du code : elle doit être **vérifiée dans son rendu réel** selon [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md) (captures réelles, thèmes clair/sombre, langues actives FR/IT, largeurs 1440→390, absence de débordement/chevauchement, absence d'erreur console/hydratation).

## 7. État de départ (2026-12-21)

Le code porte encore la direction **Spectra** (shell + accueil livrés, commit `3a2f12a`) et des reliquats Orvion/Outfit (login, portails, Electron). La correspondance entre l'existant et la cible est tenue dans [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md). Tant qu'un lot n'est pas validé, **la cible reste une cible**.
