import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getOperatorAccreditation } from "@/features/accreditation/accreditation.service";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { getOperatorUserBenefits } from "@/features/billing/operator-benefits.service";
import { DashboardHeader } from "@/features/dashboard/components/header";
import { PageContainer, PageHeader } from "@/features/dashboard/components/page-header";
import { UserAccreditationPanel } from "@/features/operator/components/user-accreditation-panel";
import { UserBenefitsPanel } from "@/features/operator/components/user-benefits-panel";
import { OPERATOR_USER_DIRECTORY_HREF } from "@/features/operator/operator-access";
import { cn } from "@/lib/utils";
import { requireOperatorPage } from "@/security/guards/operator-guard";

export const metadata: Metadata = {
  title: "Usuario de la plataforma",
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One user, for the operator (OPERATOR_EMAILS): the review of their
 * professional accreditation (docs/ACREDITACION.md), the spaces where they
 * work with their balance, gifts of Avalúos Disponibles and the discount on
 * every avalúo they buy (both only in their own space; docs/COBRO.md), with
 * the log of both. Nothing of their valuations. Anyone else gets 404; every
 * view is audited.
 */
export default async function OperatorUserBenefitsPage({ params }: PageProps<"/operador/usuarios/[id]">) {
  const { id } = await params;
  const user = await requireOperatorPage(`${OPERATOR_USER_DIRECTORY_HREF}/${id}`);
  if (!UUID.test(id)) notFound();
  const [benefits, accreditation] = await Promise.all([getOperatorUserBenefits(id), getOperatorAccreditation(id)]);
  if (!benefits || !accreditation) notFound();
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: user.organizationId,
    userId: user.id,
    entity: "Operador",
    entityId: `${OPERATOR_USER_DIRECTORY_HREF}/${id}`,
    action: "OPERATOR_USER_BENEFITS_VIEW",
    result: "OK",
  });

  return (
    <div className="min-h-dvh bg-background">
      <DashboardHeader user={user} />
      <PageContainer width="wide">
        <PageHeader
          eyebrow="Operación de la plataforma"
          title={benefits.user.name || benefits.user.email}
          description="Revisa su acreditación profesional, regálale avalúos disponibles o dale un descuento en cada avalúo que compre. Los regalos y el descuento solo aplican en su espacio propio (su cuenta personal), no en los despachos donde es miembro. Todo queda en la bitácora con tu correo y la fecha."
          actions={
            <Link href={OPERATOR_USER_DIRECTORY_HREF} className={cn(buttonVariants({ variant: "outline" }), "h-11 gap-1 px-4 sm:h-10")}>
              <ChevronLeft className="size-4" aria-hidden="true" />
              Usuarios de la plataforma
            </Link>
          }
        />
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{benefits.user.email}</span>
          <Badge variant={benefits.user.phoneVerified ? "secondary" : "outline"}>{benefits.user.phoneVerified ? "Teléfono verificado" : "Teléfono sin verificar"}</Badge>
          <Badge variant={benefits.user.accredited ? "default" : "outline"}>{benefits.user.accredited ? "Acreditado" : "No acreditado"}</Badge>
        </div>
        <div className="grid gap-6">
          <UserAccreditationPanel userPublicId={benefits.user.publicId} userName={benefits.user.name} accreditation={accreditation} />
          <UserBenefitsPanel benefits={benefits} />
        </div>
      </PageContainer>
    </div>
  );
}
