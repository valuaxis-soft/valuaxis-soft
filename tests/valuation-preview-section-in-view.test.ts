/** Scrolling over sections that share their pages names the one in view (Álvaro, video 9.1, 8:13). */
import assert from "node:assert/strict";
import test from "node:test";
import { externalPreviewNavigation } from "../src/features/valuations/components/workspace/external-preview-sync";
import { sectionInView } from "../src/features/valuations/components/workspace/model/preview-navigation";

const starts = (...tops: Array<number | null>) => tops.map((top, index) => ({ sectionId: `s${index + 1}`, top }));

test("the section in view is the last that starts above the line", () => {
  assert.equal(sectionInView(starts(0, 900, 1800), 300), "s1");
  assert.equal(sectionInView(starts(-900, 200, 1100), 300), "s2");
  assert.equal(sectionInView(starts(-900, 300, 1100), 300), "s2");
  assert.equal(sectionInView(starts(-2000, -900, -10), 300), "s3");
});

test("before the first one starts it is the first; one not laid out is never in view", () => {
  assert.equal(sectionInView(starts(500, 900), 300), "s1");
  assert.equal(sectionInView(starts(-500, null, 900), 300), "s1");
  assert.equal(sectionInView(starts(null, null), 300), null);
});

test("the preview window asks for the next section from the one scrolled to", () => {
  assert.deepEqual(externalPreviewNavigation({ type: "preview-navigate", direction: 1, from: "terreno" }), { direction: 1, from: "terreno" });
  assert.deepEqual(externalPreviewNavigation({ type: "preview-navigate", direction: -1 }), { direction: -1 });
  assert.equal(externalPreviewNavigation({ type: "preview-navigate", direction: 2 }), null);
  assert.equal(externalPreviewNavigation({ type: "preview-ready" }), null);
});
