/** Concluding without a principal image printed «Imagen principal pendiente» with no warning (QA, 30 Nov 2026): a warning, never a block. */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { CoverImagePendingNotice } from "../src/features/valuations/components/workspace/valuation-lifecycle-dialogs";

test("concluding says when the carátula has no principal image", () => {
  const notice = (pending: boolean) => renderToStaticMarkup(createElement(CoverImagePendingNotice, { pending }));
  assert.match(notice(true), /La carátula no tiene imagen principal.*Imagen principal pendiente.*Puedes concluir de todos modos/);
  assert.equal(notice(false), "");
});
