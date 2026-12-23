# Navigation and Interaction System

**Statut :** implémenté — shell, fil d'Ariane, dock d'actions et Thunder Core migrés au **Lot 9** (2026-12-22) ; palette Ctrl+K vérifiée, app X, portails web/PWA/employé et éditeurs/Builders alignés au **Lot 11** (2026-12-23)
**Date :** 2026-12-23 (création 2026-12-21 ; mises à jour Lots 9 et 11)
**Périmètre :** shell web, palette Ctrl+K, dock d'actions, X (Ctrl+Alt+X), navigation des portails et PWA
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [ICONOGRAPHY-SYSTEM.md](ICONOGRAPHY-SYSTEM.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## 1. État réel du code (2026-12-23, après Lot 11)

| Élément | Emplacement | Rôle |
|---|---|---|
| Shell | `components/shell/app-shell.tsx`, `shell-main.tsx`, `header.tsx`, `sidebar.tsx`, `breadcrumbs.tsx`, `mobile-bottom-nav.tsx` | cadre coque `.a-shell-stage` / `.a-shell-frame` (Graphite), header 3 pilules, rail auto-replié sous `lg` (1280+), fil d'Ariane Lucide, nav mobile Accueil/Paramètres |
| Registre | `/me/registry`, `hooks/use-me-registry.ts`, `lib/route-labels.ts` (FR/IT) | source des modules/features affichés selon licence + droits + modes GHOST/PATCH — inchangé |
| Gardes de route | `shell/ops-route-gate.tsx`, `shell/sync-module-from-route.tsx` | masquage de modules, synchro route → module — inchangé |
| Palette | `shell/command-palette-host.tsx`, `a/a-command-palette.tsx` (Ctrl+K), `lib/i18n/command-labels.ts`, `command-group-labels.ts` | recherche de commandes et navigation ; vérifiée au Lot 11 (`Ctrl+K` ouvre, `Échap` ferme, focus rendu au déclencheur `a-search-trigger`) ; apparence Graphite héritée du moteur/kit |
| Dock d'actions | `shell/smart-action-dock.tsx` | actions rapides + jauges système + liens Thunder ; en ligne à partir de `xl` (1280 px), tiroir `#shell-dock-sheet` sous `xl` |
| Interface X | `apps/authority-x` (tray, `Ctrl+Alt+X`, appariement) + `shell/authority-x-overlay.tsx` | compagnon desktop, préremplissage de drawers — déclencheur header toujours visible depuis le Lot 9 ; **app X en Graphite au Lot 11** (Geist, tokens clair/sombre, `ItalianOverlay` + bascule `.axx-locale`, mouvement réduit) |
| Portails | `app/portal/**`, `app/employee-portal/**`, `apps/portal-pwa` (routes catch-all) | espaces client/fournisseur/employé ; **Lot 11** : coques en pilules Graphite, `nav` nommée + `aria-current="page"`, slash final normalisé pour l'export statique PWA, flèches Lucide |
| Thunder | `(shell)/thunder`, `components/thunder/*` | Command Center (Graphite, FR/IT, puces d'édition Lucide) |

## 2. Règles obligatoires

1. **Visibilité ascendante** : chaque destination implémentée a une entrée visible depuis sa page parente ; aucun sous-écran accessible seulement par URL devinée.
2. **État actif** : une seule localisation active à la fois, identifiable sans couleur seule (fond + texte + icône) ; le fil d'Ariane reflète la hiérarchie réelle.
3. **Registre d'abord** : tout ajout/masquage de module passe par le registre et ses libellés localisés (FR/IT) — pas de tableau de navigation codé en dur.
4. **Raccourcis** : un raccourci clavier documenté à l'écran (kbd) et découvrable ; `Ctrl+K` ouvre la palette, `Échap` la ferme ; `Ctrl+Alt+X` reste politique X (ne vole jamais la frappe d'une autre application).
5. **Actions près de la donnée** : chaque tableau porte ses actions (imprimer, envoyer, télécharger) sur place, pas seulement en haut de page.
6. **Comportements** : libellés courts, verbes à l'infinitif, une action primaire par contexte ; état chargement/erreur/interdit distincts.
7. **Responsive** : navigation mobile par barre inférieure ; le dock peut se replier sur lui-même sans casser le contenu.
8. **Cible Graphite (Lots 9 et 11)** : shell, fil d'Ariane, palette et dock en Premium Glass Graphite (Lot 9) ; app X, portails web/PWA/employé et éditeurs/Builders en Graphite (Lot 11) ; la structure de navigation actuelle (registre, routes) est conservée sans changement de comportement.

## 3. Interdits

- Logique métier dans les composants de navigation ; portails/permissions réimplémentés côté client (le backend reste la référence).
- Deux liens pointant vers la même destination avec deux libellés différents sans raison.

## 4. Implémentation Lot 9 (2026-12-22)

- **Coque Graphite** : `.a-spectra-stage` / `.a-spectra-frame` renommés `.a-shell-stage` / `.a-shell-frame` dans `globals.css` et `app-shell.tsx` (UI-D-038) ; fond `--a-canvas`, cadre arrondi, `padding: 20px 28px` ≥ 768 px, rayon 28 px < 768 px ; header `.a-shell-stage .a-appbar` sans voile ni flou.
- **Rail** (`sidebar.tsx`) : replié automatiquement sous `lg` via `useMediaQuery("(max-width: 1023px)")` (76 px icônes seules, `aria-label`/`title` localisés) ; au-delà, déployé (272 px) ou replié par le choix utilisateur (`narrowExpanded`) ; en mode replié, le groupe apparence (soleil/lune empilés) et le bouton déplier sont centrés en colonne ; le regroupement et le registre ne changent pas.
- **Dock d'actions** (`smart-action-dock.tsx`) : panneau en ligne seulement à partir de `xl` (1280 px — `hidden xl:flex`) ; sous `xl`, un déclencheur `Gauge` du header (`xl:hidden`, `aria-expanded`, `aria-controls="shell-dock-sheet"`) ouvre le tiroir `#shell-dock-sheet` (`role="dialog"`, `aria-modal="true"`, `Échap` ferme, `Ctrl+/` bascule, FAB `md:hidden` conservé sous `md`) ; `MobileDockBody` porte aussi le lien Thunder ; libellés FR/IT par `useShellT`.
- **Header** (`header.tsx`) : aucune pilule ne déborde de 1440 à 390 — déclencheur recherche `min-w-0` (icône 36 px sous `lg`, puis `flex-1` avec placeholder tronqué par ellipse et `⌘K` à partir de `lg`) ; grappe secondaire `hidden lg:flex` (PrintBell, MessagingBell, PwaInstall) ; « Commande guidée », sélecteur de sceau et lien Tailscale à partir de `xl` ; horloge réseau à partir de `lg` ; bascule FR/IT texte à partir de `md` (icône avant) ; `X`, cloche et déclencheur dock toujours visibles dans la pilule centrale ; pilule centrale `flex-1` seulement à partir de `lg` (sinon elle épouse son contenu).
- **Fil d'Ariane** (`breadcrumbs.tsx`) : séparateurs `ChevronRight` Lucide 14 px, troncature sur le dernier maillon libre, locale hydratation-sûre.
- **Nav mobile** (`mobile-bottom-nav.tsx`) : deux destinations du registre (Accueil, Paramètres) en `useShellT`, état actif non chromatique (`aria-current="page"`, gras + accent).
- **Thunder Core** (`thunder-command-center.tsx`, `widget-shell.tsx`, `thunder-cc-layout-sync.tsx`, `thunder-cc-boot.ts`, `thunder-cc-power-store.ts`) : libellés FR/IT complets (états de santé `Sain/Dégradé/Attention/Critique/Hors ligne/Inconnu` — IT `Integro/Degradato/Attenzione/Critico/Offline/Sconosciuto`, synchronisation, boot, états de widget) ; puces d'édition en icônes Lucide (`Arrow*`, `Plus`, `Minus`, `Copy`, `EyeOff`, `Trash2`) de 24 px minimum, chaque puce nommée (`aria-label` + `title`) ; mode libre seulement au-delà de `THUNDER_FREE_LAYOUT_MIN_PX` (960 px, inchangé) ; logique et registre inchangés.
- **Hors périmètre du Lot 9** : palette `Ctrl+K` (restyle), overlay/app X, portails web/PWA/employé, éditeurs/Builders → **traités au Lot 11** (§ 5).

## 5. Implémentation Lot 11 (2026-12-23)

- **Palette Ctrl+K** : aucune régression — `Ctrl+K` ouvre le dialogue, `Échap` ferme (0 dialogue visible) ; ouverte par le déclencheur `button.a-search-trigger`, `Échap` rend le focus au déclencheur (`isTrigger: true`) ; apparence Graphite héritée du moteur (voile, `.a-spotlight-panel`), 0 erreur console.
- **AUTHORITY X** (`apps/authority-x`, UI-D-044) : Geist + Geist Mono auto-hébergées, tokens clair/sombre (`#e9e9eb` / `#0b0b0d`, accent `#4d7c0f` / `#c7f33c`), `ItalianOverlay` remonté par locale + bascule `.axx-locale`, mouvement réduit ; 16/16 captures `x-overlay` conformes.
- **Portails web + PWA + employé** (UI-D-045/046) : coques `portal-shell.tsx` / `employee-portal-shell.tsx` en pilules (`a-action-quiet`, actif `bg-a-accent-muted text-a-fg`), `nav aria-label` (`Navigation portail` / `Navigation du portail employé`), `aria-current="page"` ; normalisation du slash final de `usePathname()` (export statique PWA `/portal/` → `/portal`) ; flèches Lucide ; PWA : `data-pwa="1"`, `LocaleToggle`, `PwaInstall` sans sonde `/manifest-erp.json`, manifests `#e9e9eb` ; ordre de tabulation coque portail : `Aller au contenu` → `Powered by AUTHORITY ®` → `Accueil` → `Commandes` → `Livraisons` → `Finance`.
- **Éditeurs / labels / automatisation** (UI-D-048) : confirmations `useAConfirm()` (4 derniers `window.confirm` → 0 restant), champs labels liés `htmlFor`/`id` (18), aucun changement de routes ni de registre.
