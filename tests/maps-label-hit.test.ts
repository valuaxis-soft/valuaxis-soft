/** 1 Dec 2026: what is on a street name of the croquis, or on its handle, is not for the street under it. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { HANDLE_HIT, handleOffset, labelHit } from "../src/features/maps/label-hit";

test("a point is on a name only inside its band, turned as it is, or on its handle", () => {
  const flat = { width: 120, height: 18, angle: 0 };
  assert.ok(labelHit({ x: 0, y: 0 }, flat) && labelHit({ x: -59, y: 8 }, flat));
  assert.ok(!labelHit({ x: 0, y: 14 }, flat) && !labelHit({ x: -66, y: 0 }, flat));

  const turned = { width: 120, height: 18, angle: -45 };
  assert.ok(labelHit({ x: 38, y: -38 }, turned), "along the turned band");
  assert.ok(!labelHit({ x: 38, y: 38 }, turned) && !labelHit({ x: 55, y: 0 }, turned), "not the square around it");
});

test("the handle is part of the name, at any angle, and reaches no farther", () => {
  for (const angle of [-90, -45, 0, 30, 90]) {
    const label = { width: 120, height: 18, angle };
    const handle = handleOffset(label, angle);
    assert.ok(labelHit(handle, label), `${angle}°`);
    const length = Math.hypot(handle.x, handle.y);
    const beyond = (length + HANDLE_HIT + 1) / length;
    assert.ok(!labelHit({ x: handle.x * beyond, y: handle.y * beyond }, label), `${angle}°: beyond the handle`);
    assert.ok(!labelHit({ x: -handle.x, y: -handle.y }, label), `${angle}°: the other end has no handle`);
  }
});

test("the notice after generating names the comparables left out by market, as the panel does", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../src/features/maps/components/location-panel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /omittedPins\.join/);
  assert.match(source, /pinsByMarketText\(pinsOutsideFrame\(/);
});
