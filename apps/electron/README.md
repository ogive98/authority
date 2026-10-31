# AUTHORITY Desktop — pack autonome

Installateur **tout-en-un** : l'ERP complet fonctionne sans rien installer à côté.
Aucun PostgreSQL externe, aucun Redis, aucune variable d'environnement à préparer.

Contenu embarqué :

| Composant | Rôle | Runtime |
|---|---|---|
| **Web App** | Interface ERP (Next.js standalone) | Node embarqué |
| **API** | Backend NestJS + Prisma | Node embarqué |
| **PostgreSQL 16** | Base de données portable (initdb local) | Binaire embarqué |
| **Portal** | Interface client (statique, servie en HTTP local) | Serveur interne |
| **Authority X** | Companion desktop (statique, HTTP local) | Serveur interne |

## Fenêtre de démarrage

Au lancement, une fenêtre de chargement conforme à la charte AUTHORITY
(D294 : surfaces sombres `#14161a` / `#1b1e24`, accent unique `#6f93e8`, monogramme
« A », aucun dégradé ni flou) affiche la progression réelle en quatre étapes :

1. **Base de données** — sélection d'un port libre, initdb (premier lancement), démarrage du moteur, création de la base
2. **Schéma** — `prisma migrate deploy`, puis jeu de données de référence (une seule fois)
3. **API** — démarrage du backend et attente du port 3001
4. **Application** — démarrage de Next.js et chargement de `/login`

En cas d'échec, un panneau d'erreur (bordure accent danger `#e2696a`) affiche le message
et le journal complet est disponible dans le menu **AUTHORITY → Ouvrir les journaux**.

## Ce que fait le premier lancement

Tout est automatique et idempotent :

- choisit le premier port libre à partir de `5433` (Docker ou un PostgreSQL système peuvent occuper `5432`/`5433`) ;
- initialise le cluster PostgreSQL dans `%APPDATA%\authority-desktop\pgdata` si absent ;
- crée la base `authority` et applique les 132 migrations Prisma ;
- exécute le seed une seule fois (verrou `seeded.flag`) : société `DEMO`, utilisateur
  `demo@authority.local` / `DemoPass123!`, superadmin (mot de passe + secret TOTP écrits dans le journal) ;
- génère `AUTHORITY_MFA_ENCRYPTION_KEY` et `AUTHORITY_LICENSE_DEV_SIGNING_KEY` dans `.env`
  puis les conserve entre les lancements.

Les lancements suivants réutilisent le cluster et les données ; seule la partie
« démarrage » de l'écran de chargement s'affiche.

## Données et journaux

| Élément | Emplacement |
|---|---|
| Base de données | `%APPDATA%\authority-desktop\pgdata` |
| Configuration | `%APPDATA%\authority-desktop\.env` |
| Journaux | `%APPDATA%\authority-desktop\logs` |
| Marqueur de seed | `%APPDATA%\authority-desktop\seeded.flag` |

Réinitialisation complète : fermer l'application, supprimer `pgdata` **et** `seeded.flag`,
relancer. *(Destructif — toutes les données locales sont perdues.)*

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

```bash
npm run build:electron   # build-all.js puis electron-builder

# Par plateforme :
npm run build:win        # Windows (.exe NSIS)
npm run build:mac        # macOS (.dmg)
npm run build:linux      # Linux (.AppImage)
```

`scripts/build-all.js` prépare `resources/` :

- `resources/node/node.exe` — runtime Node réel (obligatoire : le Node d'Electron 28
  est incompatible ABI avec `@prisma/client` et `argon2`) ;
- `resources/api/` — `dist` à plat + `node_modules` + client Prisma généré + `prisma-schema/{schema.prisma,migrations,seed.js}` ;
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

- **Windows** : `dist/AUTHORITY-1.0.0-Setup.exe` (NSIS, x64, installation par utilisateur)
- **macOS** : `dist/AUTHORITY-1.0.0.dmg`
- **Linux** : `dist/AUTHORITY-1.0.0.AppImage`

L'installateur pèse ~1,3 Go : Web + API + PostgreSQL + runtime Node + Portal + X sont
tous inclus. Une seule instance peut tourner à la fois (verrou d'instance) ; fermer la
fenêtre arrête proprement l'API, le serveur web, les serveurs statiques et le cluster
PostgreSQL.
