/**
 * Sends the annexes of one valuation to the end of its dictamen, after the
 * chapters, by the order its sections are saved in (`IOrden`), and changes
 * nothing else: not a text, not a role, not the version's state. Made for the
 * valuation Álvaro concluded with an annex left before the conclusion (audio
 * of 4 Dec 2026, 21:11): a concluded valuation is not reopened, so Brandon
 * runs it once, first as a dry run (scripts/ops/anexos-al-final.ts).
 * The PDFs already kept in the valuation's «Historial» are not regenerated nor
 * marked: they are the record of what was delivered, and printing one again
 * takes Chromium and a person's session, which only the app has. The plan
 * lists them so the operator says it to the appraiser.
 */
import { prisma } from "@/infrastructure/database/prisma-client";
import { buildCanonicalValuationSections, versionContentInclude } from "@/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey, isCustomSectionId, sectionKeyToWorkspaceId } from "@/features/valuations/sections/section-registry";
import { type SectionDocumentRole, sectionDocumentRole, withAnnexesLast } from "./document-structure";

/** A section the operator names by its title (case and accents ignored) or its id. */
const normalized = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The sections named with --anexo, taken from before the conclusion to just
 * after it, in the order they are in: there they are annexes, as in the
 * appraiser's other valuations. Only for a section whose role comes from where
 * it is; one marked «Capítulo» on purpose, the carátula or the conclusion is
 * refused, and so is a name that matches none or more than one section.
 */
