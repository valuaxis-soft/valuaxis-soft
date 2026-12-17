import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { Tabs } from "../src/components/ui/tabs";
import { ValuationNavigation } from "../src/features/valuations/components/workspace/valuation-navigation";
import {
  readSectionTabsCollapsed,
  SECTION_TABS_COLLAPSED_KEY,
  writeSectionTabsCollapsed,
} from "../src/features/valuations/components/workspace/model/section-tabs-preference";
import { createInitialSections } from "../src/features/valuations/sections";
// Must load after the components so client-only libraries still see no DOM at import time.
import "./support/ssr-portal-shim";

/** An in-memory localStorage; `broken` throws as a private window or a full storage does. */
function memoryStorage(broken = false) {
  const values = new Map<string, string>();
  const guard = () => {
    if (broken) throw new Error("QuotaExceededError");
  };
  return {
    values,
    getItem: (key: string) => (guard(), values.get(key) ?? null),
    setItem: (key: string, value: string) => (guard(), void values.set(key, value)),
    removeItem: (key: string) => (guard(), void values.delete(key)),
  };
}

/* ------------------------------------------------------------------ */
/*  Álvaro, 16 Dec 2026: «una flechita que oculte las pestañas»        */
/* ------------------------------------------------------------------ */

test("the section tabs show until he folds them, and stay folded after a reload", () => {
  const storage = memoryStorage();
  assert.equal(readSectionTabsCollapsed(storage), false, "nothing stored: the tabs show");
  writeSectionTabsCollapsed(storage, true);
  assert.equal(storage.values.get(SECTION_TABS_COLLAPSED_KEY), "1");
  assert.equal(readSectionTabsCollapsed(storage), true, "read again, as after a reload: still folded");
  writeSectionTabsCollapsed(storage, false);
  assert.equal(storage.values.has(SECTION_TABS_COLLAPSED_KEY), false, "showing them is the default and leaves nothing behind");
  assert.equal(readSectionTabsCollapsed(storage), false);
});

test("an unknown stored value or a storage that fails shows the tabs and does not break the editor", () => {
  const storage = memoryStorage();
  storage.values.set(SECTION_TABS_COLLAPSED_KEY, "true");
  assert.equal(readSectionTabsCollapsed(storage), false);
  const broken = memoryStorage(true);
  assert.doesNotThrow(() => writeSectionTabsCollapsed(broken, true));
  assert.equal(readSectionTabsCollapsed(broken), false);
  assert.equal(readSectionTabsCollapsed(null), false);
});

test("the arrow sits with the list of sections, says what it does and which strip it folds", () => {
  const html = renderToStaticMarkup(
    <Tabs defaultValue="caratula">
      <ValuationNavigation activeSectionId="caratula" enabledSections={createInitialSections()} iconMap={{}} onReorder={() => {}} onSelectSection={() => {}} readOnly={false} />
    </Tabs>,
  );
  const toggle = /<button[^>]*data-section-tabs-toggle=""[^>]*>/.exec(html)?.[0] ?? "";
  assert.match(toggle, /aria-label="Ocultar pestañas de secciones"/);
  assert.match(toggle, /aria-expanded="true"/);
  const controls = /aria-controls="([^"]+)"/.exec(toggle)?.[1];
  assert.ok(controls && html.includes(`id="${controls}" data-section-strip=""`), "it names the strip it folds");
  assert.ok(html.indexOf('aria-label="Ir a una sección"') < html.indexOf("data-section-tabs-toggle"), "right after the list of sections");
  assert.match(html, /data-section-tabs="expanded"/, "the server render shows the tabs");
});
