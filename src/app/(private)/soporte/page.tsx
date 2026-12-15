import type { Metadata } from "next";
import Link from "next/link";
import { CirclePlay, Clock, Mail, MessageCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardHeader } from "@/features/dashboard/components/header";
import { PageContainer, PageHeader } from "@/features/dashboard/components/page-header";
import { todayInMexico } from "@/features/firm/firm-rules";
import { getValuationDisplay } from "@/features/firm/valuation-display.service";
import { nameOfValuation, namedValuationSelect } from "@/features/valuations/services/valuation-name";
import { FailureReportForm } from "@/features/support/components/failure-report-form";
import { FailureReportList } from "@/features/support/components/failure-report-list";
import { listFailureReports } from "@/features/support/failure-report.service";
import { SUPPORT_HOURS, SUPPORT_HREF, supportContact } from "@/features/support/support-contact";
import { TUTORIALS, TUTORIALS_HREF } from "@/features/tutorials/tutorial-catalog";
import { prisma } from "@/infrastructure/database/prisma-client";
import { env } from "@/lib/env";
import { requireSession } from "@/security/guards/require-session";

export const metadata: Metadata = { title: "Ayuda y soporte" };

/**
 * «Ayuda y soporte» (matrix 1.9): the support email and WhatsApp, the form to
 * report a failure and the user's own reports with their responses. Any role.
 */
export default async function SupportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireSession(SUPPORT_HREF);
  const requested = (await searchParams).avaluo;
  const [valuations, reports, display] = await Promise.all([
    prisma.avaluo.findMany({
      where: { IdOrganizacion: user.organizationId, BActivo: true, DFechaEliminacion: null },
      orderBy: { DFechaModificacion: "desc" },
      take: 100,
      select: namedValuationSelect,
    }),
    listFailureReports({ userId: user.id, take: 50 }),
    getValuationDisplay(user.organizationId),
  ]);
  const options = valuations.map((valuation) => ({ id: valuation.UIdentificadorPublico, label: [nameOfValuation(valuation, display).name, valuation.SFolio].filter((text, index, all) => all.indexOf(text) === index).join(" · ") }));
  const initialValuationId = typeof requested === "string" && options.some((option) => option.id === requested) ? requested : null;
  const contact = supportContact(env.SUPPORT_WHATSAPP);

  return (
    <div className="min-h-dvh bg-background">
      <DashboardHeader user={user} />
      <PageContainer width="narrow">
        <PageHeader title="Ayuda y soporte" description="Escríbenos por correo o WhatsApp, o reporta una falla con el avalúo, la fecha y lo que pasó." />
        <div className="grid gap-6">
          <Card data-support-contact="">
            <CardHeader>
              <CardTitle>Contacto de soporte</CardTitle>
              <CardDescription>Para dudas, fallas, quejas y aclaraciones.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm">
              <p className="flex items-center gap-2">
                <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="font-medium">Correo:</span>
                <a className="text-primary underline-offset-2 hover:underline" href={`mailto:${contact.email}`}>{contact.email}</a>
              </p>
              {contact.whatsapp ? (
                <p className="flex items-center gap-2">
                  <MessageCircle className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="font-medium">WhatsApp:</span>
                  <a className="text-primary underline-offset-2 hover:underline" href={contact.whatsapp.href} target="_blank" rel="noopener noreferrer">{contact.whatsapp.number}</a>
                </p>
              ) : null}
              <p className="flex items-center gap-2" data-support-hours="">
                <Clock className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="font-medium">Atención personal:</span>
                <span>{SUPPORT_HOURS}</span>
              </p>
              <p className="flex items-center gap-2" data-support-tutorials="">
                <CirclePlay className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="font-medium">Tutoriales:</span>
                <Link className="text-primary underline-offset-2 hover:underline" href={TUTORIALS_HREF}>{TUTORIALS.length} videos paso a paso, por tema</Link>
              </p>
            </CardContent>
          </Card>

          <Card id="reportar-falla">
            <CardHeader>
              <CardTitle>Reportar una falla</CardTitle>
              <CardDescription>Revisamos cada reporte y registramos la respuesta, que verás abajo.</CardDescription>
            </CardHeader>
            <CardContent>
              <FailureReportForm valuations={options} today={todayInMexico()} initialValuationId={initialValuationId} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Mis reportes</CardTitle>
            </CardHeader>
            <CardContent>
              <FailureReportList reports={reports} />
            </CardContent>
          </Card>
        </div>
      </PageContainer>
    </div>
  );
}
