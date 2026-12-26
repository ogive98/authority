#!/usr/bin/env python3
"""Vérifie les contrastes des tokens et l'absence de couleurs hex hors tokens.

Constitution d'interface v1.0 (UI-D-051, 2026-12-25). Lancer depuis la racine du dépôt :
    python scripts/check-design.py
"""
import pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
css = (root/"design/tokens.css").read_text(encoding="utf-8")
T = dict(re.findall(r"--([\w-]+):\s*([^;}]+)", css))
def val(n):
    v = T[n].strip()
    return val(v[6:-1]) if v.startswith("var(--") else v
def lum(h):
    c = [int(h[i:i+2], 16)/255 for i in (1, 3, 5)]
    c = [x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c]
    return .2126*c[0]+.7152*c[1]+.0722*c[2]
def ratio(a, b):
    x, y = sorted((lum(val(a)), lum(val(b))), reverse=True)
    return (x+.05)/(y+.05)
pairs = [(t, s, 4.5) for t in ("text-primary","text-secondary","text-tertiary","link")
         for s in ("surface-base","surface-raised")]
pairs += [("text-primary","surface-sunken",4.5),("text-secondary","surface-sunken",4.5),
          ("text-primary","accent-subtle",4.5)]
pairs += [("accent-contrast",a,4.5) for a in ("accent","accent-hover","accent-pressed")]
pairs += [(s+"-fg",s+"-bg",4.5) for s in ("success","warning","danger","info","signal")]
pairs += [(s+"-border","surface-raised",3) for s in ("success","warning","danger","info","signal")]
pairs += [("border-strong",s,3) for s in ("surface-raised","surface-base")]
pairs += [("border-focus",s,3) for s in ("surface-raised","surface-base","surface-sunken")]
pairs += [("sidebar-text","sidebar-bg",4.5),("sidebar-text-active","sidebar-active",4.5),
          ("accent","sidebar-bg",3),("accent","sidebar-active",3)]
bad = 0
for fg, bg, mini in pairs:
    r = ratio(fg, bg); ok = r >= mini; bad += not ok
    print(f"{'OK ' if ok else 'KO '} {fg:20} sur {bg:16} {r:5.2f}:1 (min {mini})")
# Périmètre du lint hex : composants du kit (components/a) et du shell.
# Dette héritée hors périmètre (UI-D-051) tant que la migration n'est pas faite :
# tokens --a-* Graphite dans apps/web/src/app/globals.css et fichiers legacy (src/app, src/lib, autres composants).
HEX_ROOTS = ("apps/web/src/components/a", "apps/web/src/components/shell")
SKIP_PARTS = {"node_modules", ".next", "dist"}
for rel in HEX_ROOTS:
    base = root/rel
    if not base.exists():
        continue
    for f in sorted(base.rglob("*")):
        if f.suffix in {".tsx",".ts",".jsx",".css",".scss"} and not SKIP_PARTS & set(f.parts) and f.name != "tokens.css":
            for i, line in enumerate(f.read_text(errors="ignore").splitlines(), 1):
                if re.search(r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b", line):
                    bad += 1; print(f"KO  hex en dur : {f.relative_to(root)}:{i}")
# Copie applicative des tokens : apps/web/src/app/constitution.css doit être à jour (UI-D-051).
synced = root/"apps/web/src/app/constitution.css"
expected = ("/* GÉNÉRÉ depuis design/tokens.css (UI-D-051) — ne pas éditer. "
            "Lancer : node scripts/sync-design-tokens.mjs */\n") + css.replace("\r\n", "\n")
if not synced.exists() or synced.read_text(encoding="utf-8").replace("\r\n", "\n") != expected:
    bad += 1
    print("KO  apps/web/src/app/constitution.css désynchronisé — node scripts/sync-design-tokens.mjs")
print(f"{bad} problème(s)")
sys.exit(1 if bad else 0)
