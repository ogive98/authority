# AUTHORITY ERP — Base de données & premier démarrage

## Aucune installation externe

Le pack desktop **AUTHORITY** est autonome :

- PostgreSQL 16 portable est embarqué (`resources/pgsql`).
- Un runtime Node.js est embarqué (`resources/node`).
- L'API, l'interface web, le Portal client et Authority X sont inclus.

Aucun PostgreSQL, Node.js ou Redis n'est requis sur le poste.

## Premier démarrage

Au lancement, l'application :

1. initialise un cluster PostgreSQL local dans
   `%APPDATA%\authority-desktop\pgdata` ;
2. démarre le moteur sur un port libre à partir de `5433` (bascule automatique
   si Docker ou un autre service occupe le port) ;
3. applique les migrations Prisma ;
4. charge les données de référence (`seed`) une seule fois ;
5. démarre l'API (`127.0.0.1:3001`) puis l'interface (`127.0.0.1:3000`).

La fenêtre affiche chaque étape. En cas d'échec, le message et le détail sont
écrits dans les journaux.

## Identifiants

- Démonstration : `demo@authority.local` / `DemoPass123!`
- Super administrateur : `superadmin@authority.local` — mot de passe généré au
  premier démarrage et affiché **une seule fois** dans
  `%APPDATA%\authority-desktop\logs\authority.log`.

Pour fixer les identifiants avant le premier lancement, renseignez
`AUTHORITY_SUPER_ADMIN_PASSWORD` dans
`%APPDATA%\authority-desktop\.env`.

## Fichiers utiles

| Élément | Emplacement |
| --- | --- |
| Données PostgreSQL | `%APPDATA%\authority-desktop\pgdata` |
| Configuration | `%APPDATA%\authority-desktop\.env` |
| Journaux | `%APPDATA%\authority-desktop\logs` |

Le menu **AUTHORITY → Ouvrir les journaux** ouvre ce dossier.

## Remise à zéro

Fermez l'application, puis supprimez `pgdata` et `seeded.flag` dans
`%APPDATA%\authority-desktop`. Au prochain lancement, une base neuve est créée
et les migrations sont rejouées. **Cette opération efface toutes les données.**

## Dépannage

- **« Base de données locale inaccessible »** : vérifiez `logs\postgres.log`.
- **Port occupé** : l'application choisit automatiquement le port suivant ; voir
  la ligne `port local retenu` dans `logs\authority.log`.
- **Antivirus** : autorisez `postgres.exe` et `node.exe` du dossier
  d'installation.
