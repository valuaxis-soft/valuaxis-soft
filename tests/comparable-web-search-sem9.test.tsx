/**
 * «Buscar con IA», videos 9.4, 9.5 and 9.10 (3 dic 2026): more listings, only
 * current ones and of the range asked for, never a page of results nor an
 * accessory, the data of a vehicle in its columns, and the history of every
 * market, each search saying what it was for. Every place and listing here is
 * invented.
 */
import "./support/no-ai-key";

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

import { offerFromListing } from "../src/features/valuations/comparable-search/machinery-offers";
import {
  candidateInputOf,
  candidatesToReport,
  comparableFromWebListing,
  isAccessoryTitle,
  isListingPageUrl,
  listingMarks,
  machineryOfListing,
  normalizeWebListings,
  pageAgeDays,
  publishedDetails,
  requestedAreaRange,
  webListingCandidateSchema,
  webListingSearchPrompt,
  type WebListingSearchAnswer,
} from "../src/features/valuations/comparable-search/web-listings";
import { webSearchLimits } from "../src/features/valuations/comparable-search/web-search.service";
import { roundSubject, sameOperation } from "../src/features/valuations/components/calculation/ai-comparable-search";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

type ModelCandidate = WebListingSearchAnswer["candidates"][number];
const NOT_PUBLISHED = {
  street: "", streetNumber: "", subdivision: "", postalCode: "", bedrooms: null, bathrooms: null, halfBaths: null, parking: null, levels: null, floor: "",
  age: null, frontage: null, depth: null, frontCount: null, landUse: "", topography: "", services: "", shape: "", conservation: "", amenities: "",
  contactName: "", agency: "", contactPhone: "", publicationId: "", brand: "", model: "", year: null, mileage: null, hours: null,
} satisfies Partial<ModelCandidate>;
let serial = 0;
const listing = (overrides: Partial<ModelCandidate> = {}): ModelCandidate => ({
  title: "Terreno en Fraccionamiento Inventado", propertyType: "terreno", operation: "venta", landArea: 360, builtArea: null, price: 4_200_000,
  currency: "MXN", neighborhood: "Inventada", municipality: "Villa Ejemplo", state: "Jalisco", addressOrReference: "",
  portal: "Portal Ejemplo", url: `https://portal.example/propiedades/terreno-${100000 + (serial += 1)}.html`, urlKind: "anuncio", pageStatus: "sin_abrir",
  listingDate: "", notes: "", ...NOT_PUBLISHED, ...overrides,
});
const TODAY = "2026-12-03";

/* 1. The search may do more and report more candidates than it shows (9.4.15, 9.5.2, 9.10.4) */

test("9.4: a search of five may search 16 times, open 20 pages and report ten candidates; the appraiser still sees five", () => {
  assert.deepEqual(webSearchLimits(5), { searches: 16, fetches: 20 });
  assert.deepEqual(webSearchLimits(1), { searches: 8, fetches: 8 });
  assert.equal(candidatesToReport(5), 10);
  assert.equal(candidatesToReport(2), 4);
  const answer = { candidates: Array.from({ length: 10 }, () => listing()), marketNote: "" };
  const { candidates, discards } = normalizeWebListings("TERRENO_VENTA", answer, { resultUrls: [], knownUrls: [], count: 5 });
  assert.equal(candidates.length, 5);
  assert.equal(discards.extra, 5);
});

test("9.4: the rules name more portals, ask to open lists to take their listings, and to use the searches before giving fewer", () => {
  const prompt = webListingSearchPrompt({ type: "TERRENO_VENTA", text: "Terrenos en venta en Villa Ejemplo, Jalisco, de 250 a 470 m² de terreno", previous: [], knownUrls: [], count: 5 }, TODAY);
  for (const portal of ["Pincali", "Inmuebles24", "Lamudi", "Propiedades.com", "Vivanuncios", "Mercado Libre", "Acierta Max", "site:pincali.com", "Seminuevos", "Kavak"]) {
    assert.ok(prompt.system.includes(portal), portal);
  }
  assert.match(prompt.system, /ábrela con web_fetch: suele traer las ligas de varios anuncios sueltos/);
  assert.match(prompt.system, /Usa las búsquedas que tienes antes de entregar menos de los pedidos/);
  assert.match(prompt.system, /nunca refacciones, accesorios, partes ni artículos «para» ese modelo/);
  assert.match(prompt.user, /Rango de superficie pedido: de 250 a 470 m²/);
});

