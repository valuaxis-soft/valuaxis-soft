/**
 * Video 10.3 (8 Dec 2026): «intercálenos de color porque me pierdo». The
 * editor's blocks alternate white and soft blue, the first subbloque of a
 * block takes the other tone and its siblings alternate, and a frame nested
 * in a surface (a table, the conclusion boxes) takes the other one again.
 * Video 10.2 (14:47): the hidden sections go to the end of the tab strip,
 * and only there.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { Tabs } from "../src/components/ui/tabs";
import { BlockEditorCard } from "../src/features/valuations/components/editor/section-editor";
import { blockTone, siblingTone, SurfaceToneProvider, useNestedTone, useSurfaceTone } from "../src/features/valuations/components/editor/surface-tone";
import { resequenceSections, sectionDisplayName, sectionsInTabOrder } from "../src/features/valuations/components/workspace/model/section-numbering";
import { SectionDndContainer } from "../src/features/valuations/components/workspace/section-dnd-container";
import type { AppSection, Block } from "../src/features/valuations/model";

test("los bloques alternan blanco y azul, y los subbloques empiezan con el otro tono", () => {
  assert.deepEqual([0, 1, 2, 3].map(blockTone), ["plain", "tint", "plain", "tint"]);
  assert.deepEqual([0, 1, 2].map((index) => siblingTone("plain", index)), ["tint", "plain", "tint"]);
  assert.deepEqual([0, 1, 2].map((index) => siblingTone("tint", index)), ["plain", "tint", "plain"]);
});

function Probe() {
  return <i data-here={useSurfaceTone()} data-nested={useNestedTone()} />;
}

test("la tarjeta del bloque pinta su tono y lo que lleva dentro toma el otro", () => {
  for (const tone of ["plain", "tint"] as const) {
    const html = renderToStaticMarkup(<BlockEditorCard cardRef={() => undefined} tone={tone}><Probe /></BlockEditorCard>);
    assert.match(html, new RegExp(`data-surface-tone="${tone}"`));
    assert.match(html, tone === "plain" ? /class="[^"]*\bbg-card\b/ : /class="[^"]*\bbg-surface-tint\b/);
    assert.match(html, new RegExp(`data-here="${tone}" data-nested="${tone === "plain" ? "tint" : "plain"}"`));
  }
  assert.match(renderToStaticMarkup(<SurfaceToneProvider tone="tint"><Probe /></SurfaceToneProvider>), /data-nested="plain"/);
});

test("los marcos de las tablas y de los recuadros toman el otro tono; los subbloques ya no pintan su azul con transparencia", () => {
  for (const file of ["table-editor.tsx", "conclusion-boxes-editor.tsx"]) {
    const source = readFileSync(`src/features/valuations/components/editor/${file}`, "utf8");
    assert.match(source, /useNestedTone\(\)/, file);
    assert.match(source, /SURFACE_TONE_CLASS\[/, file);
  }
  const apartado = readFileSync("src/features/valuations/components/editor/apartado-editor.tsx", "utf8");
  assert.match(apartado, /siblingTone\(useSurfaceTone\(\), siblingIndex\)/);
  assert.doesNotMatch(apartado, /bg-brand\/\[0\.07\]/);
});

const block = (id: string): Block => ({
  id, title: id.toUpperCase(), sectionLabel: "", enabled: true, required: false,
  concepts: [{ id: `${id}-c`, label: "Dato", value: "1", enabled: true }], apartados: [], tables: [], images: [],
});
const section = (id: string, enabled = true): AppSection =>
  ({ id, label: "", title: id.toUpperCase(), sourceFile: "", enabled, required: false, blocks: [block(`${id}-b`)] });

test("las secciones ocultas van al final de las pestañas; el documento y su numeración no cambian", () => {
  const sections = resequenceSections([section("datos"), section("planos", false), section("terreno"), section("croquis", false), section("conclusion")]);
  assert.deepEqual(sectionsInTabOrder(sections).map((item) => item.id), ["datos", "terreno", "conclusion", "planos", "croquis"]);
  // The document keeps its order and the numbers skip the hidden ones, as before.
  assert.deepEqual(sections.map((item) => item.id), ["datos", "planos", "terreno", "croquis", "conclusion"]);
  assert.deepEqual(sections.map(sectionDisplayName), ["I. DATOS", "PLANOS · oculta", "II. TERRENO", "CROQUIS · oculta", "III. CONCLUSION"]);
  // Shown again, it goes back to its place.
  const shown = sections.map((item) => (item.id === "planos" ? { ...item, enabled: true } : item));
  assert.deepEqual(sectionsInTabOrder(shown).map((item) => item.id), ["datos", "planos", "terreno", "conclusion", "croquis"]);

  const html = renderToStaticMarkup(
    <Tabs value="datos">
      <SectionDndContainer sections={sections} activeSectionId="datos" iconMap={{}} onReorder={() => undefined} readOnly={false} />
    </Tabs>,
  );
  const tabs = [...html.matchAll(/data-section-tab="([^"]+)"/g)].map((match) => match[1]);
  // After «Configuración», the shown sections and then the hidden ones.
  assert.deepEqual(tabs.slice(1), ["datos", "terreno", "conclusion", "planos", "croquis"]);
});
