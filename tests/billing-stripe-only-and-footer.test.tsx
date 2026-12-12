/**
 * The lawyer's implementation matrix, v2 (9 Dec 2026), sections 1.8 and 1.9
 * and the permanent links: only Stripe takes payments (commercial policies
 * 5.1), the total is in sight before the pay button (1.2), nothing recurs
 * (1.1 and 7.2), and every private screen carries the legal links and the
 * support channels with their hours (Terms 9.2 and 16.1).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { BillingOverviewDto } from "../src/features/billing/billing.service";
import { SUBSCRIPTIONS_OFFERED } from "../src/features/billing/billing-rules";
import { BillingPanel } from "../src/features/billing/components/billing-panel";
import { PrivateFooter } from "../src/features/legal/components/private-footer";
import { drawsOwnFooter } from "../src/features/legal/components/private-footer-gate";
import { LEGAL_FOOTER_LINKS } from "../src/features/legal/legal-links";
import { FAQS } from "../src/features/marketing/content";
import { supportContact } from "../src/features/support/support-contact";

const source = (path: string) => readFileSync(path, "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;| /g, " ").replace(/\s+/g, " ");

function overview(): BillingOverviewDto {
  return {
    enabled: true,
    hasCustomer: false,
    subscriptionsOffered: SUBSCRIPTIONS_OFFERED,
    priceNotice: null,
    invoicing: { enabled: false, fiscalData: { rfc: "", legalName: "", taxSystem: "", zip: "", cfdiUse: "", email: "", complete: false } },
    current: null,
    plans: [],
    credits: {
      balance: 2,
      paid: 2,
      trial: null,
      enforced: true,
      movements: [],
      packages: [],
      unitPrice: { packageId: "00000000-0000-4000-8000-000000000001", subtotal: 146.55, tax: 23.45, total: 170, taxPercent: 16 },
      discount: null,
      maxQuantity: 100,
      trialOffer: null,
      smsEnabled: false,
    },
  };
}

test("1.8: the total, its IVA and «Comisiones y otros cargos» come before the pay button, which says the total", () => {
  const html = renderToStaticMarkup(<BillingPanel overview={overview()} canManage canManageInvoicing={false} notice={null} />);
  const total = html.indexOf("data-purchase-total");
  const button = html.indexOf("data-pay-button");
  assert.ok(total > 0 && button > total, "the total is shown before the button");
  const words = text(html);
  assert.match(words, /Total a pagar \$170\.00 MXN/);
  assert.match(words, /IVA \(16 %\), incluido \$23\.45/);
  assert.match(words, /Comisiones y otros cargos \$0\.00/);
  assert.match(words, /Pagar \$170\.00 en Stripe/);
});

test("1.8 and policies 5.1: only Stripe; no transfer, no deposit, no bank account, no packages, no plans", () => {
  const html = renderToStaticMarkup(<BillingPanel overview={overview()} canManage canManageInvoicing={false} notice={null} />);
  const words = text(html);
  assert.match(words, /Únicamente en la página segura de Stripe/);
  assert.match(words, /No recibimos transferencias ni depósitos/);
  assert.doesNotMatch(words, /CLABE|Banco|Titular|comprobante|pagar por transferencia|depósito en efectivo/i);
  assert.match(words, /no hay paquetes, membresía ni suscripción/);
  assert.doesNotMatch(html, /Planes disponibles/);
  assert.equal(existsSync("src/features/billing/payment-instructions.ts"), false, "no bank data to publish");
  const script = source("scripts/billing-credits.ts");
  assert.doesNotMatch(script, /case "payment"|recordOfflinePayment/, "the operator cannot record a transfer or deposit");
  assert.doesNotMatch(source("src/features/billing/credit-packages.service.ts"), /recordOfflinePayment/);
  // The public page says the same.
  const faq = FAQS.map((item) => item.answer).join(" ");
  assert.doesNotMatch(faq, /o por transferencia/);
  assert.match(faq, /no recibimos transferencias ni depósitos/);
});

test("1.8 and policies 7.2: no recurring charges: subscriptions are off and a purchase is a one-time Checkout", () => {
  assert.equal(SUBSCRIPTIONS_OFFERED, false);
  assert.match(source("src/app/api/organizacion/facturacion/checkout/route.ts"), /if \(!SUBSCRIPTIONS_OFFERED\) return/);
  assert.match(source("src/infrastructure/payments/stripe-gateway.ts"), /mode: "payment"/);
  const words = text(renderToStaticMarkup(<BillingPanel overview={overview()} canManage canManageInvoicing={false} notice={null} />));
  assert.match(words, /Pago único: no es suscripción y no hay cobros automáticos recurrentes/);
});

test("1.8: back from Stripe, the screen confirms the purchase with the resulting balance (the email is in the integration test)", () => {
  const words = text(renderToStaticMarkup(<BillingPanel overview={overview()} canManage canManageInvoicing={false} notice="purchased" />));
  assert.match(words, /Compra confirmada/);
  assert.match(words, /Te enviamos la confirmación por correo/);
  assert.match(words, /Tu saldo: 2 avalúos disponibles/);
});

test("permanent links: every private footer links the six documents and support, with the hours of the Terms", () => {
  const html = renderToStaticMarkup(<PrivateFooter contact={supportContact("")} />);
  for (const link of LEGAL_FOOTER_LINKS) assert.ok(html.includes(`href="${link.href}"`), link.href);
  for (const label of ["Términos y condiciones", "Licencia de uso", "Políticas comerciales", "Anexo de IA", "Aviso de privacidad", "Información disociada", "Avisos de terceros"]) {
    assert.ok(text(html).includes(label), label);
  }
  assert.match(html, /href="mailto:contacto@valuaxissoft\.com"/);
  assert.match(text(html), /Días hábiles, de las 10:00 a las 18:00 horas/);
  assert.match(html, /href="\/soporte"/);
  assert.doesNotMatch(html, /wa\.me/, "no WhatsApp link without SUPPORT_WHATSAPP");
  const withWhatsapp = renderToStaticMarkup(<PrivateFooter contact={supportContact("33 0000 0000")} variant="strip" />);
  assert.match(withWhatsapp, /href="https:\/\/wa\.me\/523300000000"/);
  assert.match(withWhatsapp, /data-private-footer="strip"/);
});

test("permanent links: the private layout draws the footer; the editors draw it as a strip, so every screen has it once", () => {
  assert.match(source("src/app/(private)/layout.tsx"), /<PrivateFooterGate>\s*<PrivateFooter contact=\{supportContact\(env\.SUPPORT_WHATSAPP\)\} \/>/);
  assert.match(source("src/app/(private)/workspace/layout.tsx"), /variant="strip"/);
  assert.match(source("src/app/(private)/organizacion/plantillas/[id]/editar/page.tsx"), /variant="strip"/);
  for (const path of ["/workspace", "/workspace/preview-window", "/organizacion/plantillas/abc/editar", "/publicaciones/abc/vista-previa"]) assert.equal(drawsOwnFooter(path), true, path);
  for (const path of ["/dashboard", "/avaluos", "/avaluos/abc/dictamen", "/organizacion/facturacion", "/organizacion/plantillas", "/soporte", "/cuenta"]) assert.equal(drawsOwnFooter(path), false, path);
});
