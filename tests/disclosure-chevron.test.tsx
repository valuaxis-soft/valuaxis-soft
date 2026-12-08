/**
 * Video 10.1 (7 dic 2026): «en todos los lados donde se pueda ocultar o
 * desplegar, que esté la flechita». Every header that folds shows the shared
 * arrow (`DisclosureChevron`). The interface went back to its near-white
 * paper the next day (video 10.3) and keeps the white fields; the public
 * site keeps its transparent ones.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { DisclosureChevron } from "../src/components/ui/disclosure-chevron";
import { ConfigFold, EditorConfigPanel } from "../src/features/valuations/components/editor/editor-config-panel";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : path.endsWith(".tsx") ? [path] : [];
  });
}

test("la flecha apunta a la derecha cerrada y abajo abierta, y el giro es solo CSS", () => {
  assert.match(renderToStaticMarkup(<DisclosureChevron open={false} />), /data-disclosure-chevron="" data-open="false"/);
  assert.match(renderToStaticMarkup(<DisclosureChevron open />), /data-open="true"/);
  // Inside a <summary> its <details> says.
  assert.doesNotMatch(renderToStaticMarkup(<DisclosureChevron />), /data-open/);
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(css, /\[data-disclosure-chevron\]\[data-open="true"\],\s*details\[open\] > summary \[data-disclosure-chevron\]:not\(\[data-open\]\) \{\s*rotate: 90deg;/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\s*\[data-disclosure-chevron\] \{\s*transition: rotate/);
});

test("«Formato del documento», «Encabezado del documento» y «Configuración de la sección» llevan la flecha junto a aria-expanded", () => {
  const fold = renderToStaticMarkup(<ConfigFold id="formato" title="Formato del documento" summary="Con separador de miles">Contenido</ConfigFold>);
  assert.match(fold, /<button[^>]*aria-expanded="false"[^>]*>\s*<svg[^>]*data-disclosure-chevron=""[^>]*data-open="false"/);
  const panel = renderToStaticMarkup(
    <EditorConfigPanel title="Configuración de la sección" fold={{ id: "seccion", summary: "Capítulo" }}>Contenido</EditorConfigPanel>,
  );
  assert.match(panel, /<button[^>]*aria-expanded="true"[^>]*>\s*<svg[^>]*data-disclosure-chevron=""[^>]*data-open="true"/);
});

test("todo <summary> de la aplicación lleva la flecha compartida", () => {
  const missing: string[] = [];
  for (const file of sourceFiles("src")) {
    // The home page's questions keep their «+», as the public site was approved.
    if (file === join("src", "app", "page.tsx")) continue;
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/<summary[\s\S]*?<\/summary>/g)) {
      if (!match[0].includes("<DisclosureChevron")) missing.push(`${file}: ${match[0].slice(0, 80)}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("los botones que despliegan algo en su lugar muestran la flecha", () => {
  for (const file of [
    "src/features/valuations/components/workspace/template-dialogs.tsx",
    "src/features/valuations/components/editor/formula-editing.tsx",
    "src/features/valuations/components/editor/document-signers-context.tsx",
    "src/features/valuations/components/calculation/ai-comparable-search.tsx",
  ]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /aria-expanded=/, file);
    assert.match(source, /<DisclosureChevron open=/, file);
  }
});

test("el papel casi blanco de antes (video 10.3), campos blancos y la página pública con sus campos de siempre", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const root = css.slice(css.indexOf(":root,"), css.indexOf(".dark {"));
  // The blue surfaces of 7 Dec 2026 went back the next day: «mejor como lo teníamos, definitivamente».
  assert.match(root, /--background: oklch\(0\.984 0\.006 255\)/);
  assert.match(root, /--card: oklch\(0\.998 0\.002 255\)/);
  assert.match(root, /--muted: oklch\(0\.955 0\.012 255\)/);
  assert.match(root, /--sidebar: oklch\(0\.972 0\.008 255\)/);
  assert.match(root, /--field: oklch\(1 0 0\)/);
  assert.match(root, /--surface-tint: oklch\(/);
  const site = css.slice(css.indexOf(".vx-site-paper {"), css.indexOf("}", css.indexOf(".vx-site-paper {")));
  assert.match(site, /--field: transparent/);
  assert.match(readFileSync("src/app/page.tsx", "utf8"), /vx-site-paper/);
  for (const file of ["input.tsx", "textarea.tsx", "native-select.tsx", "select.tsx", "checkbox.tsx"]) {
    assert.match(readFileSync(join("src/components/ui", file), "utf8"), /bg-field/, file);
  }
});
