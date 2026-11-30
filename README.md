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

```powershell
Copy-Item .env.example .env

docker compose up -d postgres redis minio
npm install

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

```bash
# Build Windows (arrêter les serveurs de dev avant)
npm run build:win -w apps/electron

# Conteneur de mise à jour .authupdate
npm run build:update -w apps/electron -- --notes-file <fichier> --min-version <x.y.z>
```

Les mises à jour s'importent dans **Réglages › Mises à jour** ; le format et les contrôles sont décrits dans [`docs/UPDATES.md`](docs/UPDATES.md). Les données utilisateur vivent dans `%APPDATA%\AUTHORITY` et ne sont pas remplacées par une mise à jour.

Ne jamais installer ni tester un artefact sur le poste de production : utiliser un poste séparé après sauvegarde de `%APPDATA%`.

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