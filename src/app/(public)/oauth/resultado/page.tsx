import type { Metadata } from "next";
import { AuthCard } from "@/features/auth/components/auth-card";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Acceso con Google",
  robots: { index: false, follow: false },
};

const oauthMessages: Record<string, { title: string; description: string; severity: "warning" | "error" }> = {
  oauth_rate_limited: {
    title: "Demasiados intentos",
    description: "Espera unos minutos antes de volver a iniciar sesión con Google.",
    severity: "warning",
  },
  oauth_cancelled: {
    title: "Inicio con Google cancelado",
    description: "No se completó la autorización con Google. Puedes intentarlo nuevamente cuando quieras.",
    severity: "warning",
  },
  oauth_invalid_state: {
    title: "Solicitud no válida",
    description: "No pudimos validar la solicitud de Google. Vuelve a iniciar sesión.",
    severity: "warning",
  },
  oauth_expired: {
    title: "Solicitud expirada",
    description: "El enlace de autenticación expiró. Inicia el flujo otra vez.",
    severity: "warning",
  },
  oauth_provider_error: {
    title: "Google no pudo autenticarte",
    description: "No pudimos completar la validación con Google. Intenta nuevamente.",
    severity: "error",
  },
  oauth_email_unverified: {
    title: "Correo no verificado",
    description: "Google no confirmó que ese correo esté verificado; por seguridad, no se creó una sesión.",
    severity: "warning",
  },
  oauth_account_blocked: {
    title: "Cuenta sin acceso",
    description: "La cuenta existe, pero no puede acceder al sistema en este momento.",
    severity: "warning",
  },
  oauth_account_closed: {
    title: "Cuenta dada de baja",
    description:
      "Esta cuenta está dada de baja. Puedes reactivarla ahora con Google: conservas tu saldo a favor y vuelves a consultar los avalúos que sigan en guarda.",
    severity: "warning",
  },
  oauth_account_inactive: {
    title: "Cuenta inactiva",
    description:
      "Esta cuenta está inactiva porque no generó avalúos durante tres meses. Pide la reactivación por correo: la reactivamos en un máximo de doce horas naturales y tu saldo se conserva.",
    severity: "warning",
  },
  oauth_account_suspended: {
    title: "Cuenta suspendida",
    description:
      "Esta cuenta está suspendida. Escríbenos por correo para aclarar la causa o para pedir el Reporte y la Memoria de cálculo de tus avalúos concluidos. Tu saldo se conserva.",
    severity: "warning",
  },
  oauth_account_identity_check: {
    title: "Cuenta bloqueada",
    description: "El acceso a esta cuenta está bloqueado mientras verificamos la identidad de su titular. Escríbenos por correo; tu saldo se conserva.",
    severity: "warning",
  },
  oauth_account_terminated: {
    title: "Cuenta terminada",
    description: "Esta cuenta está terminada y no se recupera. Si tienes dudas sobre la devolución de lo pagado, escríbenos por correo.",
    severity: "warning",
  },
  oauth_account_conflict: {
    title: "Cuenta en conflicto",
    description: "No pudimos vincular esta cuenta de Google porque existe una configuración incompatible.",
    severity: "warning",
  },
  oauth_session_error: {
    title: "No pudimos crear la sesión",
    description: "La autenticación fue válida, pero no pudimos abrir una sesión local.",
    severity: "error",
  },
  oauth_unknown_error: {
    title: "No pudimos iniciar sesión",
    description: "Ocurrió un problema inesperado durante el inicio con Google.",
    severity: "error",
  },
};

export default async function OAuthResultadoPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; error?: string }>;
}) {
  const params = await searchParams;
  const message = params.error ? oauthMessages[params.error] ?? oauthMessages.oauth_unknown_error : null;

  return (
    <AuthShell>
      <AuthCard title="Google" description="Resultado de autenticación externa.">
        <Alert
          variant={message?.severity === "error" ? "destructive" : "default"}
          className={message?.severity === "warning" ? "border-amber-500/50 text-amber-700 dark:text-amber-400 *:data-[slot=alert-description]:text-amber-700/90 dark:*:data-[slot=alert-description]:text-amber-400/90" : undefined}
        >
          <AlertTitle>{message ? message.title : "Autenticación completada"}</AlertTitle>
          <AlertDescription>
            {message ? message.description : "Tu cuenta fue autenticada. Puedes continuar al dashboard."}
          </AlertDescription>
        </Alert>
        {params.error === "oauth_account_closed" ? (
          // Terms 14.3: the person reactivates with the same sign-up method, whenever they want.
          <Button className="mt-4 w-full" render={<a href="/api/auth/google?reactivar=1" />}>
            Reactivar mi cuenta con Google
          </Button>
        ) : null}
        <Button
          className="mt-4 w-full"
          variant={params.error === "oauth_account_closed" ? "outline" : "default"}
          render={<Link href={message ? "/iniciar-sesion" : "/dashboard"} />}
        >
          {message ? "Volver a iniciar sesión" : "Ir al dashboard"}
        </Button>
      </AuthCard>
    </AuthShell>
  );
}
