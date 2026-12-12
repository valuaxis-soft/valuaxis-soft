/**
 * The refund of a terminated account (Terms 14.4; commercial policies 6.5;
 * docs/CUENTAS.md, «Terminada»). The system never refunds: a person does it in
 * Stripe (or by the means the person accepted) and writes it down here, in the
 * termination's log. Without --registrar it only shows what is needed to do
 * it: the account's state, its download window, the unused paid credits and
 * the purchases with their unit price and reference.
 *
 *   pnpm accounts:termination-refund --correo=persona@ejemplo.com
 *   pnpm accounts:termination-refund --correo=persona@ejemplo.com --registrar --monto=1170.00 \
 *     --referencia=re_123 --operador=operador@ejemplo.com [--nota="Tarjeta con la que compró"]
 *
 * Inside the production container: node --import tsx scripts/ops/devolucion-terminacion.ts …
 */
import { getAccountStandingView, readLog, recordTerminationRefund } from "../../src/features/account/standing/account-standing.service";
import { resolveDefaultOrganization } from "../../src/features/auth/services/organization-access.service";
import { getCreditSummary, listCreditMovements } from "../../src/features/billing/credits.service";
import { isPlatformOperator } from "../../src/features/operator/operator-access";
import { prisma } from "../../src/infrastructure/database/prisma-client";

const arg = (name: string) => process.argv.slice(2).find((value) => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const day = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: "America/Mexico_City" });

async function main() {
  const email = arg("correo")?.trim();
  if (!email) throw new Error("Falta --correo=<correo de la cuenta terminada>.");
  const user = await prisma.usuario.findFirst({ where: { SCorreo: { equals: email, mode: "insensitive" } }, select: { IdUsuario: true } });
  if (!user) throw new Error("No hay una cuenta con ese correo.");
  const view = await getAccountStandingView(user.IdUsuario);
  const termination = await prisma.suspensionCuenta.findFirst({
    where: { IdUsuario: user.IdUsuario, STipo: "TERMINACION", DFechaFin: null },
    orderBy: { DFechaSolicitud: "desc" },
  });
  if (!termination) throw new Error(`La cuenta no está terminada (estado: ${view.standing.state}).`);

  console.log(`Terminada desde: ${day.format(termination.DFechaInicio as Date)}`);
  console.log(`Puede descargar hasta: ${view.standing.downloadUntil ? day.format(view.standing.downloadUntil) : "—"}`);
  const organization = await resolveDefaultOrganization(user.IdUsuario);
  if (organization) {
    const summary = await getCreditSummary(organization.organizationId);
    console.log(`Avalúos Disponibles pagados sin usar: ${summary.paid}`);
    for (const movement of (await listCreditMovements(organization.organizationId)).filter((entry) => entry.purchase)) {
      const purchase = movement.purchase!;
      console.log(
        `  Compra ${movement.createdAt.slice(0, 10)}: ${purchase.quantity} × $${purchase.unitPrice} = $${purchase.amount} (${purchase.methodLabel}${purchase.reference ? `, ${purchase.reference}` : ""})`,
      );
    }
  } else {
    console.log("La cuenta no tiene un despacho activo: revisa sus compras en Stripe.");
  }
  for (const step of readLog(termination.JBitacora).filter((entry) => entry.tipo === "DEVOLUCION")) {
    console.log(`Devolución registrada el ${day.format(new Date(step.fecha))}: $${step.monto} (${step.referencia})`);
  }

  if (!process.argv.includes("--registrar")) {
    console.log("Haz la devolución en Stripe y vuelve a correr con --registrar --monto=… --referencia=… --operador=… para dejarla registrada.");
    return;
  }
  const amount = arg("monto");
  const reference = arg("referencia")?.trim();
  const operatorEmail = arg("operador")?.trim();
  if (!amount || !/^\d+(\.\d{1,2})?$/.test(amount)) throw new Error("Escribe --monto=<importe en pesos, p. ej. 1170.00>.");
  if (!reference) throw new Error("Escribe --referencia=<referencia de la devolución en Stripe o del pago>.");
  if (!operatorEmail || !isPlatformOperator(operatorEmail)) throw new Error("Escribe --operador=<tu correo de operador (OPERATOR_EMAILS)>.");
  const operator = await prisma.usuario.findFirst({ where: { SCorreo: { equals: operatorEmail, mode: "insensitive" } }, select: { IdUsuario: true } });
  if (!operator) throw new Error("No hay una cuenta con el correo del operador.");
  await recordTerminationRefund({ id: operator.IdUsuario }, user.IdUsuario, { amount, reference, detail: arg("nota") ?? null });
  console.log(`Devolución de $${amount} registrada en la terminación.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
