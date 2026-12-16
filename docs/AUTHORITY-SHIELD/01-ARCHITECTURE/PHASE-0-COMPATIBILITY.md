# PHASE 0 — Rapport de compatibilité AUTHORITY ↔ SHIELD

**Date :** 2026-11-16  
**Périmètre :** audit réel du dépôt `authority` (aucune modification métier).  
**Méthode :** lecture du code, des manifests, du schéma Prisma et des services ; vérification runtime locale (API 3001, web 3000, conteneurs PostgreSQL/Redis/MinIO).

---

## 0. Synthèse exécutive

AUTHORITY est un monorepo NestJS 11 + Prisma 6 + PostgreSQL 16 + Next 15, packagé en Electron 28. Le backend et le front sont déjà séparés, les modules sont déclarés par manifests et activés par `mod_module_state`, les permissions sont évaluées par grants `iam_grant`, l’audit est une table append-only applicative (`aud_event`), les sauvegardes sont matures (`bck_*`, dual-control, SHA-256), et une cryptographie existe déjà mais de façon **locale et non centralisée** (AES-256-GCM pour les secrets TOTP, HMAC pour la licence, `safeStorage` Electron pour le device token).

SHIELD peut donc être ajouté comme **couche transverse** sans migration de schéma en Phase 1. Les points de friction réels sont :

1. `STATIC_MODULE_MANIFESTS` doit contenir **exactement** `KERNEL_MODULE_KEYS + BUSINESS_MODULE_KEYS` ; ajouter `shield` exige donc de modifier les deux constantes et le seed.
2. La navigation n’affiche que les modules ayant une ligne `mod_module_state = ENABLED` **et** une feature dont la permission est effectivement accordée.
3. Les permissions `shield.*` doivent être ajoutées au catalogue **et** accordées en base (le pack admin du seed ne s’applique pas rétroactivement).
4. Le stockage documentaire dépend de MinIO/S3, démarré par `docker-compose` en dev mais **non lancé par `apps/electron/src/main.js`**.
5. L’audit n’a ni chaînage cryptographique ni signature : la conformité « forensic append-only chaîné » reste à construire (Phase 5).

---

## 1. Architecture Electron réelle

Fichier central : `apps/electron/src/main.js`.

- Electron 28 (`apps/electron/package.json`), `main = src/main.js`.
- Démarrage packagé :
  - PostgreSQL **embarqué** : `initdb`, `pg_ctl`, `createdb` sous `resources/pgsql`, data dans `app.getPath('userData')/pgdata`, port 5433+ (recherche d’un port libre).
  - API Node spawnée : `resources/api/main.js` via le Node embarqué (`resources/node/node.exe`), port 3001.
  - Web Next standalone spawné : `resources/web/apps/web/server.js`, port 3000.
  - Fenêtre principale : `BrowserWindow` 1440×900, `contextIsolation: true`, `nodeIntegration: false`.
- `.env` utilisateur généré dans `userData/.env` ; génération au premier boot de `AUTHORITY_MFA_ENCRYPTION_KEY` (64 hex) et `AUTHORITY_LICENSE_DEV_SIGNING_KEY`.
- `safeStorage` (DPAPI sous Windows) chiffre le token device AUTHORITY X dans `userData/authority-x-device.bin`.
- AUTHORITY X : fenêtre auxiliaire + overlay in-app, serveur de sommation loopback `127.0.0.1:17898`.
- Portails : serveur statique loopback (3002+) ; X statique (3003+).
- Arrêt : kill des enfants API/web + `pg_ctl stop` si PostgreSQL a été démarré par le pack.

**Conséquence SHIELD :** le processus principal Electron est le seul à avoir un accès natif OS (`safeStorage`, DPAPI, association de fichiers). Les opérations crypto lourdes devront être déportées hors du thread principal (worker/child process) et le backend local reste le point d’intégration privilégié pour les documents.

---

## 2. Backend local

