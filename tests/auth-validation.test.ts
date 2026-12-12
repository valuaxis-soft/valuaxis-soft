import assert from "node:assert/strict";
import { test } from "node:test";
import { authErrorMessages, authErrorSeverity } from "../src/features/auth/constants/auth-errors";
import { parseForgotPasswordInput } from "../src/features/auth/validations/forgot-password.schema";
import { parseLoginInput } from "../src/features/auth/validations/login.schema";
import { parseRegisterInput } from "../src/features/auth/validations/register.schema";
import { parseResetPasswordInput } from "../src/features/auth/validations/reset-password.schema";

function form(values: Record<string, string | boolean>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "boolean") {
      if (value) formData.set(key, "on");
      continue;
    }
    formData.set(key, value);
  }
  return formData;
}

test("login validation reports each required field", () => {
  const parsed = parseLoginInput(form({}));

  assert.equal(parsed.ok, false);
  assert.deepEqual(parsed.fieldErrors.email, ["Escribe tu correo electrónico."]);
  assert.deepEqual(parsed.fieldErrors.password, ["Escribe tu contraseña."]);
});

test("login validation reports invalid email format", () => {
  const parsed = parseLoginInput(form({ email: "correo", password: "secret" }));

  assert.equal(parsed.ok, false);
  assert.deepEqual(parsed.fieldErrors.email, ["Escribe un correo electrónico válido."]);
});

test("register validation reports required fields, password policy and mismatched confirmation", () => {
  const parsed = parseRegisterInput(
    form({
      email: "bad",
      password: "short",
      confirmPassword: "different",
    }),
  );

  assert.equal(parsed.ok, false);
  assert.deepEqual(parsed.fieldErrors.name, ["Escribe tu nombre."]);
  assert.deepEqual(parsed.fieldErrors.paternalLastName, ["Escribe tu apellido."]);
  assert.deepEqual(parsed.fieldErrors.email, ["Escribe un correo electrónico válido."]);
  assert.match(parsed.fieldErrors.password?.join(" "), /10 caracteres/);
  assert.deepEqual(parsed.fieldErrors.confirmPassword, ["Las contraseñas no coinciden."]);
  assert.deepEqual(parsed.fieldErrors.phone, ["Escribe tu teléfono."]);
  assert.deepEqual(parsed.fieldErrors.specialty, ["Escribe tu especialidad."]);
  assert.deepEqual(parsed.fieldErrors.rfc, ["Escribe tu RFC."]);
  assert.deepEqual(parsed.fieldErrors.municipality, ["Escribe tu municipio."]);
  assert.deepEqual(parsed.fieldErrors.state, ["Elige tu estado."]);
  assert.deepEqual(parsed.fieldErrors.adultDeclaration, ["Solo pueden registrarse personas mayores de edad."]);
  assert.deepEqual(parsed.fieldErrors.consentPrivacy, ["Marca la casilla del aviso de privacidad para continuar."]);
  assert.deepEqual(parsed.fieldErrors.consentTerms, ["Marca la casilla de los términos y condiciones para continuar."]);
});

test("forgot password validation distinguishes missing and invalid email", () => {
  assert.deepEqual(parseForgotPasswordInput(form({})).fieldErrors.email, ["Escribe tu correo electrónico."]);
  assert.deepEqual(parseForgotPasswordInput(form({ email: "bad" })).fieldErrors.email, [
    "Escribe un correo electrónico válido.",
  ]);
});

test("reset password validation reports missing token and mismatched passwords", () => {
  const parsed = parseResetPasswordInput(
    form({
      password: "Valid-password-1",
      confirmPassword: "Valid-password-2",
    }),
  );

  assert.equal(parsed.ok, false);
  assert.deepEqual(parsed.fieldErrors.token, ["El enlace no es válido."]);
  assert.deepEqual(parsed.fieldErrors.confirmPassword, ["Las contraseñas no coinciden."]);
});

test("auth domain messages classify recoverable conflicts as warnings", () => {
  assert.equal(
    authErrorMessages.EMAIL_ALREADY_REGISTERED,
    "Ya existe una cuenta asociada a este correo. Inicia sesión o recupera tu contraseña.",
  );
  assert.equal(authErrorSeverity.EMAIL_ALREADY_REGISTERED, "warning");
  assert.equal(authErrorMessages.INVALID_CREDENTIALS, "El correo o la contraseña son incorrectos.");
  assert.equal(authErrorSeverity.INVALID_CREDENTIALS, "error");
  assert.equal(authErrorMessages.EMAIL_NOT_VERIFIED, "Tu correo todavía no ha sido verificado. Revisa tu bandeja de entrada y la carpeta de spam o correo no deseado, o pide un enlace nuevo.");
  assert.equal(authErrorSeverity.ACCOUNT_USES_GOOGLE, "warning");
  assert.equal(authErrorSeverity.OAUTH_ACCOUNT_CONFLICT, "warning");
});
