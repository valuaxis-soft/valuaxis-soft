/**
 * Loads what the calculation memory shows: the version the dictamen prints
 * (working, or final once concluded), its calculations as the editor's panels
 * read them, and the engine runs the server stored for that version. Every
 * read is scoped to the user's organization; another's valuation is not found.
 */
import type { AuthUser } from "@/features/auth/model";
import { getLetterhead } from "@/features/firm/firm.service";
import { letterheadOfValuation } from "@/features/valuations/services/issued-letterhead";
import { getDocumentHeaderImage } from "@/features/files/services/valuation-document-header-image";
import { prisma } from "@/infrastructure/database/prisma-client";
import { todayInMexico } from "../calculation/comparable-card";
import { marketsInReport } from "../calculation/factor-justification-document";
import { getConclusionCalculation } from "../calculation/conclusion.service";
import { getCostCalculation } from "../calculation/cost.service";
import { getIncomeCalculation } from "../calculation/income.service";
import { getMachineryCalculation } from "../calculation/machinery.service";
import { getMarketCalculation } from "../calculation/market.service";
import { COMPARABLE_TYPES } from "../calculation/market-types";
import { getStatisticalCalculation } from "../calculation/statistical.service";
import { caratulaFromValuation, initialMetaFor, initialSectionsFor, mergeDocumentHeaderImage } from "../components/workspace/model/initial-hydration";
import { getValuationByPublicId } from "../repositories/valuation.repository";
import { printsAdvertiserData } from "../services/advertiser-data";
import { printsWith } from "../services/print-version";
import { excludedReportApproaches } from "../services/report-approaches";
import { ValuationWorkflowError } from "../services/valuation-workflow/errors";
import { sectionsWithWorkingNotes } from "../services/working-notes";
import { buildCalculationMemory, memoryComparableCards, type MemoryRecord, type StoredRun } from "./calculation-memory";

async function storedRuns(publicId: string, organizationId: number): Promise<StoredRun[]> {
  const avaluo = await prisma.avaluo.findFirst({
    where: { UIdentificadorPublico: publicId, IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null },
    select: { IdVersionTrabajo: true, IdVersionFinal: true },
  });
  const versionId = avaluo?.IdVersionTrabajo ?? avaluo?.IdVersionFinal;
  if (!versionId) return [];
  const runs = await prisma.ejecucionCalculo.findMany({
    where: { IdVersionAvaluo: versionId, SClaveCalculo: { startsWith: "MOTOR." }, BExitoso: true },
    select: { SClaveCalculo: true, SVersionCalculo: true, resultados: { select: { SClaveResultado: true, NValorNumerico: true } } },
    orderBy: { DFechaEjecucion: "desc" },
  });
  const byKey = new Map<string, StoredRun>();
  for (const run of runs) {
    if (byKey.has(run.SClaveCalculo)) continue;
    byKey.set(run.SClaveCalculo, {
      key: run.SClaveCalculo,
      version: run.SVersionCalculo,
      results: Object.fromEntries(run.resultados.map((row) => [row.SClaveResultado, row.NValorNumerico === null ? null : Number(row.NValorNumerico)])),
    });
  }
  return [...byKey.values()];
}

const fullName = (person: { SNombre: string; SApellidoPaterno: string | null; SApellidoMaterno: string | null } | null | undefined) =>
  [person?.SNombre, person?.SApellidoPaterno, person?.SApellidoMaterno].filter(Boolean).join(" ");
const personSelect = { select: { SNombre: true, SApellidoPaterno: true, SApellidoMaterno: true } } as const;

