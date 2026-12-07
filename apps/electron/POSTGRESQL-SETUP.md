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
5. démarre l'API (`127.0.0.1:3001`) puis l'interface (`127.0.0.1:3000`) ;
6. si aucun compte propriétaire n'existe encore, ouvre l'**assistant de
   première installation** (`/setup`) : identifiant, mot de passe saisi deux
   fois, puis QR code TOTP affiché une seule fois.

La fenêtre affiche chaque étape. En cas d'échec, le message et le détail sont
écrits dans les journaux.

## Identifiants

Aucun mot de passe de démonstration n'est publié : en production, tous les
comptes de démonstration reçoivent un mot de passe aléatoire au seed.

Le compte super administrateur se crée dans l'assistant `/setup` au premier
lancement. Dès qu'un compte propriétaire existe, la page se verrouille
définitivement (réponse serveur, pas seulement l'interface).

Pour qu'il soit identique sur plusieurs installations sans passer par
l'assistant, renseignez ces variables **avant le premier lancement** :

| Variable | Rôle |
| --- | --- |
| `AUTHORITY_SUPER_ADMIN_USERNAME` | identifiant court (ex. `clientpassager`) |
| `AUTHORITY_SUPER_ADMIN_EMAIL` | e-mail du compte (défaut `superadmin@authority.local`) |
| `AUTHORITY_SUPER_ADMIN_PASSWORD` | mot de passe (politique de robustesse appliquée) |
| `AUTHORITY_SUPER_ADMIN_TOTP_SECRET` | secret MFA TOTP, réutilisé sur chaque poste |

Placez-les dans l'environnement système au moment de l'installation (elles
sont reprises une fois dans `%APPDATA%\authority-desktop\.env`), ou éditez ce
fichier .env avant le premier démarrage. Si
`AUTHORITY_SUPER_ADMIN_PASSWORD` est fourni, le seed crée le compte et
l'assistant `/setup` reste verrouillé. Sinon, l'assistant s'ouvre
automatiquement. Sur une installation déjà initialisée (ou si l'assistant est
fermé), utilisez `npm run provision:super-admin -w api` (saisie masquée) en
pointant `AUTHORITY_ENV_FILE` vers le `.env` de cette installation :

```powershell
$env:AUTHORITY_ENV_FILE="$env:APPDATA\authority-desktop\.env"
npm run provision:super-admin -w api
```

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
