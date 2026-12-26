# AUTHORITY — règles pour tout agent de code

Avant toute création ou modification d’interface, lire et appliquer :
- docs/design/CONSTITUTION.md
- design/tokens.css
- docs/design/COMPONENTS.md
- docs/design/SCREENS.md

Pour un nouveau module, remplir docs/design/MODULE.md et faire valider le plan.
Avant de livrer : `python scripts/check-design.py`.
Ne pas modifier la constitution ni les tokens sans accord explicite.

Périmètre : dépôt AUTHORITY legacy uniquement — jamais authority-pro ni le Control Center.
Décisions et arbitrages : docs/design/referentiel/UI-DECISIONS.md (UI-D-051, UI-D-052 pour la Constitution).
