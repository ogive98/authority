# Direction artistique UI — shell AUTHORITY (hors authentification / 1er lancement)

Date : 2026-12-18 · Statut : **proposition — révision 3 « Orvion » à valider** (design-only, aucun code UI modifié)
Périmètre : tout l'ERP desktop **sauf** l'écran d'authentification (`/login`) et le
1er lancement (splash Electron) — **gelés, on n'y touche pas**.

**Révision 3 (demande du propriétaire du 2026-12-18)** : la référence imposée est le
projet Behance **« Modern CRM Analytics Platform — SaaS UX/UI Design »**
(<https://www.behance.net/gallery/236915009/Modern-CRM-Analytics-Platform-SaaS-UX-UI-Design>),
cité comme « exactement le style que je veux avoir dans AUTHORITY ». Les 7 maquettes
et leurs captures 1440×900 sont passées dans ce style ; la planche autonome
`planche-direction-2026-12-18.html` est réécrite à l'identique.
Historique conservé : `captures/avant/` (avant révision 2, vert forêt), `captures/rev2-sombre/`
(révision 2, gris foncé + ciel lumineux — **remplacée** par la révision 3).

---

## 0. Analyse de la référence Behance 236915009

Étude des 15 visuels du projet (téléchargés et examinés un par un ; le site bloque la
lecture automatique directe).

| Axe | Ce que montre la référence | Traduction AUTHORITY |
|---|---|---|
| **Thème** | Clair uniquement. Canevas gris doux `#ececec`, cartes blanches posées dessus, aucune bordure lourde, ombre diffuse réservée aux éléments flottants (pilules) | `--bg: #ececec`, `--card: #ffffff`, ombre `--shadow-float` sur header/sidebar | 
| **Palette** | 4 couleurs seulement : **noir `#000000`**, **blanc `#FFFFFF`**, **lime `#C7F33C`**, **lime pâle `#E1F2AE`** (+ gris neutres) | `--ink: #0c0c0d`, `--lime: #c7f33c`, `--lime-soft: #e1f2ae`, `--lime-ink: #14210a` |
| **Typographie** | **Inter** Light / Regular / Medium ; hiérarchie 34 px (chiffre), 28–34 px (titre), 16 px (corps) ; ni gras lourd ni majuscules | Titre page 32 px / 400 / tracking −0,028em ; chiffre KPI 34 px / 400 tabulaire ; titres de carte 19 px / 400 ; corps 13 px / 400–500 |
| **Formes** | Tout est **pilule** ou **cercle** : boutons pilules (primaire noir texte blanc), puces d'onglets, champs pilules, boutons-icônes ronds, pastilles de statut ; cartes à très grands rayons (20–28 px), sous-cartes 16–20 px | `--radius-card: 24px`, `--radius-sub: 16px`, `--radius-pill: 999px` ; `.btn`, `.tag`, `.tabs`, `.inp`, `.iconbtn` en pilules |
| **Rôle du noir** | Action et structure : bouton primaire, onglet actif (pilule noire texte blanc), ligne active de navigation, carte KPI « héros » noire à texte blanc, bouton de recherche rond noir | Idem : `.btn.primary`, `.row.active`, `.tabs button.on`, `.kpi.hero`, `.searchbox .sbtn` |
| **Rôle du lime** | **Repère unique** : un seul élément marquant par zone — pastille de valeur sur le graphique, badge de delta, carte active, interrupteur, point de statut ; jamais deux zones lime concurrentes dans la même carte | Carte KPI vedette noire avec pastille delta lime, pastille de valeur lime sur la barre hachurée, `tag.ok` / badges lime, switch actif, point du logo ; le lime reste un **repère**, l'encre porte l'action |
| **Graphiques** | Barres arrondies gris doux `#ececec`, **une barre mise en avant par hachures diagonales** + pastille lime de valeur ; courbes en aire hachurée ; **grille de chaleur** de carrés arrondis (lime / lime pâle / hachures / gris) ; grands chiffres légers | Graphique « Marge par famille » : 4 barres gris doux, Tartufo en hachures + pastille lime `36,2 %`, ligne d'objectif en pointillés ; sparklines en KPI |
| **Chrome** | Header transparent sur le canevas : marque à gauche, **grande pilule de recherche blanche flottante avec bouton rond noir**, pilules d'état blanches, boutons-icônes ronds blancs, avatar rond noir ; barre latérale = carte blanche flottante à lignes pilules, section active en pilule noire avec icône lime, badge lime | `shell.js` : header en pilules flottantes, sidebar-carte `radius 28px` détachée des bords, `kpi.hero`, `tag.ok` pale lime |
| **Ambiance** | Monochrome calme, beaucoup de blanc, l'œil va droit au chiffre et au repère lime ; zéro dégradé, zéro néon, zéro verre | Fond radial blanc très discret conservé, aucune décoration animée |

**Ce que la référence ne fournit pas** : ni contenu métier, ni états d'erreur, ni
thème sombre. Le contenu reste celui de l'ERP Fattorie Covelli (lots, HACCP, NCF,
étiquettes, coûts) et les tokens sémantiques (retard, avertissement, succès) sont
adaptés en teintes pâles compatibles.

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
La révision 3 remplace le duo sombre/cyan par le langage de la référence : **clair,
Inter, pilules, encre pour agir, lime pour repérer**.

