# Direction artistique UI — shell AUTHORITY (hors authentification / 1er lancement)

Date : 2026-12-18 · Statut : **proposition — révision 2 à valider** (design-only, aucun code UI modifié)
Périmètre : tout l'ERP desktop **sauf** l'écran d'authentification (`/login`) et le
1er lancement (splash Electron) — **gelés, on n'y touche pas**.

**Révision 2 (retours du propriétaire du 2026-12-18)** : shell passé en **gris foncé
neutre** (`#111315` / `#1a1d20`) à la place du vert forêt teinté, et ajout des
**points lumineux façon page d'authentification** (étoiles, constellations, comète,
points qui respirent) sur le fond principal **et sur les deux bords (gauche et
droite) de la barre latérale**. Les 7 maquettes et leurs captures 1440×900 sont à
jour ; les captures avant modification sont dans `docs/design/captures/avant/`.

---

## 1. Audit senior — ce qui affaiblit l'UI aujourd'hui

| # | Constat | Preuve | Effet perçu |
|---|---|---|---|
| 1 | Fond de l'app ≠ fond de l'authentification | `.a-canvas` = `--a-gradient-canvas` (3 radiaux + `linear-gradient`), `globals.css:584` ; `.a-auth-brand` = `--a-surface-1` + **un seul** radial `900px 620px at 30% -12%` accent 10 % + `DotField` constellations + comète (`globals.css:905`, `login-client.tsx`) ; le shell n'a qu'un `DotField` nu (`app-shell.tsx:1-46`) | Rupture de continuité : on quitte une identité pour un « dashboard » banal |
| 2 | L'accent fait tout | `--a-accent` (teal `#0b7a6d` / mint `#4ed8c3`) sert au focus, aux liens, aux boutons primaires, aux icônes de nav, aux en-têtes de tableaux, aux graphiques (`globals.css:31,185`) | Aucune hiérarchie : tout crie pareil, rien ne ressort |
| 3 | Le vert lime existe mais ne sert à rien de visible | `--a-lime: #a3e635` défini clair/sombre (`globals.css:35,189`), `--a-title-icon` seul usage | Occasion manquée : pas de couleur « repère » |
| 4 | Barre latérale et en-tête neutres | `sidebar.tsx:255-345` (surface héritée, aucun fond propre), `header.tsx:158` (`border-b` simple) | Le « chrome » ne porte pas la marque ; impression de template |
| 5 | Icônes de navigation en teal | `sidebar.tsx:206` `text-a-accent` | Pas de signature visuelle ; 30 icônes de la même couleur que le texte actif |
| 6 | Premier lancement en thème **sombre** par défaut | `stores/prefs-store.ts` `theme: "dark"` | Cohérent avec le côté marque de l'auth (sombre), mais à assumer visuellement |
| 7 | Libellés hétérogènes | « Éditeur graphique » en dur (`sidebar.tsx:310`), sections en 8px uppercase, actions en plusieurs casse | Ton « généré par IA » par accumulation de micro-incohérences |
| 8 | Surcharge d'effets | `.a-glass-card`, `.a-gradient-pro`, ombres superposées, `backdrop-filter` | Look « démo IA » plutôt que logiciel métier sérieux |
| 9 | Densité typographique faible pour un ERP | Corps Outfit, monospace JetBrains pour chiffres (bon), mais titres de page et tableaux non normés | Peu d'autorité, lecture des données moins nette |

**Verdict** : la base est saine (tokens, deux thèmes, grille de points, mono tabulaire,
rayons 2/4/8 px). Il manque **un rôle clair par couleur**, un **chrome de marque**
(sidebar + header), et une **discipline** qui tue le look IA.

---

## 2. Trois directions artistiques

### Direction A — « Signal » (recommandée)
Gris foncé neutre + **lime = repère**, **cyan = action/structure**, **points lumineux
façon authentification** (révision 2).
- Fond principal = gris foncé neutre `#111315` + radial cyan 11 % (`900px 620px at
  30% -12%`) + **ciel lumineux repris de l'authentification** : étoiles, 4 constellations,
  14 points lumineux qui respirent, une comète lente en bas à droite.
- Barre latérale et en-tête : surfaces gris foncé neutre (`#1a1d20`, liseré blanc 8 %,
  hairline blanc 7,5 %), verre sobre (blur 18 px), pas de bordure criarde ; **points
  lumineux sur les deux bords (gauche et droite) de la barre latérale**.
