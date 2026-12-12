import { parseRegisterInput, parseRegistrationConsentFields } from "../validations/register.schema";

/**
 * What «Crear cuenta» holds and sends. The values live in the form's state and
 * are sent from there: a box is never read back from its hidden input, which
 * the browser resets after a failed submit while the box still shows ticked.
 */

export const REGISTER_TEXT_FIELDS = [
  "name",
  "paternalLastName",
  "maternalLastName",
  "email",
  "phone",
  "rfc",
  "municipality",
  "state",
  "cedula",
  "specialty",
  "organizationName",
  "password",
  "confirmPassword",
] as const;

export type RegisterTextField = (typeof REGISTER_TEXT_FIELDS)[number];
export type RegisterTextValues = Record<RegisterTextField, string>;

export const EMPTY_REGISTER_VALUES = Object.fromEntries(REGISTER_TEXT_FIELDS.map((field) => [field, ""])) as RegisterTextValues;

type Boxes = { adult: boolean; privacy: boolean; terms: boolean; commercial: boolean; newsletter: boolean; statistics: boolean };

const BOX_FIELDS: Record<keyof Boxes, string> = {
  adult: "adultDeclaration",
  privacy: "consentPrivacy",
  terms: "consentTerms",
  commercial: "consentCommercial",
  newsletter: "consentNewsletter",
  statistics: "consentStatistics",
};

export const REGISTER_BOX_FIELDS = Object.values(BOX_FIELDS);

/** The fields that can have an error, top to bottom as the form shows them. */
const ERROR_FIELDS: Record<string, string> = {
  name: "Nombre",
  paternalLastName: "Apellido paterno",
  email: "Correo electrónico",
  phone: "Teléfono",
  rfc: "RFC",
  state: "Estado",
  municipality: "Municipio",
  specialty: "Especialidad",
  cedula: "Cédula profesional",
  password: "Contraseña",
  confirmPassword: "Confirmar contraseña",
  adultDeclaration: "Mayoría de edad",
  consentPrivacy: "Aviso de privacidad",
  consentTerms: "Términos y condiciones",
};

export type RegisterSubmitKind = "password" | "google";
export type FieldErrors = Record<string, string[]>;

export function buildRegisterFormData(
  values: RegisterTextValues,
  boxes: Boxes,
  fixed: { versionIds: readonly number[]; invitationToken?: string },
) {
  const data = new FormData();
  for (const field of REGISTER_TEXT_FIELDS) data.set(field, values[field]);
  for (const [key, field] of Object.entries(BOX_FIELDS)) if (boxes[key as keyof Boxes]) data.set(field, "on");
  data.set("legalVersionIds", fixed.versionIds.join(","));
  if (fixed.invitationToken) data.set("invitationToken", fixed.invitationToken);
  return data;
}

/** What the server would answer about the fields now, with its own rules. */
export function currentFieldErrors(kind: RegisterSubmitKind, data: FormData): FieldErrors {
  return kind === "google" ? parseRegistrationConsentFields(data).fieldErrors : parseRegisterInput(data).fieldErrors;
}

/** The errors to show: of those the last submit flagged, the ones still there. One goes as soon as its field is fixed. */
export function remainingErrors(flagged: readonly string[], current: FieldErrors): FieldErrors {
  return Object.fromEntries(Object.entries(current).filter(([field]) => flagged.includes(field)));
}

/** The errors as the summary lists them, in the order of the form. */
export function errorSummary(errors: FieldErrors) {
  return Object.keys(ERROR_FIELDS)
    .filter((field) => errors[field]?.length)
    .map((field) => ({ field, label: ERROR_FIELDS[field], message: errors[field][0] }));
}
