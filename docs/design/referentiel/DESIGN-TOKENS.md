# Design tokens

**Statut :** proposé (structure) — valeurs cibles candidates non validées ; état actuel documenté
**Date :** 2026-12-21
**Périmètre :** `apps/web` (shell et pages), `apps/portal-pwa`, `apps/authority-x` ; `apps/electron` pour le splash
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md)
**Utilisé par :** [PREMIUM-GLASS-SYSTEM.md](PREMIUM-GLASS-SYSTEM.md), [TYPOGRAPHY-SYSTEM.md](TYPOGRAPHY-SYSTEM.md), [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [ADVANCED-CHARTS-SYSTEM.md](ADVANCED-CHARTS-SYSTEM.md)

## 1. Modèle à trois couches (obligatoire)

1. **Primitives** — valeurs brutes (échelle graphite, lime, cyan, sémantiques, espacements, tailles, rayons).
2. **Sémantiques** — alias `--a-*` (surface, texte, action, bordure, focus, états) qui changent avec le thème.
3. **Composants** — tokens propres à un composant, référencés par les composants eux-mêmes.

Règles : un composant référence une sémantique ou un token de composant, **jamais une couleur brute** (règle ESLint en vigueur sur le chrome — cf. correctif `PaletteSwatch` du 2026-12-19). Le changement de thème surcharge les sémantiques, il ne duplique pas le CSS des composants. Graphe d'alias acyclique. On n'ajoute un token que si un composant réel en a besoin.

## 2. Emplacement et source de vérité

- **Code (SoT)** : `apps/web/src/app/globals.css` — bloc `:root, [data-theme="light"]`, variante sombre, thèmes par `data-theme`, densité par `data-density` (`compact` / `spacious`), palettes par `data-palette`, mapping Tailwind v4 `@theme inline`.
- **Documentation** : ce fichier décrit les règles et l'inventaire ; il ne remplace pas le CSS.
- **Galerie** : `/dev/tokens` (candidats) et `/dev/primitives` (composants).
- Aucun token n'est officiel tant qu'il n'est pas dans `globals.css` **et** décrit ici.

## 3. État actuel du code (2026-12-21, direction Spectra)

| Famille | Tokens existants (extrait) |
|---|---|
| Surfaces | `--a-page #e9e9e9`, `--a-shell #f4f4f4`, `--a-surface-1..5` (`#f4f4f4`, `#fff`, `#f5f5f5`, `#ececec`, `#e1e1e1`) ; sombre `#050506` / `#0f0f11` / `#18181b` |
| Texte / bordures | `--a-fg #141414`, `--a-fg-muted`, `--a-fg-subtle`, `--a-border-subtle`, `--a-border-strong` |
| Action | `--a-accent #181818`, `--a-accent-fg`, `--a-accent-hover`, `--a-accent-muted` (inversion en sombre) |
| Palettes | `--a-c1..c4` + `-ink` / `-soft`, surchargées par `[data-palette="spectrum|citrus|lagoon|berry"]` ; aperçus dans `--a-pv-*` |
| Repère | `--a-lime` (alias `--a-c3`), `--a-lime-hover` |
| Formes | `--a-radius-sm/md/lg/app` (12/16/22/36 px), pilules 999 px |
| Divers | `--a-title-size 1.625rem`, `--a-title-blue*`, alias de compatibilité |

La direction Spectra est **remplacée comme cible** par Graphite (UI-D-002) ; ces tokens restent la référence du code actuel jusqu'au Lot 1.

## 4. Cible Graphite — primitives candidates (PROPOSÉ, à valider au Lot 1)

Valeurs de départ proposées, **pas encore mesurées** en contraste AA ni validées par maquette :

| Rôle | Candidat clair | Candidat sombre | Usage |
|---|---|---|---|
| Graphite 50/100 | `#f4f4f5` / `#e9e9eb` | `#0b0b0d` / `#131316` | Canevas, coque |
| Graphite 0 (surfaces) | `#ffffff`, `#f7f7f8`, `#efeff1` | `#18181b`, `#202024`, `#27272c` | Cartes, surélévations |
| Texte | `#141416` / `#5c5c63` / `#8a8a92` | `#f2f2f4` / `#a8a8b0` / `#7a7a82` | Principal / secondaire / discret |
| Accent principal (lime) | à définir (base `#c7f33c` connue) | à définir | Action, état actif, repère |
| Accent secondaire (cyan) | à définir | à définir | Information, lien, viz secondaire |
| Sémantiques | succès / avertissement / danger / info | variantes sombres | Statuts (texte + icône, jamais couleur seule) |
| Focus | anneau 2 px visible sur surface et sur lime | idem | Accessibilité |
| Rayons | `sm` / `md` / `lg` / `app` | idem | Cohérence des arrondis |
| Espacements | échelle 4 px (2/4/8/12/16/24/32) | idem | Rythme de mise en page |

Contraintes : chaque paire texte/fond utilisée doit être mesurée (≥ 4,5:1 texte courant, ≥ 3:1 grand texte et indicateurs non textuels) ; les combinaisons verre doivent être testées sur leur fond réel.

## 5. Décisions de bascule attendues (Lot 1)

- Retrait des **4 palettes** Spectra au profit du couple lime/cyan (UI-D-005, délégation à confirmer) : migration de `authority-prefs` (versionnage, `migrate`), suppression de `data-palette` et du popover palette, des `--a-pv-*` et des `--a-c*`.
- Bascule `--a-accent` d'encre noire vers le rôle d'action Graphite (à fixer : encre ou lime — arbitrage maquette).
- Conservation de la structure `data-theme` / `data-density` et du thème clair par défaut.
