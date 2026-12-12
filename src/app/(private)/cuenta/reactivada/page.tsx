import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DashboardHeader } from "@/features/dashboard/components/header";
import { PageContainer } from "@/features/dashboard/components/page-header";
import { requireSession } from "@/security/guards/require-session";

export const metadata: Metadata = { title: "Cuenta reactivada" };

/**
 * Where a person lands after reactivating their closed account by signing in
 * with their password or with Google (Terms 14.3; docs/CUENTAS.md). Any role.
 */
export default async function ReactivatedAccountPage() {
  const user = await requireSession("/cuenta/reactivada");
  return (
    <div className="min-h-dvh bg-background">
      <DashboardHeader user={user} active="cuenta" />
      <PageContainer width="narrow">
        <Card className="mt-8" data-account-reactivated="">
          <CardHeader>
            <CardTitle className="font-display">Tu cuenta está activa de nuevo</CardTitle>
            <CardDescription>
              Conservas tu saldo de Avalúos Disponibles y vuelves a consultar los avalúos que sigan en guarda. Te enviamos un correo con la fecha de la
              reactivación.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button render={<Link href="/avaluos" />}>Ver mis avalúos</Button>
            <Button variant="outline" render={<Link href="/dashboard" />}>
              Ir al inicio
            </Button>
          </CardContent>
        </Card>
      </PageContainer>
    </div>
  );
}