---

## 2. Directions artistiques

### Direction A — « Signal » · révision 3 « Orvion » (retenue le 2026-12-18)
- **Canevas** : gris doux `#ececec` avec un très léger halo blanc en haut à gauche
  (`radial-gradient(1100px 640px at 8% -10%, rgb(255 255 255 / .55), transparent 60%)`).
- **Chrome** : header transparent ; marque (pastille ronde noire « F » + point lime,
  « Fattorie Covelli / Authority · Production ») ; pilule de recherche blanche flottante
  (`Ctrl K` + bouton rond noir) ; pilule d'état « ● en ligne » blanche ; horloge mono ;
  boutons ronds blancs (impression, notifications avec compteur lime) ; pilule langue `FR` ;
  avatar rond noir `AD`. Sidebar = **carte blanche flottante** (rayon 28 px, marge
  gauche/bas 16 px) ; lignes en pilules 38 px ; **ligne active = pilule noire, texte
  blanc, icône lime** ; badge compteur lime ; séparateur hairline `#ececec`.
- **Cartes** : blanches, rayon 24 px, sans bordure ; sous-blocs internes gris `#f4f4f4`
  rayon 16 px. En-tête de carte : titre 19 px / 400, lien « Voir tout » avec flèche
  dans un cercle gris.
- **KPI** : 4 tuiles, libellé 13 px muted, chiffre 34 px / 400, delta 12,5 px ; **la
  première tuile est la carte héros** : fond encre `#0c0c0d`, texte blanc, delta en
  **pastille lime**, sparkline lime ; les autres sparklines sont grises.
- **Boutons** : primaire = pilule encre texte blanc, icône lime ; secondaires = pilules
  blanches flottantes ; discrets = texte muted sans fond ; destruction = pilule pâle rouge.
- **Tags** : `ok` lime pâle / texte vert foncé ; `info` gris `#ebebeb` / encre ;
  `neutral` transparent + liseré `#e0e0e0` ; `warn` ambre pâle ; `late` rouge pâle.
- **Onglets** : puces pilules blanches à liseré hairline ; actif = pilule noire texte blanc.
- **Tableaux** : pas de fond d'en-tête, en-tête 12 px `--subtle` casse normale + hairline ;
  lignes 44 px hover `#f8f8f6` ; codes en JetBrains Mono 11,5 px muted ; actions de ligne
  en boutons ronds 26 px gris → inversés encre/lime au survol, répétées sur chaque ligne.
- **Graphiques** : barres arrondies gris doux, barre d'intérêt en **hachures diagonales**,
  pastille de valeur lime (ou grille) au-dessus, ligne d'objectif en pointillés encre 45 %.
- **Formulaires & réglages** : champs pilules gris `#f4f4f4` ; interrupteurs lime à
  curseur encre ; cartes de thème avec **Clair par défaut** (recommandé), Sombre
  (atelier peu éclairé), Système.
