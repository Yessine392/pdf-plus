/* PDF + : construit le site publié (dist/) à partir des sources lisibles (src/).
   - le code de l'application est extrait, enveloppé, minifié puis obfusqué
   - verrouillage de domaine : le code refuse de tourner ailleurs que sur les domaines autorisés
   Usage : npm run build            (production)
           npm run build -- --dev   (autorise aussi localhost, pour tester) */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import JavaScriptObfuscator from "javascript-obfuscator";
import { minify as minifyHtml } from "html-minifier-terser";
import { minify as terser } from "terser";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SRC = path.join(ROOT, "src");
const args = process.argv.slice(2);
const DEV = args.includes("--dev");
const outArg = args.find((a) => a.startsWith("--out="));
const OUT = outArg ? path.resolve(outArg.slice(6)) : path.join(ROOT, "dist");

/* Domaines où l'application a le droit de fonctionner. Ajoutez ici tout futur domaine personnalisé. */
const OFFICIAL = "https://pdf-plus-umber.vercel.app";
const DOMAINS = ["pdf-plus-umber.vercel.app", ...(DEV ? ["localhost", "127.0.0.1"] : [])];

const YEAR = new Date().getFullYear();
const BANNER = `/*! PDF + © ${YEAR}. Tous droits réservés. Toute copie, reproduction, modification ou redistribution, totale ou partielle, est interdite sans autorisation écrite. */`;
const hash = (buf) => crypto.createHash("sha256").update(buf).digest("hex").slice(0, 10);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

/* 1. Ressources statiques (bibliothèques tierces, dictionnaires OCR, icônes, polices) */
for (const dir of ["vendor", "tessdata", "icons", "fonts"]) fs.cpSync(path.join(SRC, dir), path.join(OUT, dir), { recursive: true });
fs.copyFileSync(path.join(SRC, "manifest.webmanifest"), path.join(OUT, "manifest.webmanifest"));

/* 2. Code de l'application */
let html = fs.readFileSync(path.join(SRC, "index.html"), "utf8");
const START = '<script>\n"use strict";';
const i = html.indexOf(START);
const j = html.indexOf("</script>", i);
if (i < 0 || j < 0) throw new Error("Script principal introuvable dans src/index.html");
const code = html.slice(i + "<script>".length, j);
/* Enveloppe : plus aucune fonction de l'application n'est accessible depuis la console */
const wrapped = `(() => {\n${code}\n})();`;

const min = await terser(wrapped, { ecma: 2020, compress: { passes: 2 }, mangle: true, format: { comments: false } });
const obf = JavaScriptObfuscator.obfuscate(min.code, {
  target: "browser",
  compact: true,
  identifierNamesGenerator: "hexadecimal",
  renameGlobals: false,
  stringArray: true,
  stringArrayEncoding: ["base64"],
  stringArrayThreshold: 0.75,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayWrappersCount: 2,
  stringArrayWrappersType: "function",
  splitStrings: true,
  splitStringsChunkLength: 12,
  controlFlowFlattening: true,
  controlFlowFlatteningThreshold: 0.25,
  deadCodeInjection: false,
  numbersToExpressions: true,
  transformObjectKeys: true,
  unicodeEscapeSequence: false,
  selfDefending: true,
  debugProtection: false,
  disableConsoleOutput: false,
  domainLock: DOMAINS,
  domainLockRedirectUrl: OFFICIAL,
  seed: 0,
}).getObfuscatedCode();
const appJs = `${BANNER}\n${obf}`;
const appName = `app.${hash(appJs)}.js`;
fs.writeFileSync(path.join(OUT, appName), appJs);
html = html.slice(0, i) + `<script src="${appName}"></script>` + html.slice(j + "</script>".length);

/* 3. Page HTML minifiée (styles compris) */
html = await minifyHtml(html, { collapseWhitespace: true, conservativeCollapse: true, removeComments: true, minifyCSS: true, minifyJS: false, keepClosingSlash: true });
html = `<!-- PDF + © ${YEAR}. Tous droits réservés. -->\n` + html;
fs.writeFileSync(path.join(OUT, "index.html"), html);

/* 4. Service worker (hors ligne) : liste des fichiers à mettre en cache, générée */
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else files.push(path.relative(OUT, p).split(path.sep).join("/")); } })(OUT);
/* Les dictionnaires OCR autres que français et anglais ne sont téléchargés qu'à la demande (puis gardés en cache) */
const precache = ["./", ...files.filter((f) => !/tesseract-core-lstm\./.test(f) && !(/^tessdata\//.test(f) && !/^tessdata\/(fra|eng)\./.test(f))).sort()];
const version = hash(files.map((f) => f + fs.statSync(path.join(OUT, f)).size).join("|") + appName);
const sw = `const CACHE = "pdfplus-${version}";
const PRECACHE = ${JSON.stringify(precache)};
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== "pdfplus-share").map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const req = e.request;
  /* Menu Partager d'Android : les fichiers reçus sont mis de côté puis repris par la page (?shared=1) */
  if (req.method === "POST" && new URL(req.url).pathname.endsWith("/share-target")) {
    e.respondWith((async () => {
      try { const fd = await req.formData(); const c = await caches.open("pdfplus-share"); await Promise.all((await c.keys()).map((k) => c.delete(k)));
        let i = 0; for (const f of fd.getAll("files")) { if (!(f instanceof File)) continue; await c.put("/__shared/" + (i++), new Response(f, { headers: { "Content-Type": f.type || "application/octet-stream", "X-Name": encodeURIComponent(f.name || "fichier") } })); }
      } catch (err) {}
      return Response.redirect("./?shared=1", 303);
    })());
    return;
  }
  if (req.method !== "GET") return;
  const url = new URL(req.url); if (url.origin !== location.origin || url.pathname.startsWith("/_vercel/")) return;
  if (req.mode === "navigate") { e.respondWith(fetch(req).then((r) => { const c = r.clone(); caches.open(CACHE).then((k) => k.put("./", c)); return r; }).catch(() => caches.match("./"))); return; }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(req, c)); } return r; })));
});`;
fs.writeFileSync(path.join(OUT, "sw.js"), `${BANNER}\n` + (await terser(sw, { ecma: 2020 })).code);

console.log(`OK ${DEV ? "(dev) " : ""}→ ${OUT}  ${appName} ${(appJs.length / 1024).toFixed(0)} Ko (source ${(code.length / 1024).toFixed(0)} Ko), domaines : ${DOMAINS.join(", ")}`);
