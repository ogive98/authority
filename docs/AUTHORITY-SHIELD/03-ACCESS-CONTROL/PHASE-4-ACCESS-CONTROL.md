# PHASE 4 — Contrôle d'accès

**Statut :** livrée et testée (validation live de la rotation à faire avec la phrase admin réelle de l'utilisateur).  
**Date :** 2026-11-18

## 1. Périmètre livré

| Exigence Phase 4 | Implémentation |
| --- | --- |
| Permissions détaillées | Routes clés/sessions protégées par `shield.manage` ; statut keyring par `shield.read` ; aucune nouvelle permission à seeder (les rôles existants restent valides) |
| Gestion des rôles | Inchangée — SHIELD consomme les grants `iam_grant` existants via `PermissionsModule` |
| Gestion des sessions | `GET /keys/sessions` (une session par entreprise, TTL 15 min), verrouillage immédiat `POST /keys/lock`, expiration vérifiée à chaque opération |
| Gestion des clés | `POST /keys/rotate` : nouvelle enveloppe KEK (sel Argon2id neuf, même phrase) + nouvelle paire Ed25519, anciennes clés `RETIRED` conservées pour vérifier les conteneurs antérieurs |
| Récupération contrôlée | `POST /keys/recovery` génère un code à usage unique d'affichage (32 hex groupés, jamais stocké en clair) ; `POST /keys/recover` ré-enveloppe la clé maître avec une nouvelle phrase admin |

## 2. Modèle cryptographique

- La clé maître (32 octets) reste inchangée : rotation et récupération ne ré-enveloppent que la KEK. Les DEK fichiers (`ShdFileKey`) restent valides.
- Enveloppe KEK : phrase admin → Argon2id (salt keyring `<kdfSalt>`) → AES-256-GCM wrap de la clé maître.
- Enveloppe RECOVERY : code de récupération (128 bits aléatoires) → Argon2id (même sel keyring) → wrap de la clé maître. `algorithm = argon2id-recovery`.
- Les signatures Ed25519 des conteneurs référencent `ShdVaultItem.signatureKeyId` : les anciennes clés publiques restent en base après rotation (`status = RETIRED`, `retiredAt` renseigné).
- Le code de récupération est normalisé (majuscules, séparateurs ignorés) avant dérivation ; il est retourné une seule fois par l'API et jamais journalisé ni persisté en clair.

## 3. Journal de sécurité (audit)

Chaque opération de clé écrit un événement append-only `aud_event` (même transaction Prisma) :

| Action | Déclencheur |
| --- | --- |
| `shield.keys.bootstrap` | Initialisation du keyring |
| `shield.keys.unlock` | Déverrouillage réussi |
| `shield.keys.lock` | Verrouillage manuel |
| `shield.keys.passphrase` | Changement de phrase admin |
| `shield.keys.rotate` | Rotation KEK + SIGNING (versions consignées) |
| `shield.keys.recovery.create` | Création du code de récupération (version consignée, code jamais) |
| `shield.keys.recover` | Récupération par code (version de récupération consignée) |

## 4. Routes API

```
GET  /api/v1/shield/keys/status      shield.read
GET  /api/v1/shield/keys/sessions    shield.manage
POST /api/v1/shield/keys/bootstrap   shield.manage
POST /api/v1/shield/keys/unlock      shield.manage
POST /api/v1/shield/keys/lock        shield.manage
POST /api/v1/shield/keys/passphrase  shield.manage
POST /api/v1/shield/keys/rotate      shield.manage   { passphrase }
POST /api/v1/shield/keys/recovery    shield.manage   → { code, version, createdAt } (une seule fois)
POST /api/v1/shield/keys/recover     shield.manage   { recoveryCode, nextPassphrase }
```

Codes d'erreur : `SHIELD.KEYRING_INVALID_PASSPHRASE` (401), `SHIELD.KEYRING_INVALID_RECOVERY` (401), `SHIELD.KEYRING_RECOVERY_MISSING` (404), `SHIELD.KEYRING_LOCKED` (423).

## 5. Interface

Page `/shield/keys` (« Clés & sessions »), liée depuis `/shield` et `/shield/vault` :

- état du keyring (version, verrouillé/déverrouillé, expiration) ;
- tableau des clés (type, version, état, algorithme, dates) ;
- rotation avec confirmation par phrase admin ;
- génération du code de récupération (affiché une fois dans un encart d'avertissement) ;
- formulaire de récupération contrôlée ;
- sessions actives et verrouillage immédiat.

## 6. Tests

`keyring.service.spec.ts` (16 tests, dont 4 nouveaux) :

- rotation : versions 2 actives, anciennes clés RETIRED et clé publique conservée, DEK antérieure toujours déchiffrable, audit `shield.keys.rotate` ;
- rotation refusée avec mauvaise phrase (version inchangée) ;
- création de code + récupération : format du code, refus d'un code invalide, nouvelle phrase effective, ancienne refusée, DEK antérieure toujours lisible, audit `shield.keys.recover` ;
- sessions : liste après bootstrap, vide après verrouillage, audit `shield.keys.lock` ;
- cas existants (concurrence Prisma, changePassphrase, signature) inchangés.

Live (API redémarrée) : `GET /keys/sessions` 200 `{sessions: []}`, `POST /keys/rotate` phrase erronée 401 sans modification, `POST /keys/recovery` keyring verrouillé 423, `POST /keys/recover` sans clé de récupération 404. Page `/shield/keys` rendue (tableau KEK/SIGNING v1, formulaires, session verrouillée).

Suite complète : **190 suites / 2701 tests verts**.

## 7. Points d'attention

- La durée de déverrouillage reste **15 minutes fixes** (`KEYRING_UNLOCK_TTL_MS`) ; toute nouvelle opération chiffrée exige un keyring déverrouillé.
- Une seule session de déverrouillage existe par entreprise (la plus récente remplace la précédente) — choix assumé : la clé maître ne vit qu'en mémoire côté API.
- Valider la rotation et la récupération en live nécessite la phrase admin réelle ; les tests unitaires couvrent le comportement complet avec des phrases synthétiques.
