/**
 * The two lists of the dashboard that read beyond the valuations page: what
 * needs attention and the recent status changes. Each one is a single bounded
 * query on indexed columns, scoped to the organization.
 */
import type { ValuationDisplayDto } from "@/features/firm/valuation-display.service";
import { OPEN_STAGES, stageKeys, stageOf, statusView, type StatusView } from "@/features/firm/valuation-statuses";
import { nameOfValuation, namedValuationSelect } from "@/features/valuations/services/valuation-name";
import { prisma } from "@/infrastructure/database/prisma-client";
import { STALE_DRAFT_DAYS, buildAttentionList, type AttentionItem } from "@/features/dashboard/attention";

/** Rows read to choose the attention list from; the list shows fewer. */
const ATTENTION_CANDIDATES = 30;
const ACTIVITY_ITEMS = 6;

/** Open, non-archived valuations of the organization that are in review, without comparables or idle for a month. */
export async function listAttentionValuations(organizationId: number, display: ValuationDisplayDto, now = new Date()): Promise<AttentionItem[]> {
  const staleBefore = new Date(now.getTime() - STALE_DRAFT_DAYS * 24 * 60 * 60 * 1000);
  const rows = await prisma.avaluo.findMany({
    where: {
      IdOrganizacion: organizationId,
      BActivo: true,
      DFechaEliminacion: null,
      DFechaArchivo: null,
      estadoAvaluo: { SClave: { in: OPEN_STAGES.flatMap(stageKeys) } },
      OR: [
        { estadoAvaluo: { SClave: "EN_REVISION" } },
        { estadoAvaluo: { SClave: { in: stageKeys("en_edicion") } }, comparables: { none: {} } },
        { estadoAvaluo: { SClave: { in: ["NUEVO", ...stageKeys("en_edicion")] } }, DFechaModificacion: { lte: staleBefore } },
      ],
    },
    select: {
      ...namedValuationSelect,
      DFechaModificacion: true,
      estadoAvaluo: { select: { SClave: true } },
      _count: { select: { comparables: true } },
    },
    orderBy: [{ DFechaModificacion: "desc" }, { IdAvaluo: "desc" }],
    take: ATTENTION_CANDIDATES,
  });

  return buildAttentionList(
    rows.map((row) => ({
      id: row.UIdentificadorPublico,
      folio: row.SFolio,
      ...nameOfValuation(row, display),
      status: stageOf(row.estadoAvaluo.SClave),
      updatedAt: row.DFechaModificacion,
      comparables: row._count.comparables,
    })),
    now,
  );
}

export type ActivityItem = {
  id: string;
  valuationId: string;
  folio: string;
  /** What the valuation goes by. */
  name: string;
  /** It had another status before; its first one otherwise. */
  changed: boolean;
  toView: StatusView;
  who: string;
  at: Date;
};

/** The last status changes of the organization's live valuations, newest first. */
export async function listRecentActivity(organizationId: number, display: ValuationDisplayDto): Promise<ActivityItem[]> {
  const rows = await prisma.estadoAvaluoHistorial.findMany({
    where: { avaluo: { IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null } },
    select: {
      IdEstadoAvaluoHistorial: true,
      DFechaCambio: true,
      IdEstadoAnterior: true,
      estadoNuevo: { select: { SClave: true, SNombre: true } },
      usuario: { select: { SNombre: true, SApellidoPaterno: true } },
      avaluo: { select: namedValuationSelect },
    },
    orderBy: [{ DFechaCambio: "desc" }, { IdEstadoAvaluoHistorial: "desc" }],
    take: ACTIVITY_ITEMS,
  });

  return rows.map((row) => ({
    id: row.IdEstadoAvaluoHistorial.toString(),
    valuationId: row.avaluo.UIdentificadorPublico,
    folio: row.avaluo.SFolio,
    name: nameOfValuation(row.avaluo, display).name,
    changed: row.IdEstadoAnterior !== null,
    toView: statusView(display.statuses, row.estadoNuevo.SClave, null, row.estadoNuevo.SNombre),
    who: [row.usuario.SNombre, row.usuario.SApellidoPaterno].filter(Boolean).join(" "),
    at: row.DFechaCambio,
  }));
}