function placeAfterConclusion<T extends { id: string; title: string; documentRole?: SectionDocumentRole; removed?: boolean }>(sections: T[], names: readonly string[]): T[] {
  if (!names.length) return sections;
  const conclusion = sections.find((section) => getCanonicalSectionKey(section.id) === "CONCLUSIONES");
  if (!conclusion) throw new Error("El avalúo no tiene sección de conclusión; no se cambia nada.");
  const picked = new Set<T>();
  for (const name of names) {
    const matches = sections.filter((section) => section.id === name || normalized(section.title) === normalized(name));
    if (matches.length !== 1) throw new Error(`«${name}» ${matches.length ? "coincide con más de una sección" : "no es ninguna sección del avalúo"}; no se cambia nada.`);
    const [section] = matches;
    if (section === conclusion || section.id === "caratula") throw new Error(`«${section.title}» no puede ser anexo; no se cambia nada.`);
    if (section.documentRole === "chapter") throw new Error(`«${section.title}» está marcada como capítulo a propósito; no se cambia nada.`);
    if (sectionDocumentRole(section, sections) === "annex") continue;
    picked.add(section);
  }
  if (!picked.size) return sections;
  const rest = sections.filter((section) => !picked.has(section));
  const at = rest.indexOf(conclusion) + 1;
  const moved = sections.filter((section) => picked.has(section));
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

/** A valuation the operator names: by its public id, or by its folio (one organization's when given). */
export type AnnexOrderTarget = { publicId?: string; folio?: string; organizationId?: number | null };

type PlannedSection = { id: string; title: string; role: "chapter" | "annex"; removed: boolean };

export type AnnexOrderPlan = {
  valuation: { publicId: string; folio: string; organizationId: number; concluded: boolean; versionId: number };
  before: PlannedSection[];
  after: PlannedSection[];
  /** The rows whose `IOrden` changes, with the old and the new value. */
  changes: Array<{ rowId: number; key: string; from: number; to: number }>;
  /**
   * The PDFs of that version kept in its «Historial» (QA of 6 dic 2026): they
   * keep the order they were printed with, and the script never touches them;
   * the next PDF comes out with the annexes last. Oldest first.
   */
  storedPdfs: Array<{ at: Date; type: string }>;
  /** Whether the version kept the hash of its content when it was concluded, which no longer matches once the order changes. */
  contentHash: boolean;
};

/** The valuations that match: more than one means the folio needs its organization. */
export async function findAnnexOrderValuations(target: AnnexOrderTarget) {
  if (!target.publicId && !target.folio) throw new Error("Falta el avalúo: --id <identificador público> o --folio <folio>.");
  return prisma.avaluo.findMany({
    where: {
      ...(target.publicId ? { UIdentificadorPublico: target.publicId } : { SFolio: target.folio }),
      ...(target.organizationId ? { IdOrganizacion: target.organizationId } : {}),
      DFechaEliminacion: null,
    },
    select: { UIdentificadorPublico: true, SFolio: true, IdOrganizacion: true, BBloqueado: true, IdVersionFinal: true, IdVersionTrabajo: true },
  });
}

/** The id the editor gives a saved section row, to put the row in the order read back. */
const workspaceIdOf = (key: string) => (isCustomSectionId(key) ? key : sectionKeyToWorkspaceId(getCanonicalSectionKey(key)));

/** What the valuation's sections are now and would be with the annexes last; no change when they already are. */
export async function planAnnexOrder(
  valuation: Awaited<ReturnType<typeof findAnnexOrderValuations>>[number],
  options: { markAsAnnex?: readonly string[] } = {},
): Promise<AnnexOrderPlan> {
  // The version its dictamen prints: the final one once concluded.
  const versionId = (valuation.BBloqueado ? valuation.IdVersionFinal : valuation.IdVersionTrabajo) ?? valuation.IdVersionFinal ?? valuation.IdVersionTrabajo;
  if (!versionId) throw new Error(`El avalúo ${valuation.SFolio} no tiene versión con contenido.`);
  const version = await prisma.versionAvaluo.findUniqueOrThrow({ where: { IdVersionAvaluo: versionId }, include: versionContentInclude });
  const rows = version.seccionesDocumentos;
  const read = (sectionRows: typeof rows) => buildCanonicalValuationSections(sectionRows, null, null);
  const sections = read(rows);
  const describe = (list: typeof sections): PlannedSection[] => list.map((section) => ({
    id: section.id,
    title: section.title,
    role: sectionDocumentRole(section, list),
    removed: section.removed === true,
  }));
  const placed = placeAfterConclusion(sections, options.markAsAnnex ?? []);
  const ordered = withAnnexesLast(placed);
  const position = new Map(ordered.map((section, index) => [section.id, index]));
  const changes = ordered === sections ? [] : rows.flatMap((row) => {
    const to = position.get(workspaceIdOf(row.SClave));
    return to === undefined || to === row.IOrden ? [] : [{ rowId: row.IdSeccionDocumento, key: row.SClave, from: row.IOrden, to }];
  });
  // Read back as the editor and the dictamen will: the order must be the one planned, or nothing is written.
  const moved = new Map(changes.map((change) => [change.rowId, change.to]));
  const readBack = read(rows.map((row) => ({ ...row, IOrden: moved.get(row.IdSeccionDocumento) ?? row.IOrden })));
  if (readBack.map((section) => section.id).join("|") !== ordered.map((section) => section.id).join("|")) {
    throw new Error("El orden que resultaría no es el planeado; no se cambia nada. Revisa el avalúo a mano.");
  }
  const storedPdfs = await prisma.exportacionAvaluo.findMany({
    where: { IdVersionAvaluo: versionId, SFormato: "PDF", SEstado: "COMPLETADA", IdArchivo: { not: null } },
    select: { DFechaSolicitud: true, STipoExportacion: true },
    orderBy: { DFechaSolicitud: "asc" },
  });
  return {
    valuation: { publicId: valuation.UIdentificadorPublico, folio: valuation.SFolio, organizationId: valuation.IdOrganizacion, concluded: valuation.BBloqueado, versionId },
    before: describe(sections),
    after: describe(ordered),
    changes,
    storedPdfs: storedPdfs.map((pdf) => ({ at: pdf.DFechaSolicitud, type: pdf.STipoExportacion })),
    contentHash: Boolean(version.SHashContenido),
  };
}

/** Writes the planned order: only `IOrden` of the rows that change, in one transaction. */
export async function applyAnnexOrder(plan: AnnexOrderPlan) {
  await prisma.$transaction(plan.changes.map((change) => prisma.seccionDocumento.update({
    where: { IdSeccionDocumento: change.rowId },
    data: { IOrden: change.to },
  })));
  return plan.changes.length;
}
