# Component Library

**Statut :** proposé (inventaire réel du code établi ; cible Graphite non implémentée)
**Date :** 2026-12-21
**Périmètre :** composants partagés de `apps/web` (+ équivalents portails/PWA à aligner au Lot 11)
**Dépend de :** [DESIGN-TOKENS.md](DESIGN-TOKENS.md), [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md)
**Utilisé par :** [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md), [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md)

## 1. Inventaire réel (vérifié par présence fichier au 2026-12-21)

| Kit | Emplacement | Contenu |
|---|---|---|
| **AUTHORITY UI (`a/*`)** | `apps/web/src/components/a/` — 43 fichiers `.tsx` | kit principal : `AButton`, `AInput`, `ABadge`, `ADecimalField`, `ASwitch`, `ACombobox`, `AEmptyState`, `AErrorState`, `AForbiddenState`, `ASkeleton`, `ADataTableLots`, `ASoftTable*`, `ADrawer`, `ADialog`, `AConfirmDialog`, `ACommandPalette`, `AContextPanel`, `AForm`, `ATabs`, `APagination`, `AFilterBar`, `ADetailGrid`, `AKpiCard`, `AScreenHeader`, `APageBody`, `APageSection`, `ASkipLink`, `APrintButton`, `AJobProgress`, `AOverflowMenu`, `AActivityCenter`, `AWidgetHost`, `ALazySlot`, `ASensitiveValue`, `ADemoWatermark`, `AWorkflowLayout`, widgets, `a-dev-page` |
| **Primitives `ui/*`** | `apps/web/src/components/ui/` — 3 fichiers | `badge.tsx`, `button.tsx`, `input.tsx` |
| **Shell** | `apps/web/src/components/shell/` — 30 fichiers | header, sidebar, breadcrumbs, dock d'actions, palette de commandes, overlays X/ops, mode thème, bell, user-menu, widgets d'accueil… |
| **Par domaine** | `components/{analytics,backup,brand,delivery,editor,employee-portal,fleet,hr,portal,print,procurement,pwa,repair,sales,salubrita,settings,shield,thunder}` | composants métier (~90 fichiers) |
| **Galerie vivante** | `apps/web/src/app/dev/` — 13 pages | `tokens`, `primitives`, `forms`, `datatable`, `palette`, `notifications`, `print`, `registry`, `a11y`, `dashboard`, `layout-gate`, `field-acl`, `states` |

Constat : `a/*` et `ui/*` coexistent (recouvrement partiel bouton/entrée/badge). Le Lot 6 tranche le kit canonique et supprime le doublon — pas avant.

## 2. Contrats par famille (règles obligatoires)

| Famille | États requis | Dimensionnement / débordement |
|---|---|---|
| Bouton | défaut, survol, actif, focus, désactivé, occupé (pas de saut de largeur) | libellé tronqué si conteneur étroit, jamais d'icône sur texte |
| Champ / saisie | vide, rempli, focus, erreur, désactivé | label visible, message d'erreur associé, `min-w-0` |
| Tableau | chargement, vide, erreur, données ; tri stable ; pagination | défilement horizontal **dans** le conteneur, jamais la page ; colonnes à largeur bornée |
| Badge / statut | info, succès, avertissement, danger, neutre | texte + icône, jamais la couleur seule |
| Onglets | actif clairement identifiable | pas de chevauchement de libellés en IT |
| Carte KPI | normal, héro, indisponible | chiffre `tabular-nums`, pas de retour à la ligne du montant |
| État vide / erreur / interdit | message + action | jamais de données inventées |
| Fenêtre / tiroir | voir [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md) | largeur bornée au viewport, contenu défilant |
| Graphique | voir [ADVANCED-CHARTS-SYSTEM.md](ADVANCED-CHARTS-SYSTEM.md) | conteneur `overflow-hidden`, responsive |

Règles transverses : aucun composant ne porte de logique métier ; aucune couleur brute dans le chrome ; tout composant interactif a un état focus visible ; libellés via i18n ; icônes via Lucide.

## 3. Processus de changement

1. Toute évolution d'un composant partagé passe par la galerie `/dev/*` (preuve visuelle claire/sombre, FR/IT).
2. Un composant ajouté est déclaré ici (table) et exporté par `components/a/index.ts` s'il rejoint le kit canonique.
3. Les composants métier qui embarquent un motif réutilisable sont remontés vers `a/*` seulement quand un deuxième consommateur existe.
