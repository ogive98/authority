# Contribuer à AUTHORITY

## Branches

- `main` — code de production, protégée par la CI
- `releases` — manifestes d'archivage des versions desktop ; ne pas y développer

Les branches de travail partent de `main` et y reviennent par pull request.

## Commits

Style Conventional Commits, résumé en français :

```text
type(scope): résumé court
```

Types utilisés : `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `perf`, `ci`, `build`. Un commit = un changement cohérent ; ne pas mélanger code, documentation et artefacts.

## Gates avant commit

```bash
npm run typecheck
npm run lint
npm run test
```

Pour un changement ciblé, les vérifications directes sont acceptées :

```bash
npx tsc -p apps/api/tsconfig.json --noEmit
npx tsc -p apps/web/tsconfig.json --noEmit
```

Toute modification d'un guard partagé ou du graphe d'injection Nest doit être suivie d'un démarrage de l'API : un typecheck vert ne suffit pas.

## Règles d'implémentation

- **Secrets** : ne jamais committer `.env`, token, PAT, secret TOTP ou hash de mot de passe. Utiliser `.env.example` pour les noms de variables.
- **Base de données** : migrations expansives uniquement (`ADD COLUMN` avec valeur par défaut, pas de `DROP`). Aucune opération Prisma/SQL destructive brute.
- **Nommage des migrations** : dossier `AAAAMMJJHHMMSS_description` obligatoire. Prisma trie les dossiers lexicographiquement ; un préfixe court (`328_`) passe après toutes les migrations datées et casse les installations neuves.
- **Control Center** : invisible dans l'ERP métier, aucune mention côté client.
- **Workspaces** : npm 11 résout par nom de paquet ; cibler `-w apps/<dossier>`.
- **Artefacts** : ne pas committer `scratch/`, `dist/`, `.next/`, les icônes régénérées par `build:all` ni le wordmark généré ; voir `.gitignore`.
- **Poste de production** : ne jamais y installer ni tester un pack desktop.

## Pull requests

Décrire le contexte, les changements et le plan de test. La CI (`.github/workflows/ci.yml`) doit être verte sur `main`.

## Release desktop

1. Mettre à jour `apps/electron/package.json`
2. Arrêter les serveurs de dev, puis `npm run build:win -w apps/electron`
3. Produire le conteneur avec `npm run build:update -w apps/electron`
4. Archiver et documenter la version sur la branche `releases`, puis publier les assets de release

Détail du format et des contrôles : [docs/UPDATES.md](docs/UPDATES.md).