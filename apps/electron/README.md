# AUTHORITY Desktop — pack autonome

Le pack vise un installateur **tout-en-un**, avec services et runtimes embarqués, sans PostgreSQL ni Redis externes à préparer sur le poste cible.
Le build prépare automatiquement ses ressources depuis un clone installé avec `npm ci` : dépendances API stagées à l'exacte résolution npm et PostgreSQL portable 16.1 téléchargé depuis une URL figée dont l'empreinte SHA-256 est vérifiée. Voir « Build complet ».

Contenu attendu du pack :

| Composant | Rôle | Runtime |
|---|---|---|
| **Web App** | Interface ERP (Next.js standalone) | Node embarqué |
| **API** | Backend NestJS + Prisma | Node embarqué |
| **PostgreSQL 16** | Base de données portable (initdb local) | Binaire embarqué |
| **Portal** | Interface client (statique, servie en HTTP local) | Serveur interne |
| **Authority X** | Companion desktop (statique, HTTP local) | Serveur interne |

## Fenêtre de démarrage

Au lancement du pack, une fenêtre de chargement affiche l'avancement du démarrage des services :

1. **Base de données** — sélection d'un port libre, initdb (premier lancement), démarrage du moteur, création de la base
2. **Schéma** — `prisma migrate deploy`, puis jeu de données de référence (une seule fois)
3. **API** — démarrage du backend et attente du port 3001
4. **Application** — démarrage de Next.js et chargement de `/login`

En cas d'échec, un message d'erreur est affiché ; les journaux sont accessibles dans le menu **AUTHORITY → Ouvrir les journaux**.

## Ce que fait le premier lancement

Dans un pack préparé et validé, le démarrage :

- choisit le premier port libre à partir de `5433` (Docker ou un PostgreSQL système peuvent occuper `5432`/`5433`) ;
- initialise le cluster PostgreSQL dans `%APPDATA%\authority-desktop\pgdata` si absent ;
- crée la base `authority` et applique les migrations Prisma embarquées ;
- exécute le seed une seule fois (verrou `seeded.flag`) pour les données et comptes initiaux ; les identifiants de démonstration ne doivent pas être utilisés en production ;
- génère `AUTHORITY_MFA_ENCRYPTION_KEY` et `AUTHORITY_LICENSE_DEV_SIGNING_KEY` dans `.env`
  puis les conserve entre les lancements.

Les lancements suivants réutilisent le cluster et les données ; seule la partie
« démarrage » de l'écran de chargement s'affiche.

## Données et journaux

Le processus principal utilise `app.getPath('userData')`. Le nom applicatif contenu dans `app.asar` est `authority-desktop`, sans `productName` au niveau racine du manifeste : sous Windows, les données sont donc dans `%APPDATA%\authority-desktop`, et non dans `%APPDATA%\AUTHORITY`.

| Élément | Emplacement |
|---|---|
| Base de données | `%APPDATA%\authority-desktop\pgdata` |
| Configuration | `%APPDATA%\authority-desktop\.env` |
| Journaux | `%APPDATA%\authority-desktop\logs` |
| Marqueur de seed | `%APPDATA%\authority-desktop\seeded.flag` |
| Historique des mises à jour | `%APPDATA%\authority-desktop\updates\history.json` |
| Ancre de licence uniquement (pas la base) | `%APPDATA%\AUTHORITY` |

En cas de problème, conserver les données et consulter les journaux. Ne pas supprimer `pgdata` ni `seeded.flag` comme dépannage normal : cela détruit les données locales. Avant tout essai d'installation ou de mise à jour, effectuer une sauvegarde vérifiée des données et de l'ancre de licence, puis utiliser uniquement un poste de test séparé, jamais le poste de production. Fermer l'application avant de copier ses fichiers de données.

La configuration, les sauvegardes et les journaux peuvent contenir des informations sensibles : ne pas les committer ni les publier sans contrôle et retrait de ces informations.

## Développement

```bash
npm run dev:electron   # Electron pointe vers les serveurs de dev

# Serveurs de dev lancés séparément :
npm run dev:api        # Port 3001
npm run dev:web        # Port 3000
npm run dev:x          # Port 5173 (optionnel)
```

En mode développement, aucun PostgreSQL embarqué n'est démarré : l'API utilise le
`DATABASE_URL` du fichier `.env` de la racine du monorepo.

## Build complet

Ces commandes sont à lancer manuellement après les validations de [`CONTRIBUTING.md`](../../CONTRIBUTING.md), dont les trois contrôles AUTHORITY X. `build-all.js` prépare lui-même les dépendances API et PostgreSQL ; aucun `node_modules` pré-stagé n'est requis. Ne committer aucune sortie de build.

Prérequis PostgreSQL hors ligne (réseau restreint) : déposer l'archive `postgresql-16.1-1-windows-x64-binaries.zip` dans `apps/electron/vendor/` (dossier ignoré par Git). Le build vérifie son SHA-256 avant extraction :

```text
URL    https://get.enterprisedb.com/postgresql/postgresql-16.1-1-windows-x64-binaries.zip
SHA256 0179CC6D863139B68D1D1A69BDB58DB766B040C6B6F2976DD1C5ADF83DD0B6DE
```

