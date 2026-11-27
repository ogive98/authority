# AUTHORITY — archive des versions

Cette branche ne contient que des métadonnées. Les binaires ne sont jamais
commités dans Git : ils sont attachés aux Releases GitHub.

- `manifest.json` — une entrée par version publiée (tag, taille, SHA-256, URL
  des artefacts). Les nouvelles versions s'ajoutent en tête de `releases`,
  sans réécrire les entrées existantes.
- Lien des Releases :
  https://github.com/ogive98/authority/releases

## Installeur découpé en morceaux (`"distribution": "segmented"`)

Quand la ligne d'upload est trop lente pour envoyer l'installeur en un seul
fichier, il est archivé en morceaux de 64 Mio. Télécharger **tous** les
morceaux d'une version, les placer dans un même dossier, puis recoller :

```cmd
cd /d %USERPROFILE%\Downloads\authority-1.0.2
cmd /c copy /b AUTHORITY-1.0.2-Setup.exe.part0+AUTHORITY-1.0.2-Setup.exe.part1+AUTHORITY-1.0.2-Setup.exe.part2+AUTHORITY-1.0.2-Setup.exe.part3+AUTHORITY-1.0.2-Setup.exe.part4+AUTHORITY-1.0.2-Setup.exe.part5+AUTHORITY-1.0.2-Setup.exe.part6+AUTHORITY-1.0.2-Setup.exe.part7 AUTHORITY-1.0.2-Setup.exe
```

Vérification :

```powershell
Get-FileHash .\AUTHORITY-1.0.2-Setup.exe -Algorithm SHA256
```

Comparer le résultat au `sha256` de l'artefact `nsis` dans `manifest.json`
(et, en cas de doute, vérifier chaque morceau avec le `sha256` de `parts[]`).