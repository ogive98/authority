# AUTHORITY ERP

Monorepo de la plateforme AUTHORITY : API métier NestJS + Prisma/PostgreSQL, application web Next.js, portail client PWA, companion desktop « AUTHORITY X » et pack desktop Electron.

## Applications

| Dossier | Rôle | Stack | Développement |
|---|---|---|---|
| `apps/api` | API métier, moteurs plateforme et Control Center super-admin | NestJS, Prisma, PostgreSQL, Redis, MinIO | `npm run dev:api` — port 3001 |
| `apps/web` | Application ERP et console super-admin | Next.js (App Router, Turbopack) | `npm run dev:web` — port 3000 |
| `apps/portal-pwa` | Portail client (PWA) | Next.js | `npm run dev -w portal-pwa` — port 3100 |
| `apps/authority-x` | Companion desktop / command interface (shell phase 2) | Vite, React, Electron | `npm run dev:x` — Vite 5173 |
| `apps/electron` | Pack desktop (Web + API + Portal + X) | Electron, electron-builder, NSIS | `npm run dev:electron` |

npm 11 résout les workspaces par nom de paquet : cibler un workspace avec `-w apps/<dossier>` (le paquet Electron s'appelle `authority-desktop`).

## Prérequis

- Node.js 22 (`.nvmrc`), minimum supporté 20
- npm 11
- PostgreSQL 16+ et Redis 7 (Docker ou installation locale), MinIO pour les fichiers
- Windows pour produire le pack desktop NSIS

## Démarrage rapide

Ces commandes sont à exécuter manuellement sur un environnement de développement uniquement. Après la copie de `.env.example`, vérifier que `DATABASE_URL` cible bien la base de développement avant les migrations et le seed ; ne jamais utiliser une base de production.

```powershell
Copy-Item .env.example .env
# Adapter .env à la base de développement avant de poursuivre.

docker compose up -d postgres redis minio
npm ci
npx prisma generate --schema apps/api/prisma/schema.prisma
npm run db:deploy
npm run db:seed

npm run dev:api   # terminal 1
npm run dev:web   # terminal 2
```

Sous Windows, `start-authority.bat` enchaîne l'arrêt des serveurs, l'infra Docker, `prisma migrate deploy` et le lancement de l'API et du web.

## Configuration

Toutes les variables passent par `.env`, créé depuis [`.env.example`](.env.example). Les fichiers d'environnement réels ne sont jamais commités.

Principaux groupes : connexion PostgreSQL/Redis/MinIO, clé MFA, clé de signature de licence de développement, compte super-admin initial. Les valeurs de production sont fournies hors dépôt.

## Scripts racine

| Script | Effet |
|---|---|
| `npm run build` | Build API + web |
| `npm run typecheck` | Typecheck API + web |
| `npm run lint` | Lint API + web |
| `npm run test` | Tests unitaires API |
| `npm run test:e2e` | Tests e2e API |
| `npm run test:all` | Chaîne complète de validation |
| `npm run db:migrate` / `db:deploy` / `db:seed` | Prisma migrate dev / deploy / seed |
| `npm run verify:soc08` / `soc10` / `soc11` | Vérifications PowerShell des lots SOC |
| `npm run i18n:audit` / `i18n:strict` | Audit des catalogues i18n |

## Qualité et CI

Le workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) s'exécute sur `main` (push et pull request) avec PostgreSQL et Redis éphémères : installation, génération Prisma, migrations, seed, typecheck, lint, tests unitaires, build et e2e.

Avant tout commit :

```bash
npm run typecheck
npm run lint
npm run test
```

Pour AUTHORITY X, exécuter aussi les validations dédiées décrites dans [`CONTRIBUTING.md`](CONTRIBUTING.md) ; les commandes racine ci-dessus ne les remplacent pas.

## Health et endpoints de contrôle

- `GET http://localhost:3001/health/live`
- `GET http://localhost:3001/health/ready`
- `GET http://localhost:3001/api/v1/modules`
- `GET http://localhost:3001/api/super-admin/v1/health` (realm super-admin distinct)

