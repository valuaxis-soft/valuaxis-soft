"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { verifyEmailAction, type VerifiedEmail, type VerifyEmailActionState } from "../actions/verify-email.action";
import { PendingVerificationOptions } from "./pending-verification-options";

/** What comes next, once the email is confirmed. */
export function VerifiedEmailNotice({ joined, missed }: VerifiedEmail) {
  return (
    <div className="grid gap-4">
      <Alert>
        <CheckCircle2 className="size-4" />
        <AlertTitle>Correo verificado</AlertTitle>
        <AlertDescription>
          {joined ? (
            <p data-joined-team="">
              Ya formas parte de {joined.organizationName} como {joined.roleLabel}. Inicia sesión para entrar al despacho.
            </p>
          ) : missed ? (
            <p>
              Tu cuenta quedó lista, pero la invitación del despacho ya no está vigente. Pide que te la reenvíen: al iniciar sesión la verás en tu tablero.
            </p>
          ) : (
            <p>Tu cuenta está lista. Inicia sesión para entrar.</p>
          )}
        </AlertDescription>
      </Alert>
      <Button className="w-full" nativeButton={false} render={<Link href="/iniciar-sesion" />}>
        Iniciar sesión
      </Button>
    </div>
  );
}

export function VerifyEmailForm({ token }: { token: string }) {
  const [result, formAction, pending] = useActionState<VerifyEmailActionState, FormData>(verifyEmailAction, null);

  if (result?.ok) return <VerifiedEmailNotice {...result.data} />;

  if (result) {
    return (
      <div className="grid gap-5">
        <Alert variant="destructive">
          <CircleAlert className="size-4" />
          <AlertTitle>No pudimos verificar el correo</AlertTitle>
          <AlertDescription>
            {result.message} Si pediste otro enlace, usa el del correo más reciente; si ya lo habías verificado, inicia sesión.
          </AlertDescription>
        </Alert>
        <PendingVerificationOptions />
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <p className="text-sm text-muted-foreground">Confirma que este correo te pertenece para activar tu cuenta.</p>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Verificando..." : "Confirmar mi correo"}
      </Button>
    </form>
  );
}
