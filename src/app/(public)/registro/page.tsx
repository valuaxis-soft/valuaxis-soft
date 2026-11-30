import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/components/auth-card";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { RegisterForm } from "@/features/auth/components/register-form";
import { getCurrentSession } from "@/features/auth/services/session.service";
import { invitationPath } from "@/features/auth/rules/registration.rules";
import { describeInvitation, type InvitationDescription } from "@/features/team/team.service";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { SimplifiedNoticePanel } from "@/features/legal/components/simplified-notice-panel";
import { getLegalAcceptanceContext } from "@/features/legal/consent.service";

export const metadata: Metadata = {
  title: "Crear cuenta",
  description:
    "Crea tu cuenta y la de tu despacho en Valuaxis Soft, la plataforma web para peritos valuadores y despachos de avalúos en México.",
  alternates: { canonical: "/registro" },
};

// The legal documents in force are read on each visit: a new version shows at once.
export const dynamic = "force-dynamic";

export default async function RegistroPage({ searchParams }: { searchParams: Promise<{ invitacion?: string | string[] }> }) {
  const { invitacion } = await searchParams;
  const token = typeof invitacion === "string" && invitacion ? invitacion : null;
  const session = await getCurrentSession();
  // Signed in already: the invitation's own page accepts it.
  if (session) redirect(token ? invitationPath(token) : "/dashboard");
  const invitation = token ? await describeInvitation(token, null) : null;
  const pending = token && invitation?.state === "pendiente" ? { token, ...invitation } : null;
  const legal = await getLegalAcceptanceContext();

  return (
    <AuthShell wide>
      {invitation && !pending ? <LapsedInvitationNotice state={invitation.state} /> : null}
      <AuthCard
        title="Crear cuenta"
        description={pending ? "Registra tu usuario para entrar al despacho que te invitó." : "Registra tu usuario y organización inicial."}
      >
        <RegisterForm
          invitation={
            pending
              ? {
                  token: pending.token,
                  email: pending.email,
                  organizationName: pending.organizationName,
                  roleLabel: pending.roleLabel,
                  invitedBy: pending.invitedBy,
                }
              : undefined
          }
          legal={{
            notice: legal.notice ? <SimplifiedNoticePanel text={legal.notice.text} link={legal.notice.link} integral={legal.links["privacidad-integral"]} /> : null,
            boxTexts: legal.boxTexts,
            links: legal.links,
            versionIds: legal.versionIds,
          }}
        />
      </AuthCard>
    </AuthShell>
  );
}

const LAPSED_INVITATION: Record<Exclude<InvitationDescription["state"], "pendiente">, string> = {
  invalida: "El enlace no es correcto o el equipo ya no existe. Pide que te la envíen de nuevo.",
  vencida: "La invitación venció. Pide que te la reenvíen y abre el enlace nuevo.",
  cancelada: "La invitación fue cancelada o reemplazada por otra. Busca el correo más reciente o pide que te la reenvíen.",
  aceptada: "La invitación ya se usó. Si fuiste tú, inicia sesión.",
};

/** A link that no longer works: said before the person fills the form thinking it joins the firm. */
function LapsedInvitationNotice({ state }: { state: InvitationDescription["state"] }) {
  if (state === "pendiente") return null;
  return (
    <Alert variant="destructive" data-lapsed-invitation={state}>
      <AlertTitle>Este enlace de invitación ya no sirve</AlertTitle>
      <AlertDescription>{LAPSED_INVITATION[state]} Si creas tu cuenta aquí, será sin el despacho que te invitó.</AlertDescription>
    </Alert>
  );
}
