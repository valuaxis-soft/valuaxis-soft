/**
 * The copies made before 30 Nov 2026 («Duplicar», and the versions of a
 * reopening) that may calculate or print something their source does not:
 * until then a copy lost the factors kept by construction type, the stored
 * runs of the engine, the calculation precision, the images that hang from
 * the valuation and what the appraiser set on the comparables' rows
 * (valuation-version-copy.service.ts). Read only: it says which ones, by
 * folio and with counts, so the appraiser can be told; nothing is repaired.
 *
 * It compares a copy with its source as both are today, so one the appraiser
 * changed on purpose after copying may be listed too.
 */
import { Prisma } from "@prisma/client";

import { COVER_IMAGE_ENTITY } from "@/features/files/services/valuation-cover-image";
import { DATOS_IMAGE_ENTITY } from "@/features/files/services/valuation-datos-image";
import { HEADER_IMAGE_ENTITY } from "@/features/files/services/valuation-document-header-image";
import { TERRAIN_SKETCH_ENTITY } from "@/features/files/services/valuation-terrain-sketch";
import { prisma } from "@/infrastructure/database/prisma-client";
import { asRecord, type Tx } from "../calculation/access";
import { precisionOf } from "../calculation/calculation-precision";

export type CopyReviewRow = {
  organizationId: number;
  sourceFolio: string;
  copyFolio: string;
  kind: "duplicado" | "version";
  concluded: boolean;
  /** The copy was saved again in the cost approach since, or not (the lost factors are still in its data, unread). */
  costsSavedAgain: boolean;
  /** Constructions that have a factor typed in the source and empty in the copy, by what they lost. */
  lost: { resultantFactor: number; ageFactor: number; conservationState: number; conservationRating: number; extraFactors: number };
  /** The copy calculates with another precision than its source. */
  precisionDiffers: boolean;
  /** Markets whose run the copy does not have («Mediana homologada», the memory's comparison). */
  missingRuns: number;
  missingCover: boolean;
  /** Images of the header, Datos generales and the land sketches that the copy does not have. */
  missingImages: number;
  /** Tables of the copy that still name a comparable of the source: what was set on those rows is not applied. */
  tablesOfSource: number;
  /** Comparables of the copy stored under the source's valuation. */
  comparablesElsewhere: number;
};

type Factors = Record<string, Partial<{ resultantFactor: number; ageFactor: number; conservationState: string; conservationRating: number; extraFactors: number[] }> | undefined>;

async function costFactors(tx: Tx, versionId: number) {
  const [approach, types] = await Promise.all([
    tx.enfoqueCosto.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracion: true } }),
    tx.tipoConstruccionAvaluo.findMany({ where: { construccionAvaluo: { IdVersionAvaluo: versionId } }, select: { IdTipoConstruccionAvaluo: true, SReferencia: true } }),
  ]);
  const stored = asRecord((asRecord(approach?.JConfiguracion ?? null).factors ?? null) as Prisma.JsonValue);
  const constructions = asRecord((stored.constructions ?? null) as Prisma.JsonValue) as Factors;
  const own = new Set(types.map((type) => String(type.IdTipoConstruccionAvaluo)));
  return {
    byRef: new Map(types.map((type) => [(type.SReferencia ?? "").trim().toLowerCase(), constructions[String(type.IdTipoConstruccionAvaluo)] ?? {}])),
    ofOthers: Object.keys(constructions).some((id) => !own.has(id)),
  };
}

const typedFactors = (values: number[] | undefined) => Array.isArray(values) && values.some((value) => value !== 1);