/* 2. The range asked for is held by the server (9.4.15: «dentro del rango») */

test("9.4: the range of area of the request is read as the appraiser writes it", () => {
  assert.deepEqual(requestedAreaRange("Terrenos en venta cerca de Av. Inventada No. 3672, C.P. 45237, Villa Ejemplo, de 250 a 470 m² de terreno"), { min: 250, max: 470 });
  assert.deepEqual(requestedAreaRange("casas entre 1,200 y 2,500 m2 de construcción"), { min: 1200, max: 2500 });
  assert.deepEqual(requestedAreaRange("terrenos 5,000-7,000 m²"), { min: 5000, max: 7000 });
  assert.deepEqual(requestedAreaRange("casas de hasta 600 m²"), { min: null, max: 600 });
  assert.deepEqual(requestedAreaRange("terrenos de más de 300 metros cuadrados"), { min: 300, max: null });
  assert.equal(requestedAreaRange("Suzuki Jimny 2021 en venta en Villa Ejemplo"), null);
  assert.equal(requestedAreaRange("terrenos en la colonia Inventada, C.P. 45237"), null);
});

test("9.4: a listing whose area is out of the range asked for is left out; one that does not publish it stays", () => {
  const answer = { candidates: [listing({ landArea: 249 }), listing({ landArea: 250 }), listing({ landArea: 470 }), listing({ landArea: 633 }), listing({ landArea: null })], marketNote: "" };
  const { candidates, discards } = normalizeWebListings("TERRENO_VENTA", answer, { resultUrls: [], knownUrls: [], count: 5, areaRange: { min: 250, max: 470 } });
  assert.deepEqual(candidates.map((item) => item.landArea), [250, 470, null]);
  assert.equal(discards.outOfRange, 2);
});

/* 3. Never expired (9.4.15, 9.10.5) */

test("9.4: the age the search engine gives a result is read in English and Spanish, absolute and relative", () => {
  assert.equal(pageAgeDays("April 30, 2025", TODAY), 582);
  assert.equal(pageAgeDays("2026-11-03", TODAY), 30);
  assert.equal(pageAgeDays("3 days ago", TODAY), 3);
  assert.equal(pageAgeDays("2 months ago", TODAY), 60);
  assert.equal(pageAgeDays("hace 1 año", TODAY), 365);
  assert.equal(pageAgeDays("15 de octubre de 2026", TODAY), 49);
  assert.equal(pageAgeDays(null, TODAY), null);
  assert.equal(pageAgeDays("recently", TODAY), null);
});

test("9.4: a listing nobody could open that the search engine saw last over six months ago, or its portal dated over a year ago, is left out", () => {
  const old = listing({ url: "https://portal.example/propiedades/terreno-633677.html" });
  const fresh = listing({ url: "https://portal.example/propiedades/terreno-633678.html" });
  const oldDate = listing({ listingDate: "2025-06-01" });
  const readOld = listing({ url: "https://portal.example/propiedades/terreno-633679.html" });
  const pages = new Map([["portal.example/propiedades/terreno-633679.html", "Terreno en venta. 360 m². $4,200,000."]]);
  const { candidates, discards } = normalizeWebListings("TERRENO_VENTA", { candidates: [old, fresh, oldDate, readOld], marketNote: "" }, {
    resultUrls: [], knownUrls: [], count: 5, today: TODAY, pages,
    resultAges: { [old.url]: "April 30, 2025", [fresh.url]: "2 weeks ago", [readOld.url]: "January 2, 2025" },
  });
  // The page opened today and showing it is proof enough, however old the result.
  assert.deepEqual(candidates.map((item) => item.url).sort(), [fresh.url, readOld.url].sort());
  assert.equal(discards.stale, 2);
});

