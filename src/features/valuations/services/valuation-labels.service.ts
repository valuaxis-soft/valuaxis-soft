/**
 * What the firm sticks on a valuation to find it: the name it goes by and its
 * own status (firm/valuation-identity.ts, firm/valuation-statuses.ts). None of
 * it is part of the document.
 */
import { z } from "zod";

import type { AuthUser } from "@/features/auth/model";
import { getValuationDisplay } from "@/features/firm/valuation-display.service";
import { assignableStatuses, stageOf, statusView, type StatusView } from "@/features/firm/valuation-statuses";
import { prisma } from "@/infrastructure/database/prisma-client";
import { auditValuation } from "./valuation-audit";
import { ValuationWorkflowError } from "./valuation-workflow/errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function labelsOf(publicId: string, organizationId: number) {
  const valuation = UUID.test(publicId) ? await prisma.avaluo.findFirst({
    where: { UIdentificadorPublico: publicId, IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null },
    select: { IdAvaluo: true, SNombrePropio: true, SEstadoPropio: true, BBloqueado: true, estadoAvaluo: { select: { SClave: true, SNombre: true } } },
  }) : null;
  if (!valuation) throw new ValuationWorkflowError("Avalúo no encontrado", 404);
  return valuation;
}

/** «Nombre para ubicarlo»: the name it goes by in the firm's lists; null goes back to the firm's combination. Also of a concluded one: it is not printed. */
export async function setValuationOwnName(publicId: string, user: AuthUser, name: string | null, request: Request): Promise<{ ownName: string | null }> {
  const valuation = await labelsOf(publicId, user.organizationId);
  if (valuation.SNombrePropio !== name) {
    await prisma.avaluo.update({ where: { IdAvaluo: valuation.IdAvaluo }, data: { SNombrePropio: name } });
    await auditValuation({ action: "SET_NAME", user, valuationPublicId: publicId, request, metadata: { nombre: name, antes: valuation.SNombrePropio } });
  }
  return { ownName: name };
}

export const ownStatusSchema = z.object({ status: z.string().trim().min(1).max(40) }).strict();

/** Gives it a status of the firm's inside the stage it is in, or the stage itself; the stages change with the review and the conclusion. */
export async function setValuationStatus(publicId: string, user: AuthUser, key: string, request: Request): Promise<{ ownStatus: string | null; view: StatusView }> {
  const valuation = await labelsOf(publicId, user.organizationId);
  if (valuation.BBloqueado) throw new ValuationWorkflowError("Un avalúo concluido ya no cambia de estado.", 409);
  const { statuses } = await getValuationDisplay(user.organizationId);
  const stored = valuation.estadoAvaluo;
  const chosen = assignableStatuses(statuses, stored.SClave).find((item) => item.key === key);
  if (!chosen) throw new ValuationWorkflowError(`Ese estado no es de la etapa en que está el avalúo (${statusView(statuses, stored.SClave, null, stored.SNombre).label}). Actualiza la página.`, 409);
  const ownStatus = chosen.own ? chosen.key : null;
  const before = statusView(statuses, stored.SClave, valuation.SEstadoPropio, stored.SNombre);
  if (valuation.SEstadoPropio !== ownStatus) {
    // Only while it is still in that stage: one concluded meanwhile keeps what it had.
    const { count } = await prisma.avaluo.updateMany({
      where: { IdAvaluo: valuation.IdAvaluo, BBloqueado: false, estadoAvaluo: { SClave: stored.SClave } },
      data: { SEstadoPropio: ownStatus },
    });
    if (!count) throw new ValuationWorkflowError("El avalúo cambió de etapa mientras tanto. Actualiza la página.", 409);
    if (before.key !== chosen.key) await auditValuation({ action: "SET_STATUS", user, valuationPublicId: publicId, request, metadata: { de: before.label, a: chosen.label } });
  }
  return { ownStatus, view: statusView(statuses, stageOf(stored.SClave), ownStatus) };
}
