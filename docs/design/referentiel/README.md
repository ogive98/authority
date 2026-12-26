> **2026-12-25 — direction remplacée (UI-D-051).** La cible graphique est désormais la **Constitution d'interface v1.0** : [../CONSTITUTION.md](../CONSTITUTION.md), [`design/tokens.css`](../../../design/tokens.css), [../COMPONENTS.md](../COMPONENTS.md), [../SCREENS.md](../SCREENS.md). Ce dossier `referentiel/` est conservé comme **archive** de la direction Premium Glass Graphite (Lots 0–12 clos le 2026-12-23) ; les décisions restent consultables dans [UI-DECISIONS.md](UI-DECISIONS.md), les tokens `--a-*` Graphite restent dans `apps/web/src/app/globals.css` jusqu'à leur migration (lot pilote, UI-D-052).
>
> **2026-12-26 — lot Constitution v1.0 clos (UI-D-053 à UI-D-061).** Feuille de route post-pilote étapes 1–10 livrées : kit `a/*`, module pilote Stock/Lots, palette/fenêtres, kit graphique, formulaires/états/accueil, `/login` + splash (fin gel UI-D-006), AUTHORITY X embarqué + PWA, migration `globals.css` bornée, garde CI anti-dérive. Rapport : [RAPPORT-LOT-CONSTITUTION-2026-12-26.md](RAPPORT-LOT-CONSTITUTION-2026-12-26.md) ; état réel : [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md) §0. Migration complète des pages legacy = dette assumée (pilote graduel).

# Référentiel graphique AUTHORITY — index

**Statut :** validé pour la structure et la direction (propriétaire, 2026-12-21) — Lot 0, Lot 1 (fondations tokens Graphite), Lot 2 (surfaces Premium Glass), Lot 3 (typographie Geist), Lot 4 (moteur de fenêtres), Lot 5 (iconographie Lucide unifiée), Lot 6 (bibliothèque de composants + galerie `/dev`), Lot 7 (graphiques et visualisations + galerie `/dev/charts`), Lot 8 (animations et micro-interactions), **Lot 9 (navigation et interfaces centrales)**, **Lot 10 (modules métier — vague transverse : formats, confirmations, KPI, libellés)** et **Lot 11 (X, palette Ctrl+K, portails web + PWA + employé, éditeurs/Builders)** terminés (2026-12-23), **Lot 12 (audit global, corrections, validation finale)** terminé (2026-12-23) — référentiel clos
**Date :** 2026-12-23 (création 2026-12-21 ; mis à jour Lots 1 à 12)
**Périmètre :** **AUTHORITY (legacy, ce dépôt)** uniquement — `apps/web`, `apps/portal-pwa`, `apps/authority-x`, `apps/electron`. Hors périmètre : authority-pro et Control Center (projets séparés).
**Dépend de :** rien (racine du référentiel)
**Utilisé par :** tout lot de transformation graphique, toute revue UI

## But

Ce dossier est la **source unique des règles graphiques et UI/UX** d'AUTHORITY (legacy). Il définit la cible **Premium Glass Graphite**, l'inventaire réel des surfaces, l'ordre d'implémentation, les décisions et les critères de validation.

Une règle documentée n'est **jamais** une fonctionnalité implémentée : l'état réel du code vit dans [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md).

## Hiérarchie documentaire

