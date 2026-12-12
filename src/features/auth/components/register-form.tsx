"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Mail, UserRound, Building2, Phone, Users } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import {
  ConsentCheckboxes,
  EMPTY_CONSENT_BOXES,
  requiredBoxesTicked,
  type ConsentBoxState,
  type ConsentLinks,
} from "@/features/legal/components/consent-checkboxes";
import { registerAction, startGoogleRegistrationAction, type RegisterActionState } from "../actions/register.action";
import {
  EMPTY_REGISTER_VALUES,
  REGISTER_BOX_FIELDS,
  buildRegisterFormData,
  currentFieldErrors,
  errorSummary,
  remainingErrors,
  type FieldErrors,
  type RegisterSubmitKind,
  type RegisterTextField,
  type RegisterTextValues,
} from "../rules/register-form.rules";
import { invitationPath } from "../rules/registration.rules";
import { MEXICAN_STATES } from "../constants/mexican-states";
import { AuthDivider } from "./auth-divider";
import { AuthFeedback } from "./auth-feedback";
import { GoogleLogo } from "./google-auth-button";
import { PasswordField } from "./password-field";
import { PasswordStrength } from "./password-strength";
import { PENDING_EMAIL_KEY, REGISTER_DRAFT_KEY, tabStorage } from "./submit-keeping-values";

const initialState: RegisterActionState = { ok: true, data: undefined };

/** What the page reads from the legal documents in force (or their drafts, while nothing is published). */
export type RegisterLegalProps = {
  /** Part I of the simplified notice, rendered on the server. */
  notice: ReactNode;
  boxTexts: Record<1 | 2 | 3 | 4, string>;
  links: ConsentLinks;
  versionIds: number[];
};

/** The pending invitation the sign-up started from: its email is the account's, and its firm the one it joins. */
export type RegisterInvitation = { token: string; email: string; organizationName: string; roleLabel: string; invitedBy: string };

/** The text kept in this tab while filling the form; the phone, the license and the password are not. */
const DRAFT_FIELDS = ["name", "paternalLastName", "maternalLastName", "email", "organizationName", "specialty", "municipality", "state"] as const;

function readDraft(): Partial<RegisterTextValues> {
  try {
    const saved = JSON.parse(tabStorage.get(REGISTER_DRAFT_KEY) ?? "null") as Record<string, unknown> | null;
    if (!saved) return {};
    return Object.fromEntries(DRAFT_FIELDS.filter((key) => typeof saved[key] === "string" && saved[key]).map((key) => [key, saved[key]])) as Partial<RegisterTextValues>;
  } catch {
    return {};
  }
}

/**
 * «Crear cuenta» (matrix 1.1): the account's data, the simplified notice in
 * full, the age declaration and the boxes. The buttons accept only with
 * casillas 1 and T (and the age) ticked; pressing one is the act of acceptance.
 * Only the typed text is kept in the browser while filling it, never a box.
 * Everything sent comes from the state (register-form.rules.ts), so a rejected
 * submit keeps every value and every box as the person left them.
 */
