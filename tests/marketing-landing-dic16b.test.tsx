import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AuthShell } from "../src/features/auth/components/auth-shell";
import { APPROACH_MOCKUPS, COMPARABLES } from "../src/features/marketing/components/approach-mockups";
import { DictamenMockup } from "../src/features/marketing/components/dictamen-mockup";
import { SectionHeading } from "../src/features/marketing/components/section-heading";
import {
  AI_TITLE,
  APPROACHES,
  APPROACHES_HEADING,
  BEFORE_AFTER,
  COMPARABLES_TITLE,
  CTA_TITLE,
  DICTAMEN_HEADING,
  DICTAMEN_POINTS,
  FAQ_TITLE,
  FAQS,
  HERO,
  PRICE_HEADING,
  STEPS,
  STEPS_HEADING,
  TEAM_HEADING,
  accentedTitleText,
} from "../src/features/marketing/content";

// The client's second round on the landing (16 Dec 2026, night): his texts go word for word.

const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const content = readFileSync(new URL("../src/features/marketing/content.ts", import.meta.url), "utf8");

test("«Cómo funciona» reads as he rewrote it and has no product mockup under the steps", () => {
  assert.equal(accentedTitleText(STEPS_HEADING.title), "Cuatro pasos, el mismo orden de tu informe.");
  assert.equal(STEPS_HEADING.title[1], "el mismo orden");
  assert.deepEqual(
    STEPS.map((step) => step.title),
    ["Captura o extrae", "Elige comparables", "Calcula los enfoques", "Emite el dictamen"],
  );
  assert.equal(
    STEPS[0].description,
    "Llena el avalúo por secciones, como tu formato de siempre. Pega un anuncio y la IA te propone los datos del comparable para que los revises.",
  );
  assert.equal(
    STEPS[1].description,
    "Busca en tu base de comparables, impórtalos desde Excel, captúralos nuevos o apóyate en la búsqueda con IA para encontrarlos y verificar su información. Ubícalos en el mapa junto al inmueble sujeto.",
  );
  assert.equal(
    STEPS[2].description,
    "Costos de reposición, valor de mercado y valor por capitalización de rentas, con las fórmulas de tus libros. El sistema calcula y avisa; el criterio es tuyo.",
  );
  assert.equal(
    STEPS[3].description,
    "Revisa la vista previa tamaño carta y descarga el PDF con portada, numeración, anexos, croquis y cifra en letras, más una memoria de cálculo que sustente tu avalúo.",
  );

  const start = page.indexOf('id="como-funciona"');
  const section = page.slice(start, page.indexOf("</section>", start));
  assert.ok(start > 0);
  assert.doesNotMatch(section, /Mockup|data-vx-hero/);
  assert.equal(existsSync(new URL("../src/features/marketing/components/hero-mockup.tsx", import.meta.url)), false);
});

test("the market approach no longer speaks of direct or lot-type homologation for buildings", () => {
  const market = APPROACHES.find((approach) => approach.id === "mercado");
  assert.ok(market?.description.startsWith("Homologación de terrenos, inmuebles y rentas."));
  assert.doesNotMatch(content, /directa o con lote tipo/);
});

