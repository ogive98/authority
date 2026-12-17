# Audit ultime — édition mono-société & détachement du Control Center

Date : 2026-12-16 · Base : `main` @ `5b4200e` · Périmètre : dépôt `authority` + projet extrait `authority-control-center`

## 1. Résumé exécutif

- **Control Center détaché** : l'intégralité du realm d'administration plateforme
  (API `super-admin` + `setup`, contrôleur legacy `repair`, UI, hooks Electron,
  seed, CI, docs, Postman) a été extraite vers un projet autonome
  (`../authority-control-center/`, 109 fichiers, commit local initial `662d118`).
  Le dépôt `authority` ne contient plus aucun code, route, hook ou document
  exploitant le Control Center. Aucune table PostgreSQL n'a été détruite : les
  tables CC restent en base pour migration ultérieure.
- **Édition mono-société** : la cible fonctionnelle est une seule société
  (Fattorie Covelli). Le code multi-société historique reste structurellement
  présent (champ `companyId` partout, sélecteur de société à la connexion,
  société `OTHER` de test dans le seed). Un premier garde-fou a été ajouté au
  seed (`AUTHORITY_SEED_IDOR_COMPANY=0` pour ne pas créer `OTHER`), et le nom
  légal créé par défaut devient « Fattorie Covelli ». La simplification
  complète est planifiée en phase 2 (§7).
- **Qualité** : typecheck API + web, build API, build web, 2 960 tests unitaires
  API (209 suites), selftests web, staging Electron et `node --check` passent
  après extraction. Les serveurs de dev ont été arrêtés pendant l'opération
  (Prisma generate / build) et doivent être relancés.

## 2. Détachement du Control Center — état vérifié

### 2.1 Ce qui a quitté `authority`

| Zone | Supprimé / modifié |
|---|---|
| API | `apps/api/src/super-admin/` (37 fichiers), `apps/api/src/setup/` (7), `repair/repair.controller.ts` + DTO, `prisma/provision-super-admin.ts`, specs e2e CC (6) |
| Prisma | modèles `IamSuperAdminMembership`, `IamRecoveryCode`, `IamPasskey*`, `LicIssuedKey` et relations retirés du schéma (tables conservées en base) ; valeurs d'enum `SUPER_ADMIN` conservées (partagées) |
| API raccords | `app.module.ts`, `repair.module.ts`, `license-write-guard.interceptor.ts`, `settings.service.ts` (méthode `isSuperAdminMember`), `industry-pack.service.ts` (exception MasterData dédiée) |
| Seed | bloc de création super-admin et dépendances TOTP/password-policy retirés |
| Dépendances | `@simplewebauthn/server`, `@simplewebauthn/browser`, `otpauth` retirés ; lockfile resynchronisé (0 référence) |
| Web | `app/super-admin/`, `components/super-admin/`, `lib/super-admin-*.ts`, `app/setup/{page,client}`, en-têtes Next `/super-admin`, script selftest associé |
| Web — libellés | « Control Center » neutralisé (menu compte → « Mon compte », réglages licence, aide FR/IT, tipper GHOST, registre dev) ; `--a-brand-ink` ajouté et hex brut corrigé dans `company-brand-plate.tsx` |
| Electron | hooks `main.js` (SID propriétaire, `console.flag`, raccourci `Ctrl+Alt+Shift+C`, branche `/api/v1/setup/status`, variables `AUTHORITY_SUPER_ADMIN_*`), `owner-account.js` + test, `installer.nsh` |
| CI / docs | workflows CI & release nettoyés, `README`, `CONTRIBUTING`, `SECURITY`, `.env.example`, `start-authority.bat`, `POSTGRESQL-SETUP.md`, doc Shield, collection Postman, environnement Postman (`demoPassword` vidé, aucun secret exposé) |

### 2.2 Ce que contient le nouveau projet `authority-control-center/`

- `server/src/super-admin/` (15 contrôleurs, auth TOTP + passkeys + clés de
  secours, services, tests unitaires), `server/src/setup/`, `server/src/repair-legacy/`.
- `server/prisma/schema.cc.prisma`, `provision-super-admin.ts`, 5 migrations
  historiques CC, 6 specs e2e.
