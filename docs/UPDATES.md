# Mises à jour AUTHORITY Desktop — `.authupdate`

Les installations et essais décrits ici se font uniquement sur un poste de test séparé, après sauvegarde vérifiée des données ; jamais sur le poste de production. Sauvegarder les données de `%APPDATA%\authority-desktop` et conserver séparément l'ancre de licence de `%APPDATA%\AUTHORITY` avant tout essai. Fermer l'application avant une copie de ses fichiers de données.

Flux manuel : l’utilisateur récupère un fichier `.authupdate`, puis choisit
**Réglages › Mises à jour › Installer une mise à jour…** (ou menu
**Aide › Installer une mise à jour…**). Après vérification du fichier et
confirmation explicite, AUTHORITY s’arrête proprement et lance l’installeur
Windows ; l’utilisateur suit l’assistant puis relance AUTHORITY.
Il n'y a ni téléchargement ni installation automatique.

## Format (v2, signé)

Un `.authupdate` est un conteneur binaire, pas une archive :

```
+---------------------------+
| installeur (exe/dmg/…)    |  exeLen octets
+---------------------------+
| manifest.json (UTF-8)     |  manifestLen octets
+---------------------------+
| signature Ed25519         |  64 octets
+---------------------------+
| "AUTHUPD2"                |  8
| exeLen       uint64 LE    |  8
| manifestLen  uint32 LE    |  4
| sha256 exe   32 octets    | 32
| "AUTHUPDF"                |  8
+---------------------------+  60 octets
```

La signature Ed25519 couvre les **octets exacts** du manifeste (qui
contiennent le SHA-256 de l'installeur, la version, la version minimale et
`signingKeyId`). Elle est vérifiée contre les clés publiques épinglées dans
`apps/electron/src/updates-keys.json` ; la clé privée ne vit jamais dans le
dépôt. Un conteneur non signé, un ancien conteneur v1 (`AUTHUPD1`), un
manifeste altéré ou une clé inconnue sont refusés.

Lecture et écriture : `apps/electron/src/updates-format.js` (source unique
du format). L’empreinte SHA-256 est calculée en flux — un pack de 566 Mo
n’est jamais chargé en mémoire.

`manifest.json` :

```json
{
  "format": "authority-update",
  "formatVersion": 2,
  "product": "AUTHORITY",
  "version": "1.0.1",
  "releasedAt": "2026-11-25T10:00:00.000Z",
  "minVersion": "1.0.0",
  "installer": "AUTHORITY-1.0.1-Setup.exe",
  "sha256": "<64 hex>",
  "notes": "Nouveautés…",
  "signingKeyId": "<16 hex>"
}
```

## Clé de signature

- **Clé privée** : Ed25519 au format PEM PKCS8, détenue par le propriétaire
  hors dépôt (jamais committée, jamais dans le chat). Elle alimente le secret
  GitHub Actions `AUTHUPDATE_SIGNING_KEY` du workflow `release-desktop.yml`,
  ou le fichier local passé à `--signing-key-file`.
- **Clé publique** : épinglée dans `apps/electron/src/updates-keys.json`
  (`id` = 16 premiers caractères hex du SHA-256 du DER SPKI, `publicKey` =
  DER SPKI en base64). Plusieurs entrées `keys` permettent la rotation.
- **Générer une paire** (écrit la clé privée hors dépôt et n’affiche que la
  clé publique) :

  ```bash
  node apps/electron/scripts/update-keygen.js
  # ou : ... --out <chemin-hors-depot> [--force]
  ```

  Reporter l’entrée publique imprimée dans `updates-keys.json`, créer le
  secret GitHub `AUTHUPDATE_SIGNING_KEY` avec le contenu du fichier privé et
  en conserver une sauvegarde hors dépôt.
- **Rotation** : ajouter la nouvelle clé publique à `updates-keys.json` (les
  deux clés restent acceptées), publier une version qui l’embarque (signée
  avec l’ancienne clé, seule connue de la version installée), puis signer les
  versions suivantes avec la nouvelle clé et éventuellement retirer l’ancienne.
- **Transition** : les versions antérieures (jusqu’à 1.0.15) ne vérifient pas
  la signature ; elles installent la première release signée. Dès la version
  qui embarque la vérification, seuls les conteneurs v2 signés sont acceptés.
  Un conteneur v1 déjà distribué doit donc être reconstruit et signé.

## Contrôles avant installation

| Contrôle | Refus |
|---|---|
| En-têtes `AUTHUPD2` / `AUTHUPDF` et tailles cohérentes | fichier incomplet/altéré ; ancien format v1 refusé |
| Signature Ed25519 du manifeste vérifiée avec une clé épinglée | conteneur non signé, manifeste altéré ou clé inconnue |
| SHA-256 de l’installeur = manifeste = queue | fichier corrompu ou modifié |
| `version` ≥ version installée | retour arrière refusé (migrations non réversibles) |
| `version` = version installée | accepté avec avertissement « réinstallation » |
| `currentVersion` ≥ `minVersion` | mise à jour préalable requise |
| Nom d’installeur simple (pas de chemin) + extension plateforme | manifeste invalide |
| Magic `MZ` (Windows) | exécutable invalide |
| Re-hachage à la copie vers `%TEMP%\authority-update` | fichier modifié entre validation et installation |

