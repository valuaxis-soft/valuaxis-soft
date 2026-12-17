import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Odometer } from "../src/features/marketing/components/odometer";

test("the odometer renders the final value for screen readers and one 0–9 strip per digit", () => {
  const html = renderToStaticMarkup(<Odometer value="$3,482,000.00" />);
  assert.match(html, /<span class="sr-only">\$3,482,000\.00<\/span>/);
  assert.equal(html.match(/class="vx-odo-strip"/g)?.length, 9);
  // Each strip sits on its digit by default, so without JavaScript the figure reads right.
  assert.match(html, /--vx-digit:3/);
  assert.match(html, /<span aria-hidden="true">/);
});
