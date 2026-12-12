import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { consumeCreditForValuation } from "@/features/billing/credits.service";
import { dateTimeInMexico } from "@/features/billing/credit-rules";
import { BILLING_PAGE_PATH } from "@/features/billing/billing-rules";
import { PAY_NOW_CODES } from "@/features/billing/pay-now-rules";
import { adoptedValueConcludeError, machineryAdoptedValueOutside, marketsWithAdoptedValueOutside } from "@/features/valuations/calculation/adopted-value-check";
import { loadVersionMachineryMarket } from "@/features/valuations/calculation/machinery.service";
import { reportExclusionsOf } from "@/features/valuations/calculation/conclusion.service";
import { loadVersionMarkets } from "@/features/valuations/calculation/market.service";
import { resolveSignatures, signatureListError } from "@/features/valuations/services/valuation-signatures";
import { prisma } from "@/infrastructure/database/prisma-client";
import type { AuthUser } from "@/features/auth/model";
import { copyVersionContent } from "@/features/valuations/services/valuation-version-copy.service";
import { isRequiredSectionKey } from "@/features/valuations/sections/section-registry";
import { withIssuedLetterhead } from "@/features/valuations/services/issued-letterhead";
import { withPrintVersion } from "@/features/valuations/services/print-version";
import { ValuationWorkflowError } from "./errors";

/** Today's date in Mexico, "YYYY-MM-DD", to compare with the valuation date. */
const todayInMexico = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

/**
 * The valuation date is never earlier than the day it is concluded (video
 * 5.2, 3 Nov 2026); the message says where it is changed (audio of 4 Dec
 * 2026, 21:07: «luego se pierde… ¿dónde debo modificar ese dato?»).
 */
export const VALUATION_DATE_IN_PAST = "La fecha del avalúo no puede ser anterior a hoy. Cámbiala al día de hoy en Configuración del avalúo › Encabezado del documento › Fecha del avalúo.";

export function valuationDateInPast(valuationDate: Date | null | undefined, now = new Date()) {
  if (!valuationDate) return false;
  return valuationDate.toISOString().slice(0, 10) < todayInMexico(now);
}

