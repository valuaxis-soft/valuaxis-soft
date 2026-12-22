import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { APPROACH_MOCKUPS } from "../src/features/marketing/components/approach-mockups";
import { HeroCovers } from "../src/features/marketing/components/hero-covers";

// The client opened the landing from his Instagram ad on an Android phone
// (21 Dec 2026): the approaches' tables were cut at the right edge and the
// hero's side covers by the screen. On a phone the tables read as records and
// the fan stays inside; from `sm` up nothing changes.

const motion = readFileSync(new URL("../src/app/motion.css", import.meta.url), "utf8");

test("every approach table prints whole from sm up and as stacked records on a phone", () => {
  for (const [id, Mockup] of Object.entries(APPROACH_MOCKUPS)) {
    const html = renderToStaticMarkup(<Mockup />);
    const tables = html.match(/<table class="hidden [^"]*sm:table/g) ?? [];
    const stacked = html.match(/data-stacked-table="" class="[^"]*sm:hidden/g) ?? [];
    assert.ok(tables.length > 0, id);
    assert.equal(stacked.length, tables.length, `${id}: one stacked reading per table`);
  }
});

test("a phone's record keeps every figure of the row, with the result across the bottom", () => {
  const html = renderToStaticMarkup(<APPROACH_MOCKUPS.costos />);
  const stacked = html.slice(html.indexOf("data-stacked-table"));
  for (const figure of ["240.00", "5,400.00", "0.97", "5,238.00", "$1,257,120.00", "Casa habitación, 2 niveles, calidad media", "$48,384.00", "$94,534.00"]) {
    assert.ok(stacked.includes(figure), figure);
  }
  assert.match(html, /Fracción 1/);
  assert.match(html, /Ref\. T-1/);
});

test("only Bravo Armejo's table scrolls on a phone, from its pinned first column, with a fade tied to the scroll", () => {
  const html = renderToStaticMarkup(<APPROACH_MOCKUPS.ingresos />);
  assert.equal((html.match(/class="grid gap-2 p-3 min-w-\(--vx-sheet-min\)"/g) ?? []).length, 1);
  assert.match(html, /aria-label="Tabla de Bravo Armejo"[^>]*>\s*<div class="grid gap-2 p-3 min-w-\(--vx-sheet-min\)"/);
  assert.match(html, /sticky left-0/);
  assert.match(html, /vx-scroll-fade/);
  assert.match(motion, /\.vx-scroll-fade \{\s*opacity: 0;/);
  assert.match(motion, /animation-timeline: --vx-sheet;/);
  const market = renderToStaticMarkup(<APPROACH_MOCKUPS.mercado />);
  assert.doesNotMatch(market, /p-3 min-w-\(--vx-sheet-min\)/);
  assert.match(market, /sm:min-w-\(--vx-sheet-min\)/);
});

test("the boxes of values go two by two on a phone", () => {
  const html = renderToStaticMarkup(<APPROACH_MOCKUPS.costos />);
  assert.match(html, /grid grid-cols-2 gap-1\.5 sm:grid-cols-\[repeat\(var\(--vx-boxes\),minmax\(0,1fr\)\)\]/);
});

test("the hero's fan is tighter on a phone and keeps its desktop placement from sm up", () => {
  const html = renderToStaticMarkup(<HeroCovers />);
  const fan = html.slice(html.indexOf("data-hero-fan"));
  assert.match(fan, /left-\[3%\] w-\[50%\] -rotate-\[5deg\][^"]*sm:left-0 sm:w-\[56%\] sm:-rotate-\[9deg\]/);
  assert.match(fan, /right-\[3%\] w-\[50%\] rotate-\[5deg\][^"]*sm:right-0 sm:w-\[56%\] sm:rotate-\[9deg\]/);
  assert.match(fan, /w-\[56%\] -translate-x-1\/2[^"]*sm:left-\[42%\] sm:w-\[60%\]/);
});
