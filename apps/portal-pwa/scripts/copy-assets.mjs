import { cpSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const webPublic = path.resolve(here, "../../web/public");
const out = path.resolve(here, "../public");

// Ce dont les portails installables ont besoin (le manifest ERP reste sur le tunnel).
const entries = [
  "brand",
  "icons",
  "manifest-employe.json",
  "manifest-client.json",
  "sw.js",
];

for (const entry of entries) {
  const from = path.join(webPublic, entry);
  const to = path.join(out, entry);
  if (!existsSync(from)) {
    console.error(`[portal-pwa] asset manquant: ${from}`);
    process.exit(1);
  }
  cpSync(from, to, { recursive: true });
}
console.log("[portal-pwa] assets copiés depuis apps/web/public");
