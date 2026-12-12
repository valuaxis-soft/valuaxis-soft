/**
 * Valuations reopened before the closure rule (Terms 10.1, 9 Dec 2026) still
 * have a version 2 in the database: a final V1 and a working V2 copied from
 * it, with the reopening's reason and record. The platform no longer reopens
 * anything; this fixture leaves a valuation as those were left, so the tests
 * that read such valuations (search, history, copies, billing) keep covering
 * them. It is what `reopenValuation` did, kept only here.
 */
import type { AuthUser } from "../../src/features/auth/model";
import { prisma } from "../../src/infrastructure/database/prisma-client";
import { copyVersionContent } from "../../src/features/valuations/services/valuation-version-copy.service";
import { ValuationWorkflowError } from "../../src/features/valuations/services/valuation-workflow/errors";

/** Copying the whole document can exceed Prisma's 5 s default. */
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 60_000 };

export async function legacyReopen(input: {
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
  }, TRANSACTION_OPTIONS);
}
