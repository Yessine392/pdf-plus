/* Tests de bout en bout de PDF + (Playwright). Lancer : npm test */
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const FX = (f) => new URL("./fixtures/" + f, import.meta.url).pathname;
const require = createRequire(import.meta.url);

/* Erreurs de console : toute erreur fait échouer le test (sauf ressources facultatives absentes en local). */
test.beforeEach(async ({ page }, info) => {
  info.consoleErrors = [];
  page.on("pageerror", (e) => info.consoleErrors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/_vercel|404/.test(m.text())) info.consoleErrors.push(m.text()); });
});
test.afterEach(async ({}, info) => { expect(info.consoleErrors, "erreurs de console").toEqual([]); });

async function openTool(page, id, query = "") {
  await page.goto("/" + query + "#" + id);
  await expect(page.locator(".toolhead h1")).toBeVisible();
}
const upload = (page, file) => page.locator(".dz input[type=file]").first().setInputFiles(Array.isArray(file) ? file.map(FX) : FX(file));
async function download(page, locator = page.locator(".result .btn.primary").first()) {
  await expect(page.locator(".result")).toBeVisible({ timeout: 150_000 });
  const [dl] = await Promise.all([page.waitForEvent("download"), locator.click()]);
  return { name: dl.suggestedFilename(), bytes: fs.readFileSync(await dl.path()) };
}
/* Texte d'un PDF, lu avec le pdf.js de la page */
const pdfText = (page, bytes) => page.evaluate(async (b64) => {
  const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const pdf = await window.pdfjsLib.getDocument({ data }).promise; let out = "";
  for (let i = 1; i <= pdf.numPages; i++) out += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ") + "\n";
  return out.replace(/\s+/g, " ");
}, bytes.toString("base64"));

test("accueil : tous les outils, recherche et palette", async ({ page }) => {
  await page.goto("/");
  const n = await page.locator(".tcard").count();
  expect(n).toBeGreaterThanOrEqual(47);
  await page.fill("#tool-search", "rogner");
  await expect(page.locator(".tcard")).toHaveCount(1);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("excel");
  await expect(page.locator(".pal-list button").first()).toContainText("Excel");
});

test("scanner express : photo → recadrage automatique → PDF cherchable", async ({ page }) => {
  await openTool(page, "scanner");
  await expect(page.getByText("Mode express : PDF cherchable automatiquement")).toBeVisible();
  await upload(page, "photo.jpg");
  const { bytes } = await download(page);
  const text = await pdfText(page, bytes);
  expect(text).toMatch(/FACTURE/);
  expect(text).toMatch(/Association Nature Bretagne/);
  await expect(page.locator(".result")).toContainText("mots reconnus");
});

test("OCR : polonais et russe téléchargés à la demande, texte invisible Unicode", async ({ page }) => {
  await openTool(page, "ocr");
  await upload(page, "multi.png");
  for (const l of ["Russe", "Polonais", "Français"]) await page.locator(".langs .chip", { hasText: l }).click();
  await page.getByRole("button", { name: "Lancer la reconnaissance" }).click();
  await expect(page.locator("textarea")).toHaveValue(/Привет/, { timeout: 150_000 });
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PDF cherchable" }).click()]);
  const text = await pdfText(page, fs.readFileSync(await dl.path()));
  expect(text).toContain("Привет");
  expect(text).toMatch(/łódź/);
});

test("rogner : marges blanches retirées sur chaque page", async ({ page }) => {
  await openTool(page, "crop");
  await upload(page, "table.pdf");
  await expect(page.locator(".cropbox")).toBeVisible();
  await page.getByRole("radio", { name: "Marges de chaque page" }).click();
  await page.getByRole("button", { name: "Rogner le PDF" }).click();
  const { bytes } = await download(page);
  const w = await page.evaluate(async (b64) => { const d = await PDFLib.PDFDocument.load(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); return d.getPages().map((p) => p.getCropBox().width); }, bytes.toString("base64"));
  expect(w[0]).toBeLessThan(560);
});

test("PDF en Excel : colonnes et vrais nombres", async ({ page }) => {
  await openTool(page, "pdf2excel");
  await upload(page, "table.pdf");
  await page.getByRole("button", { name: "Convertir en Excel" }).click();
  const { name, bytes } = await download(page);
  expect(name).toBe("table.xlsx");
  const rows = await page.evaluate((b64) => { const wb = XLSX.read(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { type: "array" }); return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 }); }, bytes.toString("base64"));
  const row = rows.find((r) => r[0] === "Cartographie");
  expect(row).toEqual(["Cartographie", 3, 420.5, 1261.5]);
});

