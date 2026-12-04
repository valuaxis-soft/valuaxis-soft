/**
 * «Buscar con IA» after the QA of 4 dic 2026 (videos 9.4 and 9.10): a car sold,
 * a 404 or a listing that leads to the list of results is not proposed when the
 * search can tell; one nobody could read is never chosen without the appraiser
 * confirming it; five of five come from several portals; and a vehicle's search
 * speaks of vehicles. Every place, portal and listing here is invented.
 */
import "./support/no-ai-key";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  MERCADO_LIBRE_OLD_ITEM,
  comparableFromWebListing,
  candidateInputOf,
  isOldMercadoLibreListing,
  normalizeWebListings,
  pageSaysUnpublished,
  perPortalLimit,
  pickAcrossPortals,
  suggestedMachinerySearchText,
  webListingSearchPrompt,
  type WebListingSearchAnswer,
} from "../src/features/valuations/comparable-search/web-listings";
import { needsLiveConfirmation } from "../src/features/valuations/components/calculation/ai-comparable-search";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

type ModelCandidate = WebListingSearchAnswer["candidates"][number];
const NOT_PUBLISHED = {
  street: "", streetNumber: "", subdivision: "", postalCode: "", bedrooms: null, bathrooms: null, halfBaths: null, parking: null, levels: null, floor: "",
  age: null, frontage: null, depth: null, frontCount: null, landUse: "", topography: "", services: "", shape: "", conservation: "", amenities: "",
  contactName: "", agency: "", contactPhone: "", publicationId: "", brand: "", model: "", year: null, mileage: null, hours: null,
} satisfies Partial<ModelCandidate>;
let serial = 0;
const listing = (overrides: Partial<ModelCandidate> = {}): ModelCandidate => ({
  title: "Auto Inventado 2021", propertyType: "automóvil", operation: "venta", landArea: null, builtArea: null, price: 349_900,
  currency: "MXN", neighborhood: "", municipality: "Villa Ejemplo", state: "Jalisco", addressOrReference: "",
  portal: "Portal Ejemplo", url: `https://autos.example/vehicle/auto-inventado-2021/${4_800_000 + (serial += 1)}`, urlKind: "anuncio", pageStatus: "sin_abrir",
  listingDate: "", notes: "", ...NOT_PUBLISHED, brand: "Marca Inventada", model: "Modelo X", year: 2021, ...overrides,
});
const answer = (candidates: ModelCandidate[]) => ({ candidates, marketNote: "" });
const TODAY = "2026-12-04";

/* 1. Sold, 404 and lists are not proposed when the search can tell (9.10.5) */

test("9.10.5: a page that says the car is in its new owner's hands, or sold, says it is no longer published", () => {
  assert.equal(pageSaysUnpublished("¡Lo sentimos! Este vehículo ya está en manos de su nuevo dueño."), true);
  assert.equal(pageSaysUnpublished("Este auto ya fue vendido. Mira otros parecidos."), true);
  assert.equal(pageSaysUnpublished("This vehicle has been sold"), true);
  // A page that sells, or lists «los más vendidos», is not one that says it was sold.
  assert.equal(pageSaysUnpublished("Auto Inventado 2021 · $349,900 · Los autos más vendidos del año"), false);
  const sold = listing();
  const { candidates, discards } = normalizeWebListings("INMUEBLE_VENTA", answer([sold]), {
    resultUrls: [], knownUrls: [], count: 5, machinery: true,
    pages: new Map([[sold.url.replace("https://", ""), "Auto Inventado 2021. Este vehículo ya está en manos de su nuevo dueño."]]),
  });
  assert.equal(candidates.length, 0);
  assert.equal(discards.unpublished, 1);
});

