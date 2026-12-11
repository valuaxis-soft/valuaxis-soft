import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as content from "../src/features/marketing/content";

const landingText = [JSON.stringify(content), readFileSync(join(import.meta.dirname, "../src/app/page.tsx"), "utf8")].join("\n");

test("the public page never promises to reopen a concluded valuation (lifecycle-rules.ts)", () => {
  assert.doesNotMatch(landingText, /re[aá]br/i);
});

test("the public page speaks to independent valuers as well as firms", () => {
  assert.match(landingText, /valuadores independientes/);
  assert.match(landingText, /unidades de valuación/);
  assert.doesNotMatch(landingText, /no solo para una persona/);
});
