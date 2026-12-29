# Liaison signée Control Center — `/api/partner/v1/*`

Contrat machine-à-machine entre le Control Center hébergé et AUTHORITY.
Implémentation : `apps/api/src/partner/`. Toute lecture délègue aux services
métier existants et appende un événement d'audit chaîné (`mode = PARTNER`,
`entityType = partner_call`, `companyId` de la société concernée).

## Authentification (Ed25519, clé publique seule côté AUTHORITY)

En-têtes obligatoires :

- `X-Authority-Key-Id` : identifiant de clé configuré côté AUTHORITY ;
- `X-Authority-Timestamp` : UNIX secondes (10 chiffres) ou millisecondes (13 chiffres) ;
- `X-Authority-Nonce` : `[A-Za-z0-9_-]{16,128}`, unique par clé ;
- `X-Authority-Signature` : signature Ed25519 base64url (64 octets).

Chaîne signée (UTF-8, `\n` comme séparateur) :

```
METHODE\nchemin?requete\ntimestamp\nnonce\nsha256_hex(corps_brut)
```

- `chemin?requete` = URL exacte reçue (`req.originalUrl`), query incluse ;
- corps vide → SHA-256 de la chaîne vide ;
- horodatage accepté dans une fenêtre de ± 5 min ;
- nonce conservé 10 min en mémoire (rejeu refusé) ;
- aucune clé configurée → tous les appels sont refusés (401 `PARTNER.UNAUTHENTICATED`).

## Configuration AUTHORITY

- `AUTHORITY_PARTNER_KEY_ID` (défaut `default`) + `AUTHORITY_PARTNER_PUBLIC_KEY`
  (PEM SPKI Ed25519, `\n` échappés acceptés) ou `AUTHORITY_PARTNER_PUBLIC_KEY_FILE` ;
- ou `AUTHORITY_PARTNER_PUBLIC_KEYS` : JSON `{ "<keyId>": "<PEM>", ... }`.

## Routes (lecture seule)

| Méthode | Route | Délégation |
|---|---|---|
| GET | `/api/partner/v1/health` | sonde sans base |
| GET | `/api/partner/v1/companies` | sociétés actives (`org_company`) |
| GET | `/api/partner/v1/modules?companyId=` | `ModuleActivationService.listForCompany` + `FeatureFlagService.listFlags` |
| GET | `/api/partner/v1/license?companyId=` | `LicenseService.getStatus/getAdminOverview/listHistory` |
| GET | `/api/partner/v1/audit?companyId=&action=&entityType=&entityId=&actorUserId=&from=&to=&take=&cursor=` | `AuditQueryService.list` |
| GET | `/api/partner/v1/backups?companyId=` | `BackupService.dashboard/listBackups/listJobs/listRestoreRequests` |

`companyId` est un UUID ; une société inconnue renvoie 404 `PARTNER.COMPANY_NOT_FOUND`.

## Exemple Node (signature)

```ts
const body = Buffer.alloc(0);
const timestamp = String(Math.floor(Date.now() / 1000));
const nonce = randomBytes(16).toString('hex');
const hash = createHash('sha256').update(body).digest('hex');
const canonical = ['GET', pathWithQuery, timestamp, nonce, hash].join('\n');
const signature = sign(null, Buffer.from(canonical), privateKey).toString('base64url');
```

## Démarrage runtime piloté par Control Center (L17)

Implémentation : `apps/api/src/control-center/`. Module NestJS `ControlCenterModule`
indépendant de la licence locale AUTH1 existante (`apps/api/src/license/`).

- **Configuration** : `AUTHORITY_CONTROL_CENTER_URL` (HTTPS, ou HTTP limité à
  localhost/127.0.0.1/::1), `AUTHORITY_CC_INSTALLATION_ID`, clé privée Ed25519
  (`AUTHORITY_CC_PRIVATE_KEY` ou `AUTHORITY_CC_PRIVATE_KEY_FILE`), liaison
  `AUTHORITY_CC_INSTANCE_ID`, `AUTHORITY_CC_CUSTOMER_ID`, `AUTHORITY_CC_EDITION`,
  `AUTHORITY_CC_ENVIRONMENT`. Aucune variable → `NOT_CONFIGURED` ; configuration
  partielle ou invalide → `CONFIG_INVALID` sans exposer la clé.
- **Requête signée** : `GET /control/v1/installations/current/bootstrap` avec
  `X-Installation-Id`, `X-Request-Timestamp`, `X-Request-Signature` (Ed25519 base64
  sur `GET\nchemin\nhorodatage_ms\nsha256_hex(corps)`).
- **Vérification** : clés publiques lues via `/control/v1/keys/history`, bundle
  `v=1` signé Ed25519 sur JSON canonique, liaison installation/instance/client/
  édition/environnement, hashs canoniques des documents licence et entitlement,
  `issuedAt` strictement croissant (anti-rejeu), fenêtres `refreshAfter` et
  `offlineCacheUntil`.
- **Cache** : JSON atomique (`écriture temporaire` puis renommage), sans clé privée.
  Purge uniquement sur `403` `CC.INSTALLATION_REVOKED`, `CC.INSTALLATION_UNKNOWN`,
  `CC.INSTANCE_INACTIVE`, `CC.CUSTOMER_INACTIVE`.
- **Hors ligne** : échec fermé (`CACHE_EXPIRED`, `LICENSE_EXPIRED`,
  `LICENSE_REVOKED`, `LICENSE_REQUIRED`, `ENTITLEMENT_INACTIVE`,
  `ENTITLEMENT_EXPIRED`, `ENTITLEMENT_NOT_EFFECTIVE`) ; états licence `ACTIVE`
  et `GRACE`, entitlement `ACTIVE` avec `modules` et `limits`.
