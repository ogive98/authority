import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Hôtes statiques « 404.html comme page d'erreur » (GitHub Pages, S3…) :
// servir la page d'atterrissage plutôt qu'une erreur brute.
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, "../out");
const index = path.join(outDir, "index.html");
const notFound = path.join(outDir, "404.html");

if (existsSync(index)) {
  copyFileSync(index, notFound);
  console.log("[portal-pwa] 404.html généré (copie de l'atterrissage)");
}
