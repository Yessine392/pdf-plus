/* Petit serveur statique pour les tests : sert le site construit avec les mêmes en-têtes que Vercel (vercel.json),
   CSP comprise, pour que les tests voient exactement les restrictions de production.
   Usage : node tests/server.mjs <dossier> <port> */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.argv[2] || ".test-dist");
const PORT = +process.argv[3] || 4173;
const vercel = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".wasm": "application/wasm", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const rules = vercel.headers.map((r) => ({ re: new RegExp("^" + r.source + "$"), headers: r.headers }));

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("Not found"); return; }
  for (const r of rules) if (r.re.test(p)) for (const h of r.headers) {
    if (h.key === "Strict-Transport-Security") continue; /* http://localhost */
    res.setHeader(h.key, h.key === "Content-Security-Policy" ? h.value.replace(/;\s*upgrade-insecure-requests/, "") : h.value);
  }
  res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log(`Tests : http://localhost:${PORT}/ (${ROOT})`));
