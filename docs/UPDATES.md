# Mises à jour AUTHORITY Desktop — `.authupdate`

Flux approuvé : l’utilisateur télécharge un fichier unique, puis
**Réglages › Mises à jour › Installer une mise à jour…** (ou menu
**Aide › Installer une mise à jour…**). AUTHORITY vérifie le fichier,
s’arrête proprement, lance l’installeur Windows, puis l’utilisateur
relance AUTHORITY.

## Format (v1)

Un `.authupdate` est un conteneur binaire, pas une archive :

```
+---------------------------+
| installeur (exe/dmg/…)    |  exeLen octets
+---------------------------+
| manifest.json (UTF-8)     |  manifestLen octets
+---------------------------+
| "AUTHUPD1"                |  8
| exeLen       uint64 LE    |  8
| manifestLen  uint32 LE    |  4
| sha256 exe   32 octets    | 32
| "AUTHUPDF"                |  8
+---------------------------+  60 octets
```

Lecture et écriture : `apps/electron/src/updates-format.js` (source unique
du format). L’empreinte SHA-256 est calculée en flux — un pack de 566 Mo
n’est jamais chargé en mémoire.

`manifest.json` :

```json
{
  "format": "authority-update",
  "formatVersion": 1,
  "product": "AUTHORITY",
  "version": "1.0.1",
  "releasedAt": "2026-11-25T10:00:00.000Z",
  "minVersion": "1.0.0",
  "installer": "AUTHORITY-1.0.1-Setup.exe",
  "sha256": "<64 hex>",
  "notes": "Nouveautés…"
}
```

## Contrôles avant installation

| Contrôle | Refus |
|---|---|
| En-têtes `AUTHUPD1` / `AUTHUPDF` et tailles cohérentes | fichier incomplet/altéré |
| SHA-256 de l’installeur = manifeste = queue | fichier corrompu ou modifié |
| `version` ≥ version installée | retour arrière refusé (migrations non réversibles) |
| `version` = version installée | accepté avec avertissement « réinstallation » |
| `currentVersion` ≥ `minVersion` | mise à jour préalable requise |
| Nom d’installeur simple (pas de chemin) + extension plateforme | manifeste invalide |
| Magic `MZ` (Windows) | exécutable invalide |
| Re-hachage à la copie vers `%TEMP%\authority-update` | fichier modifié entre validation et installation |

Chaque tentative est tracée dans
`%APPDATA%\AUTHORITY\updates\history.json` (`validated`, `applied`,
`rejected` + raison) et dans `logs\authority.log` (tag `[UPD]`).

## Construire une mise à jour

1. Incrémenter `version` dans `apps/electron/package.json`
   (ex. `1.0.0` → `1.0.1`).
2. Construire le pack : `npm run build:win -w electron`.
3. Empaqueter :

   ```bash
   npm run build:update -w electron -- --notes-file notes-1.0.1.md --min-version 1.0.0
   ```

   Produit `apps/electron/dist/updates/AUTHORITY-<version>.authupdate`
   (installeur + manifeste). Le script relit et revalide le conteneur
   après écriture, puis affiche taille et SHA-256.

Options : `--version`, `--setup <exe>`, `--out <dossier>`, `--notes "…"`,
`--notes-file <fichier>`, `--min-version`.

## Installer une mise à jour

1. Transférer le `.authupdate` sur le poste (Qoder, clé USB, partage).
2. Ouvrir AUTHORITY → **Réglages › Mises à jour** (ou menu Aide).
3. **Installer une mise à jour…** → choisir le fichier.
4. Vérifier version, taille, nouveautés, empreinte, puis
   **Installer et quitter**.
5. AUTHORITY arrête API, web, portal, X et PostgreSQL, copie l’installeur
   et le lance. Le programme d’installation NSIS s’ouvre ; suivre l’assistant.
6. Relancer AUTHORITY (menu Démarrer). Les données restent dans
   `%APPDATA%\AUTHORITY` (`pgdata`, `.env`, `seeded.flag`) — aucune
   réinitialisation.

Une sauvegarde manuelle avant installation est proposée par lien vers
**Sauvegarde** (`/settings#backup`).

## Limites de cette version

- Pas encore de **signature** du manifeste : l’intégrité est garantie par
  SHA-256, l’authenticité dépend du canal de distribution du fichier.
- Pas de **vérification automatique** (`latest.json`) ni de mise à jour
  silencieuse : chaque installation est une action explicite.
- Les **retours arrière** sont refusés par conception (migrations
  expansives uniquement). Pour corriger une version, publier une version
  supérieure.

## Dépannage

- « Empreinte SHA-256 incorrecte » : fichier tronqué ou altéré au
  transfert — re-télécharger puis réessayer.
- « Version antérieure » : le fichier est plus ancien que le poste ;
  construire un pack avec une version supérieure.
- « Cette page est ouverte dans un navigateur » : le bouton n’existe que
  dans l’application desktop (IPC `updates:*`).
- Historique et erreurs : `%APPDATA%\AUTHORITY\updates\history.json`,
  `%APPDATA%\AUTHORITY\logs\authority.log`.