- `web/src/app/super-admin/` (21 fichiers), `web/src/app/setup/` (2),
  `web/src/components/super-admin/` (3), `web/src/lib/super-admin-*.ts` (15).
- `electron/` (`owner-account.js`, test, `installer.nsh`, extraits `main.js`).
- `README.md` (cartographie, provenance, sécurité), `docs/INTEGRATION.md`
  (topologie internet, contrat d'API machine signée côté AUTHORITY, dépendances
  à découpler, plan de bascule en 5 étapes), `.env.example`, `EXTRACTION-MANIFEST.txt`.

**État** : base de travail complète et sans perte, mais pas encore une
application démarrable (pas d'ossature NestJS/Next ni de `package.json` — c'est
documenté). Prochaine étape projet CC : initialiser l'ossature, déplacer les
tables CC vers sa base dédiée, exposer côté AUTHORITY un module de liaison
`/api/partner/v1/*` signé (ou tunnel Tailscale/VPN) — voir `docs/INTEGRATION.md`.

## 3. Audit structure & qualité — constats

### 3.1 Points forts
- Architecture NestJS modulaire claire côté API (un dossier par domaine), DTO +
  exceptions dédiées, garde-fous transverses (licence, permissions, audit chaîné).
- Couverture unitaire élevée : 209 suites / 2 960 tests API verts ; selftests web
  complets ; e2e ciblés ; build production web et API OK.
- Sécurité déjà structurée : MFA TOTP obligatoire en production, clés de secours
  à usage unique, journal d'audit chaîné, écriture licence sans destruction de
  données, secrets hors dépôt.

### 3.2 Dettes / risques identifiés (par priorité)

**P0 — à traiter avant toute diffusion**
1. Routes `/dev` (13 pages + 3 route handlers) accessibles sans garde en
   production → à verrouiller par environnement ou supprimer du build prod.
2. Workflow release : notes et version minimale codées en dur dans
   `.github/workflows/release-desktop.yml` ; aligner sur le tag/version réel.
3. Manifeste `.authupdate` non signé (documenté dans `SECURITY.md`) → signer ou
   restreindre le canal.

**P1 — fiabilité & cohérence**
4. Fuseau : ~170 usages de `toISOString().slice(0,10)` et `startOfWeekUtc`
   (analytics) vs `tunisClock` → dérive de date possible sur les agrégats et
   impressions ; centraliser sur l'horloge Tunis.
5. Mono-société : sélecteur de société encore présent dans le login et la page
   compte lorsque le compte a plusieurs sociétés ; société `OTHER` (IDOR test)
   encore dans le seed par défaut et en base → voir §7.
6. Docs vs version : guides à 1.0.7 alors que l'application est en 1.0.15 ;
   réaligner versions/écrans (captures réelles uniquement).
7. i18n : 277 chaînes IT manquantes.
8. `next.config.ts` ignore les erreurs ESLint au build → réintégrer
   progressivement en CI.

**P2 — maintenabilité**
9. Fichiers monolithes : `analytics.service.ts` (4 972 lignes), `fleet` (2 890),
   `inventory` (2 583), `help-guide-catalog` (3 362), `label-editor` (2 703) →
   découper par sous-domaine.
10. Couverture e2e nulle sur BOM, costing, quality, HACCP, traçabilité,
    étiquettes ; doc-templates non testé ; 2 selftests non branchés
    (`mock-lots`, `notifications`).
11. `main.legacy.js` résiduel dans Electron ; Dxxx (194 identifiants) sans
    dossier ADR dédié.

## 4. Contrat d'intégration internet Control Center ↔ AUTHORITY