Chaque tentative est tracée dans
`%APPDATA%\authority-desktop\updates\history.json` (`validated`, `applied`,
`rejected` + raison) et dans `%APPDATA%\authority-desktop\logs\authority.log`
(tag `[UPD]`). Ce dossier est celui de `app.getPath('userData')` ;
`%APPDATA%\AUTHORITY` ne contient que l'ancre de licence, pas la base.

## Construire une mise à jour

1. Mettre à jour ensemble `version` dans `apps/electron/package.json` et
   l'entrée du workspace correspondante dans le `package-lock.json` racine.
2. Exécuter les gates de [`CONTRIBUTING.md`](../CONTRIBUTING.md), notamment
   les validations AUTHORITY X explicites :

   ```bash
   npm run typecheck -w apps/authority-x
   node --test apps/authority-x/src/engine/reliability.test.mjs
   npm run build -w apps/authority-x
   ```

3. Préparer les ressources desktop : c'est automatique. `build-all.js` stage la
   résolution npm réelle des dépendances API (sans lien workspace) et récupère
   PostgreSQL 16.1 depuis une URL figée à empreinte SHA-256 vérifiée ; hors ligne,
   déposer l'archive dans `apps/electron/vendor/` (mode d'emploi dans
   [`apps/electron/README.md`](../apps/electron/README.md)). Arrêter les serveurs
   de développement, puis construire le pack : `npm run build:win -w apps/electron`.
4. Empaqueter et signer avec les notes et la version minimale validées pour cette release. La clé privée est lue depuis `--signing-key-file <chemin-hors-depot>`, `AUTHUPDATE_SIGNING_KEY_FILE` ou `AUTHUPDATE_SIGNING_KEY` (PEM ; secret GitHub Actions en CI) :

   ```bash
   npm run build:update -w apps/electron -- --notes-file <fichier> --min-version <version-minimale> --signing-key-file <chemin-hors-depot>
   ```

   Produit `apps/electron/dist/updates/AUTHORITY-<version>.authupdate`
   (installeur + manifeste + signature). Le script relit et revalide le
   conteneur après écriture (signature comprise), puis affiche taille,
   SHA-256 et identifiant de clé de signature.
5. Consigner les empreintes des artefacts finaux et effectuer les essais
   uniquement sur le poste de test, après sauvegarde vérifiée.
   Ne committer aucune sortie de build.

Options : `--version`, `--setup <exe>`, `--out <dossier>`, `--notes "…"`,
`--notes-file <fichier>`, `--min-version`, `--signing-key-file <chemin>`.

## Publier une release

Distinguer les éléments suivants :

- **Source** : le commit de code validé dans le dépôt privé ; les sorties de build ne sont pas committées.
- **Tag** : une référence à ce commit. Sa présence ne prouve ni la publication d'une release ni la disponibilité d'un binaire.
- **Release GitHub** : une publication rattachée au tag avec notes, statut et liste des assets. Une release en brouillon n'est pas une publication terminée.
- **Artefacts** : installateur, conteneur `.authupdate` ou morceaux de distribution, avec tailles et empreintes SHA-256 propres à chaque fichier final. Les archives de sources d'un tag ne sont pas des installateurs.

La branche `releases` sert à l'archivage documentaire ; elle ne remplace ni le tag source ni la publication des artefacts. Le dépôt et son code privés restent privés. La distribution des binaires n'autorise pas à rendre le code public ; les liens de release privée exigent un accès autorisé.

La release Windows est produite par le workflow `.github/workflows/release-desktop.yml`
(`workflow_dispatch`, version et version minimale facultative en entrée) : il vérifie la
cohérence de version et la présence de `docs/releases/<version>.md`, exécute les validations
AUTHORITY X, construit l'installateur et le `.authupdate` avec ces notes et cette version
minimale, puis publie ou met à jour le tag, la release et `SHA256SUMS.txt` depuis le commit
sélectionné. Le workflow échoue si la version du manifeste diffère de celle demandée ou si
le fichier de notes manque ; un tag existant est accepté et ses assets sont remplacés. Pour
une nouvelle release, créer `docs/releases/<version>.md` avant de lancer le workflow.

### Release 1.0.7 (publiée le 2026-12-04)

- **Source** : commit `e47d2a6`.
- **Tag et release** : `v1.0.7`, rattachée à ce commit, ni brouillon ni préversion.
- **Production** : workflow `.github/workflows/release-desktop.yml` (run réussi), à partir du même commit.

| Fichier | Taille (octets) | SHA-256 |
|---|---|---|
| `AUTHORITY-1.0.7-Setup.exe` | 472 926 710 | `506D013FDE6AA764879D206097CDB2ABAFC52C05EC4CEA0451BF0F13AEF27CE6` |
| `AUTHORITY-1.0.7.authupdate` | 472 927 060 | `22FCF5EC6756BD4344C8A27CE4770BE1F142926EA7B0E7F074C544A127F29409` |