test("9.10.5: a listing whose page answered from the list of results, or from another listing, is gone", () => {
  const toList = listing({ url: "https://auto.portal.example/item/MLM-3712345678-auto-inventado-_JM" });
  const toOther = listing({ url: "https://autos.example/vehicle/auto-inventado-2021/4833886" });
  const same = listing({ url: "https://agencia.example/usado/auto-inventado-2021-gris" });
  const redirects = new Map([
    [toList.url, "https://listado.mercadolibre.com.mx/auto-inventado-4x4"],
    [toOther.url, "https://autos.example/vehicle/auto-inventado-2022/4999999"],
    [same.url, "https://agencia.example/usado/auto-inventado-2021-gris?ref=search"],
  ]);
  const pages = new Map([
    ["listado.mercadolibre.com.mx/auto-inventado-4x4", "Auto inventado 4x4: 31 resultados"],
    ["autos.example/vehicle/auto-inventado-2022/4999999", "Otro auto, 2022"],
    ["agencia.example/usado/auto-inventado-2021-gris?ref=search", "Auto Inventado 2021 gris. Precio $349,900."],
  ]);
  const { candidates, discards } = normalizeWebListings("INMUEBLE_VENTA", answer([toList, toOther, same]), {
    resultUrls: [], knownUrls: [], count: 5, machinery: true, redirects, pages,
  });
  assert.equal(discards.gone, 2);
  // The page that answered from an address of its own, with tracking words added, is still the listing, read and published.
  assert.deepEqual(candidates.map((item) => [item.url, item.pageRead]), [[same.url, true]]);
});

test("9.10.5: an error opening a listing of a site that opened other pages is a page that no longer exists; of a site that opens none, it is unknown", () => {
  const gone = listing({ url: "https://www.agencia.example/usado/auto-inventado-2020-rojo" });
  const blocked = listing({ url: "https://www.seminuevos.example/vehicle/auto-inventado-2022/4742999" });
  const { candidates, discards } = normalizeWebListings("INMUEBLE_VENTA", answer([gone, blocked]), {
    resultUrls: [], knownUrls: [], count: 5, machinery: true,
    pages: new Map([["agencia.example/seminuevos/auto-inventado", "Auto Inventado: 12 autos"]]),
    fetchFailures: [
      { url: gone.url, error: "url_not_accessible" },
      { url: blocked.url, error: "url_not_accessible" },
      { url: "https://www.seminuevos.example/usados/auto-inventado", error: "url_not_accessible" },
    ],
  });
  assert.equal(discards.gone, 1);
  assert.deepEqual(candidates.map((item) => item.url), [blocked.url]);
  assert.equal(candidates[0].pageRead, false);
});

test("9.10.5: a Mercado Libre vehicle published years ago is left out of a search of machinery; a recent one, or a house, stays", () => {
  assert.equal(MERCADO_LIBRE_OLD_ITEM, 3_000_000_000);
  // The three cars of the QA: sold, 404 and a list.
  for (const number of ["912215145", "1333860421", "1333350217"]) {
    assert.equal(isOldMercadoLibreListing(`https://auto.mercadolibre.com.mx/MLM-${number}-auto-inventado-_JM`), true, number);
  }
  assert.equal(isOldMercadoLibreListing("https://auto.mercadolibre.com.mx/MLM-3698706116-auto-inventado-_JM"), false);
  assert.equal(isOldMercadoLibreListing("https://autos.example/MLM-1333860421"), false);
  const old = listing({ url: "https://auto.mercadolibre.com.mx/MLM-1333860421-auto-inventado-_JM" });
  const recent = listing({ url: "https://auto.mercadolibre.com.mx/MLM-3698706116-auto-inventado-_JM" });
  const machinery = normalizeWebListings("INMUEBLE_VENTA", answer([old, recent]), { resultUrls: [], knownUrls: [], count: 5, machinery: true });
  assert.deepEqual(machinery.candidates.map((item) => item.url), [recent.url]);
  assert.equal(machinery.discards.stale, 1);
  const house = listing({ url: "https://casa.mercadolibre.com.mx/MLM-1333860421-casa-inventada-_JM", propertyType: "casa", builtArea: 180 });
  assert.equal(normalizeWebListings("INMUEBLE_VENTA", answer([house]), { resultUrls: [], knownUrls: [], count: 5 }).candidates.length, 1);
});

