# AUTHORITY — archive des versions

Cette branche ne contient que des métadonnées. Les binaires ne sont jamais
commités dans Git : ils sont attachés aux Releases GitHub.

- `manifest.json` — une entrée par version publiée (tag, taille, SHA-256, URL
  des artefacts). Les nouvelles versions s'ajoutent en tête de `releases`,
  sans réécrire les entrées existantes.
- Lien des Releases :
  https://github.com/ogive98/authority/releases

Vérification d'un installeur sous Windows :

```powershell
Get-FileHash .\AUTHORITY-<version>-Setup.exe -Algorithm SHA256
```

Comparer le résultat à `sha256` dans `manifest.json`.