- **API** : `GET /api/v1/control-center/status` (session) expose l'état vérifié et
  l'empreinte SPKI de l'installation ; `POST /api/v1/control-center/refresh`
  (session + permission `license.manage`) force un rafraîchissement. Le
  rafraîchissement automatique démarre avec l'application, déduplique les appels
  concurrents et respecte `refreshAfter`.
- **Ancres de confiance (CC-ADR-038 §8)** : seules les clés de statut `ACTIVE`
  ou `RETIRED` sont acceptées ; un statut `REVOKED` ou absent dans l'historique
  donne `KEY_HISTORY_INVALID` sans purger le cache, une ancre de bundle non
  admise donne `BUNDLE_KEY_UNKNOWN`.

## Client runtime embarqué (L28, CC-ADR-038)

Contrat de référence : `docs/adr/CC-ADR-038-commandes-telemetrie-client-runtime.md`
et `docs/runbooks/RUNTIME-CLIENT.md` (dépôt Control Center). Implémentation :
`apps/api/src/control-center/` (`control-center-key-store.ts`,
`control-center-state.ts`, `control-center-commands.ts`, `control-center-store.ts`).

- **Mode état chiffré** : `AUTHORITY_CC_STATE_DIR` active le mode embarqué.
  L'état vit dans `client-state.json` (répertoire `0700`, fichiers `0600`,
  écriture atomique) et ne contient ni jeton ni clé privée. Le cache et le
  registre de commandes sont écrits dans le même répertoire
  (`runtime-cache.json`, `commands-ledger.json`) sauf
  `AUTHORITY_CC_CACHE_FILE`.
- **Enrôlement** (`enrollInstallation`) : `POST /control/v1/installations/enroll`
  avec jeton à usage unique (`options.token`, `options.tokenFile` ou
  `AUTHORITY_CC_ENROLLMENT_TOKEN`), `machineFingerprint`, clé publique SPKI
  Ed25519 seule, `appVersion`, `platform`, `hostname`. Refus explicites :
  `TOKEN_MISSING`, `TOKEN_UNREADABLE`, `STATE_EXISTS`, `URL_INVALID`,
  `KEY_PROTECTION_UNAVAILABLE`, `ENROLLMENT_REJECTED`, `PRIVATE_KEY_LEAK`,
  `POLICY_INVALID`, `KEY_PROTECTION_NOT_ACCEPTED`, `NETWORK_ERROR` ; nettoyage
  du matériel protégé en cas d'échec.
- **Coffre OS/TPM** : Windows DPAPI (`CurrentUser`, blob
  `installation-key-<uuid>.dpapi`), Linux Secret Service (`secret-tool`), refus
  explicite sans repli clair sur macOS (`KEYCHAIN_NATIVE_ADAPTER_REQUIRED`) et
  TPM2 (`TPM_ADAPTER_REQUIRED`). Descripteur invalide → `KEY_DESCRIPTOR_INVALID`,
  blob absent → `KEY_BLOB_MISSING`, restitution invalide →
  `KEY_UNPROTECT_FAILED`.
- **Commandes** : requête signée
  `GET /control/v1/installations/current/commands`, vérification Ed25519 et
  liaison `commandId`/`agentId`/`targetInstanceId`/`commandType`/`schemaVersion`/
  `idempotencyKey`/`expiresAt` (`COMMAND_FORMAT_INVALID`, `COMMAND_KEY_UNKNOWN`,
  `COMMAND_SIGNATURE_INVALID`, `COMMAND_BINDING_MISMATCH`,
  `COMMAND_UNKNOWN_TYPE`, `COMMAND_EXPIRED`). Types autorisés : `HEALTH_CHECK`,
  `SYNC_NOW` (`scope` `ALL`|`LICENSE`|`ENTITLEMENTS`), `COLLECT_TELEMETRY`.
  Résultat envoyé par `POST .../commands/{commandId}/result` (`200 {replayed}`
  ou `409 CC.COMMAND_EXPIRED`/`CC.CONFLICT`) et consigné dans le registre
  (`PENDING`, `REPORTED`, `REPLAYED`, `CC.COMMAND_EXPIRED`, `CC.CONFLICT`,
  `RESULT_REJECTED`, `RESULT_NOT_REPORTED`) avec déduplication
  `COMMAND_ALREADY_REPORTED`/`COMMAND_IDEMPOTENCY_MISMATCH`. Un `403` sur les
  codes de révocation purge le cache, comme pour le bootstrap.
- **Télémétrie** : `POST /control/v1/installations/telemetry` signée, charge
  fermée `{appVersion, health (OK|DEGRADED), collectedAt, components, metrics}`
  sans identifiants client/installation ni secret.
- **Cadence et API** : en mode état chiffré, le service démarre les boucles
  commandes (`AUTHORITY_CC_COMMANDS_INTERVAL_MS`, défaut 60000) et télémétrie
  (`AUTHORITY_CC_TELEMETRY_INTERVAL_MS`, défaut 300000) ; les endpoints
  `POST /api/v1/control-center/commands` et `POST /api/v1/control-center/telemetry`
  sont protégés par session + permission `license.manage`, et `GET status`
  expose `lastCommands` et `lastTelemetry`. Le mode historique par variables
  d'environnement (`AUTHORITY_CC_PRIVATE_KEY*`) reste pris en charge pour les
  installations existantes et le développement.
- **Hors périmètre** : écran d'enrôlement, raccordement de l'application à la
  politique d'échec fermé et adaptateurs natifs macOS/TPM2 restent sous la
  responsabilité de l'édition ; la libération des clés et le renouvellement de
  licence/entitlement restent pilotés par les opérateurs Control Center.
