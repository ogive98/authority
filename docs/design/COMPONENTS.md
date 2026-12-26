# Composants et états
Réutiliser le composant existant avant d’en créer un. Tout composant gère : repos, survol, focus, actif, désactivé, chargement, erreur (si applicable).

| Composant | Règle |
|---|---|
| Bouton primaire | Fond accent, texte graphite, ombre légère, inset au clic. Un par vue |
| Secondaire / ghost / danger | Plats. Danger jamais à côté du primaire sans espace ; confirmation nommant l’objet |
| Champ | Label au-dessus, bordure `--border-strong`, inset. Erreur sous le champ avec la correction |
| Tableau | En-tête collant, texte à gauche, nombres à droite, tri visible, colonnes configurables, densité 36/44 |
| Statut | Chip plat, icône 12 px + libellé |
| Modale | Décision courte seulement. Saisie longue = page |
| Drawer | Consulter sans perdre la liste |
| Toast | Confirme avec le même verbe que le bouton. Erreur persistante |

## États d’écran obligatoires
- **Vide** : ce qui manque + bouton pour le créer.
- **Aucun résultat** : filtres actifs + « Effacer les filtres ».
- **Chargement** : squelette aux dimensions finales.
- **Erreur** : cause, correction, « Réessayer » ; la saisie est conservée.
- **Sans droit** : dire qui peut l’accorder.
- **Non enregistré** : indicateur + confirmation avant de quitter.
