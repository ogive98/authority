# UI Transformation Roadmap — feuille de route par lots

**Statut :** Lot 0 terminé (2026-12-21) ; **Lot 1 terminé** (2026-12-21) ; **Lot 2 terminé** (2026-12-21) ; **Lot 3 terminé** (2026-12-21) ; **Lot 4 terminé** (2026-12-22) ; **Lot 5 terminé** (2026-12-22) ; **Lot 6 terminé** (2026-12-22) ; **Lot 7 terminé** (2026-12-22) ; **Lot 8 terminé** (2026-12-22) ; **Lot 9 terminé** (2026-12-22) ; **Lot 10 terminé** (2026-12-23) ; Lots 11 à 12 **non démarrés** — « go pour le reste des lots » du 2026-12-22 autorise leur exécution séquentielle, un lot clos avant le suivant
**Date :** 2026-12-23 (création 2026-12-21)
**Périmètre :** AUTHORITY legacy
**Dépend de :** [UI-INVENTORY.md](UI-INVENTORY.md), [UI-DECISIONS.md](UI-DECISIONS.md), [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md)
**Utilisé par :** [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md), [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md)

## Règle de lot

Un lot n'est **jamais** déclaré terminé sans : objectifs et périmètre explicites, dépendances satisfaites, fichiers touchés listés, critères d'acceptation vérifiés dans le rendu réel, tests/probes exécutés, rapport de fin de lot (modèle §3) et mise à jour de [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md). Aucun « go » implicite d'un lot au suivant. Le socle backend ne change jamais (Constitution §4).

## 1. Lots

