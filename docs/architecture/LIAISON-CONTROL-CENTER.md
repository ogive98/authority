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
- **Hors périmètre** : stockage OS/TPM de la clé privée, écran d'enrôlement et
  raccordement à la politique d'échec fermé de l'application restent sous la
  responsabilité de l'édition ; la libération des clés et le renouvellement de
  licence/entitlement restent pilotés par les opérateurs Control Center.
