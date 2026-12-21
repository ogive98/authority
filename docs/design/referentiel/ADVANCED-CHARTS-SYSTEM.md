# Advanced Charts System

**Statut :** proposé
**Date :** 2026-12-21
**Périmètre :** graphiques et visualisations de `apps/web` (analytique, accueil, modules) et des portails
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md), [ACCESSIBILITY-STANDARDS.md](ACCESSIBILITY-STANDARDS.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## 1. État réel du code (2026-12-21)

- **Aucune bibliothèque de graphiques installée** (ni recharts, ni chart.js, ni d3) : rendu **SVG fait main** dans `apps/web/src/components/analytics/charts.tsx`, jauges circulaires du dock d'actions, donuts du widget « Caisses & carburant » de l'accueil, sparklines des tuiles.
- Palette actuelle : tokens `--a-c1..c4` (Spectra) ; la cible Graphite n'utilise que graphite + lime + cyan (UI-D-002/005).
- Page analytique : `(shell)/analytics` + `components/analytics/*` (11 fichiers).

## 2. Règles obligatoires

1. **Tenue dans le conteneur** : tout graphique vit dans un conteneur `overflow-hidden` avec largeur 100 % et hauteur réservée ; aucun débordement aux largeurs 390 / 768 / 1280 / 1440 ; pas de défilement horizontal de page provoqué par un graphique.
2. **Couleurs par rôle** : séries primaires en graphite (nuances), série mise en avant en lime, série secondaire/contextuelle en cyan ; **pas d'arc-en-ciel** ; jamais plus de 2 accents colorés dans un même graphique ; légende textuelle obligatoire.
3. **Lisibilité** : valeurs en chiffres tabulaires ; axes et libellés tronqués proprement ; pas de chevauchement d'étiquettes (saut automatique des libellés si espace insuffisant) ; devise et séparateurs selon la locale (fr/it).
4. **États** : chargement (squelette), vide (« aucune donnée sur la période »), erreur, indisponible (module non activé / accès refusé) — **jamais de chiffres inventés** pour remplir un graphique.
5. **Accessibilité** : chaque graphique porte un titre/résumé accessible (`aria-label` ou tableau de données masqué visuellement) ; l'information n'est jamais portée par la seule couleur ; contraste des traits ≥ 3:1.
6. **Info-bulles** : accessibles au clavier, jamais coupées par le bord du conteneur.
7. **Performance** : SVG léger ; pas de bibliothèque ajoutée sans décision dans [UI-DECISIONS.md](UI-DECISIONS.md).
8. **Impression** (`/dev/print`, documents) : les graphiques imprimés basculent sur un rendu lisible sur fond blanc.

## 3. Liste des visualisations à couvrir (Lot 7)

KPI + delta, barres verticales/horizontales, barres empilées, barre hachurée d'objectif, sparkline, ligne d'objectif pointillée, anneaux/jauges, donuts, grille de chaleur, tableau croisé. Chaque type reçoit une spécification (données, axes, états, responsive) au Lot 7.
