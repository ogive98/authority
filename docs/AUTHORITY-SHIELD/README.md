# AUTHORITY SHIELD — documentation

Module de protection documentaire et d'intégrité de l'ERP AUTHORITY : coffre chiffré `.authvault`, contrôle d'accès par clés, journal d'audit chaîné, sauvegardes et tests de récupération.

## Phases livrées

| Phase | Périmètre | Rapport |
| --- | --- | --- |
| 0 | Compatibilité et cadrage technique | [01-ARCHITECTURE/PHASE-0-COMPATIBILITY.md](./01-ARCHITECTURE/PHASE-0-COMPATIBILITY.md) |
| 1 | Coffre géré `.authvault`, keyring, masquage GHOST | — (commit `62fc35c`) |
| 2 | FILE SHIELD : vérification, import, modes de protection | — (commits `eec9a7a`, `0a103e0`) |
| 3 | Intégration Windows (.authvault, ouverture externe) | [02-WINDOWS-INTEGRATION/PHASE-3-WINDOWS-INTEGRATION.md](./02-WINDOWS-INTEGRATION/PHASE-3-WINDOWS-INTEGRATION.md) |
| 4 | Contrôle d'accès : rotation, récupération, sessions | [03-ACCESS-CONTROL/PHASE-4-ACCESS-CONTROL.md](./03-ACCESS-CONTROL/PHASE-4-ACCESS-CONTROL.md) |
| 5 | Intégrité forensique : chaîne d'audit, checkpoints | [04-FORENSIC-INTEGRITY/PHASE-5-FORENSIC-INTEGRITY.md](./04-FORENSIC-INTEGRITY/PHASE-5-FORENSIC-INTEGRITY.md) |
| 6 | Reprise après sinistre : drills de récupération | [05-BACKUP-RECOVERY/PHASE-6-BACKUP-RECOVERY.md](./05-BACKUP-RECOVERY/PHASE-6-BACKUP-RECOVERY.md) |
| 7 | Tableau de bord final, paramètres, optimisation, documentation | [06-FINALISATION/PHASE-7-DASHBOARD-FINALISATION.md](./06-FINALISATION/PHASE-7-DASHBOARD-FINALISATION.md) |

La constitution du module (contrat de sécurité, règles de gouvernance) reste [00-CONSTITUTION/MASTER-PROMPT.md](./00-CONSTITUTION/MASTER-PROMPT.md).

## Guides

- [Guide utilisateur](./UTILISATEUR-GUIDE.md) — gestes quotidiens : coffre, ouverture de conteneur, audit, récupération.
- [Administration & exploitation](./ADMINISTRATION-EXPLOITATION.md) — clés, sauvegardes, monitoring, tests, rollback.

## Carte des écrans

| Écran | Rôle |
| --- | --- |
| `/shield` | Tableau de bord agrégé (six modules, alertes, dernier scan) |
| `/shield/vault` | Coffre chiffré et politique de protection |
| `/shield/keys` | Keyring, rotation, récupération, sessions |
| `/shield/audit` | Chaîne d'audit, vérification, checkpoints signés |
| `/shield/recovery` | Tests de récupération, historique, seuils |
| `/shield/health` | État logiciel : contrôles, CPU/RAM, files, p95 |
| `/shield/settings` | Paramètres : protection, keyring, planification, seuils |
| `/shield/open` | Ouverture d'un fichier `.authvault` |
| `/backup` | Module Sauvegardes (artefacts, restauration double contrôle) |

## API

Toutes les routes sont sous `/api/v1/shield` et exigent une session authentifiée plus les permissions `shield.read`, `shield.manage` ou `shield.audit` selon l'opération.