- **Périmètre gelé** : l'écran d'authentification et le splash Electron gardent leur
  identité actuelle (panneau blanc + points teal) — aucune maquette n'y touche.

### Directions écartées (historique)
- **B — « Atelier clair »** (papier chaud, cyan) : remplacée par la référence claire.
- **C — « Carbone »** (sombre neutre) : remplacée par la référence claire.
- **Révision 2** (gris foncé `#111315` + cyan + ciel lumineux) : **abandonnée**, archives
  dans `captures/rev2-sombre/`.

---

## 3. Rôles de couleur (règle unique, non négociable)

| Rôle | Couleur | Token | Usage exclusif |
|---|---|---|---|
| **Action / structure** | encre `#0c0c0d` | `--ink`, `--ink-2` | Bouton primaire, onglet actif, ligne de nav active, carte KPI héros, bouton rond de recherche, focus |
| **Repère** | lime `#c7f33c` (texte sur lime : `#14210a`) | `--lime`, `--lime-ink`, `--lime-soft`, `--lime-wash`, `--lime-text: #4a6b00` | Pastille delta de la carte héros, pastille de valeur du graphique, barre hachurée d'intérêt, badge de nav, switch actif, point `ok`, icône de l'item actif, note d'information |
| **Texte** | `--fg: #151617`, `--muted: #5f6267`, `--subtle: #73767b` | | Aucune couleur pour du texte courant |
| **Sémantique** | `--late-fg: #a32a20` sur `--late-bg: #fde8e6` ; `--warn-fg: #7a4b06` sur `--warn-bg: #fdf0d2` | | Retard / non conforme, avertissement |
| **Surfaces** | `--bg: #ececec`, `--card: #ffffff`, `--card-2: #f4f4f4`, `--card-3: #ebebeb`, `--hair: #ececec`, `--hair-2: #e0e0e0` | | Canevas, cartes, sous-blocs, hairlines |

**Interdits** : lime sur un bouton primaire (le primaire est encre, son icône peut être
lime) ; lime en aplat pleine largeur hors carte active / barre de graphique ; plus d'un
repère lime par carte ; dégradés colorés, néon, ombre colorée ; emoji ; toute couleur
hors tokens.

---

## 4. Tokens (à ajouter à `globals.css` lors de l'intégration, sans casser l'existant)

```css
/* Révision 3 « Orvion » — clair par défaut */
--a-bg: #ececec;
--a-surface-1: #ffffff;
--a-surface-2: #f4f4f4;
--a-surface-3: #ebebeb;
--a-ink: #0c0c0d;
--a-ink-2: #1d1e20;
--a-fg: #151617;
--a-fg-muted: #5f6267;
--a-fg-subtle: #73767b;
--a-hairline: #ececec;
--a-hairline-2: #e0e0e0;
--a-ref: #c7f33c;            /* lime de repère */
--a-ref-ink: #14210a;        /* texte sur lime */
--a-ref-soft: #e1f2ae;       /* lime pâle */
--a-ref-wash: #f4fadd;       /* fond de note */
--a-ref-text: #4a6b00;       /* texte lime accessible sur blanc */
--a-accent: #0c0c0d;         /* l'action passe de cyan à encre */
--a-late-fg: #a32a20; --a-late-bg: #fde8e6;
--a-warn-fg: #7a4b06; --a-warn-bg: #fdf0d2;
--a-shadow-float: 0 14px 34px -22px rgb(0 0 0 / .32), 0 1px 2px rgb(0 0 0 / .04);
--a-radius-card: 24px; --a-radius-sub: 16px; --a-radius-pill: 999px;
--a-font-sans: "Inter", "Outfit", "Segoe UI", system-ui, sans-serif;   /* Inter à embarquer */
--a-font-mono: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
```

Notes d'intégration :
- **Inter n'est pas embarquée dans l'app** (seules Outfit et JetBrains Mono le sont dans
  `apps/web/src/app/fonts/`). La maquette charge la variable latine
  `maquettes/fonts/inter-latin-var.woff2` (48 Ko, téléchargée depuis Google Fonts) ;
  l'intégration devra ajouter ce fichier dans `apps/web/src/app/fonts/` (même mécanisme
  `next/font/local` qu'Outfit).
