# Finitions visuelles — intro de marque et boule réactive

**Périmètre :** écran de connexion (`/login`) et écran d'installation/démarrage Electron.
**Date :** 2026-11-25.

## 1. Intro de marque (login)

`BrandReveal` joue une séquence purement décorative : une barre verticale surgit du
bas, les logos en sortent de chaque côté (AUTHORITY à droite, Fattorie Covelli à
gauche), puis dérivent doucement. Le formulaire apparaît à partir de 2,26 s.

- Composant : `apps/web/src/components/brand/brand-reveal.tsx`
- Styles et keyframes : `apps/web/src/app/globals.css` (`a-brand-reveal*`, `a-brand-*`)

## 2. Boule de verre réactive

Composant : `apps/web/src/components/brand/dot-field.tsx` (mode `orb`), styles
`.a-orb` / `.a-orb-canvas` dans `globals.css`.

| Comportement | Valeur |
| --- | --- |
| Apparition | après **2,5 s** (`ORB_APPEAR_MS`) |
| Fondu | **2,4 s**, smoothstep, jusqu'à 62 % d'opacité |
| Position initiale | **aléatoire** : 20–80 % de la largeur, 22–78 % de la hauteur |
| Dérive | ±3,5 % largeur / ±2,8 % hauteur autour du point d'ancrage |
| Suivi du curseur | lissé (tau 0,32 s) pendant 2,6 s après le dernier mouvement |
| Déformation | étirement directionnel jusqu'à ×1,17 / ×0,88, rotation alignée sur la trajectoire |
| Agitation | oscillation amortie, retour en ~0,5 s |
| Halo de points | la grille et les particules suivent exactement la même courbe d'apparition |

La déformation utilise `transform: translate3d(...) rotate(...) scale(sx, sy)` : le
masque radial et le `backdrop-filter` suivent la forme, ce qui donne un blob souple
sans contour. La position reste stable au redimensionnement (ancrage unique) mais
change à chaque ouverture de page.

`prefers-reduced-motion` : boule statique à 50 %, pas de fondu, pas de déformation,
aucune animation de grille.

## 3. Écran d'installation (Electron)

Le splash de démarrage (`loadingHtml()` dans `apps/electron/src/main.js`) embarque la
même boule (`.orb`) avec les mêmes constantes (2,5 s / 2,4 s, position aléatoire,
déformation au curseur, survol suivi, réduction des animations). Les étapes de boot
(base, schéma, services, interface) sont inchangées.

## 4. Vérification

Mesurée en headless (Playwright, viewport 1280×800) :

- première opacité > 0 à ~2,5 s après hydratation, 0,62 atteint ~4,9 s ;
- deux chargements successifs : ancrages différents (562/543 px puis 653/199 px) ;
- curseur en mouvement : `scale(1.15, 0.89)` puis retour fluide ;
- `prefers-reduced-motion` : opacité 0.5 statique ;
- splash Electron : mêmes timings, déformation mesurée ×1,12 / ×0,91 ;
- aucune erreur console, `tsc` et ESLint propres.

Scénario manuel : `npm run dev:web` → `http://127.0.0.1:3000/login`. La boule doit
apparaître 2,5 s après le chargement, à un endroit différent à chaque rafraîchissement,
et onduler quand la souris bouge. Piège connu : un service worker peut servir un ancien
bundle — désinscrire le SW et vider les caches avant de conclure.