test("9.10: a page of results of Mercado Libre, Inmuebles24 or Vivanuncios is not a listing, whatever the model says", () => {
  for (const url of [
    "https://autos.mercadolibre.com.mx/suzuki/jimny/2021/_ITEM*CONDITION_2230581",
    "https://listado.mercadolibre.com.mx/suzuki-jimny-2021",
    "https://www.inmuebles24.com/terrenos-en-venta-en-zapopan.html",
    "https://www.vivanuncios.com.mx/s-venta-terrenos/zapopan/v1c1101l14828p1",
    "https://www.lamudi.com.mx/jalisco/zapopan/terreno/for-sale/",
    "https://www.trovit.com.mx/casas/terreno-zapopan",
  ]) assert.equal(isListingPageUrl(url), true, url);
  for (const url of [
    "https://auto.mercadolibre.com.mx/MLM-3698706116-suzuki-jimny-15-glx-at-_JM",
    "https://terreno.mercadolibre.com.mx/MLM-2201444827-terreno-inventado-_JM",
    "https://www.inmuebles24.com/propiedades/clasificado/vecltein-terreno-inventado-66217369.html",
    "https://www.vivanuncios.com.mx/a-venta-terrenos/zapopan/terreno-inventado/1004567890",
    "https://www.lamudi.com.mx/detalle/41032-73-abcdef",
    "https://portal.example/listado/terrenos",
  ]) assert.equal(isListingPageUrl(url), false, url);
  const { candidates, discards } = normalizeWebListings("INMUEBLE_VENTA", {
    candidates: [listing({ url: "https://autos.mercadolibre.com.mx/suzuki/jimny/2021", landArea: null })], marketNote: "",
  }, { resultUrls: [], knownUrls: [], count: 5 });
  assert.equal(candidates.length, 0);
  assert.equal(discards.listingPage, 1);
});

test("9.10: a list of the portal opened today that shows a listing ranks it above one nobody could check", () => {
  const unseen = listing({ url: "https://auto.mercadolibre.com.mx/MLM-3698706116-auto-inventado-_JM" });
  const listed = listing({ url: "https://www.seminuevos.example/vehicle/autos-inventado-2021/4833886" });
  const read = listing({ url: "https://www.agencia.example/usado/auto-inventado-2021-gris-automatico" });
  const pages = new Map([
    ["seminuevos.example/usados/inventado/2021", "Auto inventado 2021 · $349,900 · 57,000 km · /vehicle/autos-inventado-2021/4833886"],
    ["agencia.example/usado/auto-inventado-2021-gris-automatico", "Auto inventado 2021. Precio $309,999."],
  ]);
  assert.deepEqual(listingMarks(unseen.url), ["3698706116"]);
  assert.deepEqual(listingMarks(read.url), ["auto-inventado-2021-gris-automatico"]);
  const { candidates } = normalizeWebListings("INMUEBLE_VENTA", { candidates: [unseen, listed, read], marketNote: "" }, { resultUrls: [], knownUrls: [], count: 2, pages });
  // The two surest are shown, in the model's order; the one nobody could check waits for a search with fewer.
  assert.deepEqual(candidates.map((item) => item.url), [listed.url, read.url]);
  assert.equal(candidates[0].listedInPage, true);
  assert.equal(candidates[1].pageRead, true);
  const panel = source("src/features/valuations/components/calculation/ai-comparable-search.tsx");
  assert.match(panel, /data-page-listed>Aparece hoy en el listado del portal: abre el anuncio y confírmalo/);
});

/* 4. Never alien (9.10.5: «un portaplacas») */

