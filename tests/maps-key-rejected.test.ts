/**
 * Google refuses the browser key (1 Dec 2026): its objects stop answering
 * while the map is being taken off, and the page must keep working.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { detachFromMap, loadGoogleMaps } from "../src/features/maps/google-maps-loader";

type FakeWindow = { gm_authFailure?: () => void; __valuaxisMapsReady?: () => void };

test("with the key accepted an error taking a map off is an error; refused, it is not, and a map opened later is told", async (t) => {
  const fakeWindow: FakeWindow = {};
  const scripts: unknown[] = [];
  const element = () => ({ setAttribute: () => undefined, remove: () => undefined });
  const globals = globalThis as unknown as { window?: unknown; document?: unknown };
  globals.window = fakeWindow;
  globals.document = { querySelector: () => null, createElement: element, head: { appendChild: (script: unknown) => scripts.push(script) } };
  t.after(() => {
    delete globals.window;
    delete globals.document;
  });
  const broken = () => {
    throw new TypeError("Cannot read properties of undefined (reading 'remove')");
  };

  let refused = 0;
  const loaded = loadGoogleMaps("key", undefined, () => (refused += 1));
  fakeWindow.__valuaxisMapsReady?.();
  await loaded;
  assert.throws(() => detachFromMap(broken), TypeError);

  fakeWindow.gm_authFailure?.();
  assert.equal(refused, 1);
  assert.doesNotThrow(() => detachFromMap(broken));

  // Google does not call again for a map opened afterwards.
  let later = 0;
  await loadGoogleMaps("key", undefined, () => (later += 1));
  assert.equal(later, 1);
  assert.equal(scripts.length, 1);
});
