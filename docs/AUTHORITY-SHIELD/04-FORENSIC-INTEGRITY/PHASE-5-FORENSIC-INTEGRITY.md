# PHASE 5 — Intégrité forensique

**Statut :** livrée et testée (API redémarrée, vérification live ci-dessous).  
**Date :** 2026-11-19

## 1. Périmètre livré

| Exigence Phase 5 | Implémentation |
| --- | --- |
| Audit append-only | Table `aud_event` déjà append-only (aucun `update`/`delete` applicatif) ; inchangé |
| Chaînage des événements | Chaque événement d'entreprise reçoit `chain_seq`, `prev_hash`, `hash` = SHA-256(prevHash \| payload canonique), calculé dans la même transaction que l'insertion, sous verrou `FOR UPDATE` de `aud_chain_head` |
| Vérification des fichiers | Le rapport d'intégrité agrège l'état du coffre chiffré (`shd_vault_item`) : nombre vérifié / en échec / dernier contrôle ; la re-vérification cryptographique reste `POST /vault/items/:id/verify` |
| Checkpoints | `POST /audit/checkpoints` scelle `(seq, hash)` du sommet et le signe Ed25519 avec la clé `SIGNING` ACTIVE du keyring (`shd_audit_checkpoint`) |
| Rapports | `GET /audit/verify` retourne un rapport complet : événements chaînés / hors chaîne, première/dernière séquence, empreinte de tête, checkpoints, fichiers, anomalies |
| Alertes | Tableau de bord : alerte « Aucun checkpoint signé », « Checkpoint de plus de 30 jours », état de la chaîne exposé dans `integrity` |

## 2. Modèle de chaînage

- `aud_chain_head(company_id, seq, hash)` : une ligne par entreprise, créée à la volée (`ON CONFLICT DO NOTHING`), verrouillée `SELECT … FOR UPDATE` pendant l'append.
- Payload canonique (clés triées récursivement) :
  `[seq, prevHash, companyId, actorUserId, action, entityType, entityId, occurredAt, beforeJson, afterJson, correlationId]`.
- `hash = SHA-256(prevHash + "|" + canonicalJson(payload))`.
- Les événements système sans `companyId` (ticks, jobs) restent non chaînés ; ils sont comptés dans `legacyEvents`.
- Les événements antérieurs à la migration n'ont pas de `chain_seq` : la chaîne démarre au premier événement post-migration, les anciens événements sont comptés séparément.

## 3. Checkpoints signés

- Payload signé : `canonicalJson(['checkpoint:v1', companyId, seq, hash])`, Ed25519 (clé `SIGNING` ACTIVE, PKCS#8 en base).
- La vérification utilise `shd_key.publicKey` de la clé référencée par `signing_key_id` ; après rotation, les checkpoints antérieurs restent vérifiables grâce aux clés `RETIRED` conservées.
- Un checkpoint exige un keyring déverrouillé : keyring verrouillé → `SHIELD.KEYRING_LOCKED` (423) ; chaîne vide → `SHIELD.AUDIT_CHAIN_EMPTY` (409).
- La création écrit un événement d'audit `shield.audit.checkpoint` (transaction unique avec l'insertion du checkpoint).

## 4. Vérification (`GET /audit/verify`)

Anomalies détectées, chacune avec sa séquence :

| Type | Signification |
| --- | --- |
| `sequence_gap` | Séquence manquante dans la chaîne |
| `link_mismatch` | `prev_hash` différent de l'empreinte de l'événement précédent |
| `hash_mismatch` | Empreinte recalculée différente (contenu altéré) |
| `checkpoint_mismatch` | Le checkpoint ne correspond plus à l'événement de sa séquence |
| `checkpoint_signature` | Signature Ed25519 invalide ou clé publique absente |

## 5. Routes API

```
GET  /api/v1/shield/audit/verify       shield.audit
GET  /api/v1/shield/audit/checkpoints  shield.audit
POST /api/v1/shield/audit/checkpoints  shield.manage  (keyring déverrouillé requis)
```

Codes d'erreur : `SHIELD.AUDIT_CHAIN_EMPTY` (409), `SHIELD.KEYRING_SIGNING_MISSING` (404), `SHIELD.KEYRING_LOCKED` (423).

## 6. Interface

Page `/shield/audit` (« Intégrité forensique »), liée depuis `/shield` (bouton), la feature « Intégrité forensique » du tableau de bord et `/audit` (« Vérifier l'intégrité ») :

- badges d'état (intègre / anomalies, chaîne active / vide) et boutons « Re-vérifier » / « Signer un checkpoint » ;
- cartes KPI (événements chaînés, plage de séquences, checkpoints signés, dernière vérification) ;
- tableau des anomalies avec séquence, type et détail ;
- tableau des checkpoints (sommet, empreinte tronquée, signature, état, date) ;
- pied de page : empreinte de tête, fichiers du coffre vérifiés, dernier checkpoint.

## 7. Tests

- `audit-chain.spec.ts` (4 tests) : canonicalisation JSON, stabilité de l'empreinte, changement de contenu → empreinte différente, payload de checkpoint.
- `audit.service.spec.ts` (3 tests de chaînage) : `chain_seq = 5n`, `prev_hash` repris, empreinte SHA-256 hex 64, deux `$executeRaw` + un `$queryRaw` sous verrou ; événement système non chaîné.
- `audit-integrity.service.spec.ts` (4 tests) : chaîne intègre, détection `hash_mismatch` + `link_mismatch`, checkpoint Ed25519 signé puis vérifié, refus sans chaîne / keyring verrouillé.
- Suites audit : **15 tests verts**. Suite complète exécutée avant commit.

Live après redémarrage : voir section « Validation live » du rapport de session (routes `audit/verify`, `audit/checkpoints`, dashboard avec `integrity.headSeq`).

## 8. Risques et rollback

- **Risque** : le verrou par entreprise (`aud_chain_head`) sérialise les écritures d'audit d'une même entreprise — acceptable au volume actuel ; le verrou est tenu le temps de la transaction appelante.
- **Risque** : un contenu `beforeJson`/`afterJson` non canonisable (types Prisma exotiques) ferait échouer l'append ; les types utilisés (`Prisma.InputJsonValue`) sont convertibles par `JSON.stringify`.
- **Rollback** : migration purement additive ; revenir en arrière = redéployer le code précédent (les colonnes et tables restent, inertes).