| Lot | Objectif | Périmètre / fichiers principaux | Dépend de | Critères d'acceptation (résumé) | Statut |
|---|---|---|---|---|---|
| **0** | Audit + référentiel + roadmap, **sans code** | `docs/design/referentiel/*`, `docs/README.md`, statut de DIRECTION-ARTISTIQUE | — | Inventaire réel, contradictions listées, décisions tracées | **terminé** 2026-12-21 |
| **1** | Fondations : tokens Graphite (clair + sombre), thème clair par défaut conservé, sort des palettes (UI-D-005), nettoyage tokens Spectra/Orvion | `apps/web/src/app/globals.css`, `stores/prefs-store.ts` (migration), `components/shell/sidebar.tsx` (popover palette) | Lot 0, UI-D-005 confirmée | Paires texte/fond mesurées AA ; `/dev/tokens` à jour ; tsc + eslint 0 ; aucune palette résiduelle | **terminé** 2026-12-21 — [RAPPORT-LOT-1](RAPPORT-LOT-1-2026-12-21.md) |
| **2** | Surfaces Premium Glass : recette verre graphite (clair/sombre), surfaces flottantes uniquement, fallback opaque, `prefers-reduced-transparency` | `globals.css`, classes de surfaces, `a/a-dialog.tsx` (`a-glass-strong`), tuiles d'accueil | Lot 1 | Captures clair/sombre ; contraste vérifié sur verre ; pas de flou sur tableaux denses ; défilement sans saccade sur poste cible | **terminé** 2026-12-21 — [RAPPORT-LOT-2](RAPPORT-LOT-2-2026-12-21.md) |
| **3** | Typographie et mise en page : Geist + Geist Mono auto-hébergées, échelle, formats nombres/dates/devises | `apps/web/src/app/fonts/*`, `fonts` config Next, `globals.css`, composants de titres/KPI | Lot 1, UI-D-003 | Zéro requête réseau externe de police ; FR/IT sans débordement ; chiffres tabulaires | **terminé** 2026-12-21 — [RAPPORT-LOT-3](RAPPORT-LOT-3-2026-12-21.md) |
| **4** | Moteur central des fenêtres : étude Thunder Core + ADrawer/ADialog, moteur unique (voile flouté, focus, pile, barre de chargement, Échap, scroll lock), migration des 7 overlays manuels | `components/a/` (moteur), `shell/*overlay*`, `backup`/`repair` step-up, `pwa-install`, `thunder-cc-boot-overlay`, `portal-pwa` | Lots 1–3 | Probe clavier (ouverture, piège, Échap, restauration focus) ; pile de 2 fenêtres ; aucun fond qui défile ; captures clair/sombre | **terminé** 2026-12-22 — [RAPPORT-LOT-4](RAPPORT-LOT-4-2026-12-21.md) (portal-pwa reporté Lot 11) |
| **5** | Iconographie : audit de toutes les icônes, tailles, aria, miroir directionnel | `shell/module-icons.ts`, `icon-personality.ts`, composants consommateurs | Lot 1 | Table d'icônes documentée dans ICONOGRAPHY-SYSTEM ; aucune icône hors Lucide | **terminé** 2026-12-22 — [RAPPORT-LOT-5](RAPPORT-LOT-5-2026-12-22.md) |
| **6** | Bibliothèque de composants : contrats, états, tenue des tableaux/boutons/badges, convergence `a/*` vs `ui/*`, galerie `/dev/*` | `components/a/*`, `components/ui/*`, `app/dev/*` | Lots 1–5 | Galerie complète clair/sombre FR/IT ; aucun débordement ; contrat par composant respecté | **terminé** 2026-12-22 — [RAPPORT-LOT-6](RAPPORT-LOT-6-2026-12-22.md) |
| **7** | Graphiques et visualisations : spécification des types, conteneurs, accents graphite/lime/cyan, états vides | `components/analytics/charts.tsx`, jauges dock, donuts accueil, widgets | Lots 1, 3, 6 | Aucun débordement 390→1440 ; états vide/erreur ; `aria-label`/tableau de données ; palette conforme | **terminé** 2026-12-22 — [RAPPORT-LOT-7](RAPPORT-LOT-7-2026-12-22.md) |
| **8** | Animations et micro-interactions : durées ≤ 250 ms, reduced-motion, transitions de fenêtres | `globals.css`, composants concernés | Lots 2, 4 | Probe `prefers-reduced-motion` ; aucun contenu masqué sans animation | **terminé** 2026-12-22 — [RAPPORT-LOT-8](RAPPORT-LOT-8-2026-12-22.md) |
| **9** | Navigation et interfaces centrales : header, rail, fil d'Ariane, dock d'actions, notifications, Thunder Core | `components/shell/*`, `app/(shell)/thunder` | Lots 1–8 | Shell conforme Graphite, 1440→390, clair/sombre, FR/IT ; registre et droits inchangés | **terminé** 2026-12-22 — [RAPPORT-LOT-9](RAPPORT-LOT-9-2026-12-22.md) |
| **10** | Modules métier progressivement (regroupés par vagues thématiques), puis `/login` + splash **seulement si UI-D-006 tranchée** | pages `(shell)/*` par vagues (ex. ventes/production → finance → RH/paie → livraison/flotte → shield/admin → reste) | Lot 9 | Une vague = une revue visuelle complète ; 0 erreur console/hydratation ; rôles/permissions inchangés | **terminé** 2026-12-23 — [RAPPORT-LOT-10](RAPPORT-LOT-10-2026-12-23.md) (vague transverse : formats Intl + `useIntlLocale`, `useAConfirm`, KPI sans collision, champs nommés ; revue visuelle 15 captures + balayage 77 routes ; refonte de layout page par page reportée Lot 11/12) |
| **11** | X, Ctrl+K, portails (web + PWA + employé), éditeurs/Builders (Éditeur graphique, Automatisation, FORGE, Aperçus) | `apps/authority-x`, `shell/authority-x-overlay.tsx`, `command-palette-host`, `app/portal/**`, `app/employee-portal/**`, `apps/portal-pwa`, `app/(shell)/{editor,automation,forge,preview,labels}` | Lot 9 | Identité Graphite sur chaque surface ; aucune régression des parcours X/portails | non démarré |
| **12** | Audit global, corrections, validation finale | tout le frontend | Lots 1–11 | Matrice complète [UI-INVENTORY.md](UI-INVENTORY.md) × gates ; tous les écrans vérifiés dans le rendu réel | non démarré |

## 2. Notes de cadrage

