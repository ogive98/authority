# Accessibility Standards

**Statut :** proposé — aucun audit d'accessibilité réalisé à ce jour
**Date :** 2026-12-21
**Périmètre :** toutes les interfaces AUTHORITY legacy
**Dépend de :** [VISUAL-CONSTITUTION.md](VISUAL-CONSTITUTION.md)
**Utilisé par :** [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md), [COMPONENT-LIBRARY.md](COMPONENT-LIBRARY.md), [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md)

## 1. Cible

**WCAG 2.2 niveau AA** — objectif de conception, pas une certification. Tant qu'un écran n'a pas été vérifié, il n'est pas déclaré accessible.

## 2. Règles obligatoires

1. **Contraste** : texte courant ≥ 4,5:1 ; grand texte (≥ 24 px ou 18,66 px gras) et indicateurs non textuels ≥ 3:1 ; les paires texte/fond, y compris sur surfaces vitrées, états désactivés et couleur lime, sont **mesurées** et consignées pour chaque thème.
2. **Clavier** : toutes les actions atteignables et activables au clavier ; ordre de tabulation logique ; **focus visible** (anneau ≥ 2 px, contraste ≥ 3:1) ; pas de piège de focus hors fenêtres modales.
3. **Fenêtres** : nom accessible, `aria-modal`, piège de focus, `Échap` selon politique, restauration du focus sur le déclencheur (voir [OVERLAY-WINDOW-SYSTEM.md](OVERLAY-WINDOW-SYSTEM.md)).
4. **Icônes et statuts** : bouton icône-seul = `aria-label` ; icône décorative `aria-hidden` ; statut = texte + icône, jamais la couleur seule ; messages d'erreur associés au champ (`aria-describedby`).
5. **Formulaires** : labels associés, erreurs au niveau du champ et résumé accessible, désactivation de la double soumission sans effacer la saisie.
6. **Mouvement** : `prefers-reduced-motion` respecté ; `prefers-reduced-transparency` → surfaces opaques.
7. **Redimensionnement** : zoom 200 % sans perte de contenu ni défilement horizontal de page ; reflow à 320 px.
8. **Cibles** : ≥ 24×24 px (44 px recommandé sur mobile), espacement suffisant.
9. **Langue** : `lang` correct sur `<html>`, changements de langue balisés ; libellés explicites (pas de « cliquer ici »).
10. **Textes alternatifs** : images informatives avec alternative, décoratives ignorées.

## 3. État actuel (constats)

- Briques présentes : `ASkipLink`, `aria-label` sur les boutons icône du shell, `prefers-reduced-motion` géré sur l'intro/boule, page de galerie `/dev/a11y`.
- Non vérifié : contraste réel des thèmes Graphite/Spectra (y compris verre), ordre de tabulation du shell, piège/restauration du focus des `ADrawer`/`ADialog`, formulaires métier, portails, X.
- Les gates [UI-QUALITY-GATES.md](UI-QUALITY-GATES.md) exigent désormais des preuves par lot (contraste mesuré, probe clavier, `prefers-reduced-motion`).