1. [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md) — principes fondamentaux (ne se contredit pas, arbitre en dernier recours).
2. Systèmes spécialisés : [DESIGN-TOKENS.md](DESIGN-TOKENS.md), [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [TYPOGRAPHY-SYSTEM.md](TYPOGRAPHY-SYSTEM.md), [ICONOGRAPHY-SYSTEM.md](ICONOGRAPHY-SYSTEM.md), [MOTION-SYSTEM.md](MOTION-SYSTEM.md), [ADVANCED-CHARTS-SYSTEM.md](ADVANCED-CHARTS-SYSTEM.md), [RESPONSIVE-AND-RTL-STANDARDS.md](RESPONSIVE-AND-RTL-STANDARDS.md), [ACCESSIBILITY-STANDARDS.md](ACCESSIBILITY-STANDARDS.md).
3. Systèmes d'interface : [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md), [NAVIGATION-AND-INTERACTION-SYSTEM.md](NAVIGATION-AND-INTERACTION-SYSTEM.md).
4. Pilotage : [UI-INVENTORY.md](UI-INVENTORY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md), [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md), [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md).
5. Arbitrages : [UI-DECISIONS.md](UI-DECISIONS.md). Rapports de lot : [AUDIT-LOT-0-2026-12-21.md](AUDIT-LOT-0-2026-12-21.md), [RAPPORT-LOT-1-2026-12-21.md](RAPPORT-LOT-1-2026-12-21.md), [RAPPORT-LOT-2-2026-12-21.md](RAPPORT-LOT-2-2026-12-21.md), [RAPPORT-LOT-3-2026-12-21.md](RAPPORT-LOT-3-2026-12-21.md), [RAPPORT-LOT-4-2026-12-21.md](RAPPORT-LOT-4-2026-12-21.md), [RAPPORT-LOT-5-2026-12-22.md](RAPPORT-LOT-5-2026-12-22.md), [RAPPORT-LOT-6-2026-12-22.md](RAPPORT-LOT-6-2026-12-22.md), [RAPPORT-LOT-7-2026-12-22.md](RAPPORT-LOT-7-2026-12-22.md), [RAPPORT-LOT-8-2026-12-22.md](RAPPORT-LOT-8-2026-12-22.md), [RAPPORT-LOT-9-2026-12-22.md](RAPPORT-LOT-9-2026-12-22.md), [RAPPORT-LOT-10-2026-12-23.md](RAPPORT-LOT-10-2026-12-23.md), [RAPPORT-LOT-11-2026-12-23.md](RAPPORT-LOT-11-2026-12-23.md), [RAPPORT-LOT-12-2026-12-23.md](RAPPORT-LOT-12-2026-12-23.md).

En cas de contradiction entre deux documents : **ne pas choisir arbitrairement** — ouvrir une entrée dans [UI-DECISIONS.md](UI-DECISIONS.md) et proposer un arbitrage.

## Documents existants réutilisés (non dupliqués)

| Document | Rôle dans le référentiel |
|---|---|
| [../DIRECTION-ARTISTIQUE-2026-12-18.md](../DIRECTION-ARTISTIQUE-2026-12-18.md) | **Archive** : direction Orvion rev. 4 puis Spectra (2026-12-19), remplacée comme cible par Graphite (UI-D-002). Conservée pour l'historique des décisions et les tokens Spectra actuellement dans le code. |
| [../../UI-BRAND-MOTION.md](../../UI-BRAND-MOTION.md) | Annexé par [MOTION-SYSTEM.md](MOTION-SYSTEM.md) pour l'intro de marque (`/login`) et le splash Electron — périmètre gelé (UI-D-006). |
| [../maquettes/](../maquettes/) et [../captures/](../captures/) | Archive visuelle Orvion (référence historique du verre dépoli : `maquettes/signal.css`). |
| `apps/web/src/app/globals.css` | **Source de vérité du code** pour les tokens `--a-*` (aucun token n'est « officiel » tant qu'il n'y est pas). |
| `apps/web/src/app/dev/*` | Galerie vivante des composants `a/*` et des graphiques (**15 routes** depuis le Lot 7 : hub `/dev` + 14 pages) — support de vérification de [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md) et [ADVANCED-CHARTS-SYSTEM.md](ADVANCED-CHARTS-SYSTEM.md). |
| [../../architecture/REGISTRE-DECISIONS-DXXX.md](../../architecture/REGISTRE-DECISIONS-DXXX.md) | Registre des décisions de code (D294 mouvement/densité, etc.) — référencé, non modifié. |

## Convention de métadonnées

Chaque document porte en tête : **Statut** (`proposé` · `validé` · `implémenté` · `obsolète`), **Date**, **Périmètre**, **Dépend de**, **Utilisé par**. Toute mise à jour de lot actualise la date et le statut.

## Règle permanente

Avant toute intervention graphique : lire les documents applicables du référentiel. Après chaque lot : mettre à jour le statut d'implémentation, les décisions et les preuves de validation. La cohérence globale prime sur la rapidité locale.
