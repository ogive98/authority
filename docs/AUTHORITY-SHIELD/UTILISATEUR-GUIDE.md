# SHIELD — guide utilisateur

Ce guide décrit les gestes quotidiens. Les actions marquées **admin** demandent la permission `shield.manage` (ou `shield.audit` pour la vérification) et parfois la phrase de passe du keyring.

## 1. Tableau de bord (`/shield`)

- La ligne d'en-tête indique la phase du module et l'état général : **Opérationnel** ou **Attention**.
- Six cartes de modules : Sauvegardes, Journal d'audit, Diagnostic, Intégrité forensique, Tests de récupération, État logiciel.
- La section **Alertes** liste ce qui demande une action (sauvegarde en échec, checkpoint manquant, drill périmé…). Chaque alerte ouvre l'écran concerné.
- Bouton **Lancer un scan** : programme un contrôle complet exécuté par Thunder Core. En environnement local sans workers, le scan reste `PENDING` — utilisez `/shield/health` pour un contrôle immédiat.

## 2. Protéger des documents (`/shield/vault`)

1. Choisir le **mode de protection** (aussi visible dans `/shield/settings`) :
   - **Manuel** : le chiffrement se fait à la demande depuis le coffre.
   - **Automatique** : chaque document importé est chiffré (keyring déverrouillé requis).
   - **Hybride** : seuls les documents rattachés à une cible métier (client, réclamation, commande, livraison, RH) sont chiffrés.
2. Si le keyring est verrouillé, les imports restent **en attente** : déverrouillez le keyring puis cliquez **Protéger la file d'attente**.
3. Chaque élément du coffre affiche ses empreintes SHA-256 (clair) et SHA-384 (chiffré) ainsi que sa signature Ed25519.
4. Actions par élément : **Vérifier**, **Télécharger** (déchiffré), **Exporter `.authvault`**, **Ouvrir le conteneur**.

## 3. Ouvrir un fichier `.authvault` (`/shield/open`)

- Double-clic Windows : le fichier s'ouvre dans AUTHORITY et propose de le déchiffrer après vérification de session.
- Depuis le web : glissez le fichier sur `/shield/open`. Un conteneur corrompu ou altéré renvoie une erreur 422 et rien n'est déchiffré.

## 4. Clés & sessions (`/shield/keys`) — admin

- **Initialiser le keyring** : choix d'une phrase de passe (12 caractères minimum). Elle n'est jamais stockée en clair.
- **Déverrouiller / Verrouiller** : le déverrouillage dure 15 minutes par session utilisateur.
- **Changer la phrase de passe**, **Rotation des clés** (les anciennes clés restent disponibles en lecture pour vérifier les signatures passées).
- **Création d'un code de récupération** à conserver hors ligne ; **Récupération** en cas de phrase de passe perdue.
- En cas de perte totale (phrase + code), les documents chiffrés sont définitivement illisibles : c'est le principe du coffre.

## 5. Intégrité forensique (`/shield/audit`)

- **Re-vérifier** parcourt la chaîne d'audit et liste toute anomalie (séquence manquante, lien rompu, empreinte altérée, checkpoint incohérent ou non signé).
- **Signer un checkpoint** scelle le sommet actuel de la chaîne (keyring déverrouillé requis). Objectif recommandé : au moins un checkpoint tous les 30 jours.
- Le tableau affiche les checkpoints (sommet, empreinte, signature, état) et le pied de page l'empreinte de tête.

## 6. Tests de récupération (`/shield/recovery`)

- **Lancer un drill** vérifie, sans rien restaurer, qu'une sauvegarde est réellement restaurable : présence de l'artefact, empreinte SHA-256, format, manifeste, statut, base joignable.
- Un drill **PASS** récent (moins de 90 jours) est attendu ; sinon le tableau de bord alerte.
- L'historique conserve chaque répétition ; chaque drill est inscrit au journal d'audit (`shield.recovery.drill`).

## 7. Paramètres (`/shield/settings`)

Regroupe : mode de protection et file d'attente, état du keyring, planification et rétention des sauvegardes (modifiables dans **Réglages → Préférences → Sauvegardes**), seuils de surveillance et liens vers le monitoring.

## 8. Messages d'erreur fréquents

| Message | Signification | Action |
| --- | --- | --- |
| `423` — keyring verrouillé | Aucune opération cryptographique possible | Déverrouiller dans `/shield/keys` |
| `401` — phrase de passe invalide | Phrase incorrecte | Ressaisir ; au besoin utiliser le code de récupération |
| `409` — conflit | Doublon ou chaîne d'audit vide | Vérifier l'élément existant ; chaîne vide = aucun événement chaîné |
| `422` — conteneur invalide | Fichier `.authvault` corrompu ou étranger | Ne pas utiliser le fichier ; restaurer depuis le coffre |
| `404` — aucune sauvegarde restaurable | Aucun artefact vérifié | Créer/vérifier une sauvegarde dans `/backup` |
| `403` — accès refusé | Permission manquante | Demander `shield.read` / `shield.manage` / `shield.audit` |
