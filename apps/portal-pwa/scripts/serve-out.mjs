import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Aperçu local de l'export statique, avec le même repli que _redirects :
// toute URL inconnue sous /portal/ ou /employee-portal/ sert le index.html
// de la section (routeur client).
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../out");
const port = Number(process.env.PORT ?? 8080);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

async function send(res, file) {
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
    });
    res.end(body);
    return true;
  } catch {
    return false;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  let pathname = decodeURIComponent(url.pathname);

  const direct =
    pathname.endsWith("/") ? path.join(root, pathname, "index.html")
      : path.join(root, pathname);
  if (await send(res, direct)) return;
  if (!pathname.endsWith("/") && (await send(res, `${direct}/index.html`))) return;

  const section = pathname.startsWith("/employee-portal")
    ? "/employee-portal/index.html"
    : pathname.startsWith("/portal")
      ? "/portal/index.html"
      : null;
  if (section && (await send(res, path.join(root, section)))) return;

  if (await send(res, path.join(root, "404.html"))) {
    res.statusCode = 404;
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
}).listen(port, "127.0.0.1", () => {
  console.log(`[portal-pwa] export servi sur http://127.0.0.1:${port}`);
});