```bash
npm run build:electron   # build-all.js puis electron-builder

# Par plateforme :
npm run build:win        # Windows (.exe NSIS)
npm run build:mac        # macOS (.dmg)
npm run build:linux      # Linux (.AppImage)
```

Inventaire attendu de `resources/` pour le pack ; la présence du script `scripts/build-all.js` ne garantit pas à elle seule la disponibilité de toutes les dépendances embarquées :

- `resources/node/node.exe` — runtime Node réel (obligatoire : le Node d'Electron 28
  est incompatible ABI avec `@prisma/client` et `argon2`) ;
- `resources/api/` — `dist` à plat + `node_modules` stagé à la résolution npm réelle (aucun lien workspace) + client Prisma généré + `prisma-schema/{schema.prisma,migrations,seed.js}` ;
- `resources/web/` — Next standalone avec `apps/web/server.js`, `.next/static` et `public` ;
- `resources/portal/`, `resources/x/` — builds statiques ;
- `resources/pgsql/` — PostgreSQL portable (`bin`, `lib`, `share`) avec les DLL VC++ redistribuables.

Le seed est compilé à la volée avec esbuild (`--bundle --platform=node --format=cjs --packages=external`).

## Structure

```
apps/electron/
├── src/
│   ├── main.js            # Processus principal : boot, base embarquée, serveurs statiques, fenêtre X
│   ├── preload.js         # Préchargement sécurisé (fenêtre principale)
│   └── x-preload.cjs      # Pont Authority X (window.authorityX)
├── build/
│   ├── icon.svg           # Icône source (monogramme AUTHORITY)
│   ├── icon.png/ico/icns  # Icônes plateformes
├── scripts/
│   ├── build-all.js       # Prépare resources/
│   ├── generate-icons.js  # PNG à partir du SVG
│   └── create-ico.js      # ICO Windows
├── resources/             # Généré — embarqué dans l'installateur
└── dist/                  # Installateurs (electron-builder)
```

## Raccourcis

- `Ctrl/Cmd+1` — Tableau de bord (Web)
- `Ctrl/Cmd+2` — Portal client
- `Ctrl/Cmd+3` — Authority X
- `Ctrl/Cmd+Alt+X` — Authority X (raccourci global, fonctionne même AUTHORITY réduite)
- `Ctrl/Cmd+R` / `F5` — Recharger
- `Ctrl/Cmd+Shift+I` — Outils de développement

## Authority X (fenêtre indépendante)

X n'est plus un onglet : c'est une fenêtre Electron séparée, sans cadre, toujours au
premier plan, calée en haut au centre de l'écran (largeur 448 px, rayon 14 px, surfaces
D294) — la même constitution graphique que la fenêtre de recherche d'AUTHORITY
(champ + icône accent + résultats en liste). Sa hauteur suit le contenu.

- s'ouvre même quand la fenêtre AUTHORITY est réduite ou masquée ;
- se ferme sur `Échap`, sur clic hors de la fenêtre, ou via le raccourci ;
- le shell web peut la convoquer en `POST http://127.0.0.1:17898/open`
  (`GET /health` pour vérifier que le compagnon répond) ;
- l'appairage poste (Préférences → Poste → code) reste disponible via le lien
  « Lier ce poste » ; le jeton est chiffré dans le trousseau OS (`safeStorage`) ;
- le pont de préchargement est `src/x-preload.cjs` et expose `window.authorityX`
  (`pack: true`, `resize(height)` pour ajuster la fenêtre au contenu).

Fermer la fenêtre AUTHORITY arrête le pack entier, y compris X et la base embarquée.

## Distribution

Noms d'artefacts attendus selon la plateforme construite (pas une liste de fichiers déjà publiés) :

- **Windows** : `dist/AUTHORITY-<version>-Setup.exe` (NSIS, x64, installation par utilisateur ; aucun lancement en administrateur requis par défaut)
- **macOS** : `dist/AUTHORITY-<version>.dmg`
- **Linux** : `dist/AUTHORITY-<version>.AppImage`

La release **1.0.7 est publiée** le 2026-12-04 (tag `v1.0.7` sur le commit `e47d2a6`) avec l’installateur et le conteneur `.authupdate` ; les empreintes SHA-256 font foi dans le `SHA256SUMS.txt` de la release. Le code source privé reste privé, indépendamment de la distribution des binaires. Voir [`docs/UPDATES.md`](../../docs/UPDATES.md) pour distinguer source, tag, release et artefacts, ainsi que pour le découpage historique `.partN`.

Toute installation est manuelle, uniquement sur un poste de test séparé après sauvegarde vérifiée des données et de l'ancre de licence. Ne pas installer ni tester un artefact sur le poste de production.

La taille de l'installateur dépend des ressources embarquées et doit être mesurée sur l'artefact final. Une seule instance peut tourner à la fois (verrou d'instance) ; fermer la fenêtre arrête proprement l'API, le serveur web, les serveurs statiques et le cluster PostgreSQL.