export function RegisterForm({ legal, invitation }: { legal: RegisterLegalProps; invitation?: RegisterInvitation }) {
  const [answer, submitAction, busy] = useActionState(
    (previous: RegisterActionState, sent: { kind: RegisterSubmitKind; data: FormData }) =>
      sent.kind === "google" ? startGoogleRegistrationAction(previous, sent.data) : registerAction(previous, sent.data),
    initialState,
  );
  const [values, setValues] = useState<RegisterTextValues>({ ...EMPTY_REGISTER_VALUES, email: invitation?.email ?? "" });
  const [boxes, setBoxes] = useState<ConsentBoxState>(EMPTY_CONSENT_BOXES);
  const [lastButton, setLastButton] = useState<RegisterSubmitKind>("password");
  /** The fields the last rejected submit flagged: their errors show until each one is fixed. */
  const [flagged, setFlagged] = useState<string[]>([]);
  /** What only the server knows (an email already registered), until that field changes. */
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [answered, setAnswered] = useState<RegisterActionState>(initialState);
  const [dismissed, setDismissed] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const focusError = useRef(false);

  const canAccept = requiredBoxesTicked(boxes);
  const pending = busy && lastButton === "password";
  const googlePending = busy && lastButton === "google";
  const fixed = { versionIds: legal.versionIds, invitationToken: invitation?.token };

  // A new answer from the server: its errors are the ones to show.
  if (answer !== answered) {
    setAnswered(answer);
    setDismissed(false);
    if (!answer.ok) setServerErrors(answer.fieldErrors ?? {});
  }

  const current = flagged.length ? currentFieldErrors(lastButton, buildRegisterFormData(values, boxes, fixed)) : {};
  const fieldErrors: FieldErrors = { ...serverErrors, ...remainingErrors(flagged, current) };
  const summary = errorSummary(fieldErrors);
  const error = (field: string) => fieldErrors[field]?.[0];
  const serverMessage = !answer.ok && !dismissed && answer.code !== "VALIDATION_ERROR" ? answer : null;

  // The draft of this tab, after hydration: the server does not have it.
  useEffect(() => {
    const draft = readDraft();
    if (invitation) delete draft.email;
    if (Object.keys(draft).length) {
      const frame = requestAnimationFrame(() =>
        setValues((previous) => ({ ...previous, ...Object.fromEntries(Object.entries(draft).filter(([key]) => !previous[key as RegisterTextField])) })),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [invitation]);

  const firstError = summary[0]?.field;
  useEffect(() => {
    if (!focusError.current || busy) return;
    focusError.current = false;
    if (firstError) focusField(formRef.current, firstError);
  }, [firstError, busy, answer]);

  const change = (field: RegisterTextField, value: string) => {
    const next = { ...values, [field]: value };
    setValues(next);
    if (serverErrors[field]) {
      setServerErrors(Object.fromEntries(Object.entries(serverErrors).filter(([key]) => key !== field)));
      setDismissed(true);
    }
    tabStorage.set(REGISTER_DRAFT_KEY, JSON.stringify(Object.fromEntries(DRAFT_FIELDS.map((key) => [key, next[key]]))));
  };
  const onChange = (event: ChangeEvent<HTMLInputElement>) => change(event.target.name as RegisterTextField, event.target.value);

  const changeBoxes = (next: ConsentBoxState) => {
    setBoxes(next);
    setServerErrors(Object.fromEntries(Object.entries(serverErrors).filter(([key]) => !REGISTER_BOX_FIELDS.includes(key))));
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const kind: RegisterSubmitKind = submitter?.hasAttribute("data-register-google") ? "google" : "password";
    if (busy || !canAccept) return;
    // What the browser filled in before the page woke up is on the fields, not yet in the state.
    const typed = new FormData(event.currentTarget);
    const latest = Object.fromEntries(
      Object.entries(values).map(([field, value]) => [field, String(typed.get(field) ?? value)]),
    ) as RegisterTextValues;
    setValues(latest);
    setLastButton(kind);
    const data = buildRegisterFormData(latest, boxes, fixed);
    const found = currentFieldErrors(kind, data);
    focusError.current = true;
    setServerErrors({});
    setFlagged(Object.keys(found));
    setDismissed(true);
    if (Object.keys(found).length) {
      // Already visible from a previous try: the effect would not run again.
      const first = errorSummary(found)[0]?.field;
      if (first && first === firstError) focusField(formRef.current, first);
      return;
    }
    tabStorage.set(PENDING_EMAIL_KEY, latest.email.trim().toLowerCase());
    startTransition(() => submitAction({ kind, data }));
  };

  const text = (field: RegisterTextField) => ({
    id: field,
    name: field,
    disabled: busy,
    value: values[field],
    onChange,
    "aria-invalid": Boolean(error(field)) || undefined,
    "aria-describedby": error(field) ? `${field}-error` : undefined,
  });

  return (
    <form ref={formRef} method="post" onSubmit={submit} noValidate className="@container grid gap-5" autoComplete="on">
      {invitation ? (
        <Alert data-register-invitation="">
          <Users className="size-4" />
          <AlertTitle>
            {invitation.invitedBy} te invitó a {invitation.organizationName}
          </AlertTitle>
          <AlertDescription>
            <p>
              Al crear tu cuenta y verificar tu correo entras a {invitation.organizationName} como {invitation.roleLabel}, sin volver a abrir el enlace.
            </p>
            <p className="mt-2">
              ¿Ya tienes cuenta con {invitation.email}?{" "}
              <Link className="font-medium text-foreground underline underline-offset-4" href={loginWithInvitation(invitation.token)}>
                Inicia sesión y acepta la invitación
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-5 @lg:grid-cols-2">
        <Field data-invalid={Boolean(error("name"))}>
          <FieldLabel htmlFor="name">Nombre</FieldLabel>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input {...text("name")} autoComplete="given-name" className="pl-10" />
          </div>
          <FieldError id="name-error">{error("name")}</FieldError>
        </Field>

        <Field data-invalid={Boolean(error("paternalLastName"))}>
          <FieldLabel htmlFor="paternalLastName">Apellido paterno</FieldLabel>
          <Input {...text("paternalLastName")} autoComplete="family-name" />
          <FieldError id="paternalLastName-error">{error("paternalLastName")}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="maternalLastName">Apellido materno (opcional)</FieldLabel>
          <Input {...text("maternalLastName")} />
        </Field>

        <Field data-invalid={Boolean(error("email"))}>
          <FieldLabel htmlFor="email">Correo electrónico</FieldLabel>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input {...text("email")} type="email" autoComplete="email" className="pl-10 read-only:bg-muted" readOnly={Boolean(invitation)} />
          </div>
          {invitation ? <FieldDescription className="text-xs">Es el correo de tu invitación.</FieldDescription> : null}
          <FieldError id="email-error">{error("email")}</FieldError>
        </Field>

        <Field data-invalid={Boolean(error("phone"))}>
          <FieldLabel htmlFor="phone">Teléfono</FieldLabel>
          <div className="relative">
            <Phone className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input {...text("phone")} type="tel" inputMode="tel" autoComplete="tel" placeholder="10 dígitos" className="pl-10" />
          </div>
          <FieldError id="phone-error">{error("phone")}</FieldError>
        </Field>

        <Field data-invalid={Boolean(error("rfc"))}>
          <FieldLabel htmlFor="rfc">RFC</FieldLabel>
          <Input {...text("rfc")} autoComplete="off" autoCapitalize="characters" maxLength={16} className="uppercase" />
          <FieldDescription className="text-xs">13 caracteres si eres persona física; 12 si es persona moral.</FieldDescription>
          <FieldError id="rfc-error">{error("rfc")}</FieldError>
        </Field>

        <Field data-invalid={Boolean(error("state"))}>
          <FieldLabel htmlFor="state">Estado</FieldLabel>
          <NativeSelect
            id="state"
            name="state"
            disabled={busy}
            value={values.state}
            onChange={(event) => change("state", event.target.value)}
            aria-invalid={Boolean(error("state")) || undefined}
            aria-describedby={error("state") ? "state-error" : undefined}
            autoComplete="address-level1"
            className="w-full [&>select]:h-11 [&>select]:pl-3"
          >
            <NativeSelectOption value="">Elige tu estado</NativeSelectOption>
            {MEXICAN_STATES.map((state) => (
              <NativeSelectOption key={state} value={state}>
                {state}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError id="state-error">{error("state")}</FieldError>
        </Field>

        <Field data-invalid={Boolean(error("municipality"))}>
          <FieldLabel htmlFor="municipality">Municipio</FieldLabel>
          <Input {...text("municipality")} autoComplete="address-level2" placeholder="Por ejemplo: Zapopan" />
          <FieldError id="municipality-error">{error("municipality")}</FieldError>
        </Field>

        <Field data-invalid={Boolean(error("specialty"))}>
          <FieldLabel htmlFor="specialty">Especialidad</FieldLabel>
          <Input {...text("specialty")} placeholder="Por ejemplo: inmuebles" />
          <FieldError id="specialty-error">{error("specialty")}</FieldError>
        </Field>

        <Field data-invalid={Boolean(error("cedula"))} className={invitation ? "@lg:col-span-2" : undefined}>
          <FieldLabel htmlFor="cedula">Cédula profesional (si la tienes)</FieldLabel>
          <Input {...text("cedula")} inputMode="numeric" autoComplete="off" />
          <FieldError id="cedula-error">{error("cedula")}</FieldError>
        </Field>

        {invitation ? null : (
          <Field>
            <FieldLabel htmlFor="organizationName">Organización (opcional)</FieldLabel>
            <div className="relative">
              <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input {...text("organizationName")} autoComplete="organization" className="pl-10" />
            </div>
          </Field>
        )}

        <Field data-invalid={Boolean(error("password"))}>
          <FieldLabel htmlFor="password">Contraseña</FieldLabel>
          <PasswordField
            id="password"
            name="password"
            placeholder="Crea una contraseña segura"
            autoComplete="new-password"
            disabled={busy}
            invalid={Boolean(error("password"))}
            onValueChange={(value) => change("password", value)}
            value={values.password}
          />
          <FieldError id="password-error">{error("password")}</FieldError>
          <PasswordStrength password={values.password} />
        </Field>

        <Field data-invalid={Boolean(error("confirmPassword"))}>
          <FieldLabel htmlFor="confirmPassword">Confirmar contraseña</FieldLabel>
          <PasswordField
            id="confirmPassword"
            name="confirmPassword"
            placeholder="Repite tu contraseña"
            autoComplete="new-password"
            disabled={busy}
            invalid={Boolean(error("confirmPassword"))}
            onValueChange={(value) => change("confirmPassword", value)}
            value={values.confirmPassword}
          />
          <FieldError id="confirmPassword-error">{error("confirmPassword")}</FieldError>
        </Field>
      </div>

      {legal.notice}

      <ConsentCheckboxes boxTexts={legal.boxTexts} links={legal.links} state={boxes} onChange={changeBoxes} disabled={busy} errors={fieldErrors} />

      <div className="grid gap-3">
        {serverMessage ? (
          <AuthFeedback message={serverMessage.message} severity={serverMessage.severity}>
            {serverMessage.code === "EMAIL_ALREADY_REGISTERED" ? (
              <>
                <Link
                  className="font-medium text-foreground underline underline-offset-4"
                  href={invitation ? loginWithInvitation(invitation.token) : "/iniciar-sesion"}
                >
                  Iniciar sesión
                </Link>
                <Link className="font-medium text-foreground underline underline-offset-4" href="/recuperar-contrasena">
                  Recuperar contraseña
                </Link>
              </>
            ) : null}
            {serverMessage.code === "ACCOUNT_USES_GOOGLE" ? (
              <a
                className="font-medium text-foreground underline underline-offset-4"
                href={invitation ? `/api/auth/google?returnTo=${encodeURIComponent(invitationPath(invitation.token))}` : "/api/auth/google"}
              >
                Continuar con Google
              </a>
            ) : null}
            {serverMessage.code === "LEGAL_DOCUMENTS_CHANGED" ? (
              <a
                className="font-medium text-foreground underline underline-offset-4"
                href={invitation ? `/registro?invitacion=${encodeURIComponent(invitation.token)}` : "/registro"}
              >
                Ver la versión nueva
              </a>
            ) : null}
            {serverMessage.code === "INVITATION_NOT_PENDING" ? (
              <a className="font-medium text-foreground underline underline-offset-4" href="/registro">
                Crear cuenta sin la invitación
              </a>
            ) : null}
          </AuthFeedback>
        ) : null}
        {summary.length ? (
          <Alert variant="destructive" aria-live="polite" data-register-summary="">
            <AlertTitle>{summary.length === 1 ? "Falta corregir un dato" : `Faltan corregir ${summary.length} datos`}</AlertTitle>
            <AlertDescription>
              <ul className="grid gap-1">
                {summary.map(({ field, label, message }) => (
                  <li key={field}>
                    <button
                      type="button"
                      className="rounded-sm text-left underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                      onClick={() => focusField(formRef.current, field)}
                    >
                      {label}: {message}
                    </button>
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" disabled={busy || !canAccept} className="w-full" data-register-submit="">
          {pending ? <Spinner className="size-4" /> : null}
          Crear cuenta
        </Button>
        {!canAccept ? (
          <FieldDescription className="text-center text-xs">
            Para continuar, declara que eres mayor de edad y marca la casilla del aviso de privacidad y la de los términos.
          </FieldDescription>
        ) : null}
      </div>

      <AuthDivider />
      <Button
        type="submit"
        variant="outline"
        className="w-full"
        disabled={busy || !canAccept}
        aria-busy={googlePending}
        data-register-google=""
      >
        <GoogleLogo />
        {googlePending ? "Conectando..." : "Continuar con Google"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        ¿Ya tienes cuenta?{" "}
        <Link className="text-foreground" href={invitation ? loginWithInvitation(invitation.token) : "/iniciar-sesion"}>
          Inicia sesión
        </Link>
      </p>
    </form>
  );
}

/** Signing in with the invitation at hand: its page opens next, to accept it. */
const loginWithInvitation = (token: string) => `/iniciar-sesion?redirectTo=${encodeURIComponent(invitationPath(token))}`;

/** Brings a field into view and puts the cursor on it (or the focus on its box). */
function focusField(form: HTMLFormElement | null, field: string) {
  const input = form?.querySelector<HTMLElement>(`[name="${field}"]`);
  const target = input?.closest('[data-slot="field"]')?.querySelector<HTMLElement>('[data-slot="checkbox"]') ?? input;
  if (!target) return;
  target.scrollIntoView({ block: "center" });
  target.focus({ preventScroll: true });
}
