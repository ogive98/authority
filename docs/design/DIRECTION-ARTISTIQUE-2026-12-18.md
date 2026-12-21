# Direction artistique UI — shell AUTHORITY (hors authentification / 1er lancement)

> **Statut au 2026-12-21 — DOCUMENT ARCHIVE (direction remplacée comme cible).**
> La cible graphique d'AUTHORITY est désormais **Premium Glass Graphite** (graphite/gris, lime principal, cyan secondaire, Geist), définie dans
> [referentiel/VISUAL-CONSTITUTION.md](referentiel/VISUAL-CONSTITUTION.md) — décision UI-D-002.
> Ce document reste la référence historique des directions Orvion (rév. 3/4) et **Spectra** (livrée dans le shell et l'accueil : commits `20c2400`, `3a2f12a`), dont les tokens sont encore dans le code.

Date : 2026-12-18 · Mise à jour : 2026-12-19 · Statut : **révision 4 « Orvion verre »
retenue le 2026-12-19** (design-only, aucun code UI modifié)
Périmètre : tout l'ERP desktop **sauf** l'écran d'authentification (`/login`) et le
1er lancement (splash Electron) — **gelés, on n'y touche pas**.

**Révision 4 « Orvion verre » (maquettes du 2026-12-18/19)** : les 7 maquettes et leurs
captures 1440×900 passent en **verre dépoli vert-gris** sur un canevas à grille de points
verts lumineux, coins adoucis (18 px) et ombres portées sous les cadres. Des widgets sont
ajoutés : grille de chaleur HACCP, anneau de marge, carte lime « Prochaine échéance », top
clients, statuts des commandes, structure d'un coût, températures par chambre froide.
Les deux rôles de couleur sont inchangés : **encre = action, lime = repère**.
Écarts assumés avec la référence Behance : voir la section 0 bis.

Historique : `captures/avant/` (avant révision 2), `captures/rev2-sombre/` (révision 2,
abandonnée). Révision 3 « Orvion » (cartes blanches opaques, rayons 24 px, canevas gris
`#ececec`) : restituable au commit `6686815`.

---

## 0. Analyse de la référence Behance 236915009

Étude des 15 visuels du projet (téléchargés et examinés un par un ; le site bloque la
lecture automatique directe).

| Axe | Ce que montre la référence | Traduction AUTHORITY (révision 3, historique) |
|---|---|---|
| **Thème** | Clair uniquement. Canevas gris doux `#ececec`, cartes blanches posées dessus, aucune bordure lourde, ombre diffuse réservée aux éléments flottants (pilules) | `--bg: #ececec`, `--card: #ffffff`, ombre `--shadow-float` sur header/sidebar |
| **Palette** | 4 couleurs seulement : **noir `#000000`**, **blanc `#FFFFFF`**, **lime `#C7F33C`**, **lime pâle `#E1F2AE`** (+ gris neutres) | `--ink: #0c0c0d`, `--lime: #c7f33c`, `--lime-soft: #e1f2ae`, `--lime-ink: #14210a` |
| **Typographie** | **Inter** Light / Regular / Medium ; hiérarchie 34 px (chiffre), 28–34 px (titre), 16 px (corps) ; ni gras lourd ni majuscules | Titre page 32 px / 400 / tracking −0,028em ; chiffre KPI 32 px / 400 tabulaire ; titres de carte 19 px / 400 ; corps 13 px / 400–500 |
| **Formes** | Tout est **pilule** ou **cercle** : boutons pilules (primaire noir texte blanc), puces d'onglets, champs pilules, boutons-icônes ronds, pastilles de statut ; cartes à très grands rayons (20–28 px), sous-cartes 16–20 px | `--radius-card: 18px`, `--radius-sub: 12px`, `--radius-pill: 999px` ; `.btn`, `.tag`, `.tabs`, `.inp`, `.iconbtn` en pilules |
| **Rôle du noir** | Action et structure : bouton primaire, onglet actif (pilule noire texte blanc), ligne active de navigation, carte KPI « héros » noire à texte blanc, bouton de recherche rond noir | Idem : `.btn.primary`, `.row.active`, `.tabs button.on`, `.kpi.hero`, `.searchbox .sbtn` |
| **Rôle du lime** | **Repère unique** : un seul élément marquant par zone — pastille de valeur sur le graphique, badge de delta, carte active, interrupteur, point de statut ; jamais deux zones lime concurrentes dans la même carte | Carte KPI vedette noire avec pastille delta lime, pastille de valeur lime sur la barre hachurée, `tag.ok` / badges lime, switch actif, point du logo ; le lime reste un **repère**, l'encre porte l'action |
| **Graphiques** | Barres arrondies gris doux `#ececec`, **une barre mise en avant par hachures diagonales** + pastille lime de valeur ; courbes en aire hachurée ; **grille de chaleur** de carrés arrondis (lime / lime pâle / hachures / gris) ; grands chiffres légers | Graphique « Marge par famille » : 4 barres gris doux, Tartufo en hachures + pastille lime `36,2 %`, ligne d'objectif en pointillés ; sparklines en KPI |
| **Chrome** | Header transparent sur le canevas : marque à gauche, **grande pilule de recherche blanche flottante avec bouton rond noir**, pilules d'état blanches, boutons-icônes ronds blancs, avatar rond noir ; barre latérale = carte blanche flottante à lignes pilules, section active en pilule noire avec icône lime, badge lime | `shell.js` : header en pilules flottantes, sidebar-carte détachée des bords, `kpi.hero`, `tag.ok` pale lime |
| **Ambiance** | Monochrome calme, beaucoup de blanc, l'œil va droit au chiffre et au repère lime ; zéro dégradé, zéro néon, zéro verre | Fond radial blanc très discret (révision 3), aucune décoration animée |

**Ce que la référence ne fournit pas** : ni contenu métier, ni états d'erreur, ni
thème sombre. Le contenu reste celui de l'ERP Fattorie Covelli (lots, HACCP, NCF,
étiquettes, coûts) et les tokens sémantiques (retard, avertissement, succès) sont
adaptés en teintes pâles compatibles.

