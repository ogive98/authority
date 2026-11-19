# PHASE 6 — Reprise après sinistre

**Statut :** livrée et testée (API redémarrée, vérification live ci-dessous).  
**Date :** 2026-11-19

## 1. Périmètre livré

| Exigence Phase 6 | Implémentation |
| --- | --- |
| Tests de récupération | `POST /recovery/drills` rejoue les contrôles de restauration sur une sauvegarde vérifiée, sans jamais restaurer : présence de l'artefact, empreinte SHA-256, format, manifeste, caractère restaurable, atteignabilité base |
| Seuils | Un drill est « périmé » au-delà de 90 jours sans succès ; le tableau de bord alerte si aucun drill (info), si le dernier a échoué (warning) ou s'il est périmé (warning) |
| Historique | `shd_recovery_drill` conserve chaque répétition (statut, contrôles, durée, sauvegarde ciblée) ; `GET /recovery/drills` retourne les 20 derniers + un résumé |
| Traçabilité | Chaque drill écrit un événement d'audit chaîné `shield.recovery.drill` dans la même transaction que l'insertion |
| Intégration | Bloc `recovery` du dashboard, vérification `shield.recovery` dans `/health`, carte feature dédiée, page `/shield/recovery` |

## 2. Modèle de répétition

Le drill est **non destructif** : il ne touche jamais la base de production ni les fichiers — il lit l'artefact et compare.

| Contrôle (`id`) | Règle | Statut en échec |
| --- | --- | --- |
| `artifact_present` | Le fichier `data/backups/<artifactPath>` est lisible | `fail` |
| `checksum` | SHA-256 des octets = `checksumSha256` de la sauvegarde | `fail` (sauté si artefact absent) |
| `format` | `dryValidateInstallableArtifact` reconnaît `PGDMP` ou `authority.logical_dump.v1` | `fail` (sauté si absents) |
| `manifest` | `schemaVersion` + `applicationVersion` présents | `warn` (jamais bloquant) |
| `restorable` | `restorable = true` et statut `VERIFIED`/`LOCKED` | `fail` |
| `database_reachable` | `SELECT 1` sur la base courante | `fail` |

Statut global : `FAIL` dès qu'un contrôle est `fail`, sinon `PASS`. Durée mesurée de bout en bout, persistée avec les contrôles (`checksJson`).

Sélection de la sauvegarde : `backupId` fourni (DTO `RunRecoveryDrillDto`, UUID) ou, par défaut, la dernière sauvegarde `VERIFIED`/`LOCKED` avec artefact. Aucune candidate → `SHIELD.RECOVERY_NO_BACKUP` (404).

## 3. Routes API

```
GET  /api/v1/shield/recovery/drills   shield.read    → { drills, summary }
POST /api/v1/shield/recovery/drills   shield.manage  → drill créé (201)
```

Résumé (`summary`) : `{ lastDrill, total, passed, failed, lastPassAt, stale }`. `stale` = aucun `PASS` ou dernier `PASS` > 90 jours.

## 4. Interface

Page `/shield/recovery` (« Tests de récupération »), liée depuis `/shield` (bouton), la feature du tableau de bord et `/backup` (« Tests de récupération ») :

- badges du dernier statut (PASS/FAIL) et de péremption ;
- boutons « Actualiser » et « Lancer un drill » (404 → « Aucune sauvegarde restaurable ») ;
- cartes KPI : drills, taux de réussite, échecs, dernier succès ;
- carte « Contrôles du dernier drill » avec OK / Vigilance / Échec / Ignoré par contrôle ;
- historique (démarré, statut, échecs, durée, sauvegarde).

## 5. Tests

- `recovery-drill.service.spec.ts` (5 tests) : PASS sur artefact `PGDMP` conforme + événement d'audit ; FAIL artefact absent (checksum sauté, manifeste en vigilance) ; FAIL empreinte incohérente (format en échec) ; refus `SHIELD.RECOVERY_NO_BACKUP` ; résumé `stale` au-delà de 90 jours sur drill ancien.
- Suite API complète exécutée avant commit : **193 suites / 2716 tests verts**.

## 6. Risques et rollback

- **Risque** : le drill lit tout l'artefact pour le SHA-256 — coût I/O proportionnel à la taille de la sauvegarde ; acceptable en manuel, à planifier en heure creuse si automatisé.
- **Risque** : `data/backups` doit rester accessible en lecture par le process API (déjà le cas pour les sauvegardes).
- **Rollback** : table `shd_recovery_drill` et routes purement additives (migration `20261118120000_shield_audit_chain_recovery`) ; revenir en arrière = redéployer le code précédent.
