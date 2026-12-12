import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AuthShell } from "../src/features/auth/components/auth-shell";
import { PasswordResetSentNotice } from "../src/features/auth/components/forgot-password-form";
import { RegisterForm } from "../src/features/auth/components/register-form";
import { VerifiedEmailNotice } from "../src/features/auth/components/verify-email-form";
import { VerifyEmailStatus } from "../src/features/auth/components/verify-email-status";
import { SPAM_FOLDER_NOTICE } from "../src/features/auth/constants/auth-errors";
import {
  EMPTY_REGISTER_VALUES,
  buildRegisterFormData,
  currentFieldErrors,
  errorSummary,
  remainingErrors,
} from "../src/features/auth/rules/register-form.rules";
import { invitationPath, invitationTokenOfPath, invitedOrganizationField, invitedOrganizationOf } from "../src/features/auth/rules/registration.rules";
import { parseRegisterInput } from "../src/features/auth/validations/register.schema";

const values = {
  ...EMPTY_REGISTER_VALUES,
  name: "Persona",
  paternalLastName: "Inventada",
  email: "persona@example.test",
  phone: "3312345678",
  rfc: "GAPA800101AB1",
  municipality: "Zapopan",
  state: "Jalisco",
  specialty: "Inmuebles",
  password: "Clave-Inventada-1!",
  confirmPassword: "Clave-Inventada-1!",
};
const ticked = { adult: true, privacy: true, terms: true, commercial: false, newsletter: true, statistics: false };
const fixed = { versionIds: [4, 7] };

test("video 8.17: after a submit without the specialty, the boxes are still sent as ticked", () => {
  const first = currentFieldErrors("password", buildRegisterFormData({ ...values, specialty: "" }, ticked, fixed));
  assert.deepEqual(Object.keys(first), ["specialty"]);

  // The second try, with the specialty: nothing asks for a box that is ticked, and the optional ones go as chosen.
  const parsed = parseRegisterInput(buildRegisterFormData(values, ticked, fixed));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.fieldErrors, {});
  assert.deepEqual(parsed.data.consents, { optional: { comercial: false, boletin: true, estadistica: false }, versionIds: [4, 7] });
});

test("an unticked box is never sent as ticked, and a required one is refused", () => {
  const data = buildRegisterFormData(values, { ...ticked, terms: false }, fixed);
  assert.equal(data.get("consentTerms"), null);
  assert.deepEqual(Object.keys(currentFieldErrors("password", data)), ["consentTerms"]);
});

test("only what the last submit flagged shows, and it goes once fixed", () => {
  const broken = { ...values, specialty: "", email: "sin-arroba" };
  const flagged = Object.keys(currentFieldErrors("password", buildRegisterFormData(broken, ticked, fixed)));
  assert.deepEqual(flagged.sort(), ["email", "specialty"]);

  const halfway = currentFieldErrors("password", buildRegisterFormData({ ...broken, specialty: "Inmuebles", phone: "" }, ticked, fixed));
  // The specialty is fixed; the phone emptied later was not flagged by a submit.
  assert.deepEqual(Object.keys(remainingErrors(flagged, halfway)), ["email"]);
});

test("the summary lists the errors in the order of the form", () => {
  const errors = currentFieldErrors("password", buildRegisterFormData(EMPTY_REGISTER_VALUES, { ...ticked, adult: false }, fixed));
  assert.deepEqual(
    errorSummary(errors).map(({ field }) => field),
    ["name", "paternalLastName", "email", "phone", "rfc", "state", "municipality", "specialty", "password", "adultDeclaration"],
  );
});

test("Google asks only for the profile and the boxes", () => {
  const data = buildRegisterFormData(
    { ...EMPTY_REGISTER_VALUES, phone: "3312345678", rfc: "GAPA800101AB1", municipality: "Zapopan", state: "Jalisco", specialty: "Inmuebles" },
    ticked,
    fixed,
  );
  assert.deepEqual(currentFieldErrors("google", data), {});
  // The RFC, the municipality and the state are required with Google too (matrix 1.1).
  const without = buildRegisterFormData({ ...EMPTY_REGISTER_VALUES, phone: "3312345678", specialty: "Inmuebles" }, ticked, fixed);
  assert.deepEqual(Object.keys(currentFieldErrors("google", without)).sort(), ["municipality", "rfc", "state"]);
});

