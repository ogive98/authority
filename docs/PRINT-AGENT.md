# Agent d'impression AUTHORITY X — installation et exploitation

L'agent d'impression tourne dans AUTHORITY X (`apps/authority-x`). Il interroge
l'API toutes les 5 s, imprime les étiquettes en silence (TSC MH241 et
compatibles) et remonte son état dans **Imprimerie → File d'impression →
Agents d'impression**.

## 1. Construire l'installeur Windows

```bash
cd apps/authority-x
npm run dist:win
```

Sortie : `apps/authority-x/release/AUTHORITY-X-Setup-<version>-x64.exe`
(NSIS x64, installation dans `Program Files`, lancement après installation).

## 2. Installer sur le poste atelier

- Double-clic sur l'installeur, ou en silencieux depuis un PowerShell admin :

```powershell
Start-Process -FilePath .\AUTHORITY-X-Setup-0.1.0-x64.exe -ArgumentList '/S' -Wait
```

- Au premier lancement, appairer le poste depuis l'ERP (module Imprimerie) :
  le jeton d'appareil est stocké chiffré dans `%APPDATA%\authority-x`.
- L'agent s'enregistre alors comme **élément de démarrage Windows**
  (`openAtLogin`). Une nouvelle session ouvre l'agent sans intervention.

## 3. Configurer le routage (multi-imprimantes)

Dans **Imprimerie → Agents d'impression**, pour chaque poste :

- **Nom du poste** : libellé lisible (« Atelier », « Bureau export »).
- **Imprimante par défaut** : cible quand aucune route ne correspond.
- **Routage par étiquette** : associe un modèle (ex. `label-client`) à une
  imprimante précise. Une imprimante choisie sur le job reste prioritaire.

Ordre de résolution côté serveur : imprimante du job → route du modèle →
imprimante par défaut du poste → imprimante TSC détectée → imprimante Windows
par défaut.

## 4. Fiabilité

- Erreur transitoire : 1 nouvelle tentative locale immédiate (2 s).
- Échec confirmé : le job est remis en file avec back-off (30 s, 60 s, 120 s…)
  jusqu'à **3 tentatives**, puis passe en `FAILED`.
- Agent muet en pleine impression : le serveur récupère le job après 5 min ;
  au-delà de 3 reprises il passe en `FAILED`.
- Un job `FAILED` se relance manuellement (**Réessayer**) avec un budget neuf.

Tout est tracé dans `%APPDATA%\authority-x\print-agent.log` (rotation à 1 Mo,
fichier `.1` conservé). La file et l'état des postes sont visibles en continu
dans l'ERP (compteurs 24 h, dernière impression, version, dernière activité).

## 5. Mise à jour

Relancer l'installeur d'une version plus récente : NSIS met à jour en place
(`Program Files`), les jetons d'appareil et préférences de `%APPDATA%\authority-x`
sont conservés. En silencieux : `AUTHORITY-X-Setup-<version>-x64.exe /S`.
Le journal est accessible depuis la zone de notification (« Ouvrir le journal
de l'agent »).

## 6. Paramètres réseau

- `AUTHORITY_API_URL` : URL de l'API (défaut `http://127.0.0.1:3001`).
- `--print-agent` : démarrage direct en mode agent (sans superposition).
- Le désabonnement au démarrage auto se fait depuis le menu de la zone de
  notification (fichier `%APPDATA%\authority-x\autorun-disabled`).
