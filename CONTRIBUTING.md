# Contribuer à AUTHORITY

## Branches

- `main` — code de production, soumise à la CI mais non protégée sur GitHub
- `releases` — manifestes d'archivage des versions desktop ; ne pas y développer

Les branches de travail partent de `main` et y reviennent par pull request. Il s'agit d'une convention de contribution, pas d'une protection imposée par GitHub. Lors de l'audit, l'API des rulesets a renvoyé HTTP 403 en indiquant qu'une offre Pro était requise pour ce dépôt privé ; aucune activation de protection ni aucun changement d'offre n'est annoncé ici.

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

Pour tout changement AUTHORITY X et avant une release desktop, exécuter explicitement les trois validations suivantes ; les scripts racine ne les remplacent pas :

```bash
npm run typecheck -w apps/authority-x
node --test apps/authority-x/src/engine/reliability.test.mjs
npm run build -w apps/authority-x
```

Le build sert à valider le code ; ses sorties ne doivent pas être committées.

Toute modification d'un guard partagé ou du graphe d'injection Nest doit être suivie d'un démarrage de l'API : un typecheck vert ne suffit pas.

## Règles d'implémentation

- **Secrets** : ne jamais committer `.env`, token, PAT, secret TOTP ou hash de mot de passe. Utiliser `.env.example` pour les noms de variables.
- **Base de données** : migrations expansives uniquement (`ADD COLUMN` avec valeur par défaut, pas de `DROP`). Aucune opération Prisma/SQL destructive brute.
- **Nommage des migrations** : dossier `AAAAMMJJHHMMSS_description` obligatoire. Prisma trie les dossiers lexicographiquement ; un préfixe court (`328_`) passe après toutes les migrations datées et casse les installations neuves.
- **Control Center** : projet autonome hors de ce dépôt ; aucune route, page ni mention Control Center dans l'ERP métier.
- **Workspaces** : npm 11 résout par nom de paquet ; cibler `-w apps/<dossier>`.
- **Artefacts** : ne pas committer `scratch/`, `dist/`, `.next/`, les icônes régénérées par `build:all` ni le wordmark généré ; voir `.gitignore`.
- **Poste de production** : ne jamais y installer ni tester un pack desktop.

## Pull requests

Décrire le contexte, les changements et le plan de test. La CI (`.github/workflows/ci.yml`) doit être verte sur `main`.

## Release desktop

La dernière release publiée est **1.0.15 — β (bêta)** (tag `v1.0.15`, pré-release du 2026-12-15). Ses empreintes et son inventaire font foi dans le `SHA256SUMS.txt` de la release et dans [`docs/UPDATES.md`](docs/UPDATES.md). L'historique des releases antérieures (dont 1.0.7) figure dans ce même document. Pour les releases suivantes, le workflow `.github/workflows/release-desktop.yml` exécute les étapes 1 à 3 puis publie le tag, la release et les checksums ; l'étape 4 (test sur poste séparé) reste manuelle et doit précéder toute diffusion.

1. Mettre à jour ensemble la version de `apps/electron/package.json` et l'entrée correspondante du workspace dans le `package-lock.json` racine. Vérifier leur cohérence ; ne pas modifier seulement le manifeste.
2. Exécuter les gates ci-dessus, y compris les trois validations AUTHORITY X. Le build prépare ses ressources (dépendances API stagées, PostgreSQL 16.1 vérifié par SHA-256) ; voir `apps/electron/README.md` pour le mode hors ligne.
3. Arrêter les serveurs de développement, puis construire avec `npm run build:win -w apps/electron` et produire le conteneur signé avec `npm run build:update -w apps/electron -- --signing-key-file <chemin-hors-depot>` (clé privée Ed25519 hors dépôt ; voir [`docs/UPDATES.md`](docs/UPDATES.md)).
4. Calculer les empreintes SHA-256, vérifier les artefacts et tester uniquement sur un poste séparé après sauvegarde vérifiée des données et de l'ancre de licence. Ne rien installer automatiquement ni sur le poste de production.
5. Identifier le commit source validé et le tag correspondant, documenter la version sur la branche `releases`, puis publier la release et ses artefacts validés. Un tag seul n'est ni une release publiée ni un installateur disponible.

Ne committer aucune sortie de build : les installateurs et `.authupdate` sont des assets de release, pas du code source à versionner. Le dépôt et son code privés restent privés ; la distribution d'artefacts ne change pas cette confidentialité.

Détail du format, des sauvegardes et de la distinction source/tag/release/artefacts : [docs/UPDATES.md](docs/UPDATES.md).