async function lostFactors(tx: Tx, sourceVersionId: number, copyVersionId: number) {
  const [source, copy] = [await costFactors(tx, sourceVersionId), await costFactors(tx, copyVersionId)];
  const lost: CopyReviewRow["lost"] = { resultantFactor: 0, ageFactor: 0, conservationState: 0, conservationRating: 0, extraFactors: 0 };
  for (const [ref, captured] of source.byRef) {
    const copied = copy.byRef.get(ref);
    // A construction the copy no longer has was taken out on purpose.
    if (!captured || !copied) continue;
    for (const key of ["resultantFactor", "ageFactor", "conservationState", "conservationRating"] as const) {
      if ((captured[key] ?? null) !== null && (copied[key] ?? null) === null) lost[key] += 1;
    }
    if (typedFactors(captured.extraFactors) && !typedFactors(copied.extraFactors)) lost.extraFactors += 1;
  }
  return { lost, costsSavedAgain: !copy.ofOthers };
}

async function imagesOf(tx: Tx, publicId: string) {
  const alive = { BActivo: true, DFechaEliminacion: null };
  const [cover, hung, datos] = await Promise.all([
    tx.relacionArchivo.count({ where: { SEntidad: COVER_IMAGE_ENTITY, SIdentificadorEntidad: publicId, BPrincipal: true, archivo: alive } }),
    tx.relacionArchivo.count({ where: { SEntidad: { in: [HEADER_IMAGE_ENTITY, TERRAIN_SKETCH_ENTITY] }, SIdentificadorEntidad: publicId, BPrincipal: true, archivo: alive } }),
    tx.relacionArchivo.count({ where: { SEntidad: DATOS_IMAGE_ENTITY, SIdentificadorEntidad: { startsWith: `${publicId}:` }, archivo: alive } }),
  ]);
  return { cover, others: hung + datos };
}