test("PDF en PowerPoint : une diapositive par page", async ({ page }) => {
  await openTool(page, "pdf2ppt");
  await upload(page, "table.pdf");
  await page.getByRole("button", { name: "Convertir en PowerPoint" }).click();
  const { name, bytes } = await download(page);
  expect(name).toBe("table.pptx");
  const JSZip = require("../src/vendor/jszip.min.js");
  const zip = await JSZip.loadAsync(bytes);
  expect(Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f))).toHaveLength(2);
});

test("signets : générés depuis les titres puis enregistrés", async ({ page }) => {
  await openTool(page, "bookmarks");
  await upload(page, "table.pdf");
  await page.getByRole("button", { name: "Générer depuis les titres" }).click();
  await expect(page.locator(".bm")).toHaveCount(3);
  await page.getByRole("button", { name: "Enregistrer le PDF" }).click();
  const { bytes } = await download(page);
  const titles = await page.evaluate(async (b64) => { const pdf = await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise; const o = await pdf.getOutline(); return o.map((x) => [x.title, x.items.map((y) => y.title)]); }, bytes.toString("base64"));
  expect(titles).toEqual([["Rapport annuel 2026", ["1. Budget par poste", "2. Conclusions"]]]);
});

test("signature certifiée .p12 puis vérification, et détection d'une modification", async ({ page }) => {
  await openTool(page, "certsign");
  await upload(page, "table.pdf");
  await page.locator('input[accept*=".p12"]').setInputFiles(FX("test-only-cert.p12"));
  await page.fill("input[type=password]", "secret");
  await page.getByRole("button", { name: "Signer le PDF" }).click();
  const { bytes } = await download(page);
  const signed = path.join(os.tmpdir(), "pdfplus-signe-" + Date.now() + ".pdf"); fs.writeFileSync(signed, bytes);

  await page.goto("/"); await openTool(page, "verify");
  await page.locator(".dz input[type=file]").first().setInputFiles(signed);
  await expect(page.locator(".sigres.good")).toContainText("Signature valide");
  await expect(page.locator(".sigres")).toContainText("Yessine Test");

  /* un octet du contenu signé est modifié : la signature doit être déclarée invalide */
  const bad = Buffer.from(bytes); const i = bad.indexOf("/MediaBox [") + "/MediaBox [ 0 0 ".length; expect(String.fromCharCode(bad[i])).toBe("5"); bad[i] = "4".charCodeAt(0);
  const tampered = path.join(os.tmpdir(), "pdfplus-modifie-" + Date.now() + ".pdf"); fs.writeFileSync(tampered, bad);
  await page.goto("/"); await openTool(page, "verify");
  await page.locator(".dz input[type=file]").first().setInputFiles(tampered);
  await expect(page.locator(".sigres.bad")).toContainText("Le contenu a été modifié après la signature.");
});

test("éditer : dessin libre, note, brouillon repris après rechargement, clavier", async ({ page }) => {
  await openTool(page, "edit");
  await upload(page, "table.pdf");
  await expect(page.locator(".pg canvas").first()).toBeVisible();
  await page.getByRole("button", { name: "Dessin" }).click();
  const box = await page.locator(".pg").first().boundingBox();
  await page.mouse.move(box.x + 100, box.y + 400); await page.mouse.down();
  for (let i = 0; i < 20; i++) await page.mouse.move(box.x + 100 + i * 10, box.y + 400 + Math.sin(i / 3) * 30);
  await page.mouse.up();
  await page.getByRole("button", { name: "Dessin" }).click();
  await page.getByRole("button", { name: "Note" }).click();
  await page.locator(".item.note textarea").fill("À vérifier avec le trésorier");
  await expect(page.locator(".item")).toHaveCount(2);
  await page.waitForTimeout(3200); /* enregistrement automatique */
  await page.reload();
  await expect(page.locator(".draftbar")).toContainText("2 éléments");
  await page.getByRole("button", { name: "Reprendre" }).click();
  await expect(page.locator(".item")).toHaveCount(2);
  await page.locator(".item.ink").focus(); await page.keyboard.press("Delete");
  await expect(page.locator(".item")).toHaveCount(1);
  await page.getByRole("button", { name: "Enregistrer le PDF" }).click();
  const { bytes } = await download(page);
  const annots = await page.evaluate(async (b64) => { const pdf = await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise; return (await (await pdf.getPage(1)).getAnnotations()).map((a) => [a.subtype, a.contentsObj && a.contentsObj.str]); }, bytes.toString("base64"));
  expect(annots).toContainEqual(["Text", "À vérifier avec le trésorier"]);
});

