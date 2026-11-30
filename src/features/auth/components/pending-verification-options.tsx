"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { changePendingEmailAction, resendVerificationAction, type PendingVerificationState } from "../actions/pending-verification.action";
import { SPAM_FOLDER_NOTICE, authErrorMessages } from "../constants/auth-errors";
import { AuthFeedback } from "./auth-feedback";
import { PasswordField } from "./password-field";
import { PENDING_EMAIL_KEY, REGISTER_DRAFT_KEY, submitKeepingValues, tabStorage } from "./submit-keeping-values";

/**
 * On the verification screen: the link again and, when the address was
 * mistyped, correcting it with the account's password. The address the
 * sign-up used comes from this tab; from any other place the person types it.
 */
export function PendingVerificationOptions() {
  const [email, setEmail] = useState("");
  const [changing, setChanging] = useState(false);
  const [resent, resendAction, resending] = useActionState<PendingVerificationState, FormData>(resendVerificationAction, null);

  useEffect(() => {
    // The account exists by now: the draft of «Crear cuenta» is no longer needed.
    tabStorage.remove(REGISTER_DRAFT_KEY);
    const saved = tabStorage.get(PENDING_EMAIL_KEY);
    if (!saved) return;
    const frame = requestAnimationFrame(() => setEmail((current) => current || saved));
    return () => cancelAnimationFrame(frame);
  }, []);

  const emailError = resent && !resent.ok ? resent.fieldErrors?.email?.[0] : undefined;

  return (
    <div className="grid gap-5">
      <form action={resendAction} onSubmit={submitKeepingValues(resendAction)} className="grid gap-3" noValidate data-resend-verification="">
        <Field data-invalid={Boolean(emailError)}>
          <FieldLabel htmlFor="pending-email">¿No te llegó? Te lo enviamos de nuevo</FieldLabel>
          <Input
            id="pending-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="El correo de tu cuenta"
            value={email}
            disabled={resending}
            aria-invalid={Boolean(emailError) || undefined}
            onChange={(event) => setEmail(event.target.value)}
          />
          <FieldError>{emailError}</FieldError>
        </Field>
        {resent?.ok ? (
          <AuthFeedback severity="success" message={authErrorMessages.EMAIL_VERIFICATION_SENT}>
            <p data-spam-notice="">{SPAM_FOLDER_NOTICE}</p>
          </AuthFeedback>
        ) : null}
        {resent && !resent.ok && !resent.fieldErrors ? <AuthFeedback message={resent.message} severity={resent.severity} /> : null}
        <Button type="submit" variant="outline" className="w-full" disabled={resending}>
          {resending ? <Spinner className="size-4" /> : null}
          Reenviar el enlace
        </Button>
      </form>

      {changing ? (
        <ChangePendingEmail
          currentEmail={email}
          onCancel={() => setChanging(false)}
          onChanged={(next) => {
            setEmail(next);
            tabStorage.set(PENDING_EMAIL_KEY, next);
          }}
        />
      ) : (
        <Button type="button" variant="ghost" className="w-full" onClick={() => setChanging(true)}>
          Escribí mal mi correo: cambiarlo
        </Button>
      )}

      <Link className="text-center text-sm text-muted-foreground hover:text-foreground" href="/iniciar-sesion">
        Ir a iniciar sesión
      </Link>
    </div>
  );
}

function ChangePendingEmail({ currentEmail, onCancel, onChanged }: { currentEmail: string; onCancel: () => void; onChanged: (email: string) => void }) {
  const [current, setCurrent] = useState(currentEmail);
  const [state, action, pending] = useActionState<PendingVerificationState, FormData>(async (previous, data) => {
    const result = await changePendingEmailAction(previous, data);
    if (result.ok) onChanged(result.data.email);
    return result;
  }, null);
  const error = (field: string) => (state && !state.ok ? state.fieldErrors?.[field]?.[0] : undefined);

  if (state?.ok) {
    return state.data.sent ? (
      <AuthFeedback severity="success" message={`Listo: cambiamos tu correo y enviamos el enlace a ${state.data.email}.`}>
        <p data-spam-notice="">{SPAM_FOLDER_NOTICE}</p>
      </AuthFeedback>
    ) : (
      <AuthFeedback severity="warning" message={`Cambiamos tu correo a ${state.data.email}, pero no pudimos enviar el enlace. Pídelo de nuevo con «Reenviar el enlace».`} />
    );
  }

  return (
    <form onSubmit={submitKeepingValues(action)} className="grid gap-4 rounded-lg border p-4" noValidate data-change-pending-email="">
      <Field data-invalid={Boolean(error("currentEmail"))}>
        <FieldLabel htmlFor="current-email">Correo con el que te registraste</FieldLabel>
        <Input id="current-email" name="currentEmail" type="email" value={current} disabled={pending} onChange={(event) => setCurrent(event.target.value)} />
        <FieldError>{error("currentEmail")}</FieldError>
      </Field>
      <Field data-invalid={Boolean(error("newEmail"))}>
        <FieldLabel htmlFor="new-email">Correo correcto</FieldLabel>
        <Input id="new-email" name="newEmail" type="email" autoComplete="email" disabled={pending} />
        <FieldError>{error("newEmail")}</FieldError>
      </Field>
      <Field data-invalid={Boolean(error("password"))}>
        <FieldLabel htmlFor="pending-password">Contraseña de tu cuenta</FieldLabel>
        <PasswordField
          id="pending-password"
          name="password"
          placeholder="La que elegiste al registrarte"
          autoComplete="current-password"
          disabled={pending}
          invalid={Boolean(error("password"))}
        />
        <FieldError>{error("password")}</FieldError>
      </Field>
      <FieldDescription className="text-xs">
        Si te registraste desde una invitación, la invitación es para el correo original: con otro correo hay que pedir una nueva.
      </FieldDescription>
      {state && !state.ok && !state.fieldErrors ? <AuthFeedback message={state.message} severity={state.severity} /> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Spinner className="size-4" /> : null}
        Cambiar y enviar el enlace
      </Button>
      <Button type="button" variant="ghost" className="w-full" disabled={pending} onClick={onCancel}>
        Cancelar
      </Button>
    </form>
  );
}
