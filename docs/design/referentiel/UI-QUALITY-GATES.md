# UI Quality Gates — critères obligatoires de validation

**Statut :** validé (processus, 2026-12-21) — appliqué à partir du Lot 1
**Date :** 2026-12-21
**Périmètre :** tout lot de transformation graphique, toute revue d'interface
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md), [ACCESSIBILITY-STANDARDS.md](ACCESSIBILITY-STANDARDS.md), [RESPONSIVE-AND-RTL-STANDARDS.md](RESPONSIVE-AND-RTL-STANDARDS.md)
**Utilisé par :** [UI-TRANSFORMATION-ROADMAP.md](UI-TRANSFORMATION-ROADMAP.md)

## Principe

**Aucune interface n'est « conforme » sur la seule lecture du code.** La conformité exige des preuves de rendu réel, datées, stockées dans le dépôt (`docs/design/captures/referentiel/<lot>/`). Captures **réelles** (jamais de maquette), session démo, thème clair + sombre, langues FR + IT, données honnêtes (pas de chiffres inventés).

## Gates par lot

| Gate | Exigence | Preuve attendue |
|---|---|---|
| **G1 — Code** | `tsc --noEmit` 0 erreur ; ESLint 0 erreur sur les fichiers touchés ; aucun `console.log` ajouté ; aucune couleur brute hors tokens dans le chrome | sortie des commandes dans le rapport de lot |
| **G2 — Documentation** | Documents applicables lus ; décisions prises inscrites dans [UI-DECISIONS.md](UI-DECISIONS.md) ; statut d'implémentation mis à jour | section Décisions du rapport |
| **G3 — Rendu visuel** | Captures réelles de chaque écran modifié : **clair + sombre**, **FR + IT**, largeurs **1440×900**, 1280×720, 768, 390 | fichiers image nommés `<lot>-<écran>-<thème>-<langue>-<largeur>.png` |
| **G4 — Probes automatiques** (Playwright) | 0 erreur console ; 0 erreur `pageerror` ; 0 avertissement d'hydratation ; **aucun défilement horizontal de page** (`scrollWidth <= clientWidth`) ; pas de chevauchement des blocs de chrome (rects header/rail/dock/contenu) ; montants KPI non coupés | sortie JSON/texte des probes |
| **G5 — Accessibilité** | Contraste des paires introduites **mesuré** (≥ 4,5:1 / ≥ 3:1) ; probe clavier sur fenêtres (ouverture, focus, Échap, restauration) ; `prefers-reduced-motion` testé sur les écrans animés | tableau des contrastes + résultats probes |
| **G6 — Non-régression** | Routes témoins sans erreur ; comportement rôles/permissions inchangé (ex. session non-admin → 403 sur l'admin) ; registre/droits non modifiés par un lot visuel | liste des routes testées + résultats |
| **G7 — Rapport** | Rapport de fin de lot complet (modèle roadmap §3) ; « go » explicite pour le lot suivant ; CI distante jamais déclarée verte sans `gh run watch` | rapport daté |

## Règles d'outillage

- Navigateur : Playwright headless (Chromium) avec `storageState` de session démo, ou navigateur intégré.
- **Pas de frappe clavier synthétique sur le poste** ; les vérifications navigateur utilisent les conteneurs de défilement, sondes `focusin` et contrôles de rects.
- Ne jamais naviguer/tester avec des serveurs arrêtés ; redémarrer le serveur web dev après modification des composants serveur (SSR en cache).
- Les probes réutilisables (débordement, chevauchement, erreurs console) sont ajoutées aux scripts de test existants au Lot 1 — pas avant.

## Définition de « conforme » (pour ce référentiel)

Conforme = G1 à G7 satisfaits pour le périmètre du lot, avec preuves jointes et statut mis à jour. Un écran non capturé ou une gate manquante = **non conforme**, même si le code semble correct.
