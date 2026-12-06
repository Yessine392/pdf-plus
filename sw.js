/* PDF + : service worker — fonctionnement hors ligne */
const CACHE = "pdfplus-c4209a345c";
const PRECACHE = ["./", "icons/icon-192.png", "icons/icon-512.png", "icons/icon.svg", "index.html", "manifest.webmanifest", "tessdata/eng.traineddata.wasm", "tessdata/fra.traineddata.wasm", "vendor/html2canvas.min.js", "vendor/jszip.min.js", "vendor/mammoth.browser.min.js", "vendor/pdf-lib.min.js", "vendor/pdf.min.js", "vendor/pdf.worker.min.js", "vendor/tesseract-core/tesseract-core-simd-lstm.js", "vendor/tesseract-core/tesseract-core-simd-lstm.wasm", "vendor/tesseract-core/tesseract-core-simd-lstm.wasm.js", "vendor/tesseract-worker.min.js", "vendor/tesseract.min.js", "vendor/xlsx.full.min.js"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (req.mode === "navigate") { e.respondWith(fetch(req).then((r) => { const c = r.clone(); caches.open(CACHE).then((k) => k.put("./", c)); return r; }).catch(() => caches.match("./"))); return; }
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(req, c)); } return r; })));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { const c = r.clone(); caches.open(CACHE).then((k) => k.put(req, c)); return r; })));
  }
});
