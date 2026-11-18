# PHASE 3 — Intégration Windows

**Statut :** livrée et testée (build packagé à valider avec l'utilisateur).  
**Date :** 2026-11-18

## 1. Périmètre livré

| Exigence Phase 3 | Implémentation |
| --- | --- |
| Association des fichiers | `apps/electron/package.json` → `fileAssociations` : extension `.authvault`, nom « AUTHORITY Vault », rôle Viewer, icône `build/icon.ico` |
| Ouverture par double-clic | `main.js` : `isVaultFileArg`, `vaultArgFrom`, `pendingVaultPath`, seconde instance (`second-instance`), `open-file` (macOS), chargement direct de `/shield/open?authvault=<chemin>` |
| Gestion des erreurs | `ShieldOpenPanel` : 423 keyring verrouillé, 422 conteneur invalide, 404 conteneur inconnu, 403 permission ; erreurs API `SHIELD.VAULT_*` mappées en HTTP dans `shield-errors.ts` |
| Intégration Windows | IPC `shield:read-vault` (refus de tout fichier non-`.authvault`), `shield:open-temp`, `shield:print-temp`, `shield:save-temp` ; feuilles via `shell.openPath` |
| Fichiers temporaires | Préfixe `authority-shield-`, TTL 10 min (`VAULT_TEMP_TTL_MS`), `wipeVaultTempFiles()` à l'arrêt et écrasement mémoire du buffer après écriture |
| Compatibilité impression | Impression via le lecteur Windows par défaut sur la copie temporaire, avec effacement programmé |

## 2. Routes API

- `GET /api/v1/shield/vault/items/:id/container` → conteneur `.authvault` brut (audit `shield.vault.export`).
  - `Content-Type: application/vnd.authority.authvault`
  - `Content-Disposition: attachment; filename="shield-<itemId>.authvault"`
  - `X-Authority-Shield: authvault-v1`
- `POST /api/v1/shield/vault/containers/open` (multipart `file`, 200 Mo max) → vérifie en-tête, SHA-384, signature Ed25519, déchiffre avec le keyring déverrouillé, audit `shield.vault.open`.
  - Erreurs conteneur → HTTP 422 : `SHIELD.VAULT_TRUNCATED`, `MAGIC_INVALID`, `VERSION_UNSUPPORTED`, `HEADER_INVALID`, `TAG_INVALID`.
  - Keyring verrouillé → 423 `SHIELD.KEYRING_LOCKED` ; autre entreprise → 404 `SHIELD.VAULT_NOT_FOUND`.

## 3. Fichiers créés / modifiés

- API : `apps/api/src/shield/vault/vault.service.ts` (`exportContainer`, `openContainer`), `shield.controller.ts`, `core/shield-errors.ts`, `core/attempt.ts` (+ spec), `vault/vault.service.spec.ts`.
- Web : `src/lib/shield-api.ts` (`openShieldVaultContainer`, `exportShieldVaultContainer`), `components/shield/shield-open-panel.tsx`, `app/(shell)/shield/open/page.tsx`, bouton `.authvault` dans `shield-vault-panel.tsx`, lien dans `shield-overview.tsx`.
- Electron : `src/main.js`, `src/preload.js`, `package.json`.

## 4. Robustesse de l'agrégation SHIELD

Le tableau de bord `/shield` et `/shield/health` consomment `MonitorSnapshotService` (Redis/DB). Un Redis qui pend bloquait la requête HTTP (500 constaté en local). `attempt(promise, timeoutMs)` borne désormais le snapshot moniteur à **4 s** ; en cas de dépassement le rapport agrégé bascule en « attention » au lieu de 500.

En local (Docker Desktop), `localhost` résout en `::1` et provoquait des échecs sur Postgres/MinIO/Redis. Le lanceur local `%TEMP%\start-authority-api.cmd` remplace `localhost` par `127.0.0.1` dans `DATABASE_URL`, `REDIS_URL` et `MINIO_ENDPOINT` (sans modification du `.env`).

## 5. Tests

- `attempt.spec.ts` : succès, erreur, promesse qui ne se résout jamais, annulation du minuteur.
- `vault.service.spec.ts` : export audité, ouverture externe + nom de fichier `.pdf`, rejet d'un fichier non conteneur, refus d'un conteneur d'une autre entreprise.
- Live : export 200 (856 octets, `AUTHVLT1`), en-têtes corrects ; conteneur invalide 422 ; keyring verrouillé 423 ; pages `/shield/open` et `/shield/keys` rendues.
- Suite complète : 190 suites / 2701 tests verts.

## 6. Reste à faire

1. Build packagé Electron (`npm run build:win`) pour valider l'enregistrement de l'association dans le programme d'installation NSIS — opération lourde, à lancer avec accord de l'utilisateur.
2. Test manuel double-clic sur un `.authvault` réél depuis l'application installée.