const legal = {
  notice: null,
  boxTexts: { 1: "Casilla 1", 2: "Casilla 2", 3: "Casilla 3", 4: "Casilla 4" },
  links: {},
  versionIds: [1],
};
const invitation = { token: "t".repeat(43), email: "invitada@example.test", organizationName: "Despacho Inventado", roleLabel: "Valuador", invitedBy: "Socio Inventado" };

test("signing up from an invitation fixes its email and does not ask for an organization", () => {
  const html = renderToStaticMarkup(<RegisterForm legal={legal} invitation={invitation} />);
  assert.match(html, /Socio Inventado te invitó a Despacho Inventado/);
  assert.match(html, /entras a Despacho Inventado como Valuador/);
  assert.match(html, /<input[^>]*name="email"[^>]*value="invitada@example.test"/);
  assert.match(html, /<input[^>]*readOnly=""[^>]*name="email"|<input[^>]*name="email"[^>]*readOnly=""/);
  assert.doesNotMatch(html, /name="organizationName"/);
  assert.ok(html.includes(`/iniciar-sesion?redirectTo=${encodeURIComponent(invitationPath(invitation.token))}`));

  const plain = renderToStaticMarkup(<RegisterForm legal={legal} />);
  assert.match(plain, /name="organizationName"/);
  assert.doesNotMatch(plain, /data-register-invitation/);
});

test("the sign-up never goes in the address of a page that has not woken up yet", () => {
  assert.match(renderToStaticMarkup(<RegisterForm legal={legal} />), /<form[^>]*method="post"/);
});

test("the token of an invitation is read only from its own page", () => {
  assert.equal(invitationTokenOfPath(invitationPath(invitation.token)), invitation.token);
  for (const path of [null, undefined, "/dashboard", "/organizacion/invitaciones/corto", `/organizacion/invitaciones/${invitation.token}/otra`, `https://otro.test/organizacion/invitaciones/${invitation.token}`]) {
    assert.equal(invitationTokenOfPath(path), null);
  }
});

test("the firm that invited is kept with the profile, and only when there is one", () => {
  assert.deepEqual(invitedOrganizationField(null), {});
  assert.equal(invitedOrganizationOf({ cedula: null, especialidad: "Inmuebles", ...invitedOrganizationField("abc") }), "abc");
  for (const profile of [null, "abc", {}, { invitacion: 3 }, { invitacion: "" }]) assert.equal(invitedOrganizationOf(profile), null);
});

test("every screen that says an email was sent mentions the spam folder", () => {
  assert.equal(SPAM_FOLDER_NOTICE, "Revisa también tu carpeta de spam o correo no deseado.");
  const sent = renderToStaticMarkup(<VerifyEmailStatus sent="1" />);
  assert.ok(sent.includes(SPAM_FOLDER_NOTICE));
  assert.match(sent, /Reenviar el enlace/);
  assert.match(sent, /Escribí mal mi correo/);
  assert.ok(renderToStaticMarkup(<VerifyEmailStatus resend />).includes(SPAM_FOLDER_NOTICE));
  assert.ok(renderToStaticMarkup(<PasswordResetSentNotice />).includes(SPAM_FOLDER_NOTICE));
  // An email that could not go out is not announced as sent.
  const failed = renderToStaticMarkup(<VerifyEmailStatus sent="error" />);
  assert.match(failed, /no pudimos enviar el correo/);
  assert.doesNotMatch(failed, /Te enviamos un enlace/);
});

test("confirming the email says which firm the account entered", () => {
  assert.match(
    renderToStaticMarkup(<VerifiedEmailNotice joined={{ organizationName: "Despacho Inventado", roleLabel: "Valuador" }} missed={false} />),
    /Ya formas parte de Despacho Inventado como Valuador/,
  );
  assert.match(renderToStaticMarkup(<VerifiedEmailNotice joined={null} missed />), /la invitación del despacho ya no está vigente/);
  assert.doesNotMatch(renderToStaticMarkup(<VerifiedEmailNotice joined={null} missed={false} />), /despacho/);
});

test("the brand panel stays while the form scrolls, and its line does not name a country", () => {
  const html = renderToStaticMarkup(<AuthShell wide>formulario</AuthShell>);
  assert.match(html, /<aside[^>]*lg:sticky[^>]*lg:h-dvh|<aside[^>]*class="[^"]*lg:sticky[^"]*lg:h-dvh/);
  assert.match(html, /max-w-3xl/);
  assert.match(html, /Software de valuación de bienes/);
  assert.doesNotMatch(html, /en México/);
});