Les comptes de démonstration sont créés par le seed de développement ([`apps/api/prisma/seed.ts`](apps/api/prisma/seed.ts)). Le super-admin est provisionné hors application via les variables `AUTHORITY_SUPER_ADMIN_*`.

## Postman

1. Importer `postman/AUTHORITY.api.postman_collection.json`
2. Importer `postman/AUTHORITY.local.postman_environment.json`
3. Sélectionner l'environnement **AUTHORITY — Local**
4. Lancer la collection **AUTHORITY API** (Login avant Me)

Les cookies métier sont gérés après **Identity → Login**. Le realm Super Admin utilise le cookie `authority_super_admin_session` : lancer **Super Admin → Login** avant **Super Admin → Health**.

## Desktop et licences

Le pack desktop s'appuie sur Electron et NSIS. Au premier lancement, l'écran `/setup/license` propose une démonstration de 30 jours ou l'activation d'une clé `AUTH1`. En build packagé, l'enforcement est actif (`AUTHORITY_LICENSE_ENFORCE=1`) ; les lectures, l'authentification, les exports et l'activation restent autorisés.

Les commandes suivantes préparent automatiquement leurs ressources depuis un clone installé avec `npm ci` : dépendances API stagées à l'exacte résolution npm et PostgreSQL portable 16.1 à empreinte vérifiée. Détails et mode hors ligne : [`apps/electron/README.md`](apps/electron/README.md).

```bash
# Build Windows (après validations, arrêter les serveurs de dev avant)
npm run build:win -w apps/electron

# Conteneur de mise à jour .authupdate
npm run build:update -w apps/electron -- --notes-file <fichier> --min-version <x.y.z>
```

Les mises à jour s'importent manuellement dans **Réglages › Mises à jour** ; le format et les contrôles sont décrits dans [`docs/UPDATES.md`](docs/UPDATES.md). Les données utilisateur sont stockées via `app.getPath('userData')` dans `%APPDATA%\authority-desktop` (dont `pgdata`, `.env`, journaux et historique des mises à jour). `%APPDATA%\AUTHORITY` ne contient que l'ancre de licence, pas la base. Une mise à jour conserve les données, mais peut appliquer des migrations : elle ne dispense jamais d'une sauvegarde.

Ne jamais installer ni tester un artefact sur le poste de production : utiliser un poste de test séparé après sauvegarde vérifiée des données et de l'ancre de licence. Fermer l'application avant toute copie de ses fichiers de données ; ne pas supprimer `pgdata` ni `seeded.flag` pour dépanner.

La release **1.0.7 est publiée** le 2026-12-04 (tag `v1.0.7` sur le commit `e47d2a6`) avec l’installateur et le conteneur `.authupdate` ; les empreintes SHA-256 font foi dans le `SHA256SUMS.txt` de la release et sont reprises dans [`docs/UPDATES.md`](docs/UPDATES.md). Le code source du dépôt privé reste privé ; distribuer un artefact n'autorise pas à rendre le dépôt public.

## Documentation

L'index complet est dans [`docs/README.md`](docs/README.md) :

- [`docs/LOCAL_SETUP.md`](docs/LOCAL_SETUP.md) — installation locale
- [`docs/PACK_ABSORPTION.md`](docs/PACK_ABSORPTION.md) — règles issues des packs absorbés
- [`docs/UI-BRAND-MOTION.md`](docs/UI-BRAND-MOTION.md) — identité visuelle et animations
- [`docs/UPDATES.md`](docs/UPDATES.md) — format `.authupdate`
- [`docs/AUTHORITY-SHIELD/`](docs/AUTHORITY-SHIELD/README.md) — lot Shield (architecture, exploitation, guide utilisateur)

## Contribution et sécurité

- Conventions de branches, commits et gates : [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Signalement de vulnérabilités et règles de secrets : [`SECURITY.md`](SECURITY.md)