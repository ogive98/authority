# Overlay & Window System

**Statut :** **implémenté** (Lot 4, 2026-12-22) — moteur unique `components/a/a-window-engine.tsx` + migration des overlays manuels
**Date :** 2026-12-23 (création 2026-12-21, Lot 0 ; portails PWA vérifiés au Lot 11)
**Périmètre :** toutes les fenêtres secondaires d'AUTHORITY legacy (web, X, PWA, Thunder) ; les éditeurs plein écran gardent leur format
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [MOTION-SYSTEM.md](MOTION-SYSTEM.md)
**Utilisé par :** [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md), [RAPPORT-LOT-4-2026-12-21.md](RAPPORT-LOT-4-2026-12-21.md)

## 1. Règle commune (applicable à toute fenêtre secondaire)

1. **Centrage** dans la zone visible de l'écran (viewport, pas document) ; largeur/hauteur bornées, contenu défilant à l'intérieur.
2. **Arrière-plan** assombri **et** flouté (voile `a-glass-veil` : `--a-glass-veil` + `blur(8px)` ; repli opaque `--a-glass-veil-solid`), panneau `a-glass-strong` ; la fenêtre active reste nette, lisible, détachée.
3. **Blocage** des interactions avec l'arrière-plan (voile cliquable pour fermer si annulable, `aria-modal`, piège de focus).
4. **Focus** : placé dans la fenêtre à l'ouverture, piégé, **restauré** sur le contrôle déclencheur à la fermeture — y compris pour un `ADialog` contrôlé sans `Dialog.Trigger`.
5. **Clavier** : `Échap` ferme **uniquement la fenêtre du dessus** (`isTop`), sans perdre de données silencieusement ; une couche non annulable (chargement en cours, boot Thunder) bloque `Échap` et le clic extérieur.
6. **Défilement** : le fond ne défile pas pendant qu'une fenêtre modale est ouverte — verrou `html.a-window-lock` (html/body) **et** garde `wheel`/`touchmove` en capture hors de la couche du dessus. La position de défilement du fond est **conservée** (le conteneur `main` n'est pas passé en `overflow: hidden`, qui remettrait `scrollTop` à 0 dans Chrome).
7. **Chargement** : barre fine `AWindowProgress` (`role="progressbar"`, `aria-busy`, `aria-label` traduit) en haut de la fenêtre ; animation désactivée en `prefers-reduced-motion` (barre statique à 100 %, opacité 0,6).
8. **Animations** : entrée subtile en 200 ms (Lot 8, UI-D-032) — voile `.a-window-veil-in`, panneau `.a-window-panel-in` (fondu + 6 px), tiroir `.a-window-drawer-in` (fondu + 14 px) — voir [MOTION-SYSTEM.md](MOTION-SYSTEM.md) ; état immédiat utilisable en `prefers-reduced-motion` (`animation: none`).
9. **Fenêtres imbriquées** : pile partagée ordonnée (`useWindowLayer`), z-index `calc(var(--a-z-modal) + 2 × profondeur)` (voile et panneau partagent la couche), `Échap` et focus captés par la seule fenêtre du dessus ; une confirmation s'empile au-dessus de son parent.
10. **Exceptions plein écran** : éditeurs et espaces de travail (Éditeur graphique, éditeur d'étiquettes, aperçus) conservent leur format mais respectent la même identité visuelle.

## 2. Moteur unique implémenté (Lot 4)

Fichier : `apps/web/src/components/a/a-window-engine.tsx` (exporté par `components/a/index.ts`).

| Primitive | Rôle |
|---|---|
| `useWindowLayer(open, { modal? })` | Enregistre la fenêtre dans la pile module pendant `open` ; retourne `{ id, depth, isTop, style }`. `modal: true` par défaut (verrou de défilement). `modal: false` = popover ancré (même pile / z-index / priorité Échap, **sans** voile ni verrou). |
| `windowLayerStyle(depth)` | `{ zIndex: calc(var(--a-z-modal) + depth × 2) }` — `--a-z-modal` = 450. |
| `useWindowFocusRestore(options)` | Handlers `onOpenAutoFocus` / `onCloseAutoFocus` à étaler sur `Dialog.Content` (Radix) : capture l'élément focalisé avant l'ouverture, le restaure à la fermeture (rAF différé), même sans `Dialog.Trigger`. |
| `useLayerFocus(active, containerRef, options)` | Contrat focus des couches non-Radix (X, boîte à outils) : focus initial (conteneur ou `initialFocusRef`), piège `Tab`/`Shift+Tab` + `focusin` (rappelle le focus s'il s'échappe, ex. iframe), restauration sur `returnFocusRef` ou l'élément focalisé à l'ouverture. `trap: false` pour les popovers non modaux ; `manageInitialFocus: false` si l'appelant gère le focus initial. |
| `AWindowProgress` | Barre de chargement fine en haut de la fenêtre. |
| `.a-window-lock` | Classe posée sur `<html>` par le moteur tant qu'une couche `modal` est ouverte : `overflow: hidden` sur html/body + `overscroll-behavior: none` ; garde `wheel`/`touchmove` en capture qui annule tout défilement dont la cible n'est pas dans la couche modale du dessus (`[data-window-layer="modal"]` au z-index maximal visible). |

### Règles d'usage

- Toute nouvelle fenêtre modale passe par `useWindowLayer(open)` (z-index + verrou + pile) et porte `data-window-layer="modal"` sur sa racine visible (le conteneur X ou `Dialog.Content`).
- Les dialogues Radix (`ADialog`, `AConfirmDialog`, `ADrawer`, `ACommandPalette`, boot Thunder) gardent Radix Dialog comme base (portail, `aria-modal`, inertie, focus trap) et reçoivent `style={layer.style}` + `{...useWindowFocusRestore()}`.
- Voile : `className="a-glass-veil a-window-veil-in fixed inset-0"` avec `style={layer.style}` — jamais un voile sans flou ni un z-index codé en dur ; panneau `a-window-panel-in` (dialogue, confirmation), tiroir `a-window-drawer-in` (`ADrawer`).
- `Échap` : les composants Radix reçoivent `onEscapeKeyDown` (blocage si non annulable / occupé) ; les couches custom testent `layer.isTop` avant de fermer. Les listes locales (suggestions `ACombobox`) consomment d'abord `Échap` (`preventDefault` + `stopPropagation`) pour ne pas fermer la fenêtre parente.
- Barre de chargement : `{loading ? <AWindowProgress /> : null}` dans un conteneur `relative overflow-hidden` (ou déjà positionné).
- Un composant déjà monté ne se démonte pas à la fermeture : X peut être masqué (`display: none` + `aria-hidden`/focus rendu) pour conserver son document iframe.

## 3. Inventaire migré (2026-12-22)

| Surface | Fichier | Moteur | Notes |
|---|---|---|---|
| `ADialog` | `components/a/a-dialog.tsx` | Radix + `useWindowLayer` + `useWindowFocusRestore` | props `loading`, `dismissible`, `eyebrow` ; barre `AWindowProgress` ; `aria-busy` |
| `AConfirmDialog` | `components/a/a-confirm-dialog.tsx` | idem | `busy` bloque Échap, annulation et clic extérieur ; barre pendant confirmation |
| `ADrawer` | `components/a/a-drawer.tsx` | idem | prop `loading` (barre en tête de panneau) |
| `ACommandPalette` | `components/a/a-command-palette.tsx` | Radix + moteur | voile flouté, focus restauré |
| AUTHORITY X | `components/shell/authority-x-overlay.tsx` | portail custom + `useWindowLayer` + `useLayerFocus` (`data-window-layer="modal"`) | iframe conservé entre ouvertures ; thème initial passé dans l'URL (`?embed=1&theme=<clair\|sombre>`, X le lit au montage) puis synchronisé par `authority-x:theme` (re-envoyé à 450 ms) ; voile bouton `a-glass-veil` ; cadre `a-glass-strong` autour de l'iframe ; chargement `a-glass-strong` + `AWindowProgress` ; erreur `role="alert"` + Réessayer ; `Échap` si `isTop` ; retour du focus sur le déclencheur |
| Boîte à outils flottante | `components/shell/floating-toolbox.tsx` | `useWindowLayer(sheetOpen, { modal: false })` + `useLayerFocus({ trap: false, initialFocusRef })` | popover non modal : pas de voile ni de verrou ; `Échap` si `isTop` retourne au FAB |
| Installation PWA | `components/pwa/pwa-install.tsx` | `useWindowLayer(open, { modal: false })` + `useLayerFocus({ manageInitialFocus: false, trap: false, returnFocusRef })` | panneau ancré `a-glass-strong`, `Échap` si `isTop`, focus rendu au déclencheur |
| Step-up sauvegarde | `components/backup/backup-step-up-dialog.tsx` | réécrit sur `ADialog` | `eyebrow="Re-authentification"`, `dismissible={!busy}`, `loading={busy}` |
| Step-up réparation | `components/repair/repair-step-up-dialog.tsx` | réécrit sur `ADialog` | idem, libellés via `useUiT` |
| Boot Thunder Command Center | `components/thunder/thunder-cc-boot-overlay.tsx` | Radix non annulable + moteur | voile `a-glass-veil`, panneau `a-glass-strong`, jauge déterminée conservée, `Échap`/extérieur bloqués, `role="status"` + `aria-busy` |
| Login provisoire RH | `app/(shell)/hr/page.tsx` | `ADialog` | remplace un `role="dialog"` posé à la main |
| `ACombobox` | `components/a/a-combobox.tsx` | — (liste locale) | `Échap` ferme d'abord la liste sans fermer la fenêtre parente |

### Hors moteur (assumé)

- `AContextPanel` : volet contextuel intégré au layout, ce n'est pas une fenêtre.
- `ops-mode-overlays.tsx` : coquille sans rendu (no-op) — rien à migrer.
- `role="dialog"` de `/login` (`login-client.tsx`) : **gelé** (UI-D-006), non touché.
- ~~Portails PWA `apps/portal-pwa` (Radix Dialog) : hors périmètre du Lot 4, alignement au Lot 11.~~ → **vérifiés au Lot 11** (UI-D-045/048) : aucun dialogue Radix importé dans `apps/portal-pwa` (la dépendance `@radix-ui/react-dialog` de `package.json` n'est plus utilisée → à retirer au Lot 12) ; la confirmation d'annulation de déclaration du portail passe par `useAConfirm()` (moteur) ; la PWA monte les composants web partagés (`PwaInstall` popover non modal sur le moteur) ; `portal-pwa` : 0 erreur console, 0 `4xx`, build export statique vérifié.
- Éditeurs plein écran : format conservé (§1.10).

## 4. Réserves connues

- ~~Déclencheur X du header masqué sous 640 px (grappe droite `hidden sm:flex`)~~ → **résorbé au Lot 9** (UI-D-036) : `X` est dans la pilule centrale, toujours visible de 1440 à 390 (`x: true` mesuré sur toute la matrice shell).
- ~~Dette shell 768 px (rail + dock ouverts écrasant la colonne)~~ → **résorbée au Lot 9** (UI-D-036) : rail auto-replié à 76 px sous `lg`, dock en tiroir sous `xl` (768 : `main` 635 px) ; sans effet sur le moteur.
- Validation visuelle des overlays uniquement en mode dev (Turbopack, headless Playwright) ; build de production non rejoué au Lot 4.
- CI GitHub non vérifiable (facturation) — aucune CI déclarée verte.
