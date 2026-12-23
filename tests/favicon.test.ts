import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

/**
 * Álvaro, 23 Dec 2026: apps that link to the site kept showing the September
 * icon (a navy square with a chevron). They ask for /favicon.ico first and the
 * site had none, so it now serves the client's «V», the same as icon-512.png.
 */
test("/favicon.ico exists and is an ICO with the small sizes", () => {
  const ico = readFileSync(new URL("../src/app/favicon.ico", import.meta.url));
  assert.deepEqual([...ico.subarray(0, 4)], [0, 0, 1, 0], "ICO header");
  const count = ico.readUInt16LE(4);
  const sizes = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256).sort((a, b) => a - b);
  assert.deepEqual(sizes, [16, 32, 48, 64]);
});

test("the old September icon is gone from icon.svg", () => {
  const svg = readFileSync(new URL("../src/app/icon.svg", import.meta.url), "utf8");
  assert.doesNotMatch(svg, /#014069/, "the navy square of the old icon");
});
