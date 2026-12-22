# Rapport Lot 4 — Moteur central des fenêtres — 2026-12-22

**Statut :** terminé (2026-12-22 ; chantier ouvert le 2026-12-21 — nom de fichier d'ouverture) — sous réserves : déclencheur X masqué <640 px et dette shell 768 px (Lot 9), portails PWA (Lot 11), validation en mode dev uniquement (voir § Écarts restants)
**Périmètre :** AUTHORITY legacy (`apps/web` + référentiel)
**Dépend de :** [RAPPORT-LOT-3-2026-12-21.md](RAPPORT-LOT-3-2026-12-21.md), [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md), [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [UI-DECISIONS.md](UI-DECISIONS.md)
**Utilisé par :** [UI-IMPLEMENTATION-STATUS.md](UI-IMPLEMENTATION-STATUS.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## Fait

- **Moteur unique de fenêtres** (`apps/web/src/components/a/a-window-engine.tsx`, exporté par `components/a/index.ts`, UI-D-016) :
  - pile partagée au niveau module (`useSyncExternalStore`), z-index `calc(var(--a-z-modal) + 2 × profondeur)` (`--a-z-modal` = 450, voile et panneau sur la même couche) ;
  - `useWindowLayer(open, { modal? })` : enregistre la fenêtre pendant `open`, retourne `{ id, depth, isTop, style }` ; `modal: true` par défaut (verrou de défilement), `modal: false` = popover ancré (même pile et priorité Échap, sans voile ni verrou) ;
  - `useWindowFocusRestore(options)` : handlers Radix `onOpenAutoFocus` / `onCloseAutoFocus` — capture l'élément focalisé à l'ouverture et le restaure à la fermeture (rAF différé), **y compris pour un `ADialog` contrôlé sans `Dialog.Trigger`** (réserve héritée des Lots 2–3 levée, UI-D-019) ;
  - `useLayerFocus(active, containerRef, options)` : focus initial (conteneur ou `initialFocusRef`), piège `Tab`/`Shift+Tab` + rappel `focusin` (couvre l'iframe X), restauration sur `returnFocusRef` ou l'élément focalisé à l'ouverture ; `trap: false` pour les popovers ;
  - `AWindowProgress` : barre fine `role="progressbar"`, `aria-busy`, libellé traduit (`useUiT`), statique à 100 % (opacité 0,6) en `prefers-reduced-motion` ;
  - verrou de défilement (UI-D-018) : classe `a-window-lock` sur `<html>` (html/body `overflow: hidden`, `overscroll-behavior: none`, hors `@layer`) **et** garde `wheel`/`touchmove` en capture qui annule tout défilement dont la cible n'est pas dans la couche `[data-window-layer="modal"]` du dessus (z-index maximal visible).**Pas** d'`overflow: hidden` sur `main` (Chrome remettrait `scrollTop` à 0).
- **`globals.css`** : `.a-window-lock` limité à html/body ; `.a-window-progress` (2 px, `--a-accent` sur mélange 16 %) + keyframes + `prefers-reduced-motion` ; `.a-toolbox-sheet` raccourci (s'appuie sur `.a-glass-strong`).
- **Dialogue et dérivés Radix migrés** (UI-D-016/017/019) : `ADialog` (nouvelles props `loading`, `dismissible`, `eyebrow` ; barre `AWindowProgress` ; `aria-busy`), `AConfirmDialog` (`busy` bloque Échap, annulation et clic extérieur ; barre pendant confirmation), `ADrawer` (prop `loading`), `ACommandPalette`, boot Thunder — tous avec `useWindowLayer`, `style={layer.style}`, `data-window-layer="modal"`, `{...useWindowFocusRestore()}`, voile `a-glass-veil` (blur 8 px) et panneau `a-glass-strong` (blur 28 px).
- **`ACombobox`** : Échap consommé d'abord (`preventDefault` + `stopPropagation`) pour fermer la liste sans fermer la fenêtre parente.
- **AUTHORITY X** (`components/shell/authority-x-overlay.tsx`) : portail custom équipé du moteur (`useWindowLayer`, `useLayerFocus`, `data-window-layer="modal"`, `aria-modal`, piège de focus couvrant l'iframe, `Échap` si `isTop`, focus rendu au déclencheur) ; voile bouton `a-glass-veil` ; **cadre `a-glass-strong` autour de l'iframe** ; **thème initial passé dans l'URL (`?embed=1&theme=<clair|sombre>`)** puis synchronisé par `authority-x:theme` (re-envoyé à 450 ms après `load` — X monte son écouteur après l'événement `load`) ; chargement `a-glass-strong` + `AWindowProgress` ; erreur `role="alert"` + Réessayer ; document iframe conservé entre ouvertures (masqué en `display: none`).
- **Popovers non modaux** (UI-D-017) : boîte à outils flottante (`useWindowLayer(sheetOpen, { modal: false })` + `useLayerFocus({ trap: false, initialFocusRef })`) et installation PWA (`useWindowLayer(open, { modal: false })` + `useLayerFocus({ manageInitialFocus: false, trap: false, returnFocusRef })`) — pas de voile ni de verrou, même pile et priorité Échap, focus rendu au déclencheur.
- **Step-up Backup et Réparation** réécrits sur `ADialog` (`eyebrow="Re-authentification"`, `dismissible={!busy}`, `loading={busy}` ; libellés `useUiT` côté Réparation) ; **login provisoire RH** (`app/(shell)/hr/page.tsx`) migré du `role="dialog"` manuel vers `ADialog`.
- **Boot Thunder Command Center** : Radix non annulable + moteur (voile `a-glass-veil`, panneau `a-glass-strong`, jauge déterminée conservée, Échap et clic extérieur bloqués, `role="status"` + `aria-busy`).
- **Galerie `/dev/primitives`** : section « Moteur de fenêtres » (démonstrations clavier : `ADialog` sans Trigger, chargement, confirmation, drawer, pile à 2 fenêtres, popovers non modaux).
- **Non touchés volontairement** : `/login` + splash Electron (UI-D-006), `[data-portal="sa"]`, `brand-login-frame.tsx`, app X elle-même et portails PWA (Lot 11), `AContextPanel` (volet) et `ops-mode-overlays` (coquille no-op), shell (Lot 9), backend.

## Fichiers

- Créés : `apps/web/src/components/a/a-window-engine.tsx`, `docs/design/captures/referentiel/lot-4/` (76 PNG matrice + 5 PNG complémentaires + `probes.json` = 82 fichiers), `docs/design/referentiel/RAPPORT-LOT-4-2026-12-21.md`.
- Modifiés (code) : `apps/web/src/app/globals.css`, `apps/web/src/components/a/a-dialog.tsx`, `a-confirm-dialog.tsx`, `a-drawer.tsx`, `a-combobox.tsx`, `a-command-palette.tsx`, `a/index.ts`, `apps/web/src/components/shell/authority-x-overlay.tsx`, `floating-toolbox.tsx`, `apps/web/src/components/backup/backup-step-up-dialog.tsx`, `apps/web/src/components/repair/repair-step-up-dialog.tsx`, `apps/web/src/components/pwa/pwa-install.tsx`, `apps/web/src/components/thunder/thunder-cc-boot-overlay.tsx`, `apps/web/src/app/(shell)/hr/page.tsx`, `apps/web/src/app/dev/primitives/page.tsx`.
- Supprimés : aucun.
- Modifiés (docs) : `docs/design/referentiel/OVERLAY-WINDOW-SYSTEM.md` (réécrit, statut **implémenté**), `UI-DECISIONS.md` (UI-D-016 à UI-D-019), `UI-TRANSFORMATION-ROADMAP.md`, `UI-IMPLEMENTATION-STATUS.md`, `README.md`.

## Décisions

- **UI-D-016** (owner-delegated, Lot 4) : moteur unique `a-window-engine.tsx` (pile partagée, z `calc(var(--a-z-modal) + 2 × profondeur)`, `useWindowLayer`, `useWindowFocusRestore`, `useLayerFocus`, `AWindowProgress`) ; Radix Dialog reste la base des dialogues ; X reste un portail custom équipé des mêmes primitives ; `data-window-layer="modal"` sur la racine visible de chaque couche modale.
- **UI-D-017** (owner-delegated, Lot 4) : modales = voile `a-glass-veil` + panneau `a-glass-strong` + verrou + piège de focus ; popovers ancrés (`floating-toolbox`, `pwa-install`) = `modal: false` + `useLayerFocus({ trap: false })` sans voile ni verrou ; `Échap` traité seulement par la couche du dessus (`isTop`), couches non annulables bloquantes, `ACombobox` consomme Échap d'abord.
- **UI-D-018** (owner-delegated, Lot 4) : verrou de défilement sans perte de position — `a-window-lock` sur `<html>` (html/body) + garde `wheel`/`touchmove` en capture hors de la couche du dessus ; pas d'`overflow: hidden` sur `main` (Chrome remettait `scrollTop` à 0).
- **UI-D-019** (owner-delegated, Lot 4) : restauration du focus sur le déclencheur via `useWindowFocusRestore` (y compris `ADialog` sans `Trigger`) et `useLayerFocus` (couches custom) ; X conserve son document iframe ; step-up Backup et Réparation réécrits sur `ADialog` ; login provisoire RH migré sur `ADialog`.

## Preuves (gates G1–G7)

| Gate | Vérification | Résultat |
|---|---|---|
| G1 | `cd apps/web && npx tsc --noEmit -p tsconfig.json` ; `npx eslint` sur les 17 fichiers TS/TSX touchés + `globals.css` ; `node scripts/design-lint-hex.mjs` (depuis `apps/web`) | `tsc` 0 erreur (exit 0) ; ESLint 0 erreur (1 avertissement « globals.css ignoré — aucune configuration » : le CSS n'est pas couvert par ESLint) ; `design-lint-hex: OK — no raw hex / forbidden chrome tokens in a+shell` |
| G2 | Docs applicables lus ; décisions ; statut ; roadmap ; README | à jour au 2026-12-22 : OVERLAY-WINDOW-SYSTEM **implémenté**, UI-D-016 à UI-D-019, README/roadmap/statut |
| G3 | 80 entrées matrice `docs/design/captures/referentiel/lot-4/lot-4-<écran>-<clair\|sombre>-<fr\|it>-<largeur>.png` : 5 écrans (dialogue, confirmation, drawer, pile, x) × clair+sombre × FR+IT × 1440×900, 1280×720, 768×1024, 390×844 | 76 captures réelles produites (64 dialogues/confirmation/drawer/pile + 12 X) + 4 X 390 ignorées et tracées ; 76/76 : `themeOk`, `langOk`, `dialogsOk` (1 dialogue, 2 pour la pile), `veilOk` (voile 8 px plein écran), `glassPanel`, 0 erreur console fatale, 0 `pageerror`, 0 hydratation, 0 reprise après échec ; pile : `stackOrdered` vrai 16/16 (z 450 → 452) |
| G3 | 5 captures complémentaires (hors matrice, 1440 clair FR) | `lot-4-pile-drawer-clair-fr-1440.png`, `lot-4-outils-calculatrice-clair-fr-1440.png`, `lot-4-installation-clair-fr-1440.png`, `lot-4-stepup-backup-clair-fr-1440.png`, `lot-4-thunder-boot-clair-fr-1440.png` |
| G3 | AUTHORITY X (12 captures 768/1280/1440, FR/IT, clair/sombre) | Vraie UI X chargée en iframe (`http://127.0.0.1:5173/?embed=1&theme=<clair\|sombre>`, app Vite `dev:ui`), thème X accordé au thème ERP (vérifié aussi sur capture sombre : carte X sombre) ; cadre `a-glass-strong` visible ; en embed sans session appairée, X affiche « Session AUTHORITY requise » (attendu) |
| G4 | 28 probes de non-régression `probes.json` : 7 routes (`/`, `/settings`, `/delivery/crates`, `/sales`, `/analytics`, `/documents`, `/dev/tokens`) × 4 contextes (clair FR 1440, sombre FR 1440, clair IT 1440, sombre IT 390) | 28/28 sans erreur console/page/hydratation, `scrollWidth = clientWidth`, 0 chevauchement, 0 KPI coupé, `themeOk`/`langOk` 28/28, `tablesBlur = 0` sur tous les tableaux |
| G5 | Clavier — `ADialog` contrôlé **sans** `Dialog.Trigger` (`/dev/primitives`) | Ouverture : 1 dialogue, focus dedans, voile `blur 8` plein écran, panneau `blur 28` + verre, z 450, `html.a-window-lock`, body `overflow: hidden` + `pointer-events: none` ; `Tab` piégé (8 arrêts tous dans le dialogue), `Shift+Tab` piégé ; `Échap` : fermé, verrou levé, body visible, focus rendu au déclencheur « Ouvrir ADialog » (`restoredToTrigger: true`) |
| G5 | Chargement (`ADialog loading`) | Barre `AWindowProgress` : `role=progressbar`, `aria-label` « Chargement », `aria-busy=true`, classe `a-window-progress`, largeur animée 145,156 px ; focus restauré sur le déclencheur ; verrou levé |
| G5 | Confirmation / Drawer | Voile `blur 8` plein, panneau verre, focus dedans, `Échap` ferme, verrou levé, focus rendu sur « Ouvrir modal » / « Ouvrir drawer » ; drawer ancré à droite (`rightAnchored: true`) |
| G5 | AUTHORITY X (bouton `X` du header) | 1 dialogue `aria-label="AUTHORITY X"`, `aria-modal="true"`, focus dedans (`DIV` conteneur), `Tab` piégé (boutons + iframe), voile bouton `rgba(14, 14, 16, 0.42)` `blur 8` plein, verrou actif, body hidden ; `Échap` ferme, verrou levé, focus rendu au bouton « X » |
| G5 | Pile de 2 fenêtres — confirmation sur dialogue | 2 dialogues : z 450 puis 452 (Δ 2), verre sur les deux, focus dans la confirmation ; 1er `Échap` → reste « Première fenêtre », focus rendu au déclencheur interne (`open-stack-confirm`) ; 2e `Échap` → 0 dialogue, verrou levé, focus rendu au déclencheur `open-stack`. Variante drawer empilé : z 450/452, focus rendu au déclencheur interne puis au déclencheur externe |
| G5 | Verrou de défilement (scroll lock) | Avant : `main.scrollTop` = 200 (`scrollHeight` 4 009, `clientHeight` 758) ; ouverture : `html.a-window-lock` actif, body `overflow: hidden`, `main` reste `overflow: auto`, **position conservée à 200** ; molette sur le fond pendant l'ouverture bloquée (`main.scrollTop` reste 200) ; après fermeture : verrou levé, molette → 800 |
| G5 | Popovers non modaux | Boîte à outils : feuille ouverte, verre, focus dedans, **pas de verrou** (`htmlLockWhileOpen: false`, body visible), `Échap` ferme, focus rendu au FAB ; Installation PWA : ouvert, verre, z 450, **pas de verrou**, focus dedans, `Échap` ferme, focus rendu au déclencheur |
| G5 | Step-up Backup / boot Thunder | Step-up : atteignable, 1 dialogue « Demander un restore », verre, voile 8 plein, focus dedans, verrou, `Échap` ferme, focus rendu au déclencheur ; boot Thunder : vu, 1 dialogue « Démarrage Thunder Core », verre, voile 8, verrou, **reste ouvert après Échap** (`stillOpenAfterEscape: true`), 0 `pageerror` |
| G5 | Voile / verre mesurés | Clair : voile `rgba(14, 14, 16, 0.42)` `blur 8` plein, panneau `a-glass-strong` `blur 28`, z 450 ; Sombre : voile `rgba(4, 4, 6, 0.56)` `blur 8` plein, panneau `blur 28`, z 450. **Aucune nouvelle paire texte/fond** : voile et panneau réutilisent les tokens mesurés au Lot 2 (contraste verre 8/8 AA, 4,75–5,46) ; barre 2 px décorative `--a-accent` (paires de tokens du Lot 1) |
| G5 | `prefers-reduced-motion` | Barre `AWindowProgress` : `animation: none`, largeur 100 %, opacité 0,6 — barre statique (`staticBar: true`) |
| G6 | Routes témoins + rôles/permissions | 28/28 OK ; aucun changement backend, registre ni route modifiés |
| G7 | Rapport daté + statut mis à jour + prochain « go » explicite | ce document ; statut à jour ; CI GitHub non vérifiable (facturation) — aucune CI déclarée verte |

## Écarts restants

- **Déclencheur X masqué sous 640 px (préexistant, Lot 9)** : le bouton `X` est dans la grappe droite du header (`hidden sm:flex`) → X n'est pas ouvrable en 390 ; les 4 captures X 390 sont **ignorées et tracées** (`skipped`, raison dans `probes.json`). Aucun shell modifié ; à traiter au Lot 9.
- **Dette shell 768–1279 px (préexistante, Lot 9)** : inchangée par le Lot 4.
- **AUTHORITY X** : l'overlay web est aligné (verre, moteur, thème), mais l'app X elle-même reste en styles legacy (teal/Outfit/JetBrains) → Lot 11. En embed sans session appairée elle affiche « Session AUTHORITY requise » ; le compagnon Electron (`127.0.0.1:17898/resolve`) est refusé en dev web et l'app X reçoit `401` sur `127.0.0.1:3001/api/v1/identity/me` → erreurs console d'environnement classées `envConsoleErrors` (3 entrées brutes dont 2 messages uniques par capture X ; `consoleErrorsFatal = 0`), aucune erreur applicative.
- **Portails PWA** (`apps/portal-pwa`, Radix Dialog) : hors périmètre du Lot 4, alignement au Lot 11 (tracé dans OVERLAY-WINDOW-SYSTEM §3).
- **Step-up Réparation** : réécrit sur `ADialog` (couvert par `tsc`/ESLint), mais non exercé en probe live (aucun plan dry-run de réparation déclenchable sans risque) ; le step-up Backup, bâti sur le même `ADialog`, l'est.
- **Validation en mode dev uniquement** (Turbopack, headless Playwright) ; build de production non rejoué au Lot 4.
- **Boot Thunder** : la jauge déterminée existante est conservée ; elle n'expose pas de `role="progressbar"` libellé (le dialogue porte `role="status"` + `aria-busy`).
- Réserves héritées non aggravées : course d'hydratation i18n IT (0 occurrence sur ce lot), formats `fr-TN` codés en dur dans les modules (Lot 10).
- CI GitHub non vérifiable (facturation compte) — aucune CI déclarée verte.

## Statut mis à jour dans UI-IMPLEMENTATION-STATUS.md

oui.

## Go Lot 5 attendu

oui — iconographie (audit de toutes les icônes, tailles, aria, miroir directionnel), sur « go » explicite du propriétaire.