/** When it was started (created) and concluded, and by whom, from what the system already records. */
async function memoryRecord(publicId: string, organizationId: number): Promise<MemoryRecord | undefined> {
  const valuation = await prisma.avaluo.findFirst({
    where: { UIdentificadorPublico: publicId, IdOrganizacion: organizationId },
    select: {
      DFechaCreacion: true, DFechaConclusion: true, BBloqueado: true, usuarioCreador: personSelect,
      versionFinal: { select: { DFechaFinalizacion: true, usuarioFinalizador: personSelect } },
      historiales: { where: { estadoNuevo: { SClave: "TERMINADO" } }, orderBy: { DFechaCambio: "desc" }, take: 1, select: { DFechaCambio: true, usuario: personSelect } },
    },
  });
  if (!valuation) return undefined;
  const final = valuation.BBloqueado ? valuation.versionFinal : null;
  const concluded = valuation.BBloqueado ? valuation.DFechaConclusion ?? final?.DFechaFinalizacion ?? valuation.historiales[0]?.DFechaCambio ?? null : null;
  return {
    startedAt: valuation.DFechaCreacion.toISOString(),
    startedBy: fullName(valuation.usuarioCreador),
    concludedAt: concluded?.toISOString() ?? null,
    concludedBy: concluded ? fullName(final?.usuarioFinalizador) || fullName(valuation.historiales[0]?.usuario) : "",
  };
}

/** The memory of a valuation of the user's organization, with what its header prints. */
export async function loadCalculationMemory(user: AuthUser, publicId: string, generatedAt = new Date()) {
  const valuation = await getValuationByPublicId(publicId, user.organizationId);
  if (!valuation) throw new ValuationWorkflowError("Avalúo no encontrado", 404);

  const [firmLetterhead, headerImage, markets, cost, income, machinery, conclusion, stored, statistical] = await Promise.all([
    getLetterhead(user.organizationId),
    // The header prints without the valuation's own image when it cannot be read.
    getDocumentHeaderImage(user, publicId).catch(() => null),
    Promise.all(COMPARABLE_TYPES.map((type) => getMarketCalculation(publicId, user.organizationId, type))),
    getCostCalculation(publicId, user.organizationId),
    getIncomeCalculation(publicId, user.organizationId),
    getMachineryCalculation(publicId, user.organizationId),
    getConclusionCalculation(publicId, user.organizationId),
    storedRuns(publicId, user.organizationId),
    Promise.all(COMPARABLE_TYPES.map((type) => getStatisticalCalculation(publicId, user.organizationId, type))),
  ]);

  const letterhead = letterheadOfValuation(firmLetterhead, valuation);
  const sections = mergeDocumentHeaderImage(initialSectionsFor(valuation), headerImage);
  const meta = initialMetaFor(valuation);
  const caratula = caratulaFromValuation(valuation, meta, sections);
  // Concluded before print rules 2: the memory stays as it was issued, in its text and in its layout.
  const issued = !printsWith(valuation.printVersion, 2);
  const record = printsWith(valuation.printVersion, 3) ? await memoryRecord(publicId, user.organizationId) : undefined;
  const memory = buildCalculationMemory({
    issued,
    printVersion: valuation.printVersion,
    record,
    sections,
    calculations: { markets, cost, income, machinery, conclusion, statistical },
    stored,
    folio: caratula.folio || meta.folio,
    valuationDate: caratula.fechaAvaluo,
    firmName: letterhead.legalName?.trim() || letterhead.name,
    concluded: valuation.locked,
    generatedAt,
  });
  // A market left out of the dictamen ("Agregar al informe") has no sheets in the memoria técnica.
  const comparables = memoryComparableCards(
    marketsInReport(markets, excludedReportApproaches(sections)), { id: publicId, folio: memory.folio, title: null }, todayInMexico(generatedAt),
    { advertiserData: printsAdvertiserData(sections), hectares: printsWith(valuation.printVersion, 7) },
  );
  // The «Apuntes» of every section close the memory, after the figures (video 9.16, 16:14; print rules 6).
  const workingNotes = printsWith(valuation.printVersion, 6) ? sectionsWithWorkingNotes(sections) : [];
  return { memory, issued, printVersion: valuation.printVersion, sections, caratula, letterhead, propertyKind: valuation.propertyKind, comparables, workingNotes };
}
