/**
 * Video 9.5 (13:11–15:13): «Incluir datos del anunciante en la memoria» was
 * inside the folded «Formato del documento» and Álvaro did not find it
 * («se me hizo un poquito perdidiza»). It shows with the fold closed, and the
 * market's note says where it is.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ADVERTISER_CAPTURE_NOTE } from "../src/features/valuations/calculation/market-document";
import { ValuationSettingsPanel } from "../src/features/valuations/components/editor/valuation-settings-panel";
import { createInitialSections } from "../src/features/valuations/sections";
import "./support/ssr-portal-shim";

test("the advertiser's data choice shows with «Formato del documento» folded, and the note names where it is", () => {
  const caratula = createInitialSections().find((section) => section.id === "caratula")!;
  const html = renderToStaticMarkup(
    <ValuationSettingsPanel section={caratula} readOnly={false} valuationId="00000000-0000-4000-8000-000000000000" onUpdateSection={() => undefined} />,
  );
  assert.match(html, /data-config-fold="formato"/);
  assert.match(html, /aria-expanded="false"/, "the format fold starts closed");
  assert.match(html, /data-advertiser-data-toggle/);
  assert.match(html, /Incluir datos del anunciante en la memoria/);
  assert.match(ADVERTISER_CAPTURE_NOTE, /Configuración del avalúo › «Qué más imprime el reporte»/);
});