export async function concludeValuation(input: {
  publicId: string;
  organizationId: number;
  user: AuthUser;
  /** The user saw the price and confirmed paying a trial valuation concluded after the trial expired (policies v2, 2.3). */
  confirmExpiredTrialCharge?: boolean;
  now?: Date;
}) {
  return prisma.$transaction(async (tx) => {
    const avaluo = await tx.avaluo.findFirst({
      where: {
        UIdentificadorPublico: input.publicId,
        IdOrganizacion: input.organizationId,
        BActivo: true,
        DFechaEliminacion: null,
      },
      include: {
        versionTrabajo: { include: { seccionesDocumentos: true } },
      },
    });
    if (!avaluo) throw new ValuationWorkflowError("Avaluo no encontrado", 404);
    // Concluding clears the working version, so a repeated conclude must be recognized first.
    if (avaluo.BBloqueado) return { id: input.publicId, alreadyConcluded: true };
    if (!avaluo.IdVersionTrabajo || !avaluo.versionTrabajo) throw new ValuationWorkflowError("No existe version de trabajo", 409);

    const finalVersionState = await tx.estadoVersionAvaluo.findFirst({
      where: { BActivo: true, BEsFinal: true },
      orderBy: { IOrden: "asc" },
    });
    const finalValuationState = await tx.estadoAvaluo.findFirst({
      where: { BActivo: true, BEsFinal: true },
      orderBy: { IOrden: "asc" },
    });
    if (!finalVersionState || !finalValuationState) {
      throw new ValuationWorkflowError("Faltan estados finales configurados", 500);
    }

    // The registry also counts: documents saved while the editor's save cleared the flag have it off in every section.
    const requiredSections = avaluo.versionTrabajo.seccionesDocumentos.filter(
      (section) => (section.BObligatoria || isRequiredSectionKey(section.SClave)) && section.BVisible,
    );
    if (!requiredSections.length) {
      throw new ValuationWorkflowError("No hay secciones obligatorias configuradas para concluir", 409);
    }

    // Whoever signs must have a cédula profesional.
    const caratula = await tx.caratulaAvaluo.findUnique({
      where: { IdVersionAvaluo: avaluo.IdVersionTrabajo },
      select: { JFirmas: true, SNombreValuador: true, SRegistroValuador: true, DFechaAvaluo: true },
    });
    const signaturesError = caratula
      ? signatureListError(resolveSignatures(caratula.JFirmas, { name: caratula.SNombreValuador, registration: caratula.SRegistroValuador }))
      : null;
    if (signaturesError) throw new ValuationWorkflowError(`Para concluir, completa las firmas en la carátula. ${signaturesError}`, 409);
    if (valuationDateInPast(caratula?.DFechaAvaluo)) throw new ValuationWorkflowError(VALUATION_DATE_IN_PAST, 409);

    // A market of the dictamen concludes only with its adopted value within the ±30 % (the value outside is saved, not concluded).
    // The equipment market of a machinery valuation too (4 Dec 2026).
    const [markets, excluded, machineryMarket] = await Promise.all([
      loadVersionMarkets(tx, avaluo.IdVersionTrabajo),
      reportExclusionsOf(tx, avaluo.IdVersionTrabajo),
      loadVersionMachineryMarket(tx, avaluo.IdVersionTrabajo),
    ]);
    const adoptedError = adoptedValueConcludeError(marketsWithAdoptedValueOutside(markets, excluded), machineryAdoptedValueOutside(machineryMarket, excluded));
    if (adoptedError) throw new ValuationWorkflowError(adoptedError, 409);

    // Pay per appraisal: a valuation consumes at its creation. Only one created before that rule, never
    // charged and never concluded, consumes now; reopening never consumes (see docs/COBRO.md).
    const credit = await consumeCreditForValuation(tx, {
      organizationId: input.organizationId,
      valuationId: avaluo.IdAvaluo,
      folio: avaluo.SFolio,
      userId: input.user.id,
      previouslyConcluded: avaluo.IdVersionFinal !== null || avaluo.DFechaConclusion !== null,
      confirmExpiredTrialCharge: input.confirmExpiredTrialCharge,
      now: input.now,
    });
    if (credit.action === "blocked") throw new ValuationWorkflowError(credit.message, 409, { link: credit.link });
    // A trial valuation whose trial expired: the price is shown and confirmed, and paid, before the report exists.
    if (credit.action === "expired-trial-confirm" || credit.action === "expired-trial-pay") {
      const mustPay = credit.action === "expired-trial-pay";
      throw new ValuationWorkflowError(
        mustPay
          ? "No tienes avalúos pagados disponibles. Para concluir este avalúo de prueba, paga uno en este momento."
          : `Tu prueba gratuita venció el ${dateTimeInMexico(credit.expiredAt)}. Para concluir este avalúo se aplica un avalúo pagado; confirma para continuar.`,
        409,
        { code: PAY_NOW_CODES.expiredTrial, link: BILLING_PAGE_PATH, details: { requiresPayment: mustPay, paidAvailable: Math.max(credit.paid, 0), trialExpiredAt: credit.expiredAt.toISOString() } },
      );
    }

    // The firm's data it is issued with: later changes in «Datos del despacho» do not reach it (issued-letterhead.ts).
    const firm = await tx.organizacion.findUniqueOrThrow({
      where: { IdOrganizacion: input.organizationId },
      select: { SNombre: true, SRazonSocial: true, SRFC: true, SDireccion: true, STelefono: true, SCorreo: true },
    });

    const contentHash = createHash("sha256")
      .update(JSON.stringify(avaluo.versionTrabajo.seccionesDocumentos))
      .digest("hex");

    await tx.versionAvaluo.update({
      where: { IdVersionAvaluo: avaluo.IdVersionTrabajo },
      data: {
        IdEstadoVersionAvaluo: finalVersionState.IdEstadoVersionAvaluo,
        IdUsuarioFinalizador: input.user.id,
        DFechaFinalizacion: new Date(),
        SHashContenido: contentHash,
        // It prints with today's rules from now on, whatever later updates change (print-version.ts).
        JConfiguracionCalculo: withIssuedLetterhead(withPrintVersion(avaluo.versionTrabajo.JConfiguracionCalculo), {
          name: firm.SNombre,
          legalName: firm.SRazonSocial,
          rfc: firm.SRFC,
          address: firm.SDireccion,
          phone: firm.STelefono,
          email: firm.SCorreo,
        }) as Prisma.InputJsonValue,
      },
    });

    await tx.avaluo.update({
      where: { IdAvaluo: avaluo.IdAvaluo },
      data: {
        IdEstadoAvaluo: finalValuationState.IdEstadoAvaluo,
        IdVersionFinal: avaluo.IdVersionTrabajo,
        IdVersionTrabajo: null,
        BBloqueado: true,
        DFechaConclusion: new Date(),
        DFechaBloqueo: new Date(),
      },
    });

    await tx.estadoAvaluoHistorial.create({
      data: {
        IdAvaluo: avaluo.IdAvaluo,
        IdVersionAvaluo: avaluo.IdVersionTrabajo,
        IdUsuario: input.user.id,
        IdEstadoAnterior: avaluo.IdEstadoAvaluo,
        IdEstadoNuevo: finalValuationState.IdEstadoAvaluo,
        SMotivo: "Conclusion de avaluo",
      },
    });

    return { id: input.publicId, hash: contentHash, status: finalValuationState.SClave };
  });
}

/** Reopening copies the whole document; a large valuation can exceed Prisma's 5 s default. */
const REOPEN_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 60_000 };

