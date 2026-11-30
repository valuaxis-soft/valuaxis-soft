import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { afterEach, beforeEach, test } from "node:test";

import { buildAccountNotice } from "../src/features/notifications/templates/account-notice";
import {
  billingNoticeContent,
  dictamenEmailContent,
  passwordResetEmailContent,
  teamInvitationEmailContent,
  valuationNoticeContent,
  verificationEmailContent,
} from "../src/infrastructure/email/email-content";

const saved = { APP_URL: process.env.APP_URL, EMAIL_REPLY_TO: process.env.EMAIL_REPLY_TO };
beforeEach(() => {
  process.env.APP_URL = "https://app.example.test";
  process.env.EMAIL_REPLY_TO = "contacto@example.test";
});
afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const invitation = {
  to: "invitada@example.test",
  organizationName: "Valuadores <Inventados>",
  inviterName: "Socio Inventado",
  roleLabel: "Valuador",
  inviteUrl: "https://app.example.test/organizacion/invitaciones/abc",
  expiresAt: new Date("2026-12-04T18:00:00Z"),
};

const systemEmails = () => ({
  verification: verificationEmailContent({ to: "a@example.test", name: "Persona", verificationUrl: "https://app.example.test/verificar-correo?token=abc" }),
  reset: passwordResetEmailContent({ to: "a@example.test", name: "Persona", resetUrl: "https://app.example.test/restablecer-contrasena?token=abc" }),
  invitation: teamInvitationEmailContent(invitation),
  valuation: valuationNoticeContent({
    to: "a@example.test",
    kind: "asignado",
    recipientName: "Persona",
    actorName: "Socio",
    folio: "VX-1",
    title: "Casa",
    organizationName: "Despacho",
    valuationUrl: "https://app.example.test/avaluos/1",
  }),
  billing: billingNoticeContent({
    to: "a@example.test",
    subject: "Compra",
    greeting: "Hola:",
    lines: ["Gracias."],
    details: [],
    link: { label: "Ver", url: "https://app.example.test/suscripcion" },
  }),
});

test("every system email carries the logo from our own domain, a text part and who sends it", () => {
  assert.ok(existsSync("public/brand/valuaxis-correo.png"));
  for (const [name, content] of Object.entries(systemEmails())) {
    assert.match(content.html, /<img src="https:\/\/app\.example\.test\/brand\/valuaxis-correo\.png"[^>]*alt="Valuaxis Soft"/, name);
    assert.match(content.html, /<meta charset="utf-8">/, name);
    assert.match(content.html, /mailto:contacto@example\.test/, name);
    assert.match(content.text, /Valuaxis Soft · app\.example\.test/, name);
    assert.match(content.text, /contacto@example\.test/, name);
    // Every link and image is on the sender's site.
    for (const [, url] of content.html.matchAll(/(?:href|src)="(https?:[^"]+)"/g)) assert.equal(new URL(url).host, "app.example.test", name);
    // The plain-text part has the same addresses as the HTML.
    const button = /<a href="([^"]+)" style="display:inline-block/.exec(content.html)?.[1];
    if (button) assert.ok(content.text.includes(button.replace(/&amp;/g, "&")), name);
  }
});

test("the invitation names the firm as it is written, once, and the sender's name is not repeated", () => {
  const { subject, text, html } = teamInvitationEmailContent({ ...invitation, organizationName: "valuaxis soft" });
  assert.equal(subject, "Socio Inventado te invitó al equipo de valuaxis soft");
  assert.match(text, /rol de Valuador/);
  assert.doesNotMatch(text, /vuelve a abrir el enlace/);
  assert.doesNotMatch(html, /vuelve a abrir el enlace/);
});

test("what people write is escaped in the email", () => {
  const { html } = teamInvitationEmailContent(invitation);
  assert.match(html, /Valuadores &lt;Inventados&gt;/);
  assert.doesNotMatch(html, /<Inventados>/);
});

test("the verification of an invited account says which firm it enters", () => {
  const input = { to: "a@example.test", name: "Persona", verificationUrl: "https://app.example.test/verificar-correo?token=abc", joinsTeam: "Despacho <X>" };
  assert.match(verificationEmailContent(input).text, /Al confirmarlo entras al equipo de Despacho <X>\./);
  assert.match(verificationEmailContent(input).html, /Despacho &lt;X&gt;/);
  assert.doesNotMatch(verificationEmailContent({ ...input, joinsTeam: null }).text, /entras al equipo/);
});

test("without APP_URL or a reply address the email still goes, without the logo", () => {
  delete process.env.APP_URL;
  delete process.env.EMAIL_REPLY_TO;
  const { html, text } = systemEmails().verification;
  assert.doesNotMatch(html, /<img|mailto:/);
  assert.match(text, /Valuaxis Soft/);
});

test("an account notice keeps its text as worded; only its HTML takes the frame", () => {
  const notice = buildAccountNotice({
    kind: "REACTIVACION",
    recipientName: "Persona",
    email: "a@example.test",
    supportEmail: "contacto@example.test",
    appUrl: "https://app.example.test",
    reactivatedAt: new Date("2026-11-30T18:00:00Z"),
  });
  assert.match(notice.html, /valuaxis-correo\.png/);
  assert.doesNotMatch(notice.text, /Aviso de privacidad:/);
});

test("the dictamen leaves in the firm's name, without our logo", () => {
  const { html } = dictamenEmailContent({
    to: ["cliente@example.test"],
    replyTo: null,
    subject: "Dictamen",
    message: "Adjunto.",
    folio: "VX-1",
    firm: { name: "Despacho", phone: null, email: null },
    pdf: { filename: "d.pdf", content: Buffer.from("x") },
  });
  assert.doesNotMatch(html, /valuaxis-correo/);
});