- **Thème par défaut** : la référence est claire → passer `theme: "light"` par défaut
  (sombre et système restent proposés dans Paramètres › Apparence).
- L'écran d'authentification (`/login`, `login-client.tsx`, `brand-reveal.tsx`,
  `a-auth-*`) et le splash Electron **ne sont pas modifiés** : leur panneau blanc et
  leurs points teal restent tels quels.

---

## 5. Découpage d'implémentation (après validation)

| Lot | Contenu | Fichiers |
|---|---|---|
| L0 | Tokens révision 3 (clair + variante sombre dérivée), embarquement d'Inter, `theme: "light"` par défaut | `globals.css`, `fonts/`, `stores/prefs-store.ts` |
| L1 | Chrome : header en pilules flottantes + sidebar-carte blanche (lignes pilules, actif encre/icône lime, badge lime), suppression des canvas `sky`/`side-sky` | `app-shell.tsx`, `sidebar.tsx`, `header.tsx`, `globals.css` |
| L2 | KPI (carte héros noire + delta lime, chiffres 34 px Inter), cartes rayon 24, tags pastilles, onglets pilules, boutons pilules, tableaux compacts | composants partagés puis pages |
| L3 | Graphiques : barres grises arrondies + barre hachurée + pastille lime, sparklines, ligne d'objectif pointillée ; étiquettes : onglet modèle actif en lime pâle | pages tableau de bord, coûts, étiquettes |
| L4 | Paramètres › Apparence (Clair recommandé par défaut), vérification visuelle navigateur 1440×900 (clair, FR, démo), selftests, lint | pages, captures |

Contraintes : ne pas modifier `login-client.tsx`, `brand-reveal.tsx`, `a-auth-*`
ni le splash Electron ; pas de build/installation sans « go » ; captures réelles
uniquement dans la documentation.

---

## 6. Décisions prises le 2026-12-18 (owner-delegated, tracées)

1. **Direction** : A « Signal » révision 3 « Orvion », alignée sur la référence Behance
   236915009 fournie par le propriétaire.
2. **Thème par défaut** : **clair** (la référence est claire ; sombre et système restent
   sélectionnables dans Paramètres › Apparence).
3. **Accents** : encre = action/structure, lime `#C7F33C` = repère ; cyan retiré du shell.
4. **Typographie** : **Inter** (Light/Regular/Medium) + JetBrains Mono pour les codes et
   chiffres tabulaires ; Outfit conservée comme repli le temps de l'embarquement.
5. **Rayons** : cartes 24 px, sous-cartes 16 px, pilules intégrales ; ombre flottante
   unique réservée au chrome et aux boutons posés sur le canevas.
6. **Fond** : canevas gris doux `#ececec` + halo blanc discret ; suppression du ciel
   lumineux et des points animés (révision 2 abandonnée).
7. **Libellés** : phrase normale, verbes à l'infinitif ; « Éditeur graphique » conservé
   (nom du module existant) en attendant arbitrage.
8. **Périmètre gelé** : authentification et splash inchangés.

---

## 7. Livrables de la révision 3

| Fichier | Rôle |
|---|---|
| `docs/design/maquettes/signal.css` | Feuille de style commune (tokens, chrome, composants, graphiques) |
| `docs/design/maquettes/shell.js` | Header en pilules + sidebar-carte, 13 modules + Système |
| `docs/design/maquettes/01-accueil.html` … `07-parametres.html` | 7 maquettes : Tableau de bord, Ventes, Production, Étiquettes, Qualité & HACCP, Coûts de revient, Paramètres |
| `docs/design/maquettes/fonts/inter-latin-var.woff2` | Police Inter variable (latin) pour les maquettes |
| `docs/design/captures/01..07-*.png` | Captures 1440×900 de la révision 3 |
| `docs/design/captures/rev2-sombre/` | Archive de la révision 2 (abandonnée) |
| `docs/design/captures/avant/` | Archive avant révision 2 |
| `docs/design/planche-direction-2026-12-18.html` | Planche autonome de la direction (analyse, palette, extrait) |

Toute réponse laissée vide = recommandation appliquée (délégation owner-delegated,
tracée dans ce document).