test("traitement long : le bouton Annuler rend la main", async ({ page }) => {
  await openTool(page, "pdf2excel");
  await upload(page, "scanned.pdf");
  await page.getByText("Lire aussi les pages scannées (OCR)").click();
  await page.getByRole("button", { name: "Convertir en Excel" }).click();
  await expect(page.locator("#busy")).toBeVisible();
  await page.locator("#busy-cancel").click();
  await expect(page.locator("#busy")).toBeHidden();
  await expect(page.locator(".toast")).toContainText("Opération annulée.");
  await expect(page.locator(".result")).toHaveCount(0);
});

test("menu Partager d'Android : le fichier reçu arrive sur l'accueil", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); /* la page est désormais contrôlée par le service worker */
  const pdf = fs.readFileSync(FX("table.pdf")).toString("base64");
  const status = await page.evaluate(async (b64) => {
    const fd = new FormData(); fd.append("files", new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "partage.pdf", { type: "application/pdf" }));
    const r = await fetch("/share-target", { method: "POST", body: fd }); return r.ok;
  }, pdf);
  expect(status).toBe(true);
  await page.goto("/?shared=1");
  await expect(page.locator(".sugg")).toContainText("partage.pdf");
});

/* ===== Série 3 : lot3.pdf = p1 coordonnées (e-mail, téléphone, IBAN), p2 blanche, p3 photo JPEG, p4 formulaire + annotation ; 3 signets ===== */
const pageCount = (page, bytes) => page.evaluate(async (b64) => (await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise).numPages, bytes.toString("base64"));

test("caviarder par recherche : mot et e-mail retirés du texte", async ({ page }) => {
  await openTool(page, "redact");
  await upload(page, "lot3.pdf");
  await page.getByPlaceholder("ex. Dupont, 12 rue des Lilas").fill("dupont");
  await page.locator(".panel").getByRole("button", { name: "Rechercher", exact: true }).click();
  await expect(page.locator(".hit")).toHaveCount(5);
  await expect(page.locator(".hits")).toContainText("jean.dupont@example.com");
  await expect(page.locator(".hits")).toContainText("FR76 3000");
  await page.getByRole("button", { name: "Caviarder le PDF" }).click();
  const { bytes } = await download(page);
  const text = await pdfText(page, bytes);
  expect(text).not.toMatch(/dupont|06 12|FR76/i);
  expect(text).toContain("Annexe photo");
});

test("pages blanches : la page vide est repérée et retirée", async ({ page }) => {
  await openTool(page, "blank");
  await upload(page, "lot3.pdf");
  await expect(page.locator(".bpage.del")).toHaveCount(1);
  await page.getByRole("button", { name: "Retirer 1 page" }).click();
  const { bytes } = await download(page);
  expect(await pageCount(page, bytes)).toBe(3);
});

test("plusieurs pages par feuille et livret", async ({ page }) => {
  await openTool(page, "nup");
  await upload(page, "lot3.pdf");
  await page.getByRole("radio", { name: "4", exact: true }).click();
  await expect(page.locator(".nupprev")).toContainText("1 feuille");
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  let { bytes } = await download(page);
  expect(await pageCount(page, bytes)).toBe(1);
  await page.getByRole("radio", { name: "Livret plié" }).click();
  await expect(page.locator(".nupprev")).toContainText("2 feuilles");
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  ({ bytes } = await download(page));
  const text = await pdfText(page, bytes);
  expect(text.indexOf("Formulaire")).toBeLessThan(text.indexOf("Contrat de location")); /* feuille 1 : page 4 à gauche, page 1 à droite */
});