---

## 0 bis. Révision 4 « Orvion verre » — écarts assumés avec la référence

La référence Behance ne montre ni verre, ni dégradé, ni lueur. La révision 4 s'en écarte
volontairement sur quatre points et conserve tout le reste (clair, Inter, pilules,
encre pour agir, lime pour repérer, barres hachurées, grille de chaleur).

| Axe | Révision 3 (référence strictement) | Révision 4 |
|---|---|---|
| **Canevas** | gris doux `#ececec` + halo blanc discret | vert-gris `#e8ece7` : dégradé neutre + trois halos (lime en haut à gauche, vert en haut à droite, vert en bas), **grille de points** (pas de 18 px) masquée en vignette, 44 **points lumineux verts** pulsants (position tirée d'une graine fixe, animation coupée en `prefers-reduced-motion`) |
| **Cartes** | blanches opaques, rayon 24 px, ombre minime | **verre dépoli** : dégradé blanc → vert-gris, flou 18 px, liseré blanc, rayon 18 px, **ombre portée sous le cadre** ; sous-blocs gris translucide, rayon 12 px |
| **Chrome** | pilules blanches, sidebar-carte blanche rayon 28 px | pilules de verre (flou 16 px), sidebar en verre fort rayon 20 px, avatar et pastille de marque ombrés |
| **Lime** | repère plat | repère à dégradé (bouton lime, barre de progression, carte lime pleine « Prochaine échéance » et modèle d'étiquette actif) avec **lueur discrète** sur le point de la marque, les pastilles de statut et les badges |

La carte héros gagne un halo lime en haut à droite (fond encre conservé). Les séparateurs
et fonds de tableau ne sont plus des gris pleins mais de l'encre translucide
(`rgb(12 12 13 / .05)` à `.09`), pour rester lisibles sur le verre.

Conséquence sur les règles : les interdits « zéro verre », « zéro dégradé » et « zéro ombre
colorée » de la révision 3 sont **levés** et remplacés par la liste resserrée de la
section 3.

---

## 1. Audit senior — ce qui affaiblissait l'UI d'origine

Conservé pour mémoire (constats établis avant révision 2).

| # | Constat | Preuve | Effet perçu |
|---|---|---|---|
| 1 | Fond de l'app ≠ fond de l'authentification | `.a-canvas` = `--a-gradient-canvas` (`globals.css:584`) ; le shell n'a qu'un `DotField` nu (`app-shell.tsx:1-46`) | Rupture de continuité |
| 2 | L'accent fait tout | `--a-accent` sert au focus, liens, boutons, icônes de nav, en-têtes, graphiques (`globals.css:31,185`) | Aucune hiérarchie |
| 3 | Le vert lime existe mais ne sert à rien de visible | `--a-lime: #a3e635`, `--a-title-icon` seul usage (`globals.css:35,189`) | Occasion manquée |
| 4 | Barre latérale et en-tête neutres | `sidebar.tsx:255-345`, `header.tsx:158` | Impression de template |
| 5 | Icônes de navigation en teal | `sidebar.tsx:206` | Pas de signature |
| 6 | Thème **sombre** par défaut | `stores/prefs-store.ts` `theme: "dark"` | À trancher : la référence impose le **clair** |
| 7 | Libellés hétérogènes | « Éditeur graphique » en dur (`sidebar.tsx:310`) | Micro-incohérences |
| 8 | Surcharge d'effets | `.a-glass-card`, `.a-gradient-pro`, ombres superposées | Look « démo IA » |
| 9 | Densité typographique faible pour un ERP | Outfit + JetBrains Mono, titres non normés | Moins d'autorité |

**Verdict** : la base est saine (tokens, deux thèmes, grille de points, mono tabulaire).
La révision 4 reprend le langage de la référence — **clair, Inter, pilules, encre pour
agir, lime pour repérer** — et y ajoute le verre dépoli vert-gris et la grille de points
lumineux décrits en section 0 bis.

---

## 2. Direction artistique

### Direction A — « Signal » · révision 4 « Orvion verre » (retenue le 2026-12-19)
- **Canevas** : vert-gris `#e8ece7`, grille de points et points lumineux verts
  (section 0 bis).
- **Chrome** : header transparent ; marque (pastille ronde noire « F » + point lime
  lumineux, « Fattorie Covelli / Authority · Production ») ; pilule de recherche en
  verre flottante (`Ctrl K` + bouton rond noir) ; pilule d'état « ● en ligne » en verre ;
  horloge mono ; boutons ronds en verre (impression, notifications avec compteur lime) ;
  pilule langue `FR` ; avatar rond noir `AD`. Sidebar = **carte de verre flottante**
  (rayon 20 px, marge gauche/bas 16 px) ; lignes en pilules 38 px ; **ligne active =
  pilule noire, texte blanc, icône lime** ; badge compteur lime ; séparateur encre
  translucide.
- **Cartes** : verre dépoli, rayon 18 px, liseré blanc, ombre portée sous le cadre ;
  sous-blocs gris translucide rayon 12 px. En-tête de carte : titre 19 px / 400, lien
  « Voir tout » avec flèche dans un cercle gris.
- **KPI** : 4 tuiles, libellé 13 px muted, chiffre 32 px / 400, delta 12,5 px ; **la
  première tuile est la carte héros** : fond encre avec halo lime, texte blanc, delta en
  **pastille lime**, sparkline lime ; les autres sparklines sont grises.
- **Widgets** (rangée sous les cartes principales) : chiffre d'affaires sur 12 mois
  (aire hachurée + segmenteur 6 M / 12 M), grille de chaleur des relevés HACCP, anneau
  de marge, carte lime « Prochaine échéance », top clients, statuts des commandes,
  structure d'un coût, températures par chambre froide.
- **Boutons** : primaire = pilule encre texte blanc, icône lime ; secondaires = pilules
  de verre ; discrets = texte muted sans fond ; destruction = pilule pâle rouge ;
  accentuation = pilule lime à dégradé.
- **Tags** : `ok` lime pâle / texte vert foncé ; `info` gris translucide / encre ;
  `neutral` transparent + liseré `#dce1da` ; `warn` ambre pâle ; `late` rouge pâle.
- **Onglets** : puces pilules à liseré hairline ; actif = pilule noire texte blanc.
- **Tableaux** : pas de fond d'en-tête, en-tête 12 px `--subtle` casse normale + hairline
  translucide ; lignes 44 px hover blanc translucide ; codes en JetBrains Mono 11,5 px
  muted ; actions de ligne en boutons ronds 26 px gris → inversés encre/lime au survol,
  répétées sur chaque ligne.
- **Graphiques** : barres arrondies gris translucide, barre d'intérêt en **hachures
  diagonales**, pastille de valeur lime au-dessus, ligne d'objectif en pointillés encre ;
  anneaux (TRS, marge) en encre avec pastille lime ; barres horizontales et barres
  empilées en encre dégradé de gris, lime pour la part mise en avant.
- **Formulaires & réglages** : champs pilules gris ; interrupteurs lime à curseur encre ;
  cartes de thème avec **Clair par défaut** (aperçu verre vert-gris), Sombre (points
  lime sur fond `#121314`), Système.
- **Périmètre gelé** : l'écran d'authentification et le splash Electron gardent leur
  identité actuelle (panneau blanc + points teal) — aucune maquette n'y touche.

### Directions écartées (historique)
- **B — « Atelier clair »** (papier chaud, cyan) : remplacée par la référence claire.
- **C — « Carbone »** (sombre neutre) : remplacée par la référence claire.
- **Révision 2** (gris foncé `#111315` + cyan + ciel lumineux) : **abandonnée**, archives
  dans `captures/rev2-sombre/`.
- **Révision 3 « Orvion »** (cartes blanches opaques, rayons 24 px, sans verre ni
  dégradé) : remplacée par la révision 4 ; commit `6686815`.

---

## 3. Rôles de couleur (règle unique, non négociable)

| Rôle | Couleur | Token | Usage exclusif |
|---|---|---|---|
| **Action / structure** | encre `#0c0c0d` | `--ink`, `--ink-2` | Bouton primaire, onglet actif, ligne de nav active, carte KPI héros, bouton rond de recherche, anneaux et barres, focus |
| **Repère** | lime `#c7f33c` (texte sur lime : `#14210a`) | `--lime`, `--lime-ink`, `--lime-soft`, `--lime-wash`, `--lime-text: #4a6b00` | Pastille delta de la carte héros, pastille de valeur du graphique, barre hachurée d'intérêt, badge de nav, switch actif, point `ok`, icône de l'item actif, carte « Prochaine échéance », part mise en avant |
| **Texte** | `--fg: #151617`, `--muted: #5f6267`, `--subtle: #73767b` | | Aucune couleur pour du texte courant |
| **Sémantique** | `--late-fg: #a32a20` sur `--late-bg: #fde8e6` ; `--warn-fg: #7a4b06` sur `--warn-bg: #fdf0d2` | | Retard / non conforme, avertissement |
| **Surfaces** | `--bg: #e8ece7`, verre `--glass` / `--glass-strong`, `--card-2: #f1f4ef`, `--card-3: #e5e9e3`, `--hair: #e7ebe5`, `--hair-2: #dce1da` | | Canevas, cartes, sous-blocs, hairlines |

**Interdits (révision 4)** : lime sur un bouton primaire (le primaire est encre, son icône
peut être lime) ; lime en aplat pleine largeur hors carte « échéance », carte ou modèle
actif et barre de graphique ; plus d'un repère lime par carte ; couleur saturée hors
encre et lime (pas de cyan, de bleu, d'arc-en-ciel) ; dégradé hors verre, lime et carte
héros ; ombre colorée hors vert-gris et lime discret ; emoji ; toute couleur hors tokens.

Levés par rapport à la révision 3 : « zéro verre », « zéro dégradé », « zéro ombre
colorée ».

---

## 4. Tokens (à ajouter à `globals.css` lors de l'intégration, sans casser l'existant)

```css
/* Révision 4 « Orvion verre » — clair par défaut */
--a-bg: #e8ece7;
--a-surface-1: #ffffff;
--a-surface-2: #f1f4ef;
--a-surface-3: #e5e9e3;
--a-glass: linear-gradient(155deg, rgb(255 255 255 / .82), rgb(240 246 234 / .64) 48%, rgb(238 242 238 / .68));
--a-glass-strong: linear-gradient(155deg, rgb(255 255 255 / .9), rgb(241 247 236 / .74) 55%, rgb(240 244 240 / .78));
--a-glass-border: rgb(255 255 255 / .8);
--a-ink: #0c0c0d;
--a-ink-2: #1d1e20;
--a-fg: #151617;
--a-fg-muted: #5f6267;
--a-fg-subtle: #73767b;
--a-hairline: #e7ebe5;
--a-hairline-2: #dce1da;
--a-ref: #c7f33c;            /* lime de repère */
--a-ref-ink: #14210a;        /* texte sur lime */
--a-ref-soft: #e1f2ae;       /* lime pâle */
--a-ref-wash: #f2f9dc;       /* fond de note */
--a-ref-text: #4a6b00;       /* texte lime accessible sur blanc */
--a-accent: #0c0c0d;         /* l'action passe de cyan à encre */
--a-late-fg: #a32a20; --a-late-bg: #fde8e6;
--a-warn-fg: #7a4b06; --a-warn-bg: #fdf0d2;
--a-shadow-card: 0 18px 36px -26px rgb(26 46 16 / .38), 0 4px 12px -6px rgb(20 32 14 / .12), inset 0 1px 0 rgb(255 255 255 / .88);
--a-shadow-frame: 0 22px 44px -28px rgb(22 40 14 / .46), 0 5px 14px -7px rgb(20 32 14 / .14), inset 0 1px 0 rgb(255 255 255 / .92);
--a-shadow-float: 0 12px 26px -16px rgb(22 40 14 / .4), 0 1px 2px rgb(0 0 0 / .04), inset 0 1px 0 rgb(255 255 255 / .8);
--a-radius-card: 18px; --a-radius-sub: 12px; --a-radius-pill: 999px;
--a-font-sans: "Inter", "Outfit", "Segoe UI", system-ui, sans-serif;   /* Inter à embarquer */
--a-font-mono: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
```

La carte de verre applique `backdrop-filter: blur(18px) saturate(1.15)` (16 px pour le
header et les boutons, 20 px pour la sidebar) ; la source de référence est
`docs/design/maquettes/signal.css`.

Notes d'intégration :
- **Inter n'est pas embarquée dans l'app** (seules Outfit et JetBrains Mono le sont dans
  `apps/web/src/app/fonts/`). La maquette charge la variable latine
  `maquettes/fonts/inter-latin-var.woff2` (48 Ko, téléchargée depuis Google Fonts) ;
  l'intégration devra ajouter ce fichier dans `apps/web/src/app/fonts/` (même mécanisme
  `next/font/local` qu'Outfit).
- **Coût du verre** : `backdrop-filter` est appliqué à chaque carte ; mesurer le
  défilement et l'ouverture de pages sur le poste de production (peu de mémoire) et
  prévoir un repli opaque (`--a-surface-1`) si le rendu ralentit.
- **Thème par défaut** : la référence est claire → passer `theme: "light"` par défaut
  (sombre et système restent proposés dans Paramètres › Apparence).
- L'écran d'authentification (`/login`, `login-client.tsx`, `brand-reveal.tsx`,
  `a-auth-*`) et le splash Electron **ne sont pas modifiés** : leur panneau blanc et
  leurs points teal restent tels quels.

---

## 5. Découpage d'implémentation (après validation)

| Lot | Contenu | Fichiers |
|---|---|---|
| L0 | Tokens révision 4 (clair + variante sombre dérivée), embarquement d'Inter, `theme: "light"` par défaut | `globals.css`, `fonts/`, `stores/prefs-store.ts` |
| L1 | Chrome : canevas à grille de points et points lumineux (statiques en reduced-motion), header en pilules de verre + sidebar-carte en verre (lignes pilules, actif encre/icône lime, badge lime), suppression des canvas `sky`/`side-sky` | `app-shell.tsx`, `sidebar.tsx`, `header.tsx`, `globals.css` |
| L2 | Cartes en verre dépoli (rayon 18 px, ombre sous le cadre) et repli opaque, KPI (carte héros noire + delta lime, chiffres 32 px Inter), tags pastilles, onglets pilules, boutons pilules, tableaux compacts | composants partagés puis pages |
| L3 | Graphiques et widgets : barres grises arrondies + barre hachurée + pastille lime, sparklines, ligne d'objectif pointillée, grille de chaleur, anneaux, barres horizontales et empilées ; étiquettes : onglet modèle actif en lime | pages tableau de bord, ventes, coûts, qualité, étiquettes |
| L4 | Paramètres › Apparence (Clair recommandé par défaut), vérification visuelle navigateur 1440×900 (clair, FR, démo), selftests, lint | pages, captures |

Contraintes : ne pas modifier `login-client.tsx`, `brand-reveal.tsx`, `a-auth-*`
ni le splash Electron ; pas de build/installation sans « go » ; captures réelles
uniquement dans la documentation.

---

## 6. Décisions

### Décisions du 2026-12-18 (owner-delegated, tracées)
1. **Direction** : A « Signal », alignée sur la référence Behance 236915009 fournie par
   le propriétaire.
2. **Thème par défaut** : **clair** (la référence est claire ; sombre et système restent
   sélectionnables dans Paramètres › Apparence).
3. **Accents** : encre = action/structure, lime `#C7F33C` = repère ; cyan retiré du shell.
4. **Typographie** : **Inter** (Light/Regular/Medium) + JetBrains Mono pour les codes et
   chiffres tabulaires ; Outfit conservée comme repli le temps de l'embarquement.
5. **Périmètre gelé** : authentification et splash inchangés.
6. **Libellés** : phrase normale, verbes à l'infinitif ; « Éditeur graphique » conservé
   (nom du module existant) en attendant arbitrage.

### Décisions du 2026-12-18 remplacées par la révision 4
- **Rayons** : cartes 24 px et sous-cartes 16 px → **18 px et 12 px**.
- **Fond** : canevas gris doux `#ececec` + halo blanc, sans décoration animée → **canevas
  vert-gris à grille de points et points lumineux verts**.

### Décision du 2026-12-19 (propriétaire)
7. **Révision 4 « Orvion verre » retenue** : verre dépoli vert-gris, grille de points
   lumineux, coins 18 px, ombres sous les cadres, widgets ajoutés ; le document de
   direction est aligné sur les maquettes. Encre et lime conservent leurs rôles ;
   authentification et splash restent gelés.

---

## 7. Livrables de la révision 4

| Fichier | Rôle |
|---|---|
| `docs/design/maquettes/signal.css` | Feuille de style commune (tokens, canevas, chrome, composants, widgets, graphiques) |
| `docs/design/maquettes/shell.js` | Canevas à points + header en pilules + sidebar-carte, 13 modules + Système |
| `docs/design/maquettes/01-accueil.html` … `07-parametres.html` | 7 maquettes : Tableau de bord, Ventes, Production, Étiquettes, Qualité & HACCP, Coûts de revient, Paramètres |
| `docs/design/maquettes/fonts/inter-latin-var.woff2` | Police Inter variable (latin) pour les maquettes |
| `docs/design/captures/01..07-*.png` | Captures 1440×900 de la révision 4 |
| `docs/design/captures/rev2-sombre/` | Archive de la révision 2 (abandonnée) |
| `docs/design/captures/avant/` | Archive avant révision 2 |
| `docs/design/planche-direction-2026-12-18.html` | Planche autonome de la direction — **reste en révision 3, à réécrire** |

Toute réponse laissée vide = recommandation appliquée (délégation owner-delegated,
tracée dans ce document).

---

## 8. Décision du 2026-12-19 (owner-delegated) — Spectra remplace Orvion révision 4

Référence : CodeXr « Dashboard v64 / Spectra » (https://codexrui.com/components/dashboard-v64).
La révision 4 « Orvion verre » est **remplacée** pour le shell et l'accueil ; les
maquettes Orvion restent dans `docs/design/maquettes/` comme archive.

### Principes Spectra retenus
1. **Structure** : canevas gris `#e9e9e9` → cadre coque `#f4f4f4` arrondi 36 px →
   barre supérieure en **pilules blanches** (marque · outils/recherche · compte) →
   rail latéral en cartes blanches (Apparence / Modules / Système) → contenu sur cartes.
2. **Encre = action** : ligne active du rail en pilule noire `#181818` texte blanc
   (`--a-accent` / `--a-accent-fg`), boutons primaires idem. En mode sombre, encre
   inversée `#f4f4f5` sur texte `#111113`.
3. **4 palettes** sélectionnables (préférence persistée `authority-prefs` v4,
   attribut `data-palette` sur `<html>`) : Spectrum (défaut, `#6d4cf2 #ff5f8a #b4e14b
   #ffb43d`), Citrus, Lagoon, Berry. Les tokens `--a-c1..c4` / `-ink` / `-soft` pilotent
   points, tuiles héros et graphiques.
4. **Rayons** : 12 / 16 / 22 / 36 px (`--a-radius-sm/md/lg/app`), pilules 999 px.
5. **Typographie** : Inter ; chiffres tabulaires sans mono dans les tuiles KPI.
6. **Thème** : clair par défaut, sombre `#050506` / `#0f0f11` / `#18181b`.

### Périmètre livré
- Brique 1 « Socle + shell » : tokens clairs/sombres, 4 palettes, cadre coque, header en
  3 pilules, rail en cartes + popover palette, thème/palette persistés.
- Brique 2 « Accueil » : titre Mission Control, carte héros identité, bandeau KPI (1re
  tuile en dégradé palette), widget Caisses & carburant (8 tuiles + 3 donuts).
- **Gelé inchangé** : `/login` (split teal + Outfit) et splash Electron.
- Le reste des pages métier hérite des tokens (rayons, surfaces, accents) sans refonte
  de layout.

### Décisions déléguées associées (2026-12-19)
- Licence locale passée en **Enterprise** (signée, boucle locale) pour débloquer les
  modules de démonstration.
- Script gardé `apps/api/scripts/enable-all-modules.cjs` (dry-run par défaut, `--apply`
  requis) : **34/34** modules activés pour la société `DEMO` ; 21 modules visibles au
  rail via `/me/registry` (les autres n'ont pas encore d'entrées de navigation).

---

## 9. Décision du 2026-12-21 (propriétaire) — Premium Glass Graphite remplace Spectra comme cible

Le référentiel graphique global d'AUTHORITY (legacy) est créé dans
[`referentiel/`](referentiel/README.md). Direction cible : **Premium Glass Graphite**
(graphite/gris dominant, **lime** accent principal, **cyan** secondaire, surfaces vitrées
maîtrisées, **Geist** + Geist Mono auto-hébergées, repli système arabe). Décisions :
UI-D-001 à UI-D-004 (tranchées), UI-D-005 (délégation à confirmer), UI-D-006 (login/splash
gelés) et UI-D-007 (RTL/arabe) ouvertes — voir
[`referentiel/UI-DECISIONS.md`](referentiel/UI-DECISIONS.md).

Conséquences : ce document et les maquettes/captures Orvion passent en **archive** ; le
shell et l'accueil Spectra déjà livrés restent l'état actuel du code jusqu'aux Lots 1+ de
[`referentiel/UI-TRANSFORMATION-ROADMAP.md`](referentiel/UI-TRANSFORMATION-ROADMAP.md).
Aucune modification de code n'est faite par le Lot 0.