async function reviewPair(tx: Tx, input: {
  kind: CopyReviewRow["kind"];
  source: { valuationId: number; publicId: string; folio: string; versionId: number };
  copy: { valuationId: number; publicId: string; folio: string; versionId: number; organizationId: number; concluded: boolean };
}): Promise<CopyReviewRow | null> {
  const { kind, source, copy } = input;
  const { lost, costsSavedAgain } = await lostFactors(tx, source.versionId, copy.versionId);
  const precisions = await tx.versionAvaluo.findMany({
    where: { IdVersionAvaluo: { in: [source.versionId, copy.versionId] } }, select: { IdVersionAvaluo: true, JConfiguracionCalculo: true },
  });
  const precision = (id: number) => JSON.stringify(precisionOf(precisions.find((row) => row.IdVersionAvaluo === id)?.JConfiguracionCalculo));
  const runsOf = async (versionId: number) => new Set((await tx.ejecucionCalculo.findMany({
    where: { IdVersionAvaluo: versionId, SClaveCalculo: { startsWith: "MOTOR." } }, select: { SClaveCalculo: true },
  })).map((run) => run.SClaveCalculo));
  const [sourceRuns, copyRuns] = [await runsOf(source.versionId), await runsOf(copy.versionId)];
  const copyMarkets = await tx.enfoqueMercado.findMany({ where: { IdVersionAvaluo: copy.versionId }, select: { tipoComparable: { select: { SClave: true } } } });
  const missingRuns = copyMarkets.map((market) => `MOTOR.MERCADO.${market.tipoComparable.SClave}`).filter((key) => sourceRuns.has(key) && !copyRuns.has(key)).length;
  // The images hang from the valuation: the versions of one share them.
  const [sourceImages, copyImages] = kind === "duplicado" ? [await imagesOf(tx, source.publicId), await imagesOf(tx, copy.publicId)] : [{ cover: 0, others: 0 }, { cover: 0, others: 0 }];
  const tablesNaming = await tx.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
    SELECT COUNT(DISTINCT tabla."IdTablaDocumento") AS "total"
    FROM "devpware_tablas_documentos" tabla
    JOIN "devpware_nodos_documentos" nodo ON nodo."IdNodoDocumento" = tabla."IdNodoDocumento" AND nodo."DFechaEliminacion" IS NULL
    JOIN "devpware_secciones_documentos" seccion ON seccion."IdSeccionDocumento" = nodo."IdSeccionDocumento" AND seccion."IdVersionAvaluo" = ${copy.versionId}
    JOIN "devpware_comparables_avaluos" comparable ON comparable."IdVersionAvaluo" = ${source.versionId}
    WHERE position('cmp-' || comparable."UIdentificadorPublico"::text IN tabla."JConfiguracion"::text) > 0`);
  const row: CopyReviewRow = {
    organizationId: copy.organizationId, sourceFolio: source.folio, copyFolio: copy.folio, kind, concluded: copy.concluded, costsSavedAgain, lost,
    precisionDiffers: precision(source.versionId) !== precision(copy.versionId),
    missingRuns,
    missingCover: sourceImages.cover > 0 && copyImages.cover === 0,
    missingImages: Math.max(0, sourceImages.others - copyImages.others),
    tablesOfSource: Number(tablesNaming[0]?.total ?? 0),
    comparablesElsewhere: await tx.comparableAvaluo.count({ where: { IdVersionAvaluo: copy.versionId, IdAvaluo: { not: copy.valuationId } } }),
  };
  const differs = changesFactors(row) || row.precisionDiffers || row.missingRuns || row.missingCover || row.missingImages || row.tablesOfSource || row.comparablesElsewhere;
  return differs ? row : null;
}

/** Whether the copy lost a factor of its source, which changes its physical value. */
export const changesFactors = (row: Pick<CopyReviewRow, "lost">) => Object.values(row.lost).some((count) => count > 0);

/** Every copy that differs from its source in the way the bug does, in a transaction the database keeps read only. */
export async function reviewCopies(options: { organizationId?: number | null } = {}): Promise<{ duplicates: number; versions: number; rows: CopyReviewRow[] }> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const alive = { BActivo: true, DFechaEliminacion: null, ...(options.organizationId ? { IdOrganizacion: options.organizationId } : {}) };
    const fields = { IdAvaluo: true, UIdentificadorPublico: true, SFolio: true, IdOrganizacion: true, IdVersionTrabajo: true, IdVersionFinal: true, BBloqueado: true } satisfies Prisma.AvaluoSelect;
    const [duplicates, versions] = await Promise.all([
      tx.avaluo.findMany({ where: { ...alive, IdAvaluoOrigen: { not: null } }, select: { ...fields, avaluoOrigen: { select: fields } }, orderBy: { IdAvaluo: "asc" } }),
      tx.versionAvaluo.findMany({ where: { IdVersionOrigen: { not: null }, avaluo: alive }, select: { IdVersionAvaluo: true, IdVersionOrigen: true, DFechaFinalizacion: true, avaluo: { select: fields } }, orderBy: { IdVersionAvaluo: "asc" } }),
    ]);
    const rows: CopyReviewRow[] = [];
    const place = (avaluo: Prisma.AvaluoGetPayload<{ select: typeof fields }>, versionId: number) =>
      ({ valuationId: avaluo.IdAvaluo, publicId: avaluo.UIdentificadorPublico, folio: avaluo.SFolio, organizationId: avaluo.IdOrganizacion, versionId });
    for (const copy of duplicates) {
      const source = copy.avaluoOrigen;
      const [from, to] = [source?.IdVersionTrabajo ?? source?.IdVersionFinal, copy.IdVersionTrabajo ?? copy.IdVersionFinal];
      if (!source || !from || !to) continue;
      const row = await reviewPair(tx, { kind: "duplicado", source: place(source, from), copy: { ...place(copy, to), concluded: copy.BBloqueado } });
      if (row) rows.push(row);
    }
    for (const version of versions) {
      const row = await reviewPair(tx, {
        kind: "version",
        source: place(version.avaluo, version.IdVersionOrigen!),
        copy: { ...place(version.avaluo, version.IdVersionAvaluo), concluded: version.DFechaFinalizacion !== null },
      });
      if (row) rows.push(row);
    }
    return { duplicates: duplicates.length, versions: versions.length, rows };
  }, { timeout: 300_000, maxWait: 10_000 });
}
