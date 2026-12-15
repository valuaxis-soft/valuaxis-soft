/**
 * The list of valuations always says how long a concluded valuation is kept
 * (asked by the client on 15 Dec 2026), in the client's words and with the
 * months the retention itself uses.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { RETENTION_MAX_MONTHS, retentionExpiry } from "../src/features/account/standing/account-standing-rules";
import { RETENTION_NOTICE, RetentionNotice } from "../src/features/dashboard/components/retention-notice";

test("the notice reads exactly as agreed", () => {
  assert.equal(
    RETENTION_NOTICE,
    "Los avalúos se suprimirán después de 12 meses a partir de su fecha de conclusión, por lo que es importante que siempre mantengas el resguardo de tu información: tu PDF y tu memoria de cálculo.",
  );
});

test("its months are the retention's, which a shorter validity ends sooner (Terms 14.5)", () => {
  assert.equal(RETENTION_MAX_MONTHS, 12);
  assert.ok(RETENTION_NOTICE.includes(`después de ${RETENTION_MAX_MONTHS} meses a partir de su fecha de conclusión`));
  const concludedAt = new Date("2026-12-15T18:00:00Z");
  assert.equal(retentionExpiry({ concludedAt, validUntil: null }).toISOString(), "2027-12-15T18:00:00.000Z");
  // The notice is the client's wording; the retention still follows the Terms.
  assert.equal(retentionExpiry({ concludedAt, validUntil: new Date("2027-06-15T18:00:00Z") }).toISOString(), "2027-06-15T18:00:00.000Z");
});

test("it is one quiet note with its icon and no button: it cannot be closed", () => {
  const html = renderToStaticMarkup(<RetentionNotice className="mt-2" />);
  assert.match(html, /^<p role="note" data-retention-notice=""/);
  assert.ok(html.includes(RETENTION_NOTICE));
  assert.match(html, /<svg[^>]*aria-hidden="true"/);
  assert.doesNotMatch(html, /<button|<a /);
  assert.match(html, /mt-2/);
});

test("the list shows it, and the trash (with its own thirty days) does not", () => {
  const page = readFileSync("src/app/(private)/avaluos/page.tsx", "utf8");
  assert.match(page, /\{params\.trash \? null : <RetentionNotice className="mt-2" \/>\}/);
});