test("the comparables table of the market approach shows each street and neighbourhood with its figures", () => {
  const html = renderToStaticMarkup(APPROACH_MOCKUPS.mercado());
  assert.match(html, />Ubicación</);
  for (const name of ["Las Arboledas", "Real del Valle", "Lomas del Sur", "Santa Fe Norte", "Los Arcángeles"]) assert.match(html, new RegExp(name));
  assert.match(html, /\$3,762,000\.00/);
  assert.match(html, /\$18,660\.71/);
  // Offer ÷ built area = the unit value in the table, to the cent.
  for (const comparable of COMPARABLES) {
    const unit = Number(comparable.offer.replace(/[$,]/g, "")) / Number(comparable.area);
    assert.equal(`$${unit.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, comparable.unit);
  }
});

test("every section title sets one key word or phrase apart, in the same accent", () => {
  const titles = [
    BEFORE_AFTER.title,
    STEPS_HEADING.title,
    APPROACHES_HEADING.title,
    DICTAMEN_HEADING.title,
    COMPARABLES_TITLE,
    AI_TITLE,
    TEAM_HEADING.title,
    PRICE_HEADING.title,
    FAQ_TITLE,
    CTA_TITLE,
  ];
  for (const title of titles) assert.ok(title[1].length > 0);
  // The approved titles keep their words.
  assert.equal(accentedTitleText(COMPARABLES_TITLE), "Tu base de comparables, por fin en un lugar.");
  assert.equal(accentedTitleText(AI_TITLE), "Pega el anuncio. Revisa. Usa.");
  assert.equal(accentedTitleText(TEAM_HEADING.title), "Para valuadores independientes, despachos y unidades de valuación.");
  assert.equal(accentedTitleText(FAQ_TITLE), "Lo que nos preguntan los valuadores.");
  assert.equal(accentedTitleText(CTA_TITLE), "Tu próximo avalúo, en Valuaxis Soft.");

  const html = renderToStaticMarkup(<SectionHeading id="t" eyebrow="Precio" title={PRICE_HEADING.title} />);
  assert.match(html, /Pagas por avalúo, <span class="[^"]*italic[^"]*var\(--vx-accent,var\(--brand\)\)[^"]*">sin suscripción<\/span> o cargos extras\./);
  // Plain titles are gone: every heading goes through the accent.
  assert.doesNotMatch(page, /<SectionHeading[^>]*title="/);
});

test("team, price and FAQ read as he wrote them", () => {
  assert.equal(
    TEAM_HEADING.lead,
    "Trabaja solo o con tu equipo, ajusta el avalúo a tu forma de trabajar. Tu información es confidencial y está respaldada.",
  );
  assert.equal(accentedTitleText(PRICE_HEADING.title), "Pagas por avalúo, sin suscripción o cargos extras.");
  assert.doesNotMatch(page + content, /Nada más\./);
  const excel = FAQS.find((faq) => faq.question === "¿Los cálculos son los mismos que en mis libros de Excel?");
  assert.equal(
    excel?.answer,
    "El motor de cálculo se validó contra los libros de Excel de un despacho de valuación: homologación, costos, ingresos, regresión lineal múltiple y programación por metas.",
  );
  assert.doesNotMatch(content, /al centavo|Donde un libro tenía un error/);
});

test("the dictamen shows its cover, the market tables and the croquis, with his paragraph", () => {
  assert.equal(accentedTitleText(DICTAMEN_HEADING.title), "Un dictamen que se ve como lo firmarías.");
  assert.equal(
    DICTAMEN_HEADING.lead,
    "Revisa la vista previa tamaño carta mientras capturas y descarga el PDF cuando esté listo. Lo que se imprime es tu dictamen valuatorio; el soporte lo tendrás en tu memoria de cálculo. Mapas de navegación y croquis se plasman como imágenes en el avalúo.",
  );
  assert.deepEqual(
    DICTAMEN_POINTS.map((point) => point.title),
    ["Numeración automática", "Croquis de ubicación", "Anexos y fotografías", "Cifra en letras y firmas", "Memoria de cálculo", "Tu identidad"],
  );
  const html = renderToStaticMarkup(<DictamenMockup />);
  // Cover
  assert.match(html, /DICTAMEN VALUATORIO/);
  assert.match(html, /DATOS DEL INMUEBLE/);
  assert.match(html, /VALOR COMERCIAL DEL INMUEBLE/);
  // Calculation tables
  assert.match(html, /X\.2 HOMOLOGACIÓN/);
  assert.match(html, /\$17,794\.27/);
  assert.match(html, /VALOR COMPARATIVO DE MERCADO/);
  // Croquis with north arrow, subject and comparables
  assert.match(html, /MICROLOCALIZACIÓN/);
  assert.match(html, />N<\/text>/);
  assert.match(html, /Inmueble sujeto/);
  assert.match(html, /Calle Fresno, Las Arboledas/);
  // Nothing from outside: the only image is the local cover photo.
  assert.doesNotMatch(html, /src="https?:/);
});

test("the sign-in panel carries the landing's headline", () => {
  const html = renderToStaticMarkup(
    <AuthShell>
      <p>Formulario</p>
    </AuthShell>,
  );
  assert.ok(html.includes(`${HERO.headline} <span class="font-medium text-brand-sky italic">${HERO.accent}</span>.`));
  assert.doesNotMatch(html, /Del comparable al dictamen/);
});