export async function reopenValuation(input: {
  publicId: string;
  organizationId: number;
  user: AuthUser;
  reason: string;
  acceptedText: string;
}) {
  if (!input.reason.trim()) throw new ValuationWorkflowError("El motivo es obligatorio", 400);
  if (!input.acceptedText.trim()) throw new ValuationWorkflowError("La aceptacion de terminos es obligatoria", 400);

  return prisma.$transaction(async (tx) => {
    const avaluo = await tx.avaluo.findFirst({
      where: {
        UIdentificadorPublico: input.publicId,
        IdOrganizacion: input.organizationId,
        BActivo: true,
        DFechaEliminacion: null,
      },
      select: {
        IdAvaluo: true,
        IdEstadoAvaluo: true,
        IdVersionFinal: true,
        IdVersionTrabajo: true,
        INumeroVersionActual: true,
      },
    });
    if (!avaluo) throw new ValuationWorkflowError("Avaluo no encontrado", 404);
    if (!avaluo.IdVersionFinal) throw new ValuationWorkflowError("No existe version final para reabrir", 409);
    if (avaluo.IdVersionTrabajo) return { id: input.publicId, alreadyOpen: true };

    // The catalog's reopened states; the first editable one only if they are missing.
    const editableVersionState =
      (await tx.estadoVersionAvaluo.findFirst({ where: { SClave: "REABIERTA", BActivo: true, BPermiteEdicion: true } }))
      ?? (await tx.estadoVersionAvaluo.findFirst({
        where: { BActivo: true, BPermiteEdicion: true, BEsFinal: false },
        orderBy: { IOrden: "asc" },
      }));
    const editableValuationState =
      (await tx.estadoAvaluo.findFirst({ where: { SClave: "REABIERTO", BActivo: true, BPermiteEdicion: true } }))
      ?? (await tx.estadoAvaluo.findFirst({
        where: { BActivo: true, BPermiteEdicion: true, BEsFinal: false },
        orderBy: { IOrden: "asc" },
      }));
    if (!editableVersionState || !editableValuationState) {
      throw new ValuationWorkflowError("Faltan estados editables configurados", 500);
    }

    const nextVersionNumber = avaluo.INumeroVersionActual + 1;
    // The reopened version calculates with the precision of the one it comes from.
    const origin = await tx.versionAvaluo.findUnique({ where: { IdVersionAvaluo: avaluo.IdVersionFinal }, select: { JConfiguracionCalculo: true } });
    const newVersion = await tx.versionAvaluo.create({
      data: {
        IdAvaluo: avaluo.IdAvaluo,
        ...(origin?.JConfiguracionCalculo ? { JConfiguracionCalculo: origin.JConfiguracionCalculo } : {}),
        IdVersionOrigen: avaluo.IdVersionFinal,
        IdUsuarioCreador: input.user.id,
        IdEstadoVersionAvaluo: editableVersionState.IdEstadoVersionAvaluo,
        INumeroVersion: nextVersionNumber,
        SMotivoReapertura: input.reason,
        STextoAceptacion: input.acceptedText,
        BTerminosAceptados: true,
        DFechaReapertura: new Date(),
        DFechaAceptacionTerminos: new Date(),
      },
    });

    const copied = await copyVersionContent(tx, {
      fromVersionId: avaluo.IdVersionFinal,
      toVersionId: newVersion.IdVersionAvaluo,
    });

    await tx.reaperturaAvaluo.create({
      data: {
        IdAvaluo: avaluo.IdAvaluo,
        IdVersionAnterior: avaluo.IdVersionFinal,
        IdVersionNueva: newVersion.IdVersionAvaluo,
        IdUsuario: input.user.id,
        SMotivo: input.reason,
        STextoAceptado: input.acceptedText,
        BTerminosAceptados: true,
      },
    });

    await tx.avaluo.update({
      where: { IdAvaluo: avaluo.IdAvaluo },
      data: {
        IdEstadoAvaluo: editableValuationState.IdEstadoAvaluo,
        IdVersionTrabajo: newVersion.IdVersionAvaluo,
        INumeroVersionActual: nextVersionNumber,
        BBloqueado: false,
        DFechaBloqueo: null,
        // The new version is reviewed again, if the firm reviews.
        DFechaRevisionAprobada: null,
      },
    });

    await tx.estadoAvaluoHistorial.create({
      data: {
        IdAvaluo: avaluo.IdAvaluo,
        IdVersionAvaluo: newVersion.IdVersionAvaluo,
        IdUsuario: input.user.id,
        IdEstadoAnterior: avaluo.IdEstadoAvaluo,
        IdEstadoNuevo: editableValuationState.IdEstadoAvaluo,
        SMotivo: input.reason,
      },
    });

    return { id: input.publicId, versionId: newVersion.IdVersionAvaluo, copied };
  }, REOPEN_TRANSACTION_OPTIONS);
}