- **Icônes de la barre latérale en vert lime `#a3e635`** ; module actif = fond
  `rgb(78 216 195 / .14)` + barre 2 px cyan + icône lime + libellé blanc.
- **Lime = points de référence** (1 à 3 par écran max) : métrique clé d'un KPI, point
  de statut « référence », onglet/section active secondaire, repère de fraîcheur.
- **Cyan = tout le reste interactif** : boutons primaires, focus, liens, sélection.
- Thème clair conservé en option : lime remplacé par `#4d7c0f` pour texte/icône
  (contraste 5:1), `#a3e635` réservé aux aplats avec encre sombre.
- Effet : outil industriel haut de gamme, calme, avec des éclats verts repérables d'un
  coup d'œil. C'est la direction qui répond le mieux à la demande.

### Direction B — « Atelier clair »
Thème clair par défaut, fond papier chaud, cyan profond pour l'action, lime en
surlignage fin (soulignement, barre, point). Plus « médical / laboratoire ».
- Risque : s'éloigne du côté sombre de l'auth → rupture le premier écran venu, car on
  ne modifie pas l'écran d'auth.

### Direction C — « Carbone »
Fond sombre neutre sans pointillés, cyan seul accent, lime quasi absent.
- Sobre mais moins « repère » ; répond mal à la demande de touches vives.

---

## 3. Direction A détaillée — le moteur UI/UX « Signal »

### 3.1 Rôles de couleur (règle unique, non négociable)
| Rôle | Couleur | Token | Usage exclusif |
|---|---|---|---|
| **Repère** | lime `#a3e635` (sombre) / `#4d7c0f` (clair, texte-icône) | `--a-ref`, `--a-ref-ink` | Icônes de nav, 1–3 points par écran : KPI vedette, point d'état « référence », onglet actif secondaire |
| **Action / structure** | cyan `#4ed8c3` (sombre) / `#0b7a6d` (clair) | `--a-accent` (inchangé) | Boutons primaires, focus, liens, sélection, barre active, en-têtes de tableau |
| **Texte** | `--a-fg` / `-muted` / `-subtle` | inchangés | Aucune couleur pour du texte courant |
| **Sémantique** | danger, warning, success | inchangés | Jamais détournés en décoration |

**Interdits** : lime et cyan sur le même élément ; lime sur un bouton primaire ; un aplat
lime saturé en pleine largeur ; plus de 3 repères lime visibles simultanément ; aucun
violet / bleu / orange hors tokens.

### 3.2 Fond principal (gris foncé neutre + ciel lumineux façon authentification)
- `.a-shell-canvas` = `background-color: #111315` + `radial-gradient(900px 620px at 30% -12%, color-mix(in srgb, #4ed8c3 11%, transparent), transparent 62%)`.
- **Ciel lumineux** (révision 2, canvas `sky`, seed stable `20261218`) : ~150 étoiles
  (blanc-menthe, cyan, quelques lime) qui scintillent lentement, 4 constellations
  cyan reliées par des traits fins, 14 points lumineux « qui respirent » (halos
  radiaux + cœur net), une seule comète lente en bas à droite (tête cyan/blanche,
  traînée en dégradé). `prefers-reduced-motion` : rendu figé, aucune animation.
- Les cartes restent opaques à 90 % (`--a-surface-2`) pour garantir la lisibilité des
  données au-dessus du motif.
- Thème clair : surface `#f2f6f4` + radial accent 8 % + grille de points discrète, le
  motif ne déborde jamais sous les tableaux.

### 3.3 Chrome de marque (sidebar + header)
- **Sidebar** `--a-sidebar-bg: #1a1d20` (sombre) / `#ffffff` bordé (clair), liseré droit
  `rgb(255 255 255 / .08)`, radial cyan 6 % en haut à gauche.
  **Points lumineux sur les deux bords** (canvas `side-sky`, seed stable `7712`) :
  2 × 16 points le long du bord gauche (x 2,5–11 px) et du bord droit (x largeur−12 à
  largeur−3,5 px), 1 point sur 3 plus brillant (halo), quelques segments cyan fins,
  scintillement lent ; placés derrière la navigation (`z-index: 0`).
  Largeurs inchangées (rail 4,75 rem / étendu), auto-collapse conservé.
  Section labels : 10px, uppercase, tracking 0,14em, `--a-fg-subtle`.
  Lignes : hauteur 34 px, rayon 4 px ; hover `rgb(163 230 53 / .06)` ;
  actif = fond cyan 14 % + barre 2 px cyan + libellé `--a-fg` 600.
  **Icônes : `text-a-ref` (lime), stroke 1.5 conservé.** Une seule icône active brille
  (léger halo `0 0 0 3px rgb(163 230 53 / .14)`).