/* 2. Never chosen without being seen (9.10.5) */

test("9.10.5: a listing whose page nobody read must be opened and confirmed before it becomes a card or an offer", () => {
  assert.equal(needsLiveConfirmation({ pageRead: false }), true);
  assert.equal(needsLiveConfirmation({ pageRead: true }), false);
  const panel = source("src/features/valuations/components/calculation/ai-comparable-search.tsx");
  // The hook does not let it be chosen, nor sent by «Crear fichas» or «Crear ofertas», until it is confirmed.
  assert.match(panel, /\(!needsLiveConfirmation\(candidate\) \|\| liveConfirmed\.has\(candidate\.key\)\)/);
  assert.match(panel, /Lo abrí y sigue publicado/);
  assert.match(panel, /No se pudo confirmar que siga publicado: puede estar vendido, vencido o llevar a un listado/);
  assert.match(panel, /data-confirm-live/);
  assert.match(panel, /se eligen solo después de abrirlos y marcar «Lo abrí y sigue publicado»/);
  const create = /const createMachinery = useCallback[\s\S]*?selected\.has\(candidate\.key\) && usableHere\(candidate\)/;
  assert.match(panel, create);
});

/* 3. Five of five, and from several portals (9.10.4, 9.4.15, 9.5.2) */

test("9.4.15: five listings come from three portals at most per portal while others have listings published", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(perPortalLimit), [1, 1, 2, 2, 3]);
  const ofSite = (site: string, pageRead: boolean, listedInPage = false) => ({ url: `https://${site}/anuncio-${(serial += 1)}`, pageRead, listedInPage });
  // Six of one portal opened, two of others opened: three and two.
  const opened = [...Array.from({ length: 6 }, () => ofSite("propiedades.example", true)), ofSite("icasas.example", true), ofSite("inmobiliaria.example", true)];
  assert.deepEqual(pickAcrossPortals(opened, 5), [0, 1, 2, 6, 7]);
  // Four opened of one portal and two nobody read of others: the four published stay, one of another portal completes.
  const mixed = [...Array.from({ length: 4 }, () => ofSite("kavak.example", true)), ofSite("seminuevos.example", false), ofSite("autocosmos.example", false)];
  assert.deepEqual(pickAcrossPortals(mixed, 5), [0, 1, 2, 3, 4]);
  // One a list of the portal shows today goes before one nobody could check.
  const listed = [ofSite("a.example", false), ofSite("b.example", false, true)];
  assert.deepEqual(pickAcrossPortals(listed, 1), [1]);
});

test("9.4.15: normalizing a search spreads the five shown across portals, in the model's order", () => {
  const sameSite = Array.from({ length: 6 }, (_, index) => listing({ url: `https://propiedades.example/terreno-${index}`, propertyType: "terreno", landArea: 400 }));
  const others = [listing({ url: "https://icasas.example/terreno-a", propertyType: "terreno", landArea: 410 }), listing({ url: "https://casasyterrenos.example/terreno-b", propertyType: "terreno", landArea: 420 })];
  const all = [...sameSite, ...others];
  const pages = new Map(all.map((item) => [item.url.replace("https://", ""), "Terreno en venta, 400 m²"]));
  const { candidates, discards } = normalizeWebListings("TERRENO_VENTA", answer(all), { resultUrls: [], knownUrls: [], count: 5, pages });
  assert.deepEqual(candidates.map((item) => new URL(item.url).hostname), ["propiedades.example", "propiedades.example", "propiedades.example", "icasas.example", "casasyterrenos.example"]);
  assert.equal(discards.extra, 3);
});

