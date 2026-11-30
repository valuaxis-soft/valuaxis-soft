/**
 * B8 of the QA of 30 Nov 2026: a PDF made under load printed «IMAGEN
 * PRINCIPAL PENDIENTE» over a cover there was. The renderer waits for what
 * the page still reads and for every image, asks again for the ones that
 * fail, refuses the PDF while one may still load, and makes it
 * without those that are gone only when asked. Needs Chromium
 * (CHROMIUM_PATH; skipped without it).
 */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

import { failsForGood } from "../src/features/valuations/services/missing-images";
import { PdfImagesError, PdfMissingImagesError, localImageFile, readsLocalImages, renderPageToPdf } from "../src/infrastructure/pdf/chromium-pdf";

const skip = !process.env.CHROMIUM_PATH;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

let server: Server;
const asked: string[] = [];
const internalUrl = process.env.INTERNAL_APP_URL;

/** The document as it opens under load: the cover arrives a while after, and some images are slow, fail once or always. */
const page = (body: string, script = "") => `<!doctype html><main data-print-document data-stored-images="loading"><article>${body}</article></main><script>${script}</script>`;

before(async () => {
  server = createServer((request, response) => {
    const url = request.url ?? "";
    asked.push(url);
    const image = (delay: number) => setTimeout(() => { response.writeHead(200, { "content-type": "image/png" }); response.end(PNG); }, delay);
    if (url.startsWith("/lenta.png")) return image(2_500);
    if (url.startsWith("/portada.png")) return image(1_500);
    if (url.startsWith("/falla-una-vez.png") && asked.filter((item) => item.startsWith("/falla-una-vez.png")).length === 1) { response.writeHead(503); return response.end(); }
    if (url.startsWith("/falla-una-vez.png")) return image(0);
    if (url.startsWith("/corrupta.png")) { response.writeHead(200, { "content-type": "image/png" }); return response.end("no es una imagen"); }
    if (url.startsWith("/error.png")) { response.writeHead(502); return response.end(); }
    if (url.startsWith("/cortada.png")) { request.socket.destroy(); return undefined; }
    if (url.startsWith("/falla.png")) { response.writeHead(404); return response.end(); }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    const late = "setTimeout(() => { document.querySelector('article').innerHTML = '<img alt=Portada width=200 height=100 src=/portada.png>'; document.querySelector('main').dataset.storedImages = 'ready'; }, 2500)";
    const ready = "document.querySelector('main').dataset.storedImages = 'ready'";
    if (url === "/tardia") return response.end(page("<p>IMAGEN PRINCIPAL PENDIENTE</p>", late));
    if (url === "/lenta") return response.end(page('<img alt="Logotipo" width="200" height="100" src="/lenta.png">', ready));
    if (url === "/reintento") return response.end(page('<img alt="Croquis" width="200" height="100" src="/falla-una-vez.png">', ready));
    if (url === "/rota") {
      return response.end(page(`<header data-document-preview-header></header><section data-document-section="FOTOGRAFÍAS"><img alt="Fachada" width="200" height="100" src="/falla.png">
        <img alt="Corrupta" src="/corrupta.png"><img alt="Incrustada" src="data:image/png;base64,AAAA"><header data-document-preview-header><img alt="Logotipo" src="/falla.png?logo"></header></section><div><img alt="Fachada" src="/falla.png"></div>`, ready));
    }
    if (url === "/caida") return response.end(page('<img alt="Fachada" width="200" height="100" src="/error.png"><img alt="Otra" src="/falla.png">', ready));
    if (url === "/sin-respuesta") return response.end(page('<img alt="Fachada" width="200" height="100" src="/cortada.png">', ready));
    if (url === "/no-leida") return response.end(page("<p>x</p>", "document.querySelector('main').dataset.storedImages = 'failed'"));
    response.end("");
    return undefined;
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.INTERNAL_APP_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  if (internalUrl === undefined) delete process.env.INTERNAL_APP_URL;
  else process.env.INTERNAL_APP_URL = internalUrl;
  server.close();
});

const render = async (path: string, withoutMissingImages?: boolean) => (await print(path, withoutMissingImages)).pdf;
const print = (path: string, withoutMissingImages?: boolean) => renderPageToPdf({
  path, withoutMissingImages, cookies: [], settleSelector: "main[data-print-document] article",
  pendingSelector: 'main[data-print-document][data-stored-images="loading"]',
  failedSelector: 'main[data-print-document][data-stored-images="failed"]',
});

test("the cover that arrives late is in the PDF, not what shows in its place", { skip }, async () => {
  const pdf = await render("/tardia");
  assert.ok(asked.some((url) => url.startsWith("/portada.png")), "the cover was loaded before printing");
  assert.match(pdf.toString("latin1"), /\/Subtype\s*\/Image/);
});

test("a slow logo is waited for, and an image that failed is asked for again", { skip }, async () => {
  assert.match((await render("/lenta")).toString("latin1"), /\/Subtype\s*\/Image/);
  assert.match((await render("/reintento")).toString("latin1"), /\/Subtype\s*\/Image/);
  assert.ok(asked.filter((url) => url.startsWith("/falla-una-vez.png")).length >= 2);
});

test("an image that may still load refuses the PDF, to try again, whatever was chosen", { skip }, async () => {
  for (const path of ["/caida", "/sin-respuesta", "/no-leida"]) {
    for (const without of [false, true]) {
      await assert.rejects(render(path, without), (error: unknown) => error instanceof PdfImagesError && /Inténtalo de nuevo/.test(error.message), `${path} ${without}`);
    }
  }
});

test("an image that is gone or corrupt is named with its section, and the PDF is made without it only if asked", { skip }, async () => {
  await assert.rejects(render("/rota"), (error: unknown) => {
    assert.ok(error instanceof PdfMissingImagesError);
    assert.deepEqual(error.images, [
      { name: "Fachada", section: "FOTOGRAFÍAS" }, { name: "Corrupta", section: "FOTOGRAFÍAS" }, { name: "Incrustada", section: "FOTOGRAFÍAS" },
      { name: "Logotipo", section: "Encabezado" },
    ]);
    return true;
  });
  const { pdf, missingImages } = await print("/rota", true);
  assert.deepEqual(missingImages.map((image) => image.name), ["Fachada", "Corrupta", "Incrustada", "Logotipo"]);
  assert.ok(pdf.length > 1_000);
  const { missingImages: none } = await print("/lenta", true);
  assert.deepEqual(none, []);
});

test("what is gone for good and what may pass", () => {
  for (const outcome of [404, 410, 403, 400, 200, "blocked"] as const) assert.equal(failsForGood(outcome, "http://x/a.png"), true, String(outcome));
  for (const outcome of [500, 502, 503, 408, 429, 401, "network", undefined] as const) assert.equal(failsForGood(outcome, "http://x/a.png"), false, String(outcome));
  assert.equal(failsForGood(undefined, "data:image/png;base64,xx"), true);
});

test("the messages read as the appraiser needs them", () => {
  const images = [{ name: "Fachada", section: "FOTOGRAFÍAS" }];
  assert.equal(new PdfImagesError(images).message, "No se alcanzó a cargar una imagen («Fachada» (FOTOGRAFÍAS)), y el PDF no se emite incompleto. Inténtalo de nuevo en un momento.");
  assert.equal(new PdfMissingImagesError(images).message, "Una imagen ya no está disponible: «Fachada» (FOTOGRAFÍAS).");
  assert.match(new PdfMissingImagesError([...images, { name: "Logotipo", section: "" }]).message, /^2 imágenes ya no están disponibles: .*, «Logotipo»\.$/);
});

test("images are read from disk only for a renderer on this machine without a bucket, and only stored images", () => {
  assert.equal(readsLocalImages("http://localhost:3000", "local"), true);
  assert.equal(readsLocalImages("http://127.0.0.1:3000", "s3"), false);
  assert.equal(readsLocalImages("https://valuaxis.com", "local"), false);
  assert.ok(localImageFile("/organizaciones/a/logo.png")?.file.endsWith("public/organizaciones/a/logo.png"));
  assert.equal(localImageFile("/organizaciones/../../.env"), null);
  assert.equal(localImageFile("/organizaciones/%2e%2e/a.png"), null);
  assert.equal(localImageFile("/uploads/a.html"), null);
  assert.equal(localImageFile("/api/archivos/imagen"), null);
});
