/**
 * The list of valuations always says how long a concluded valuation is kept
 * (asked by the client on 15 Dec 2026), in the words of the Terms (14.5) and
 * with the months the retention itself uses.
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
    "Los avalúos concluidos se conservan durante su vigencia, máximo 12 meses desde su fecha de conclusión; después se suprimen. Descarga y resguarda siempre tu PDF y tu memoria de cálculo.",
  );
});

test("it promises what the retention does: the validity, never more than twelve months from the conclusion", () => {
  assert.equal(RETENTION_MAX_MONTHS, 12);
  assert.ok(RETENTION_NOTICE.includes(`máximo ${RETENTION_MAX_MONTHS} meses desde su fecha de conclusión`));
  const concludedAt = new Date("2026-12-15T18:00:00Z");
  // Without a validity, twelve months; a shorter validity ends the retention sooner, which is why the notice says «máximo».
  assert.equal(retentionExpiry({ concludedAt, validUntil: null }).toISOString(), "2027-12-15T18:00:00.000Z");
  assert.equal(retentionExpiry({ concludedAt, validUntil: new Date("2027-06-15T18:00:00Z") }).toISOString(), "2027-06-15T18:00:00.000Z");
  // The Terms' own words for the term (14.5), which the notice must not exceed.
  assert.match(readFileSync("docs/legal/terminos.md", "utf8"), /se conserva en la Plataforma durante su vigencia, que no excederá de doce meses desde su conclusión/);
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