test("9.10: a part or an accessory offered for a vehicle is left out of a search of machinery; the vehicle itself stays", () => {
  assert.equal(isAccessoryTitle("Portaplacas para Suzuki Jimny 2019-2024"), true);
  assert.equal(isAccessoryTitle("Tapetes Jimny 2021 uso rudo"), true);
  assert.equal(isAccessoryTitle("Juego de rines para Jimny"), true);
  assert.equal(isAccessoryTitle("Suzuki Jimny 2021 GLX rines nuevos"), false);
  assert.equal(isAccessoryTitle("Suzuki Jimny 1.5 GLX transmisión manual"), false);
  assert.equal(isAccessoryTitle("Retroexcavadora inventada 416F 2018"), false);
  const answer = { candidates: [listing({ title: "Portaplacas para Suzuki Jimny", landArea: null }), listing({ title: "Suzuki Jimny 2021 GLX", landArea: null })], marketNote: "" };
  const machinery = normalizeWebListings("INMUEBLE_VENTA", answer, { resultUrls: [], knownUrls: [], count: 5, machinery: true });
  assert.deepEqual(machinery.candidates.map((item) => item.title), ["Suzuki Jimny 2021 GLX"]);
  assert.equal(machinery.discards.foreign, 1);
});

/* 5. The data of a vehicle in its columns (9.10.7 and 9.10.8) */

const JIMNY = listing({
  title: "Suzuki Jimny 1.5 GLX AT", propertyType: "automóvil", landArea: null, price: 369_900, brand: "Suzuki", model: "Jimny 1.5 GLX AT", year: 2021, mileage: 94_900,
  url: "https://auto.mercadolibre.com.mx/MLM-9999999999-auto-inventado-_JM", municipality: "Zapopan", state: "Jalisco",
});

test("9.10: the model gives brand, model, year and km apart, and the result keeps them as numbers and words", () => {
  const { candidates } = normalizeWebListings("INMUEBLE_VENTA", { candidates: [JIMNY], marketNote: "" }, { resultUrls: [], knownUrls: [], count: 5, machinery: true });
  const [found] = candidates;
  assert.deepEqual({ brand: found.brand, model: found.model, year: found.year, mileage: found.mileage, hours: found.hours }, { brand: "Suzuki", model: "Jimny 1.5 GLX AT", year: 2021, mileage: 94_900, hours: null });
  assert.deepEqual(publishedDetails(found), ["brand", "model", "year", "mileage"]);
  // A listing kept before these existed reads as «no publicado», not as a detail.
  const { brand: _b, model: _m, year: _y, mileage: _k, hours: _h, ...before } = found;
  assert.deepEqual(publishedDetails(before as typeof found), []);
  assert.equal(webListingCandidateSchema.parse({ ...before, landArea: null }).year, null);
});

test("9.10: «Crear ofertas» fills Marca, Modelo, Año, Kms, Fecha and Ubicación of the offer, not only its notes", () => {
  const offer = offerFromListing({ ...JIMNY, listingDate: null, contactName: null, agency: null, contactPhone: null, neighborhood: null, reference: null, notes: null, mileage: 94_900, hours: null, amenities: null, brand: "Suzuki", model: "Jimny 1.5 GLX AT", year: 2021 }, 156, 3, TODAY);
  assert.deepEqual(
    { brand: offer.brand, model: offer.model, year: offer.year, hours: offer.hours, date: offer.date, location: offer.location, price: offer.price },
    { brand: "Suzuki", model: "Jimny 1.5 GLX AT", year: "2021", hours: "94,900", date: "03/12/2026", location: "Zapopan, Jalisco", price: 369_900 },
  );
  assert.match(offer.notes, /Fecha de consulta: el anuncio no publica la suya/);
  // A machine measured in hours takes them in the same column.
  assert.equal(offerFromListing({ ...JIMNY, listingDate: "2026-11-20", contactName: null, agency: null, contactPhone: null, neighborhood: null, reference: null, notes: null, mileage: null, hours: 3200 }, null, 0, TODAY).hours, "3,200");
});