test("9.10.4 and 9.5.2: the rules ask to report the listings a list shows, to spread them across portals, and where cars can be read", () => {
  const prompt = webListingSearchPrompt({ type: "INMUEBLE_VENTA", target: "machinery", text: "Auto Inventado 2019 a 2022 en venta en Jalisco", previous: [], knownUrls: [], count: 5 }, TODAY);
  assert.match(prompt.system, /se reporta aunque no abras su página \(pageStatus "sin_abrir"\); no lo dejes fuera por eso/);
  assert.match(prompt.system, /Reparte los candidatos entre varios portales y sitios; no reportes más de la mitad de un mismo portal/);
  assert.match(prompt.system, /Kavak, Autocosmos y los sitios de agencias sí se dejan abrir/);
  assert.match(prompt.system, /nunca uno cuyo resultado diga vendido, no disponible o finalizado/);
  assert.match(prompt.system, /en Kavak la de cada auto lleva su número \(…\/mx\/usado\/suzuki-jimny-15_glx_4wd-suv-2021\?id=565294\)/);
  const gateway = source("src/infrastructure/ai/anthropic-gateway.ts");
  // A list of a portal came cut inside its menus at 6,000.
  assert.match(gateway, /const FETCH_MAX_CONTENT_TOKENS = 20_000;/);
});

/* 4. A vehicle's search speaks of vehicles (9.10.8) */

test("9.10.8: the seller of a car is «Anunciante», never «Inmobiliaria», and the refinement and the few-results notice speak of vehicles", () => {
  const car = normalizeWebListings("INMUEBLE_VENTA", answer([listing({ contactName: "Persona Inventada", agency: "Autos Inventados del Centro" })]), {
    resultUrls: [], knownUrls: [], count: 5, machinery: true,
  }).candidates[0];
  const card = comparableFromWebListing("INMUEBLE_VENTA", candidateInputOf(car), TODAY, { key: "AUTOMOVIL", label: "Automóvil", class: "MAQUINARIA" });
  assert.match(card.notes ?? "", /Anunciante: Autos Inventados del Centro/);
  assert.doesNotMatch(card.notes ?? "", /Inmobiliaria/);
  const panel = source("src/features/valuations/components/calculation/ai-comparable-search.tsx");
  assert.match(panel, /machinery && key === "agency" \? "Anunciante"/);
  assert.match(panel, /"Opcional: también de 2018, o en Michoacán y Guanajuato\. Vacío, busca más de lo mismo\."/);
  assert.match(panel, /amplía los años, los modelos parecidos o la zona/);
  const service = source("src/features/valuations/comparable-search/web-search.service.ts");
  // The kind the panel starts with: the machine's name, else what the valuation appraises (Automóvil).
  assert.match(service, /\[item\.name, essence\]\.flatMap/);
});

test("9.10.8: the request the panel starts with names the car once, without repeating its brand and model", () => {
  const subject = { propertyType: null, neighborhood: null, municipality: "Villa Ejemplo", state: "Jalisco", address: null, area: null, landUse: null };
  const text = suggestedMachinerySearchText("INMUEBLE_VENTA", subject, { name: "Marca Inventada Modelo", brand: "Marca Inventada", model: "Modelo GLX", year: "2021" });
  assert.match(text, /^Marca Inventada Modelo GLX año 2021 en venta en Villa Ejemplo, Jalisco o en el resto de México/);
});

test("9.10.4: a listing whose address a list opened today writes as is counts as found by the search", () => {
  const fromList = listing({ url: "https://www.autos.example/Publications/Clasified?id=3001431" });
  const written = listing({ url: "https://www.autos.example/Publications/Clasified?id=3009999" });
  const { candidates } = normalizeWebListings("INMUEBLE_VENTA", answer([fromList, written]), {
    resultUrls: [], knownUrls: [], count: 5, machinery: true,
    pages: new Map([["autos.example/auto/usado/auto-inventado", "[Auto Inventado 2022](https://www.autos.example/Publications/Clasified?id=3001431) $369,000"]]),
  });
  assert.deepEqual(candidates.map((item) => item.urlConfirmed), [true, false]);
});