Ces empreintes proviennent du `SHA256SUMS.txt` publié avec la release et font foi ; ne pas réutiliser une empreinte calculée sur un build local. Les artefacts n'ont pas été installés ni testés sur le poste de production : tout test s'effectue sur un poste séparé après sauvegarde vérifiée des données et de l'ancre de licence. La distribution de ces binaires ne rend ni le dépôt ni le code publics.

### Distribution historique en morceaux `.partN`

Certaines releases historiques ont été publiées **en morceaux** : l’installeur
(`AUTHORITY-<version>-Setup.exe`) était découpé en `.part0` … `.partN`
(64 Mio par morceau, le dernier plus court) pour contourner la contrainte de
débit de la connexion d’envoi. Un fichier `.part` **n’est pas exécutable**.
Ce découpage n'est pas une obligation pour les prochaines releases.

Pour reconstituer une telle release sur le poste de test après sauvegarde
vérifiée (exemple historique 1.0.3, adapter les noms et le nombre de morceaux
à l'inventaire publié) :

1. Télécharger **tous** les `.part` dans un même dossier.
2. Les reconstituer — CMD :

   ```bat
   copy /b AUTHORITY-1.0.3-Setup.exe.part0+AUTHORITY-1.0.3-Setup.exe.part1+AUTHORITY-1.0.3-Setup.exe.part2+AUTHORITY-1.0.3-Setup.exe.part3+AUTHORITY-1.0.3-Setup.exe.part4+AUTHORITY-1.0.3-Setup.exe.part5+AUTHORITY-1.0.3-Setup.exe.part6+AUTHORITY-1.0.3-Setup.exe.part7+AUTHORITY-1.0.3-Setup.exe.part8 AUTHORITY-1.0.3-Setup.exe
   ```

   ou PowerShell :

   ```powershell
   $out = [IO.File]::Create("$PWD\AUTHORITY-1.0.3-Setup.exe")
   foreach ($i in 0..8) {
     $in = [IO.File]::OpenRead("$PWD\AUTHORITY-1.0.3-Setup.exe.part$i")
     $in.CopyTo($out); $in.Close()
   }
   $out.Close()
   ```

3. Vérifier l’empreinte avant d’exécuter :

   ```powershell
   (Get-FileHash .\AUTHORITY-1.0.3-Setup.exe -Algorithm SHA256).Hash
   ```

   Elle doit être identique à l’empreinte publiée dans les notes de
   release (v1.0.3 : `3154D66E3D05D0F634EC5343E65BB08236EA95F5E04BFDD1FF1DD8096FEEBA90`).

4. Sur le poste de test uniquement, lancer manuellement l’installeur
   reconstitué après validation de l'empreinte. L'installation NSIS est
   par utilisateur : aucun lancement en administrateur n'est requis par défaut.
   Suivre l'assistant ; cette procédure ne déclenche aucune auto-installation.

Le dépôt étant privé, les liens de release ne fonctionnent qu'avec un compte
authentifié et autorisé. Cela ne rend pas le code source public.

## Installer une mise à jour

1. Vérifier la sauvegarde des données de `%APPDATA%\authority-desktop` et
   de l'ancre de licence dans `%APPDATA%\AUTHORITY`. Utiliser uniquement un
   poste de test séparé, jamais le poste de production.
2. Transférer manuellement le `.authupdate` validé sur ce poste (clé USB,
   partage autorisé ou autre canal de confiance).
3. Ouvrir AUTHORITY → **Réglages › Mises à jour** (ou menu Aide), puis
   **Installer une mise à jour…** → choisir le fichier.
4. Vérifier version, taille, nouveautés, empreinte, puis confirmer
   **Installer et quitter**.
5. AUTHORITY arrête API, web, portal, X et PostgreSQL, copie l’installeur
   et le lance. Le programme d’installation NSIS par utilisateur s’ouvre ;
   suivre l’assistant, sans obligation de le lancer en administrateur.
6. Relancer AUTHORITY (menu Démarrer). Les données restent dans
   `%APPDATA%\authority-desktop` (`pgdata`, `.env`, `seeded.flag`) — aucune
   réinitialisation. `%APPDATA%\AUTHORITY` ne contient que l'ancre de licence.

Le lien **Sauvegarde** (`/settings#backup`) propose une sauvegarde manuelle ;
il ne remplace pas sa réalisation et sa vérification avant installation.
Les migrations appliquées au démarrage rendent la sauvegarde indispensable.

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
- Historique et erreurs : `%APPDATA%\authority-desktop\updates\history.json`,
  `%APPDATA%\authority-desktop\logs\authority.log`.
- Ne pas supprimer `pgdata` ni `seeded.flag` pour dépanner. Conserver les
  journaux, sauvegarder les données et reproduire uniquement sur un poste
  de test séparé ; aucune réinitialisation destructive comme solution normale.