Le Control Center hébergé pilote AUTHORITY via des appels sortants HTTPS signés
(jeton de service asymétrique ou mTLS/Tailscale). Domaines à exposer côté
AUTHORITY (module de liaison, journalisé dans l'audit chaîné) : identité &
rôles, sociétés & modules/flags/industry packs, licences & clés émises,
sauvegardes, audit/Shield, Thunder (métriques, règles, DLQ/outbox), façade
Repair. AUTHORITY ne expose plus aucune route d'administration locale.

## 5. Édition mono-société — plan

1. Fait : `AUTHORITY_SEED_IDOR_COMPANY=0` → le seed ne crée plus `OTHER` ;
   nom légal par défaut « Fattorie Covelli ».
2. Fait côté UI (`dbf1671`) : connexion directe sans étape de choix de société
   (première société ACTIVE attribuée, sinon première attribuée), société
   affichée en lecture seule sur la page compte, entrée « Changer de société »
   retirée de la palette, messages 401/403 sans référence au choix de société.
   Prêt (`8e680bd`) : endpoint gardé `POST /api/v1/organization/companies/:id/retire`
   (`settings.company.write`, désactivé sauf `AUTHORITY_ALLOW_COMPANY_RETIRE=1`,
   phrase `RETIRER` + code exact de la société, ré-auth mot de passe, refus
   société active / dernière société / toute ligne métier résiduelle listée
   par table, audit chaîné `organization.company.retire`). Tests de refus
   41/41 OK. Exécution en attente d'un « go » explicite ; les écrans
   d'administration multi-sociétés restent en place tant que `OTHER` existe en
   base.
3. Les e2e IDOR/permissions restent sur `OTHER` : les isoler dans un fixture de
   test (`NODE_ENV=test` / `AUTHORITY_SEED_IDOR_COMPANY=1`).
4. Conserver `companyId` en base (aucune migration destructive) : la
   mono-société est une contrainte produit/UI, pas une suppression de colonnes.

## 6. Vérifications exécutées le 2026-12-16

| Contrôle | Résultat |
|---|---|
| `npm run typecheck` (API + web) | OK |
| `npm run build -w apps/api` | OK (Prisma Client régénéré) |
| `npm run build -w apps/web` | OK |
| Tests unitaires API | 209 suites / 2 960 tests OK |
| Selftests web (dont design-lint) | OK |
| `node --check apps/electron/src/main.js` | OK |
| Test staging Electron | 2/2 OK |
| `tsc --noEmit` seed | OK |
| CI distante | non vérifiée (pas de `gh run watch` effectué) |

## 7. Feuille de route proposée

- **Phase 1 (faite)** : extraction CC, nettoyage authority, vérifications.
- **Phase 2** : finitions mono-société (UI/seed/DB via endpoint gardé) + fuseaux
  horaires (horloge Tunis) + verrouillage `/dev`.
- **Phase 3** : ossature du projet Control Center, migration des tables CC,
  module de liaison signé côté AUTHORITY, tests e2e des deux côtés.
- **Phase 4** : release « ultime » (notes dynamiques, `.authupdate` signé,
  docs réalignées, i18n IT complété, captures réelles).

## 8. Rappels de sécurité

- Ne jamais committer `.env`, secrets TOTP, clés MFA ou mots de passe.
- Clé de chiffrement MFA du Control Center distincte de la clé de scellement
  documentaire d'AUTHORITY.
- Clés de licence `AUTH1…` signées uniquement côté éditeur (Control Center),
  jamais embarquées dans AUTHORITY.
- Le Control Center reste invisible dans l'ERP client : aucun lien, menu,
  raccourci ou argument de lancement.

## 9. Suivi des corrections — 2026-12-17

| Constat | État | Référence |
|---|---|---|
| P0-1 Routes `/dev` sans garde en production | Corrigé (garde de production) | `f32b085` |
| P0-2 Notes et version minimale codées en dur | Corrigé : notes versionnées dans `docs/releases/<version>.md`, version minimale en entrée du workflow | `d1e42f6` |
| P0-3 Manifeste `.authupdate` non signé | Corrigé : format v2 signé Ed25519 (manifeste signé sur ses octets exacts, clé publique épinglée dans `apps/electron/src/updates-keys.json`, clé privée hors dépôt via secret GitHub `AUTHUPDATE_SIGNING_KEY` ou `--signing-key-file`), conteneurs v1/non signés/altérés refusés. Reste côté propriétaire : créer le secret GitHub et sauvegarder la clé privée hors dépôt | `cd57a1a` |
| P1-5 Mono-société : sélecteur de société dans le login et la page compte | Corrigé côté UI (`dbf1671`) : connexion directe, société en lecture seule, palette sans changement de société. Endpoint gardé de retrait de société prêt (`8e680bd`, 41 tests dont refus flag/confirmation/mot de passe/dernière société/données métier). E2e IDOR isolés dans un fixture (`7481aaf`) : le seed ne crée `OTHER` que si `AUTHORITY_SEED_IDOR_COMPANY=1`, le fixture crée et nettoie sa propre société `OTHER`. Reste : exécution du retrait de `OTHER` (sur « go » explicite, avec redémarrage API sous `AUTHORITY_ALLOW_COMPANY_RETIRE=1` et mot de passe de session) | `dbf1671`, `8e680bd`, `7481aaf` |
| P1-4 Fuseaux résiduels | Corrigé : conversions mois de l'analytique (`fromYm`/`toYm`) alignées sur l'horloge Tunis (`tunisDateIso`) ; les autres motifs sont des calculs calendaires date-only UTC sans dérive | `79178c1` |
| P1-6 Docs vs version 1.0.15 | Corrigé : `CONTRIBUTING.md` cite la dernière release 1.0.15 β (tag `v1.0.15`) | `79178c1` |
| P2-10 Modules sans tests unitaires | Corrigé : specs `quality`, `haccp`, `traceability`, `labels`, `bom`, `costing`, `doc-templates` (service) — 47 tests, Prisma mocké | `d7b1b19` |
| P2-12 Registre des identifiants `Dxxx` | Créé : `docs/architecture/REGISTRE-DECISIONS-DXXX.md` (190 identifiants, 1 420 occurrences, première référence et contexte indicatif) | ce lot |
| P1-7 277 chaînes IT manquantes | Corrigé : audit `i18n:strict` à 0 chaîne sans traduction | `16682a9` |
| P1-8 ESLint ignoré au build web | Corrigé : lint réactivé dans `next build`, constats nettoyés | `a5779c3` |
| P1-10 Deux selftests non branchés | Corrigé : `mock-lots` et `notifications` dans le selftest web | `3f0f426` |
| P2-11 `main.legacy.js` résiduel | Corrigé : fichier supprimé (aucune référence) | `d9be042` |

Vérifications du 2026-12-17 : `npm run typecheck` racine OK, `npm run lint -w web`
OK, `npm run build -w web` OK avec lint, `npm run i18n:strict` OK. Les guides FR/IT
1.0.15 présents dans `docs/guides/` portent bien la version 1.0.15 (constat P1-6
sur les guides obsolètes non reproduit). Signature `.authupdate` : `node --test
apps/electron/scripts/updates-format.test.js` 8/8 OK (signé accepté, manifeste
altéré, keyId usurpé, clé inconnue, installeur altéré, v1 non signé refusé, clé
non épinglée refusée), test de fumée module + CLI avec la clé épinglée
`c62eada522117de7` OK. Mono-société UI : selftests web 15/15 OK, `i18n:strict` à
0 chaîne manquante, vérification visuelle navigateur non effectuée. Endpoint de
retrait de société : suite API complète 213 suites / 2 996 tests OK (dont 41 sur
`src/organization`), typecheck API OK, lint des fichiers touchés OK (lint API
global en passif préexistant). Aucun test sur la CI distante à ce stade : les runs GitHub Actions échouent avant démarrage des jobs avec l'annotation de facturation (« spending limit » / paiement en échec), cause externe au code à régler côté propriétaire.

Non-régression du 2026-12-17 (soir) : suite unitaire API complète 220 suites / 3 043 tests ; 3 suites (backup, doc-seal, shield keyring) ont échoué uniquement en exécution parallèle complète (contention/timeouts) et repassent 58/58 isolément. E2e ciblés : organization + permissions 9/9, cap01 10/10. Nouveaux specs : 47/47. Typecheck API OK, lint des fichiers touchés OK. Décisions prises par délégation du propriétaire (2026-12-17, owner-delegated) : `OTHER` sorti du seed par défaut et isolé en fixture e2e ; mois analytiques sur l'horloge Tunis ; `CONTRIBUTING.md` aligné sur 1.0.15 ; registre Dxxx créé ; découpage des monolithes (P2-9) reporté (risque élevé, sans bénéfice fonctionnel immédiat).

