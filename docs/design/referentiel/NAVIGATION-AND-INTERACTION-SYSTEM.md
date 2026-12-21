# Navigation and Interaction System

**Statut :** proposé
**Date :** 2026-12-21
**Périmètre :** shell web, palette Ctrl+K, dock d'actions, X (Ctrl+Alt+X), navigation des portails et PWA
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [ICONOGRAPHY-SYSTEM.md](ICONOGRAPHY-SYSTEM.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## 1. État réel du code (2026-12-21)

| Élément | Emplacement | Rôle |
|---|---|---|
| Shell | `components/shell/app-shell.tsx`, `shell-main.tsx`, `header.tsx`, `sidebar.tsx`, `breadcrumbs.tsx`, `mobile-bottom-nav.tsx` | cadre coque, header 3 pilules, rail en cartes (Spectra), fil d'Ariane, nav mobile |
| Registre | `/me/registry`, `hooks/use-me-registry.ts`, `lib/route-labels.ts` (FR/IT) | source des modules/features affichés selon licence + droits + modes GHOST/PATCH |
| Gardes de route | `shell/ops-route-gate.tsx`, `shell/sync-module-from-route.tsx` | masquage de modules, synchro route → module |
| Palette | `shell/command-palette-host.tsx`, `a/a-command-palette.tsx` (Ctrl+K), `lib/i18n/command-labels.ts`, `command-group-labels.ts` | recherche de commandes et navigation |
| Dock d'actions | `shell/smart-action-dock.tsx` | actions rapides + jauges système + liens Thunder (restylé Spectra le 2026-12-21) |
| Interface X | `apps/authority-x` (tray, `Ctrl+Alt+X`, appariement) + `shell/authority-x-overlay.tsx` | compagnon desktop, préremplissage de drawers |
| Portails | `app/portal/**`, `app/employee-portal/**`, `apps/portal-pwa` (routes catch-all) | espaces client/fournisseur/employé |
| Thunder | `(shell)/thunder`, `components/thunder/*` | Command Center |

## 2. Règles obligatoires

1. **Visibilité ascendante** : chaque destination implémentée a une entrée visible depuis sa page parente ; aucun sous-écran accessible seulement par URL devinée.
2. **État actif** : une seule localisation active à la fois, identifiable sans couleur seule (fond + texte + icône) ; le fil d'Ariane reflète la hiérarchie réelle.
3. **Registre d'abord** : tout ajout/masquage de module passe par le registre et ses libellés localisés (FR/IT) — pas de tableau de navigation codé en dur.
4. **Raccourcis** : un raccourci clavier documenté à l'écran (kbd) et découvrable ; `Ctrl+K` ouvre la palette, `Échap` la ferme ; `Ctrl+Alt+X` reste politique X (ne vole jamais la frappe d'une autre application).
5. **Actions près de la donnée** : chaque tableau porte ses actions (imprimer, envoyer, télécharger) sur place, pas seulement en haut de page.
6. **Comportements** : libellés courts, verbes à l'infinitif, une action primaire par contexte ; état chargement/erreur/interdit distincts.
7. **Responsive** : navigation mobile par barre inférieure ; le dock peut se replier sur lui-même sans casser le contenu.
8. **Cible Graphite (Lot 9)** : restyler le shell, le fil d'Ariane, la palette et le dock dans l'identité Premium Glass Graphite ; la structure de navigation actuelle (registre, routes) est conservée sans changement de comportement — Lot 11 pour X, Ctrl+K, portails, éditeurs/Builders.

## 3. Interdits

- Logique métier dans les composants de navigation ; portails/permissions réimplémentés côté client (le backend reste la référence).
- Deux liens pointant vers la même destination avec deux libellés différents sans raison.