test("9.10: the card of the firm's base of a vehicle found with AI keeps its brand, model, year and odometer", () => {
  const shown = (item: ModelCandidate) => candidateInputOf(normalizeWebListings("INMUEBLE_VENTA", { candidates: [item], marketNote: "" }, { resultUrls: [], knownUrls: [] }).candidates[0]);
  const input = shown(JIMNY);
  const card = comparableFromWebListing("INMUEBLE_VENTA", input, TODAY, { key: "AUTOMOVIL", label: "Automóvil", class: "MAQUINARIA" });
  assert.deepEqual(card.machinery, { brand: "Suzuki", model: "Jimny 1.5 GLX AT", year: 2021, condition: null, meterKind: "ODOMETRO", meterReading: 94_900 });
  assert.deepEqual(machineryOfListing({ brand: null, model: null, year: null, mileage: null, hours: 1500, conservation: null }, { key: "EQUIPO" }), {
    brand: null, model: null, year: null, condition: null, meterKind: "HOROMETRO", meterReading: 1500,
  });
  // A real estate card has no machine data.
  assert.equal(comparableFromWebListing("TERRENO_VENTA", shown(listing({ operation: "venta" })), TODAY).machinery, undefined);
});

test("9.10: the results of a vehicle show Año and Kms / horas, not Superficie, $/m² and Zona", () => {
  const panel = source("src/features/valuations/components/calculation/ai-comparable-search.tsx");
  assert.match(panel, /<SortHeader label="Año" column="year"/);
  assert.match(panel, /<SortHeader label="Kms \/ horas" column="meter"/);
  assert.match(panel, /label=\{machinery \? "Ubicación" : "Zona"\}/);
  assert.match(panel, /machinery \? " precio, año, kilometraje u horas de uso y ubicación" : " precio, superficie y ubicación"/);
  assert.doesNotMatch(panel, /label=\{machinery \? "Superficie"/);
});

/* 6. The history: every market, what each search was for, alternate bands (9.5.1, 9.5.9, 9.5.10) */

test("9.5: each search of the history says what was searched, and a listing serves any market of the same operation", () => {
  assert.equal(roundSubject({ type: "TERRENO_VENTA", target: "market", kind: { key: "CASA_HABITACION", label: "Casa habitación", class: "INMUEBLE" } }), "Casas habitación en venta");
  assert.equal(roundSubject({ type: "INMUEBLE_RENTA", target: "market", kind: null }), "Inmuebles construidos en renta");
  assert.equal(roundSubject({ type: "INMUEBLE_VENTA", target: "machinery", kind: null }), "Maquinaria y equipo en venta");
  assert.equal(sameOperation({ type: "TERRENO_VENTA" }, "INMUEBLE_VENTA"), true);
  assert.equal(sameOperation({ type: "INMUEBLE_VENTA" }, "INMUEBLE_RENTA"), false);
  const panel = source("src/features/valuations/components/calculation/ai-comparable-search.tsx");
  assert.match(panel, /Búsqueda \{group\.number\}: \{roundSubject\(group\.round\)\}/);
  assert.match(panel, /hecha desde \{COMPARABLE_TYPE_LABELS\[group\.round\.type\]\}/);
  assert.match(panel, /Lo que se pidió: «\{group\.round\.request\}»/);
  assert.match(panel, /index % 2 \? "bg-muted\/50" : "bg-background"/);
  assert.match(panel, /Historial de búsquedas \{machinery \? "de maquinaria y equipo" : "del avalúo \(todos sus mercados\)"\}/);
  const service = source("src/features/valuations/comparable-search/web-search.service.ts");
  assert.match(service, /webSearchHistory\(valuation\.IdAvaluo, \{ target \}\)/);
});

test("«Buscar con IA» and every other visible text give invented examples, not the town of a real valuation", () => {
  const panel = source("src/features/valuations/components/calculation/ai-comparable-search.tsx");
  assert.match(panel, /"Por ejemplo: terrenos en venta de 5,000 a 7,000 m² cerca del centro de la ciudad"/);
  // A string literal of the app (not a comment nor a name of the engine's profiles) never names Arandas.
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    return entry.isDirectory() ? files(path) : /\.tsx?$/.test(entry.name) ? [path] : [];
  });
  const offenders = files("src").flatMap((path) => readFileSync(path, "utf8").split("\n")
    .filter((line) => !/^\s*(\*|\/\/|\/\*)/.test(line))
    .filter((line) => /(["'`])[^"'`\n]*\barandas\b[^"'`\n]*\1/i.test(line))
    .map((line) => `${path}: ${line.trim()}`));
  assert.deepEqual(offenders, []);
});
