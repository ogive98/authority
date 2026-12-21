# Overlay & Window System

**Statut :** proposé — moteur commun non implémenté
**Date :** 2026-12-21
**Périmètre :** toutes les fenêtres secondaires d'AUTHORITY legacy (web, X, PWA, Thunder) ; les éditeurs plein écran gardent leur format
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [MOTION-SYSTEM.md](MOTION-SYSTEM.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## 1. Règle commune cible (applicable à toute fenêtre secondaire)

1. **Centrage** dans la zone visible de l'écran (viewport, pas document) ; largeur/hauteur bornées, contenu défilant à l'intérieur.
2. **Arrière-plan** assombri **et** flouté (voile + backdrop), selon le comportement de référence de Thunder Control ; la fenêtre active reste nette, lisible, détachée.
3. **Blocage** des interactions avec l'arrière-plan (inertie/aria-hidden sur le reste, piège de focus).
4. **Focus** : placé dans la fenêtre à l'ouverture, piégé, **restauré** sur le contrôle déclencheur à la fermeture.
5. **Clavier** : `Échap` ferme une fenêtre annulable sans perdre de données silencieusement ; actions destructives = confirmation explicite.
6. **Défilement** : le fond ne défile pas pendant qu'une fenêtre est ouverte.
7. **Chargement** : barre fine en haut de la fenêtre, traitement graphique cohérent (même famille que la barre de progression de navigation).
8. **Animations** subtiles d'ouverture/fermeture (voir [MOTION-SYSTEM.md](MOTION-SYSTEM.md)), état immédiat utilisable en `prefers-reduced-motion`.
9. **Fenêtres imbriquées** : ordre de priorité clair (pile), la fenêtre supérieure seule capte le focus ; une confirmation s'empile au-dessus de son parent.
10. **Exceptions plein écran** : éditeurs et espaces de travail (Éditeur graphique, éditeur d'étiquettes, aperçus) conservent leur format mais respectent la même identité visuelle.

## 2. État réel du code (2026-12-21) — constats

| Mécanisme | Emplacement | Consommateurs (fichiers) |
|---|---|---|
| `ADrawer` | `components/a/a-drawer.tsx` | **65** |
| `AContextPanel` | `components/a/a-context-panel.tsx` | 18 |
| `ADialog` | `components/a/a-dialog.tsx` | 12 |
| `AConfirmDialog` | `components/a/a-confirm-dialog.tsx` | 9 |
| `ACommandPalette` | `components/a/a-command-palette.tsx` | 3 (+ hôte Ctrl+K) |
| Overlays spécifiques | `shell/authority-x-overlay.tsx`, `shell/floating-toolbox.tsx`, `shell/ops-mode-overlays.tsx`, `backup/backup-step-up-dialog.tsx`, `repair/repair-step-up-dialog.tsx`, `pwa/pwa-install.tsx`, `thunder/thunder-cc-boot-overlay.tsx` | — |
| `role="dialog"` posé à la main | 7 fichiers (dont `login-client.tsx`, `hr/page.tsx`, `floating-toolbox.tsx`, `authority-x-overlay.tsx`) | — |
| Portails PWA | `@radix-ui/react-dialog` dans `apps/portal-pwa` | 2 routes catch-all |

Constat : **pas de moteur unique** — plusieurs implémentations coexistent (`ADrawer` domine). Le voile, le piège de focus, la restauration du focus, le verrouillage du défilement et l'empilement n'ont pas été audités de façon homogène. **Ne pas supposer que ces comportements sont déjà généralisés.**

## 3. Travail attendu au Lot 4

1. Étudier d'abord le comportement réel du **Thunder Core / Command Center** (`components/thunder/*`, overlay de boot, menu contextuel santé) et le rendu de `ADrawer`/`ADialog`/`AConfirmDialog` (captures + probe clavier).
2. Définir le **moteur unique** (composant + primitives de voile/focus/pile/barre de chargement) dans `components/a/`, puis migrer les 7 implémentations manuelles.
3. Règles définitives documentées ici **après** cette étude ; le présent document reste `proposé` jusque-là.
