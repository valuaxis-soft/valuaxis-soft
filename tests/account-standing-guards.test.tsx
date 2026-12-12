/**
 * What protects the closure, suspension and retention flows (docs/CUENTAS.md):
 * the emails' wording, the routes that cannot create or conclude while
 * suspended, the flags off by default, and the append-only logs.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AccountClosureSection } from "../src/features/account/components/account-closure-section";
import { ACCOUNT_CLOSURE_EFFECTS, supportEmail } from "../src/features/account/standing/closure-effects";
import { isAccountInactivityEnabled } from "../src/features/account/standing/inactivity.service";
import { ACCOUNT_CLOSURE_BALANCE_NOTICE } from "../src/features/billing/credit-rules";
import { ACCOUNT_NOTICE_KINDS, ACCOUNT_NOTICE_VERSION, buildAccountNotice, type AccountNoticeInput } from "../src/features/notifications/templates/account-notice";
import { isValuationRetentionEnabled } from "../src/features/valuations/retention/retention.service";
import { storageKeysIn } from "../src/features/valuations/retention/valuation-suppression";

const common = { recipientName: "Perito Inventado", email: "perito@example.test", supportEmail: "contacto@example.test", appUrl: "https://app.example.test" };
const day = new Date("2026-11-25T18:00:00Z");
const samples: Record<(typeof ACCOUNT_NOTICE_KINDS)[number], AccountNoticeInput> = {
  BAJA: { ...common, kind: "BAJA", requestedAt: day },
  INACTIVIDAD: { ...common, kind: "INACTIVIDAD", disableFrom: day },
  INHABILITACION: { ...common, kind: "INHABILITACION", noticedAt: day, disabledAt: day },
  SUSPENSION_AVISO: { ...common, kind: "SUSPENSION_AVISO", cause: "CONTRACARGO", detail: null, deadline: day },
  SUSPENSION: { ...common, kind: "SUSPENSION", cause: "USO_ILICITO", detail: "Detalle", startedAt: day, urgent: false, noticedAt: day, deadline: day },
  REACTIVACION: { ...common, kind: "REACTIVACION", reactivatedAt: day },
  TERMINACION: { ...common, kind: "TERMINACION", cause: "USO_ILICITO", detail: null, noticedAt: day, downloadUntil: new Date("2026-12-05T18:00:00Z") },
  GUARDA_POR_VENCER: { ...common, kind: "GUARDA_POR_VENCER", folio: "VLO-0001", concludedAt: day, expiresAt: day, valuationUrl: "https://app.example.test/workspace?id=1" },
};

test("every notice is worded, dated in Mexico City and keeps the balance in view", () => {
  assert.match(ACCOUNT_NOTICE_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  for (const kind of ACCOUNT_NOTICE_KINDS) {
    const content = buildAccountNotice(samples[kind]);
    assert.match(content.subject, /· Valuaxis Soft$/, kind);
    assert.match(content.text, /^Hola Perito Inventado,/, kind);
    assert.ok(content.html.includes("<p>Hola Perito Inventado,</p>"), kind);
  }
  for (const kind of ["BAJA", "INHABILITACION", "SUSPENSION_AVISO", "SUSPENSION", "REACTIVACION"] as const) {
    assert.match(buildAccountNotice(samples[kind]).text, /saldo/, kind);
  }
  assert.match(buildAccountNotice(samples.INACTIVIDAD).text, /25 de noviembre de 2026/);
  assert.match(buildAccountNotice(samples.SUSPENSION_AVISO).text, /Cancelación o contracargo de un pago ya cobrado\./);
  assert.match(buildAccountNotice(samples.SUSPENSION).text, /no suprime ningún dato/);
  // Terms 14.1 and 14.2: suspended, no access; the reports are delivered on request within five business days.
  assert.match(buildAccountNotice(samples.SUSPENSION).text, /no puedes entrar a tu cuenta/);
  assert.match(buildAccountNotice(samples.SUSPENSION).text, /dentro de los cinco días hábiles siguientes/);
  const identity = buildAccountNotice({ ...(samples.SUSPENSION as Extract<AccountNoticeInput, { kind: "SUSPENSION" }>), cause: "SUPLANTACION" });
  assert.match(identity.subject, /verificamos tu identidad/);
  assert.match(identity.text, /restablecemos de inmediato el acceso/);
  // Inactivity: the email states the day it becomes inactive, and that there is no access then.
  assert.match(buildAccountNotice(samples.INACTIVIDAD).subject, /quedará inactiva el 25 de noviembre de 2026/);
  assert.match(buildAccountNotice(samples.INACTIVIDAD).text, /no podrás entrar a tu cuenta/);
  // The closure: reactivated by the person, with the same email or sign-up method.
  assert.match(buildAccountNotice(samples.BAJA).text, /con el mismo correo o el mismo medio de alta/);
  // Termination: ten days to download, never recovered, the unused paid credits returned.
  const termination = buildAccountNotice(samples.TERMINACION).text;
  assert.match(termination, /diez días naturales, hasta el 5 de diciembre de 2026/);
  assert.match(termination, /no se recupera/);
  assert.match(termination, /te devolveremos la cantidad pagada/i);
  // The retention: what to download and what is suppressed (Terms 14.5).
  const retention = buildAccountNotice(samples.GUARDA_POR_VENCER).text;
  assert.match(retention, /su Reporte, su Memoria de cálculo con las fichas de los Comparables y las imágenes/);
  assert.match(retention, /datos de Terceros del avalúo y de Anunciantes/);
  assert.match(retention, /folio, su fecha de conclusión y su tipo de bien/);
});

test("a person's text in a notice is escaped in the HTML", () => {
  const content = buildAccountNotice({ ...(samples.SUSPENSION as Extract<AccountNoticeInput, { kind: "SUSPENSION" }>), detail: "<script>alert(1)</script>" });
  assert.ok(!content.html.includes("<script>"));
  assert.ok(content.html.includes("&lt;script&gt;"));
});

test("«Baja de la cuenta» offers the button and the email route, with the effects of the documents", () => {
  const html = renderToStaticMarkup(<AccountClosureSection supportEmail="contacto@example.test" />);
  assert.ok(html.includes(ACCOUNT_CLOSURE_BALANCE_NOTICE));
  assert.match(html, /Dar de baja mi cuenta/);
  assert.match(html, /mailto:contacto@example\.test\?subject=Baja%20de%20mi%20cuenta/);
  assert.deepEqual(ACCOUNT_CLOSURE_EFFECTS.map((effect) => effect.title), ["Descarga tus documentos", "Saldo", "Licencia", "Datos personales", "Reactivación"]);
  assert.match(ACCOUNT_CLOSURE_EFFECTS[0].text, /Reportes y las Memorias de cálculo/);
  assert.match(ACCOUNT_CLOSURE_EFFECTS[1].text, /sección 3\.2/);
  assert.match(ACCOUNT_CLOSURE_EFFECTS[1].text, /sección 6\.4/);
  assert.match(ACCOUNT_CLOSURE_EFFECTS[2].text, /sección 17\.10/);
  assert.match(ACCOUNT_CLOSURE_EFFECTS[3].text, /secciones 7\.3 y 8\.3/);
  assert.match(ACCOUNT_CLOSURE_EFFECTS[4].text, /mismo correo o el mismo medio de alta/);
  assert.equal(supportEmail({ EMAIL_REPLY_TO: " soporte@example.test " }), "soporte@example.test");
});

test("creating, duplicating and concluding answer 403 while the account is suspended", () => {
  for (const path of ["src/app/api/avaluos/route.ts", "src/app/api/avaluos/[id]/duplicar/route.ts", "src/app/api/avaluos/[id]/conclude/route.ts"]) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /const suspended = await accountSuspendedResponse\(auth\.user\.id\);\n\s+if \(suspended\) return suspended;/, path);
  }
});

test("everything automatic is off unless its flag says «true»", () => {
  assert.equal(isAccountInactivityEnabled({}), false);
  assert.equal(isValuationRetentionEnabled({}), false);
  assert.equal(isAccountInactivityEnabled({ ACCOUNT_INACTIVITY_ENABLED: "false" }), false);
  assert.equal(isValuationRetentionEnabled({ VALUATION_RETENTION_ENABLED: "1" }), false);
  assert.equal(isAccountInactivityEnabled({ ACCOUNT_INACTIVITY_ENABLED: "true" }), true);
  assert.equal(isValuationRetentionEnabled({ VALUATION_RETENTION_ENABLED: " TRUE " }), true);
  const example = readFileSync(".env.example", "utf8");
  assert.match(example, /^ACCOUNT_INACTIVITY_ENABLED="false"$/m);
  assert.match(example, /^VALUATION_RETENTION_ENABLED="false"$/m);
});

test("the email log and the restrictions are never deleted, and nothing here touches the credit ledger", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name)) files.push(path);
    }
  };
  walk("src");
  walk("scripts");
  for (const path of files) {
    const source = readFileSync(path, "utf8");
    assert.doesNotMatch(source, /avisoCorreo\.(delete|deleteMany|update|updateMany|upsert)\(/, path);
    assert.doesNotMatch(source, /suspensionCuenta\.(delete|deleteMany)\(/, path);
  }
  for (const path of files.filter((file) => /features\/(account\/standing|valuations\/retention)\//.test(file))) {
    assert.doesNotMatch(readFileSync(path, "utf8"), /movimientoCreditos/, path);
  }
});

test("the keys of stored files are found in saved content, raw or inside the image route", () => {
  const text = JSON.stringify({
    src: "/api/archivos/imagen?key=uploads%2F2026-11%2F0b6f2b56-2a4c-4f0a-9a43-2b0d1c7e9f10.jpg",
    cover: "organizaciones/abc/avaluos/def/caratula/imagen-principal/123.jpg",
    other: "https://example.test/not-a-key.jpg",
  });
  assert.deepEqual(storageKeysIn(text).sort(), [
    "organizaciones/abc/avaluos/def/caratula/imagen-principal/123.jpg",
    "uploads/2026-11/0b6f2b56-2a4c-4f0a-9a43-2b0d1c7e9f10.jpg",
  ]);
});

test("the retention only suppresses concluded valuations, never without the warning sent, and keeps the folio's history", () => {
  const retention = readFileSync("src/features/valuations/retention/retention.service.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(retention, /BBloqueado: true,\n\s+DFechaConclusion: \{ not: null \},\n\s+DFechaSupresion: null,/);
  assert.match(retention, /BEnviado: true/);
  assert.match(retention, /if \(retentionSuppressionDue\(expiry, warned, now\)\)/);
  const suppression = readFileSync("src/features/valuations/retention/valuation-suppression.ts", "utf8");
  // The row stays: never deleted, only emptied of third-party data.
  assert.doesNotMatch(suppression, /tx\.avaluo\.(delete|deleteMany)\(/);
  assert.match(suppression, /SNombreCliente: null,\n\s+SNombrePropio: null,/);
});