- **Header** : même teinte `#1a1d20` en verre (`backdrop-filter: blur(18px)`,
  bg `rgba(26, 29, 32, .86)`), bord bas `rgb(255 255 255 / .08)`. Recherche : icône lime, `kbd` neutre.
  Actions : neutres, hover blanc ; badge notification conserve danger.
  Horloge en mono `--a-fg-subtle`. Indicateur réseau : point lime si en ligne
  (c'est un repère), rouge sinon.

### 3.4 Typographie et libellés
- **Outfit** pour l'UI (déjà en place), **JetBrains Mono** pour chiffres, montants,
  codes, horloge, références (déjà en place) — `font-variant-numeric: tabular-nums`.
- Échelle : titre de page 20 px / 600 / tracking −0,01em ; titre de section 14 px / 600 ;
  corps 13,5–14 px / 1,5 ; label de formulaire 12,5 px / 500 ; méta 11,5 px.
- **Libellés** : phrase normale (majuscule initiale uniquement), verbes à l'infinitif
  pour les actions (« Nouvelle commande », « Imprimer », « Exporter »), jamais de
  Title Case, jamais d'emoji, jamais de jargon technique visible.
- Un seul H1 par page, breadcrumb en 12 px `--a-fg-muted`.

### 3.5 Cartes, KPI, tableaux
- Rayons : 2 px contrôles, 4 px cartes, 8 px panneaux — pas au-delà.
- **Carte KPI** : libellé 11,5 px uppercase `--a-fg-subtle`, valeur mono 24 px / 500,
  delta coloré sémantique, **point lime 6 px** uniquement sur la métrique de référence
  de l'écran. Bandeau latéral 2 px cyan au hover seulement.
- **Tableaux** : en-tête 11 px uppercase `--a-fg-subtle`, fond `--a-surface-3` 88 % +
  6 % cyan (token existant `--a-table-head-bg`), lignes 38 px, zébrures désactivées,
  hover ligne cyan 6 %, colonnes numériques à droite en mono.
- **Actions près des données** : répéter imprimer / envoyer / télécharger sur chaque
  tableau, jamais seulement en haut de page (règle produit existante).
- **États vides** : une phrase + un bouton primaire ; jamais d'illustration générique.

### 3.6 Mouvement et micro-interactions
- Durées 120–200 ms, `ease-out` à l'entrée, jamais d'animation > 400 ms hors splash.
- Un seul élément animé par vue en plus du ciel de fond (points lumineux qui
  « respirent », comète lente) : le point de référence de la métrique vedette, ou rien.
- Focus visible : anneau 2 px cyan + offset 2 px, `:focus-visible` uniquement.
- `prefers-reduced-motion` : fond figé, aucun shimmer, aucun halo pulsé.

### 3.7 Checklist anti « logiciel créé par IA » (à vérifier sur chaque écran)
1. Aucun dégradé de texte, aucun néon, aucune ombre colorée.
2. Aucun dégradé violet/bleu ; hors tokens, pas de couleur.
3. Pas de glassmorphism sur les cartes de données (verre réservé sidebar/header).
4. Pas de grille de 3–4 cartes « icône ronde + titre + 2 lignes » en page d'accueil.
5. Pas d'emoji, pas d'illustrations stock, pictogrammes Lucide stroke 1.5 uniquement.
6. Rayons ≤ 8 px, ombres discrètes (une seule élévation par niveau).
7. Un accent lime maximum par zone visible ; le cyan porte l'action.
8. Densité métier : 12–14 px utile, lignes 34–38 px, pas de vide marketing.
9. Libellés rédigés à la main, cohérents FR/IT, aucune phrase générique.
10. Chaque écran a une action primaire évidente et une hiérarchie visuelle lisible en 2 s.

---

## 4. Tokens proposés (à ajouter à `globals.css`, sans casser l'existant)

```css
/* Sombre */
--a-ref: #a3e635;
--a-ref-ink: #06110f;
--a-ref-muted: rgb(163 230 53 / 0.14);
--a-shell-bg: #1a1d20;
--a-shell-border: rgb(255 255 255 / 0.08);
--a-shell-canvas-bg: #111315;
--a-shell-canvas-glow: radial-gradient(900px 620px at 30% -12%,
  color-mix(in srgb, #4ed8c3 11%, transparent), transparent 62%);
/* Surfaces sombres (maquettes révision 2), hairline neutre */
--a-surface-1: #111315; --a-surface-2: #1b1f22; --a-surface-3: #24292d;
--a-surface-4: #2e3439; --a-surface-5: #3a4147;
--a-hairline: rgb(255 255 255 / 0.075);

/* Clair */
--a-ref: #a3e635;
--a-ref-ink: #16210a;
--a-ref-muted: rgb(163 230 53 / 0.22);
--a-ref-text: #4d7c0f;
--a-shell-bg: #ffffff;
--a-shell-border: rgb(11 122 109 / 0.14);
```

`--a-accent` (cyan/teal) reste inchangé : aucune régression sur les composants existants.

---

## 5. Découpage d'implémentation (après validation)

| Lot | Contenu | Fichiers |
|---|---|---|
| L0 | Tokens `--a-ref*`, `--a-shell-*` (clair + sombre) | `apps/web/src/app/globals.css` |
| L1 | `.a-shell-canvas` + ciel lumineux (étoiles, constellations, comète, points qui respirent) + points lumineux sur les deux bords de la sidebar (canvas, seed stable, reduced-motion) | `app-shell.tsx`, `dot-field.tsx`, `globals.css` |
| L2 | Sidebar + header gris foncé neutre `#1a1d20`, icônes lime, actif cyan/lime | `sidebar.tsx`, `header.tsx`, `globals.css` |
| L3 | KPI, tableaux, onglets, libellés (revue page par page) | composants partagés puis pages |
| L4 | Vérification visuelle navigateur (clair + sombre, 1280×800 et 1440×900), selftests, lint | — |

Contraintes : ne pas modifier `login-client.tsx`, `brand-reveal.tsx`, `a-auth-*`
ni le splash Electron ; pas de build/installation sans « go ».

---

## 6. Questionnaire de finalisation (réponses recommandées par défaut)

1. **Direction** : A « Signal » (recommandée) · B « Atelier clair » · C « Carbone ».
2. **Répartition des accents** : cyan = action/structure et lime = repères (recommandé) ·
   inverse · un seul vert.
3. **Thème par défaut** : sombre (recommandé, aligné sur l'auth) · clair · suivre l'OS.
4. **Fond principal** : gris foncé neutre + ciel lumineux façon auth (étoiles, constellations, comète, points qui respirent) + points sur les deux bords de la sidebar (retenu le 18/12, révision 2) · fond auth sans comète · seulement le radial.
5. **Sidebar** : gris foncé neutre `#1a1d20` + liseré neutre, points lumineux sur les deux bords, icônes lime (retenu le 18/12, révision 2) ·
   sidebar cyan profond plein · sidebar neutre + icônes lime seulement.
6. **Intensité lime** : repères discrets (1–3 par écran, recommandé) · plus généreux
   (icônes actives + liens + badges) · minimal (KPI vedette uniquement).
7. **Boutons primaires** : cyan plein (recommandé) · lime plein avec encre sombre.
8. **Typographie** : Outfit + JetBrains Mono (recommandé, déjà embarquées) ·
   Montserrat pour les titres de page · Oswald pour les titres.
9. **Densité** : compacte métier 34–38 px (recommandé) · confortable 42–44 px.
10. **Rayons** : 2/4/8 px actuels (recommandé) · tout à 4 px · plus arrondi (8/12 px).
11. **Effets** : verre réservé sidebar/header (recommandé) · aucun verre · actuel conservé.
12. **Libellés** : « Éditeur graphique » → « Éditeur d'étiquettes » (recommandé, plus clair
    pour le métier) ou « Éditeur de documents » · conserver.
13. **Périmètre de la 1re livraison** : shell + tokens + accueil (recommandé) · tout
    l'ERP d'un coup · shell seulement.

Toute réponse laissée vide = recommandation appliquée (délégation owner-delegated,
tracée dans ce document).