test("extraire les images : JPEG d'origine sans perte", async ({ page }) => {
  await openTool(page, "images");
  await upload(page, "lot3.pdf");
  const { name, bytes } = await download(page, page.locator(".result .file .btn").first());
  expect(name).toMatch(/\.jpg$/);
  expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
});

test("aplatir : formulaire et annotation intégrés à la page", async ({ page }) => {
  await openTool(page, "flatten");
  await upload(page, "lot3.pdf");
  await expect(page.locator(".panel .note").first()).toContainText("1 champ de formulaire · 1 annotation");
  await page.getByRole("button", { name: "Aplatir le PDF" }).click();
  const { bytes } = await download(page);
  const r = await page.evaluate(async (b64) => { const pdf = await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise; const p = await pdf.getPage(4);
    return { annots: (await p.getAnnotations()).length, fields: await pdf.getFieldObjects() }; }, bytes.toString("base64"));
  expect(r.annots).toBe(0);
  expect(r.fields).toBeNull();
  expect(await pdfText(page, bytes)).toContain("Martin");
});

test("diviser par signets et par taille", async ({ page }) => {
  await openTool(page, "split");
  await upload(page, "lot3.pdf");
  await page.getByRole("radio", { name: "Par signets" }).click();
  await page.getByRole("button", { name: "Diviser" }).click();
  await expect(page.locator(".result .file")).toHaveCount(3);
  await expect(page.locator(".result")).toContainText("lot3-02-Annexe_photo.pdf");
  await page.getByRole("radio", { name: "Par taille" }).click();
  await page.getByLabel("Taille maximale par fichier (Mo)").fill("0.1");
  await page.getByRole("button", { name: "Diviser" }).click();
  await expect(page.locator(".result .file")).toHaveCount(3); /* p1-2 légères ensemble, p3 (photo) seule, p4 */
});

/* ===== Série 4 ===== */
const pageSizes = (page, bytes) => page.evaluate(async (b64) => { const pdf = await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise; const out = [];
  for (let i = 1; i <= pdf.numPages; i++) { const v = (await pdf.getPage(i)).getViewport({ scale: 1 }); out.push([Math.round(v.width), Math.round(v.height)]); } return out; }, bytes.toString("base64"));

test("redimensionner : pages Lettre US et A4 mises en A5", async ({ page }) => {
  await openTool(page, "resize");
  await upload(page, "lot3.pdf");
  await page.getByRole("radio", { name: "A5" }).click();
  await page.getByRole("button", { name: "Redimensionner" }).click();
  const { bytes } = await download(page);
  expect(await pageSizes(page, bytes)).toEqual(Array(4).fill([420, 595]));
  expect(await pdfText(page, bytes)).toContain("Contrat de location");
});

test("recto verso : deux scans intercalés, versos remis dans l'ordre", async ({ page }) => {
  await openTool(page, "duplex");
  await upload(page, ["rectos.pdf", "versos.pdf"]);
  await page.getByRole("button", { name: "Assembler" }).click();
  const { bytes } = await download(page);
  expect((await pdfText(page, bytes)).trim()).toBe("Recto 1 Verso 1 Recto 2 Verso 2 Recto 3 Verso 3");
});

test("pièces jointes : lister, extraire, retirer et ajouter", async ({ page }) => {
  await openTool(page, "attach");
  await upload(page, "attach.pdf");
  await expect(page.locator(".panel")).toContainText("2 pièces jointes");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator(".file", { hasText: "facture.xml" }).getByRole("button", { name: "Enregistrer" }).click()]);
  expect(fs.readFileSync(await dl.path(), "utf8")).toContain("<total>120.00</total>");
  await page.locator(".file", { hasText: "notes.txt" }).getByRole("button", { name: "Retirer" }).click();
  const tmp = path.join(os.tmpdir(), "ajout.csv"); fs.writeFileSync(tmp, "a;b\n1;2\n");
  await page.locator(".panel .dz input[type=file]").setInputFiles(tmp);
  await page.getByRole("button", { name: "Enregistrer le PDF" }).click();
  const { bytes } = await download(page);
  const names = await page.evaluate(async (b64) => Object.keys(await (await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise).getAttachments() || {}), bytes.toString("base64"));
  expect(names.sort()).toEqual(["ajout.csv", "facture.xml"]);
});

