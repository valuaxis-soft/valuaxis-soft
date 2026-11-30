import { CheckCircle2, CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SPAM_FOLDER_NOTICE } from "../constants/auth-errors";
import { PendingVerificationOptions } from "./pending-verification-options";
import { VerifyEmailForm } from "./verify-email-form";

/**
 * `sent`: just signed up ("error" when the email could not go out). `resend`:
 * from the sign-in of an account not verified yet. Both offer the link again
 * and correcting the address.
 */
export function VerifyEmailStatus({ token, sent, resend = false }: { token?: string; sent?: string; resend?: boolean }) {
  if (token) return <VerifyEmailForm token={token} />;

  return (
    <div className="grid gap-5">
      {sent === "error" ? (
        <Alert variant="destructive">
          <CircleAlert className="size-4" />
          <AlertTitle>Tu cuenta quedó creada, pero no pudimos enviar el correo</AlertTitle>
          <AlertDescription>Pide el enlace de verificación de nuevo aquí abajo.</AlertDescription>
        </Alert>
      ) : sent ? (
        <Alert>
          <CheckCircle2 className="size-4" />
          <AlertTitle>Revisa tu correo</AlertTitle>
          <AlertDescription>
            <p>Te enviamos un enlace para verificar tu cuenta.</p>
            <p className="mt-1 font-medium text-foreground" data-spam-notice="">
              {SPAM_FOLDER_NOTICE}
            </p>
          </AlertDescription>
        </Alert>
      ) : (
        <Alert>
          <CircleAlert className="size-4" />
          <AlertTitle>{resend ? "Falta verificar tu correo" : "Enlace requerido"}</AlertTitle>
          <AlertDescription>
            <p>{resend ? "Abre el enlace que te enviamos al crear tu cuenta." : "Abre esta pantalla desde el enlace de verificación que te enviamos."}</p>
            <p className="mt-1 font-medium text-foreground" data-spam-notice="">
              {SPAM_FOLDER_NOTICE}
            </p>
          </AlertDescription>
        </Alert>
      )}
      <PendingVerificationOptions />
    </div>
  );
}
