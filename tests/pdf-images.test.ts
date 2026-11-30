/**
 * B8 of the QA of 30 Nov 2026: a PDF made under load printed «IMAGEN
 * PRINCIPAL PENDIENTE» over a cover there was. The renderer waits for what
 * the page still reads and for every image, asks again for the ones that
 * fail, and refuses the PDF rather than issue it without one. Needs Chromium
 * (CHROMIUM_PATH; skipped without it).
 */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

import { PdfImagesError, renderPageToPdf } from "../src/infrastructure/pdf/chromium-pdf";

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
    if (url.startsWith("/falla.png")) { response.writeHead(404); return response.end(); }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    const late = "setTimeout(() => { document.querySelector('article').innerHTML = '<img alt=Portada width=200 height=100 src=/portada.png>'; document.querySelector('main').dataset.storedImages = 'ready'; }, 2500)";
    const ready = "document.querySelector('main').dataset.storedImages = 'ready'";
    if (url === "/tardia") return response.end(page("<p>IMAGEN PRINCIPAL PENDIENTE</p>", late));
    if (url === "/lenta") return response.end(page('<img alt="Logotipo" width="200" height="100" src="/lenta.png">', ready));
    if (url === "/reintento") return response.end(page('<img alt="Croquis" width="200" height="100" src="/falla-una-vez.png">', ready));
    if (url === "/rota") return response.end(page('<img alt="Fachada" width="200" height="100" src="/falla.png">', ready));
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

const render = (path: string) => renderPageToPdf({
  path, cookies: [], settleSelector: "main[data-print-document] article",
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

test("an image that cannot be loaded refuses the PDF and says which", { skip }, async () => {
  await assert.rejects(render("/rota"), (error: unknown) => error instanceof PdfImagesError && /«Fachada»/.test(error.message));
  await assert.rejects(render("/no-leida"), (error: unknown) => error instanceof PdfImagesError);
});

test("the refusal reads as the appraiser needs it", () => {
  assert.equal(new PdfImagesError(["Fachada"]).message, "No se pudo cargar la imagen «Fachada», y el PDF no se emite sin ella.");
  assert.match(new PdfImagesError(["A", "B"]).message, /2 imágenes \(«A», «B»\), y el PDF no se emite sin ellas/);
});
