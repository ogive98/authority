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