- NestJS 11, `apps/api/src/app.module.ts` importe ~45 modules métier.
- API REST sous `/api/v1/*` (le realm d'administration vit dans le projet séparé authority-control-center).
- Santé : `GET /health/live` (200 vérifié), `GET /health/ready` (DB + dépendances).
- Guards systématiques : `SessionGuard` → `ModuleGuard` (`@RequireModule`) → `TenancyGuard` → `PermissionGuard` (`@RequirePermission`).
- Tenancy : `companyId` résolu par header/cookie via `organization/tenancy.guard.ts` et `module-registry.service.ts:resolveCompanyId`.
- Observabilité : snapshot Thunder (`/api/v1/thunder/monitor/snapshot`) avec CPU, RAM, queues, jobs, outbox, breakers, DB, Redis, latence API.
- Redis/BullMQ présents mais désactivables (`THUNDER_WORKERS_ENABLED=false`) pour les machines à faible RAM ; Electron supprime `REDIS_URL` du `.env` packagé.

**Conséquence SHIELD :** un module `shield` NestJS peut agréger les services existants (`BackupService`, `AuditQueryService`, `RepairFacade`, monitoring) sans dupliquer les endpoints ni les guards.

---

## 3. Base de données

- PostgreSQL 16, Prisma 6 (`apps/api/prisma/schema.prisma`, ~120 modèles).
- Conventions : préfixes par domaine (`core_*`, `iam_*`, `org_*`, `doc_*`, `aud_*`, `rep_*`, `bck_*`, `print_*`, etc.), UUID, `created_at/updated_at`, soft-delete `deleted_at` fréquent.
- Modèles clés pour SHIELD :
  - `AudEvent` (`aud_event`) : journal applicatif, colonnes acteur/action/entité/before/after/IP/device/correlation/mode/date. **Pas de hash, pas de signature, pas de chaînage.**
  - `CoreFile` : objet binaire (`bucket`, `key`, `mime`, `size`, `checksum`, `virusScan`, `version`).
  - `DocDocument` : document métier (`number`, `title`, `mime`, `size`, `coreFileId`, `visibility`, `linkType/linkId`, `customerId`, soft-delete).
  - `BckBackup/BckManifest/BckJob/BckRestoreRequest/BckPolicy/BckDestination` : sauvegardes, checksum SHA-256, manifeste, dual-control, restauration logique.
  - `RepScanExecution/RepDiagnosticFinding/RepDiagnosticIncident/RepRepairExecution/RepResetExecution/RepCentralReport/RepDiagnosticOutbox`.
  - `PrintJob/PrintAgent` : impression (HTML, statut, agent, idempotency key).
- Migrations Prisma versionnées (`apps/api/prisma/migrations`), appliquées par Prisma (`migrate deploy`) au boot Electron.

**Conséquence SHIELD :** Phase 1 ne requiert **aucune migration**. Les tables `bck_*`, `aud_*`, `rep_*`, `doc_*`, `core_file` suffisent pour le dashboard. Le format `.authvault`, les clés et les checkpoints nécessiteront des tables dédiées en Phase 2+ (migration à valider).

---

## 4. Stockage documentaire

- `FileService` (`apps/api/src/platform/file.service.ts`) : upload vers MinIO/S3, clé `companies/<companyId>/<uuid>`, limite `MAX_UPLOAD_MB` (10 par défaut), URL signée TTL court.
- `MinioService` (`apps/api/src/platform/minio.service.ts`) : S3 compatible, bucket `authority`, credentials par variables d’environnement.
- `DocumentsService` : enregistre `CoreFile` + `DocDocument`, numérotation `DOC-AAAA-NNNN`, outbox + audit.
- Runtime local vérifié : conteneur `authority-minio` healthy, endpoint `9000/minio/health/live` = 200.
- **Risque :** `apps/electron/src/main.js` ne démarre pas MinIO. En pack desktop, le stockage documentaire dépend d’un service externe non embarqué (sauf MinIO installé/local). À confirmer avant Phase 2, car le coffre SHIELD doit savoir où vivent réellement les octets.

**Conséquence SHIELD :** le File Shield devra traiter le contenu **au moment de l’upload** (côté `FileService`) ou via un stockage SHIELD dédié, avec conservation de l’original et vérification post-chiffrement (exigence §4.3 du master prompt). Ne jamais casser l’accès existant aux `CoreFile`.

---

## 5. Authentification

- Mots de passe : Argon2id (`apps/api/src/identity/password.service.ts`).
- Sessions : cookie `authority_session` (realm BUSINESS), token aléatoire 32 octets, hash SHA-256 en base (`iam_session.refresh_hash`), expiration/rotation gérées par `session.service.ts`.
- Device token AUTHORITY X : Bearer `axd_…`, hash en base (`iam_device.token_hash`), secret local chiffré par `safeStorage`.
- Administration (projet séparé authority-control-center) : TOTP, chiffrement AES-256-GCM, challenge HMAC-SHA256.
- Reauth : `POST /api/v1/identity/auth/reauth` (utilisé pour les restaurations).
- Login démo : `demo@authority.local` / `DemoPass123!` via `POST /api/v1/identity/auth/login`.

**Conséquence SHIELD :** les sessions sécurisées et la révocation existent déjà ; SHIELD doit s’y brancher (pas de second système de login). Les permissions cryptographiques doivent rester distinctes des permissions métier (§8 du master prompt).

---

## 6. Rôles et permissions

- Catalogue figé : `apps/api/src/permissions/permission.constants.ts` (`PERMISSION_CATALOGUE`, `PERMISSION_KEYS`). Toute clé non cataloguée est refusée par `PermissionService.evaluate`.
- Grants : `iam_grant` (ALLOW/DENY, sujet USER ou ROLE, scoping company/site/warehouse). DENY prioritaire.
- Rôles métier fixes : `admin`, `accountant`, `operator`, `employee` (`identity/business-roles.ts` + `ROLE_PERMISSION_PACKS`).
- L’admin reçoit un pack large (backup, repair, audit inclus) — mais **aucune permission `shield.*` n’existe aujourd’hui**.
- `PermissionService.evaluateMany` et `listEffectiveAllowKeys` alimentent la navigation et les gardes.

**Conséquence SHIELD :** ajouter `shield.read/manage/audit/backup/repair/health` au catalogue, puis les accorder. Le seed ne met pas à jour les grants existants : une synchronisation idempotente des grants admin est nécessaire (décision demandée).

---

## 7. Archivage et cycle documentaire

- Documents métier : `DocDocument` relié à `CoreFile`, visibilité `INTERNAL/CUSTOMER_PORTAL`, liens typés (commande, livraison, réclamation, facture, devis, RH).
- Suppression : soft-delete (`deleted_at`), pas de purge physique dans le service.
- Événements : outbox `core_outbox` + audit `aud_event` dans la même transaction.
- Pas de coffre chiffré, pas de conteneur `.authvault`, pas de clés documentaires aujourd’hui.

**Conséquence SHIELD :** le coffre et le format `.authvault` sont entièrement nouveaux (Phase 2), mais peuvent s’appuyer sur `CoreFile`/`DocDocument` sans les modifier.

---

## 8. Impression et export

- Impression étiquettes : `PrintJob` → agent AUTHORITY X (`PrintAgent`), HTML + dimensions, idempotency key, reprint.
- Impression documents/PDF : rendu PDF côté API (`common/pdf-renderer.module.ts`), polices open-source dans `apps/api/src/print/fonts`.
- Audit des impressions : `LblPrintLog`, `PrintJob.printedAt`, outbox.
- Pas de contrôle cryptographique d’impression/export aujourd’hui.

**Conséquence SHIELD :** le Security Broker devra contrôler « ouvrir / imprimer / exporter » sans casser les modèles existants ; la journalisation d’impression existe déjà côté labels.

---

## 9. Sauvegardes existantes

- Endpoints `/api/v1/backup/*` : dashboard, création, vérification, verrou, restauration (demande → double approbation → apply logique), politique, destinations, dossiers spécifiques, rétention, jobs.
- Artefacts : `data/backups/<companyId>/…` sous `process.cwd()`, dump `pg_dump` avec fallback JSON logique « logical_company », inventaire des `CoreFile`.
- Checksums SHA-256, manifeste (`BckManifest`), `restorable` uniquement si artefact installable vérifié.
- Restauration cluster PostgreSQL bloquée explicitement ; apply logique société uniquement.
- Planification : `BackupAutoScheduler`, `BackupRetentionScheduler`, `BackupSpecificFoldersScheduler`.
- UI : `/backup` → `BackupWorkspace`.

**Conséquence SHIELD :** la fonction « Sauvegarde » de SHIELD doit **réutiliser** ces écrans/services (liens/onglets), pas les réimplémenter. La sauvegarde des clés SHIELD s’ajoutera à ce dispositif en Phase 6.

---

## 10. Audit existant

- Table `aud_event`, service `AuditService.append` (commentaire « append-only : never update or delete »), requêtes `AuditQueryService` (filtres action/entity/acteur/dates, pagination cursor), export CSV plafonné à 5000 lignes.
- Endpoints `/api/v1/audit` (lecture) et `/api/v1/audit/exports` (CSV + audit de l’export).
- UI : `/audit` complète (filtres, utilisateurs, export, pagination).
- **Absences vérifiées :** pas de hash précédent, pas de signature, pas de checkpoint, pas de vérification d’intégrité du journal. La base peut théoriquement être modifiée hors application.

**Conséquence SHIELD :** le journal SHIELD chaîné (Phase 5) peut être une nouvelle table ou une extension, mais ne doit pas casser `aud_event`. Le dashboard peut déjà compter les événements et tentatives refusées à partir d’`aud_event`.

---

## 11. Réparation et diagnostics

- `RepairFacade`, moteurs scan/réparation/reset/snapshot/vérification/récupération, exécuteurs allowlistés, catalogues de scénarios.
- Endpoints ERP `/api/v1/repair/*` (permissions `repair.read/scan/execute/reset`).
- Health checkers, findings/incidents, exécutions, rapports.
- UI : `/repair` → `RepairWorkspace`.

**Conséquence SHIELD :** la fonction « Réparation » de SHIELD pointe vers `/repair` et peut agréger `repair.health` pour la carte « santé ».

---

## 12. Monitoring et santé

- Snapshot Thunder : CPU, RAM, workers, queues, jobs, outbox, DLQ, breakers, admission, métriques Prometheus, tracing, DB, Redis, latence API, pressure, mode système.
- Composant shell `ResourceMonitor` (footer) interroge `/api/v1/thunder/monitor/snapshot` toutes les 30 s minimum.
- Santé API : `/health/live`, `/health/ready`.
- Pas de page dédiée « santé système » dans la navigation actuelle.

**Conséquence SHIELD :** un écran `/shield/health` peut réutiliser le snapshot et `/health/ready` ; la permission existante `system_monitoring.view` reste la garde.

---

## 13. Inventaire cryptographique existant

| Élément | Implémentation | Emplacement |
|---|---|---|
| Hachage mots de passe | Argon2id | `identity/password.service.ts` |
| Secret TOTP | AES-256-GCM (IV 12 octets, tag GCM) | `authority-control-center/server/src/super-admin/mfa-crypto.ts` |
| Challenge MFA | HMAC-SHA256 | `authority-control-center/server/src/super-admin/mfa-crypto.ts` |
| Licence | HMAC-SHA256 (clé dev) | `license/license-crypto.ts` |
| Checksums sauvegardes/artefacts | SHA-256 | `backup/*.ts` |
| Tokens session/device | aléatoire + SHA-256 en base | `identity/session.service.ts` |
| Secret device X local | Electron `safeStorage` (DPAPI Windows) | `electron/src/main.js` |
| Intégrité fichiers | champ `CoreFile.checksum` (non systématiquement rempli) | `platform/file.service.ts` |

**Absents :** AES-256-GCM documentaire, DEK/KEK, Argon2id pour clé utilisateur, Ed25519, TPM 2.0, DPAPI backend (hors Electron), rotation de clés, format `.authvault`, journal chaîné.

---

## 14. Contraintes du registre de modules et de la navigation

1. `ModuleCatalogService.load()` vérifie `STATIC_MODULE_MANIFESTS.length === KERNEL_MODULE_KEYS.length + BUSINESS_MODULE_KEYS.length` (`catalog/module-catalog.service.ts:assertSeededCoverage`). Ajouter `shield` impose d’ajouter la clé dans `modules.constants.ts` **et** un manifest dans `manifests/index.ts`.
2. `MeRegistryService.buildForUser` n’affiche un module que si :
   - `mod_module_state.status = ENABLED`,
   - `navigationEntries` existe,
   - la `permissionKey` de l’entrée est accordée.
3. Une nouvelle installation reçoit les états via `prisma/seed.ts`. Une installation existante n’a **pas** de ligne `shield` : elle doit être créée (insert idempotent), sans migration destructive.
4. Le rail latéral range `repair` et `settings` dans « Système » (`SYSTEM_MODULE_KEYS`, `sidebar.tsx:29`). Les autres modules vont dans le rail métier, triés par `RAIL_PRIORITY` (home=0, sales=1).
5. `PERMISSION_CATALOGUE` est figé : toute nouvelle clé doit y être ajoutée, sinon `evaluate` renvoie toujours `false`.

---

## 15. Risques de régression et parades

| Risque | Impact | Parade |
|---|---|---|
| Ajout d’un module sans `mod_module_state` | Navigation SHIELD invisible | Insert idempotent + seed pour les nouvelles bases |
| Permissions `shield.*` sans grants | Dashboard interdit à l’admin | Synchronisation idempotente des grants admin (validation requise) |
| Rebuild API non planifié | Les manifests/permissions ne sont pas pris en compte en prod 3001 | Demander accord, `npm run build` + `npm run start:prod` |
| Fichiers API en CRLF | Diff/lint massif | Ne pas reformater le legacy |
| MinIO absent du pack Electron | Uploads/lecture documentaires indisponibles hors dev | Vérifier la cible desktop avant Phase 2 ; ne pas dépendre de MinIO pour le dashboard Phase 1 |
| Audit non chaîné | Fausse impression de forensic | Documenter clairement l’état actuel ; chaînage en Phase 5 |
| `aud_event` modifiable hors app | Intégrité non garantie | Checkpoints signés + vérification en Phase 5 |
| Sauvegardes sous `process.cwd()` | Chemin variable selon dev/pack | Documenter et aligner SHIELD sur `BACKUP_LOCAL_ROOT` |
| Crypto sur thread principal Electron | Gel UI | Worker/child process, streaming par blocs |
| Permissions admin trop larges | Admin métier = super-pouvoirs crypto | Séparer `shield.*` des packs métier, principe du moindre privilège |

---

## 16. Architecture cible Phase 1 (proposition)

```
AUTHORITY WEB
  /shield                    Dashboard SHIELD (état global, 4 cartes-fonctionnalités)
  /shield/health             Santé logicielle (DB, API, disque, mémoire, services, versions)
  onglets/liens              /backup · /audit · /repair (écrans existants inchangés)

API NESTJS
  ShieldModule
    ShieldController
      GET /api/v1/shield/dashboard
      GET /api/v1/shield/health
    ShieldService (agrégateur, réutilise :)
      BackupService.dashboard(companyId)
      AuditQueryService.list(companyId, { take: 5 })
      RepairFacade.health() / dashboard(companyId)
      ThunderMonitorSnapshot (monitor-snapshot.service)
      HealthService.ready()
    Gardes : SessionGuard + ModuleGuard('shield') + TenancyGuard + PermissionGuard
    Permissions : shield.read · shield.manage · shield.audit · shield.backup · shield.repair · shield.health

REGISTRE
  BUSINESS_MODULE_KEYS += 'shield'
  shield.manifest.ts (id 'shield', nav '/shield', capabilities + permissions)
  seed : mod_module_state 'shield' ENABLED + grants admin idempotents

DOCUMENTATION
  docs/AUTHORITY-SHIELD/01-ARCHITECTURE/ (ce rapport)
  docs/AUTHORITY-SHIELD/02-CRYPTOGRAPHY/ … (phases suivantes)
```

**Contrats d’intégration Phase 1**

- `GET /api/v1/shield/dashboard` renvoie :
  - `globalStatus` (`ok|degraded|critical`),
  - `backup` (dernière sauvegarde, total, vérifiées, échecs, restaurations en attente),
  - `audit` (5 derniers événements, total 24 h, refus),
  - `repair` (findings ouverts, incidents, état),
  - `health` (DB/API/Redis/Mémoire/Disque si disponible),
  - `shield` (documents protégés = 0 tant que Phase 2, clés = non provisionnées, intégrité = à venir),
  - `sections` (disponibilité par permission pour un rendu honnête).
- Aucun endpoint existant n’est modifié.
- `/backup`, `/audit`, `/repair` restent strictement fonctionnels.

---

## 17. Vérifications effectuées

- `GET http://127.0.0.1:3001/health/live` → **200**
- `GET http://127.0.0.1:3000/login` → **200**
- Conteneurs Docker : `authority-postgres` healthy, `authority-redis` healthy, `authority-minio` healthy.
- MinIO `9000/minio/health/live` → **200**.
- Lecture vérifiée : `app.module.ts`, `schema.prisma`, `permission.constants.ts`, `business-roles.ts`, `module-catalog.service.ts`, `me-registry.service.ts`, `sidebar.tsx`, `backup.controller.ts`, `repair-erp.controller.ts`, `audit.controller.ts`, `file.service.ts`, `minio.service.ts`, `mfa-crypto.ts`, `license-crypto.ts`, `electron/src/main.js`.

---

## 18. Points de décision avant Phase 1

1. **Activation du module `shield`** : insert idempotent en base (recommandé) plutôt qu’un nouveau module sans état.
2. **Grants `shield.*`** : synchronisation idempotente des grants admin (recommandé) vs réutilisation des permissions existantes.
3. **Dashboard** : agrégation serveur `/api/v1/shield/dashboard` (recommandé) vs appels client multiples.
4. **UI Phase 1** : dashboard + `/shield/health` + liens vers `/backup`, `/audit`, `/repair` (recommandé) ; les fonctions Coffre/Clés restent explicitement « à venir » jusqu’aux phases 2+.