test("Markdown en PDF : vrai texte, tableau et signets", async ({ page }) => {
  await openTool(page, "md2pdf");
  await upload(page, "sample.md");
  await expect(page.getByLabel("Texte à convertir")).toHaveValue(/# Rapport de test/);
  await page.getByRole("button", { name: "Créer le PDF" }).click();
  const { name, bytes } = await download(page);
  expect(name).toBe("sample.pdf");
  const text = await pdfText(page, bytes);
  for (const t of ["Rapport de test", "gras", "Deuxième point", "Pomme", "2,50 €", "const x = 42;"]) expect(text).toContain(t);
  expect(text).not.toContain("**");
  const ol = await page.evaluate(async (b64) => (await (await pdfjsLib.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise).getOutline()).map((x) => [x.title, x.items.map((y) => y.title)]), bytes.toString("base64"));
  expect(ol).toEqual([["Rapport de test", ["Liste"]]]);
});

test("lire à voix haute : phrases envoyées à la synthèse vocale dans l'ordre", async ({ page }) => {
  await page.addInitScript(() => { /* synthèse simulée : chaque phrase se termine aussitôt */
    window.__spoken = []; const s = { speaking: false, getVoices: () => [], addEventListener() {}, cancel() {},
      speak(u) { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 5); } };
    Object.defineProperty(window, "speechSynthesis", { value: s, configurable: true });
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  });
  await openTool(page, "speak");
  await upload(page, "table.pdf");
  await page.getByRole("button", { name: "Lire", exact: true }).click();
  await expect(page.getByRole("button", { name: "Lire", exact: true })).toBeVisible({ timeout: 15_000 }); /* lecture terminée */
  const spoken = await page.evaluate(() => window.__spoken);
  expect(spoken.length).toBeGreaterThan(2);
  expect(spoken[0]).toContain("Rapport annuel");
});

test("interface en anglais : pas de texte français dans les nouveaux outils", async ({ page }) => {
  const FR = /[éèàçùêâîôû]|\b(le|la|les|des|du|une|est|pour|avec|sur|dans|vos|votre|vous|ou|et|aux|cette|sans|pas)\b/i;
  const found = [];
  for (const id of ["scanner", "ocr", "crop", "pdf2excel", "pdf2ppt", "bookmarks", "certsign", "verify", "edit", "redact", "blank", "nup", "images", "flatten", "split", "resize", "duplex", "attach", "md2pdf", "speak"]) {
    await page.goto("/?lang=en#" + id);
    await expect(page.locator(".toolhead h1")).toBeVisible();
    const input = page.locator(".dz input[type=file]").first();
    if (/pdf/.test((await input.getAttribute("accept")) || "")) { await input.setInputFiles(FX("table.pdf")); await page.waitForTimeout(1500); }
    const texts = await page.evaluate(() => { const out = []; const skip = (el) => el.closest("[data-notr],textarea,.pg,svg,.file .meta b");
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = tw.nextNode(); n; n = tw.nextNode()) { const t = n.nodeValue.trim(); if (t && n.parentElement && !skip(n.parentElement)) out.push(t); }
      document.querySelectorAll("[placeholder],[title],[aria-label]").forEach((e) => { if (!skip(e)) for (const a of ["placeholder", "title", "aria-label"]) { const v = e.getAttribute(a); if (v) out.push(v); } }); return out; });
    for (const t of texts) if (FR.test(t) && !/table\b|PDF \+/.test(t)) found.push(id + " : " + t);
  }
  expect(found).toEqual([]);
});

test("accessibilité : aucune violation critique (axe-core)", async ({ page }) => {
  const axe = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
  const problems = [];
  for (const id of ["", "scanner", "crop", "certsign", "edit", "redact", "blank", "md2pdf", "attach"]) {
    await page.goto("/#" + id);
    await page.waitForTimeout(300);
    if (id === "edit") { await upload(page, "table.pdf"); await expect(page.locator(".pg").first()).toBeVisible(); }
    if (id === "blank") { await upload(page, "lot3.pdf"); await expect(page.locator(".bpage")).toHaveCount(4); }
    await page.evaluate(axe); /* injecté depuis le test (la CSP de la page interdit les scripts en ligne) */
    const res = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ["violations"] })).violations.filter((v) => v.impact === "critical").map((v) => v.id + " : " + v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")));
    problems.push(...res.map((r) => (id || "accueil") + " → " + r));
  }
  expect(problems).toEqual([]);
});