- Les lots 1–3 forment un bloc « fondations » indissociable côté planning : ne pas ouvrir de lot « surfaces » avant qu'ils soient clos.
- Lot 1 terminé avec les fichiers additionnels nécessaires à la migration : `components/shell/home-widgets.tsx`, `app/layout.tsx` (script de boot), `app/dev/tokens/page.tsx`.
- Rapport du Lot 1 : [RAPPORT-LOT-1-2026-12-21.md](RAPPORT-LOT-1-2026-12-21.md). Rapport du Lot 2 : [RAPPORT-LOT-2-2026-12-21.md](RAPPORT-LOT-2-2026-12-21.md) (verre livré ; décisions UI-D-011 à UI-D-013). Rapport du Lot 3 : [RAPPORT-LOT-3-2026-12-21.md](RAPPORT-LOT-3-2026-12-21.md) (Geist + Geist Mono auto-hébergées, formats KPI localisés ; décisions UI-D-014 et UI-D-015). Rapport du Lot 4 : [RAPPORT-LOT-4-2026-12-21.md](RAPPORT-LOT-4-2026-12-21.md) (moteur unique de fenêtres, migration des overlays, décisions UI-D-016 à UI-D-019). Rapport du Lot 5 : [RAPPORT-LOT-5-2026-12-22.md](RAPPORT-LOT-5-2026-12-22.md) (trait unifié 1,75 px, échelle bornée, glyphes → Lucide, aria, miroir RTL prospectif ; décisions UI-D-020 à UI-D-023). Rapport du Lot 6 : [RAPPORT-LOT-6-2026-12-22.md](RAPPORT-LOT-6-2026-12-22.md) (kit canonique `a/*`, `ui/*` internes, état occupé du bouton, erreur de champ, badge icône, carte KPI fluide, hub de galerie `/dev` ; décisions UI-D-024 à UI-D-028). Rapport du Lot 7 : [RAPPORT-LOT-7-2026-12-22.md](RAPPORT-LOT-7-2026-12-22.md) (palette de séries par rôle, contrat d'état + tableaux masqués + clavier, jauges alignées, galerie `/dev/charts` ; décisions UI-D-029 à UI-D-031). Rapport du Lot 8 : [RAPPORT-LOT-8-2026-12-22.md](RAPPORT-LOT-8-2026-12-22.md) (tokens mouvement sans rebond, entrée des fenêtres 200 ms, durées > 250 ms normalisées, décoratif retiré, éclair Thunder statique, mouvement réduit vérifié ; décisions UI-D-032 à UI-D-034). Rapport du Lot 9 : [RAPPORT-LOT-9-2026-12-22.md](RAPPORT-LOT-9-2026-12-22.md) (coque `.a-shell-*` Graphite, rail auto-replié sous `lg`, dock d'actions en tiroir sous `xl`, header 1440→390 avec X toujours visible, fil d'Ariane Lucide, Thunder Core FR/IT + puces Lucide, locale hydratation-sûre `useHydratedLocale`, garde `ItalianOverlay` ; décisions UI-D-035 à UI-D-038). Rapport du Lot 10 : [RAPPORT-LOT-10-2026-12-23.md](RAPPORT-LOT-10-2026-12-23.md) (vague transverse modules métier : helpers `lib/i18n/format.ts` + `useIntlLocale()`, `useAConfirm()` remplaçant 19 appels natifs, KPI sans collision/troncature `AKpiCard` `flex-wrap` + formats compacts SHIELD/flotte/caisse, champs nommés livraison/SHIELD/labels ; décisions UI-D-039 à UI-D-043). Le bloc « fondations » (Lots 1–3) est clos ; les Lots 4 à 10 sont clos (2026-12-22/23) ; le Lot 11 (X, Ctrl+K, portails web + PWA + employé, éditeurs/Builders) suit.
- Réserve héritée ouverte par le Lot 2 : course d'hydratation i18n (IT) sur `AButton`/`useUiT` — **traitée au Lot 9** (UI-D-035 locale hydratation-sûre `useHydratedLocale`, UI-D-037 garde `ItalianOverlay`) ; résultats mesurés dans [RAPPORT-LOT-9-2026-12-22.md](RAPPORT-LOT-9-2026-12-22.md).
- Tout lot « surface » suppose l'existence réelle de la surface (pas de style sur des écrans inexistants).
- Les captures de preuve vont dans `docs/design/captures/referentiel/<lot>/` (réelles uniquement, jamais de maquette).
- UI-D-006 (login/splash) et UI-D-007 (RTL/arabe) sont **ouvertes** : les lots concernés sont bloqués tant qu'elles ne sont pas tranchées.

## 3. Modèle de rapport de fin de lot

```
Lot N — <titre> — <date>
Fait : …
Fichiers : créés / modifiés / supprimés (chemins)
Décisions : UI-D-xxx (nouvelles ou mises à jour)
Preuves : captures (chemins), probes (résultats), tsc/eslint, routes testées
Écarts restants : …
Statut mis à jour dans UI-IMPLEMENTATION-STATUS.md : oui/non
Go Lot N+1 attendu : oui
```
