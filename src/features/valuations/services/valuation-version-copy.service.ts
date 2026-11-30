import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

import { DOCUMENT_NODE_KEY_MAX_LENGTH, normalizeDbKey } from "./valuation-workflow/db-values";

type Tx = Prisma.TransactionClient;

export type VersionCopyStats = {
  sections: number;
  nodes: number;
  values: number;
  tables: number;
  columns: number;
  rows: number;
  cells: number;
  caratula: boolean;
  comparables: number;
};

/** Prisma needs DbNull (SQL NULL) instead of a plain null for JSON columns on create. */
function json(value: Prisma.JsonValue | null): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

/**
 * A comparable's public id wherever a capture or the document names it: the
 * rows of the market's tables (`cmp-…`) and what the appraiser set on them,
 * its ficha, the formulas that read them, the statistical methods. Not one
 * that is a folder of a storage key («comparables/<id>/imagenes/…»): the
 * file stays where it is.
 */
const COMPARABLE_ID = /(?<!\/)(?<!%2F)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** Texts and JSON with the ids of the source's comparables changed for the copy's. */
type ReferenceRemap = {
  text<T extends string | null>(value: T): T;
  json(value: Prisma.JsonValue | null): Prisma.InputJsonValue | typeof Prisma.DbNull;
};

export function referenceRemap(comparableIds: ReadonlyMap<string, string>): ReferenceRemap {
  const text = <T extends string | null>(value: T): T =>
    (value === null || !comparableIds.size ? value : value.replace(COMPARABLE_ID, (id) => comparableIds.get(id.toLowerCase()) ?? id)) as T;
  return {
    text,
    json: (value) => (value === null ? Prisma.DbNull : (JSON.parse(text(JSON.stringify(value))) as Prisma.InputJsonValue)),
  };
}

const record = (value: Prisma.JsonValue | null | undefined): Prisma.JsonObject =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

function isRemovedTable(config: Prisma.JsonValue | null) {
  return Boolean(config && typeof config === "object" && !Array.isArray(config) && config.removed === true);
}

/**
 * Copies the whole content of one valuation version into another: sections, the
 * full node tree, node values, tables with their columns, rows and cells, the
 * caratula, the comparables, every calculation with its stored runs and the
 * precision it calculates with. Soft-deleted nodes, columns and rows, and
 * removed tables, are not copied.
 *
 * The copy must calculate and print exactly what the source does, so whatever
 * names a row by its id is renamed to the copy's: the cost factors (by
 * construction type) and everything that names a comparable
 * (`referenceRemap`). Every row is copied in the order it was created, which
 * breaks the ties of the reads. A table or a JSON key added later that names
 * rows by id has to be added here (docs/VALUATION_SECTIONS.md).
 */
export async function copyVersionContent(
  tx: Tx,
  input: { fromVersionId: number; toVersionId: number },
): Promise<VersionCopyStats> {
  const stats: VersionCopyStats = {
    sections: 0,
    nodes: 0,
    values: 0,
    tables: 0,
    columns: 0,
    rows: 0,
    cells: 0,
    caratula: false,
    comparables: 0,
  };

  const [source, target, comparables] = await Promise.all([
    tx.versionAvaluo.findUniqueOrThrow({ where: { IdVersionAvaluo: input.fromVersionId }, select: { JConfiguracionCalculo: true } }),
    tx.versionAvaluo.findUniqueOrThrow({ where: { IdVersionAvaluo: input.toVersionId }, select: { IdAvaluo: true } }),
    tx.comparableAvaluo.findMany({
      where: { IdVersionAvaluo: input.fromVersionId },
      include: { ajustesComparables: { orderBy: { IdAjusteComparable: "asc" } }, factoresHomologacion: { orderBy: { IdFactorHomologacion: "asc" } } },
      orderBy: { IdComparableAvaluo: "asc" },
    }),
  ]);
  // The copy calculates with the source's precision: one captured before the choice existed keeps the one of before (NULL).
  await tx.versionAvaluo.update({ where: { IdVersionAvaluo: input.toVersionId }, data: { JConfiguracionCalculo: json(source.JConfiguracionCalculo) } });
  const comparableIds = new Map(comparables.map((comparable) => [comparable.UIdentificadorPublico.toLowerCase(), randomUUID() as string]));
  const remap = referenceRemap(comparableIds);

  const sections = await tx.seccionDocumento.findMany({
    where: { IdVersionAvaluo: input.fromVersionId },
    include: { nodos: { where: { DFechaEliminacion: null }, orderBy: { IdNodoDocumento: "asc" } } },
    orderBy: { IdSeccionDocumento: "asc" },
  });

  const nodeIdMap = new Map<number, number>();
  for (const section of sections) {
    const copiedSection = await tx.seccionDocumento.create({
      data: {
        IdVersionAvaluo: input.toVersionId,
        IdSeccionPlantilla: section.IdSeccionPlantilla,
        SClave: section.SClave,
        SNombre: section.SNombre,
        SDescripcion: section.SDescripcion,
        IOrden: section.IOrden,
        BVisible: section.BVisible,
        BObligatoria: section.BObligatoria,
        BEliminable: section.BEliminable,
        JConfiguracion: remap.json(section.JConfiguracion),
      },
    });
    stats.sections += 1;

    // Parents before children. A child whose parent was deleted is not copied.
    const liveIds = new Set(section.nodos.map((node) => node.IdNodoDocumento));
    let pending = section.nodos.filter((node) => node.IdNodoPadre === null || liveIds.has(node.IdNodoPadre));
    while (pending.length) {
      const ready = pending.filter((node) => node.IdNodoPadre === null || nodeIdMap.has(node.IdNodoPadre));
      if (!ready.length) break;
      for (const node of ready) {
        const copied = await tx.nodoDocumento.create({
          data: {
            IdSeccionDocumento: copiedSection.IdSeccionDocumento,
            IdNodoPadre: node.IdNodoPadre === null ? null : nodeIdMap.get(node.IdNodoPadre)!,
            IdNodoPlantilla: node.IdNodoPlantilla,
            IdTipoNodoDocumento: node.IdTipoNodoDocumento,
            IdTipoDato: node.IdTipoDato,
            SClave: copiedNodeKey(node, remap),
            STitulo: node.STitulo,
            SDescripcion: node.SDescripcion,
            IOrden: node.IOrden,
            BVisible: node.BVisible,
            BObligatorio: node.BObligatorio,
            BEliminable: node.BEliminable,
            BRepetible: node.BRepetible,
            JConfiguracion: remap.json(node.JConfiguracion),
          },
        });
        nodeIdMap.set(node.IdNodoDocumento, copied.IdNodoDocumento);
        stats.nodes += 1;
      }
      const readyIds = new Set(ready.map((node) => node.IdNodoDocumento));
      pending = pending.filter((node) => !readyIds.has(node.IdNodoDocumento));
    }
  }

  const oldNodeIds = [...nodeIdMap.keys()];
  if (oldNodeIds.length) {
    const values = await tx.valorNodoDocumento.findMany({
      where: { IdVersionAvaluo: input.fromVersionId, IdNodoDocumento: { in: oldNodeIds } },
      orderBy: { IdValorNodoDocumento: "asc" },
    });
    if (values.length) {
      const created = await tx.valorNodoDocumento.createMany({
        data: values.map((value) => ({
          IdNodoDocumento: nodeIdMap.get(value.IdNodoDocumento)!,
          IdVersionAvaluo: input.toVersionId,
          IdTipoDato: value.IdTipoDato,
          IdOrigenDato: value.IdOrigenDato,
          SValorTexto: remap.text(value.SValorTexto),
          NValorNumerico: value.NValorNumerico,
          BValorBooleano: value.BValorBooleano,
          DValorFecha: value.DValorFecha,
          JValorComplejo: remap.json(value.JValorComplejo),
        })),
      });
      stats.values = created.count;
    }

    const tables = await tx.tablaDocumento.findMany({
      where: { IdNodoDocumento: { in: oldNodeIds } },
      include: {
        columnas: { where: { DFechaEliminacion: null }, orderBy: { IdColumnaTablaDocumento: "asc" } },
        filas: { where: { BActivo: true }, include: { celdas: { orderBy: { IdCeldaTablaDocumento: "asc" } } }, orderBy: { IdFilaTablaDocumento: "asc" } },
      },
      orderBy: { IdTablaDocumento: "asc" },
    });
    for (const table of tables.filter((item) => !isRemovedTable(item.JConfiguracion))) {
      const copiedTable = await tx.tablaDocumento.create({
        data: {
          IdNodoDocumento: nodeIdMap.get(table.IdNodoDocumento)!,
          SNombre: table.SNombre,
          SDescripcion: table.SDescripcion,
          IOrden: table.IOrden,
          BPermiteFilas: table.BPermiteFilas,
          BPermiteColumnas: table.BPermiteColumnas,
          BMostrarTotales: table.BMostrarTotales,
          JConfiguracion: remap.json(table.JConfiguracion),
        },
      });
      stats.tables += 1;

      const columnIdMap = new Map<number, number>();
      for (const column of table.columnas) {
        const copiedColumn = await tx.columnaTablaDocumento.create({
          data: {
            IdTablaDocumento: copiedTable.IdTablaDocumento,
            IdTipoDato: column.IdTipoDato,
            IdTipoColumna: column.IdTipoColumna,
            IdCalculoPermitido: column.IdCalculoPermitido,
            SClave: column.SClave,
            SNombre: column.SNombre,
            SDescripcion: column.SDescripcion,
            IOrden: column.IOrden,
            BEditable: column.BEditable,
            BObligatoria: column.BObligatoria,
            BVisible: column.BVisible,
            BPermiteNulos: column.BPermiteNulos,
            BResultadoSobrescribible: column.BResultadoSobrescribible,
            INumeroDecimales: column.INumeroDecimales,
            SFormatoVisual: column.SFormatoVisual,
            SUnidad: column.SUnidad,
            JConfiguracion: remap.json(column.JConfiguracion),
            JValidaciones: remap.json(column.JValidaciones),
          },
        });
        columnIdMap.set(column.IdColumnaTablaDocumento, copiedColumn.IdColumnaTablaDocumento);
        stats.columns += 1;
      }

      for (const row of table.filas) {
        const copiedRow = await tx.filaTablaDocumento.create({
          data: {
            IdTablaDocumento: copiedTable.IdTablaDocumento,
            SClave: remap.text(row.SClave),
            IOrden: row.IOrden,
            BActivo: true,
            JMetadatos: remap.json(row.JMetadatos),
          },
        });
        stats.rows += 1;

        const cells = row.celdas.filter((cell) => columnIdMap.has(cell.IdColumnaTablaDocumento));
        if (cells.length) {
          const created = await tx.celdaTablaDocumento.createMany({
            data: cells.map((cell) => ({
              IdFilaTablaDocumento: copiedRow.IdFilaTablaDocumento,
              IdColumnaTablaDocumento: columnIdMap.get(cell.IdColumnaTablaDocumento)!,
              IdOrigenDato: cell.IdOrigenDato,
              SValorTexto: remap.text(cell.SValorTexto),
              NValorNumerico: cell.NValorNumerico,
              BValorBooleano: cell.BValorBooleano,
              DValorFecha: cell.DValorFecha,
              JValorComplejo: remap.json(cell.JValorComplejo),
              BEsCalculado: cell.BEsCalculado,
            })),
          });
          stats.cells += created.count;
        }
      }
    }
  }

  const caratula = await tx.caratulaAvaluo.findUnique({ where: { IdVersionAvaluo: input.fromVersionId } });
  if (caratula) {
    const { IdCaratulaAvaluo: _id, DFechaCreacion: _created, DFechaModificacion: _modified, ...data } = caratula;
    await tx.caratulaAvaluo.create({ data: { ...data, JFirmas: json(data.JFirmas), IdVersionAvaluo: input.toVersionId } });
    stats.caratula = true;
  }

  for (const comparable of comparables) {
    const copied = await tx.comparableAvaluo.create({
      data: {
        UIdentificadorPublico: comparableIds.get(comparable.UIdentificadorPublico.toLowerCase()),
        // Of the copy's valuation: the source's only when the copy is another version of it.
        IdAvaluo: target.IdAvaluo,
        IdVersionAvaluo: input.toVersionId,
        IdPropiedad: comparable.IdPropiedad,
        IdPublicacionPropiedad: comparable.IdPublicacionPropiedad,
        IdUsuarioSeleccion: comparable.IdUsuarioSeleccion,
        IdTipoComparable: comparable.IdTipoComparable,
        IReferencia: comparable.IReferencia,
        IOrden: comparable.IOrden,
        NPorcentajeSimilitud: comparable.NPorcentajeSimilitud,
        NDistanciaMetros: comparable.NDistanciaMetros,
        NPrecioCapturado: comparable.NPrecioCapturado,
        NSuperficieTerrenoCapturada: comparable.NSuperficieTerrenoCapturada,
        NSuperficieConstruccionCapturada: comparable.NSuperficieConstruccionCapturada,
        NSuperficieRentableCapturada: comparable.NSuperficieRentableCapturada,
        NValorUnitarioCapturado: comparable.NValorUnitarioCapturado,
        BIncluido: comparable.BIncluido,
        SMotivoSeleccion: comparable.SMotivoSeleccion,
        SMotivoExclusion: comparable.SMotivoExclusion,
        JPropiedadSnapshot: remap.json(comparable.JPropiedadSnapshot) as Prisma.InputJsonValue,
        JPublicacionSnapshot: json(comparable.JPublicacionSnapshot),
        JDireccionSnapshot: comparable.JDireccionSnapshot as Prisma.InputJsonValue,
        JUbicacionSnapshot: comparable.JUbicacionSnapshot as Prisma.InputJsonValue,
        JImagenesSnapshot: json(comparable.JImagenesSnapshot),
        JRevision: json(comparable.JRevision),
        DFechaSeleccion: comparable.DFechaSeleccion,
        DFechaActualizacionDatos: comparable.DFechaActualizacionDatos,
        DFechaExclusion: comparable.DFechaExclusion,
      },
    });
    if (comparable.ajustesComparables.length) {
      await tx.ajusteComparable.createMany({
        data: comparable.ajustesComparables.map((ajuste) => ({
          IdComparableAvaluo: copied.IdComparableAvaluo,
          SConcepto: ajuste.SConcepto,
          NValorOriginal: ajuste.NValorOriginal,
          NFactor: ajuste.NFactor,
          NValorAjustado: ajuste.NValorAjustado,
          SJustificacion: ajuste.SJustificacion,
          IOrden: ajuste.IOrden,
        })),
      });
    }
    if (comparable.factoresHomologacion.length) {
      await tx.factorHomologacion.createMany({
        data: comparable.factoresHomologacion.map((factor) => ({
          IdComparableAvaluo: copied.IdComparableAvaluo,
          IdTipoFactorHomologacion: factor.IdTipoFactorHomologacion,
          SNombre: factor.SNombre,
          NValor: factor.NValor,
          NCalificacionSujeto: factor.NCalificacionSujeto,
          NCalificacionComparable: factor.NCalificacionComparable,
          SJustificacion: factor.SJustificacion,
          IdOrigenDato: factor.IdOrigenDato,
          BConfirmado: factor.BConfirmado,
          IOrden: factor.IOrden,
        })),
      });
    }
    stats.comparables += 1;
  }

  await copyCostApproach(tx, input.fromVersionId, input.toVersionId, remap);

  const income = await tx.enfoqueIngreso.findUnique({ where: { IdVersionAvaluo: input.fromVersionId }, include: { deduccionesIngreso: { orderBy: { IdDeduccionIngreso: "asc" } } } });
  if (income) {
    const { IdEnfoqueIngreso: _id, DFechaCreacion: _created, DFechaModificacion: _modified, deduccionesIngreso, ...data } = income;
    const copiedIncome = await tx.enfoqueIngreso.create({ data: { ...data, IdVersionAvaluo: input.toVersionId, JConfiguracion: remap.json(income.JConfiguracion) } });
    if (deduccionesIngreso.length) {
      await tx.deduccionIngreso.createMany({
        data: deduccionesIngreso.map(({ IdDeduccionIngreso: _rowId, DFechaCreacion: _c, DFechaModificacion: _m, ...row }) => ({ ...row, IdEnfoqueIngreso: copiedIncome.IdEnfoqueIngreso })),
      });
    }
  }

  const machinery = await tx.enfoqueMaquinaria.findUnique({ where: { IdVersionAvaluo: input.fromVersionId } });
  if (machinery) {
    const { IdEnfoqueMaquinaria: _id, DFechaCreacion: _created, DFechaModificacion: _modified, ...data } = machinery;
    await tx.enfoqueMaquinaria.create({ data: { ...data, IdVersionAvaluo: input.toVersionId, JCostos: remap.json(machinery.JCostos), JMercado: remap.json(machinery.JMercado) } });
  }

  // The statistical methods, one per comparable type, with their own comparables.
  const statistical = await tx.metodoEstadistico.findMany({ where: { IdVersionAvaluo: input.fromVersionId } });
  for (const { IdMetodoEstadistico: _id, DFechaCreacion: _created, DFechaModificacion: _modified, ...data } of statistical) {
    await tx.metodoEstadistico.create({
      data: { ...data, IdVersionAvaluo: input.toVersionId, JConfiguracion: remap.json(data.JConfiguracion) as Prisma.InputJsonValue, JComparables: remap.json(data.JComparables) as Prisma.InputJsonValue },
    });
  }

  const summary = await tx.resumenValor.findUnique({ where: { IdVersionAvaluo: input.fromVersionId } });
  if (summary) {
    const { IdResumenValor: _id, DFechaCreacion: _created, DFechaModificacion: _modified, ...data } = summary;
    await tx.resumenValor.create({ data: { ...data, IdVersionAvaluo: input.toVersionId, JConfiguracion: remap.json(summary.JConfiguracion) } });
  }

  // Market approach settings and results, one row per comparable type.
  const marketApproaches = await tx.enfoqueMercado.findMany({ where: { IdVersionAvaluo: input.fromVersionId } });
  for (const approach of marketApproaches) {
    const { IdEnfoqueMercado: _id, DFechaCreacion: _created, DFechaModificacion: _modified, ...data } = approach;
    await tx.enfoqueMercado.create({ data: { ...data, IdVersionAvaluo: input.toVersionId, JConfiguracion: remap.json(approach.JConfiguracion) } });
  }

  await copyCalculationRuns(tx, input, remap);

  return stats;
}

/** The node's key with the copy's comparable ids; one shortened to its column is shortened again, as a save of the copy will look for it. */
function copiedNodeKey(node: { SClave: string; JConfiguracion: Prisma.JsonValue | null }, remap: ReferenceRemap) {
  const { sourceKey } = record(node.JConfiguracion);
  const renamed = typeof sourceKey === "string" ? remap.text(sourceKey) : null;
  return renamed !== null && renamed !== sourceKey ? normalizeDbKey(renamed, renamed, DOCUMENT_NODE_KEY_MAX_LENGTH) : remap.text(node.SClave);
}

/**
 * The stored runs of the engine and their steps: the statistical methods read
 * the market's median from its run, and the calculation memory the steps.
 */
async function copyCalculationRuns(tx: Tx, input: { fromVersionId: number; toVersionId: number }, remap: ReferenceRemap) {
  const runs = await tx.ejecucionCalculo.findMany({
    where: { IdVersionAvaluo: input.fromVersionId },
    include: { resultados: { orderBy: { IdResultadoCalculo: "asc" } } },
    orderBy: { IdEjecucionCalculo: "asc" },
  });
  for (const { IdEjecucionCalculo: _id, resultados, ...data } of runs) {
    const copied = await tx.ejecucionCalculo.create({
      data: {
        ...data,
        IdVersionAvaluo: input.toVersionId,
        // The engine's runs are of the version; a run of a place of the document would point to the source's.
        IdNodoDocumento: null,
        IdTablaDocumento: null,
        IdFilaTablaDocumento: null,
        JValoresEntrada: remap.json(data.JValoresEntrada) as Prisma.InputJsonValue,
        JValoresSalida: remap.json(data.JValoresSalida),
      },
      select: { IdEjecucionCalculo: true },
    });
    if (!resultados.length) continue;
    await tx.resultadoCalculo.createMany({
      data: resultados.map(({ IdResultadoCalculo: _resultId, ...row }) => ({ ...row, IdEjecucionCalculo: copied.IdEjecucionCalculo })),
    });
  }
}

/**
 * The cost configuration with the factors of the constructions under the
 * copy's type ids: the typed FRe and Edad, the conservation state, the
 * Ross-Heidecke rating and the added factors are stored by construction type
 * (cost.service.ts). Left under the source's ids, the copy lost them and its
 * value changed (QA, 30 Nov 2026).
 */
function copiedCostConfiguration(stored: Prisma.JsonValue | null, typeIds: ReadonlyMap<number, number>, remap: ReferenceRemap) {
  const configuration = record(stored);
  const factors = record(configuration.factors);
  const constructions = record(factors.constructions);
  if (!Object.keys(constructions).length) return remap.json(stored);
  return remap.json({
    ...configuration,
    factors: {
      ...factors,
      constructions: Object.fromEntries(Object.entries(constructions).flatMap(([id, captured]) => {
        const copiedId = typeIds.get(Number(id));
        return copiedId === undefined ? [] : [[String(copiedId), captured]];
      })),
    },
  });
}

/** Constructions, special installations and the cost approach with its rows. */
async function copyCostApproach(tx: Prisma.TransactionClient, fromVersionId: number, toVersionId: number, remap: ReferenceRemap) {
  const typeIds = new Map<number, number>();
  const constructions = await tx.construccionAvaluo.findMany({
    where: { IdVersionAvaluo: fromVersionId },
    include: { tiposConstruccion: { orderBy: { IdTipoConstruccionAvaluo: "asc" } } },
    orderBy: { IdConstruccionAvaluo: "asc" },
  });
  for (const construction of constructions) {
    const { IdConstruccionAvaluo: _id, DFechaCreacion: _created, DFechaModificacion: _modified, tiposConstruccion, ...data } = construction;
    const copied = await tx.construccionAvaluo.create({
      data: { ...data, IdVersionAvaluo: toVersionId, JDatosAdicionales: remap.json(construction.JDatosAdicionales) },
    });
    for (const type of tiposConstruccion) {
      const { IdTipoConstruccionAvaluo: typeId, DFechaCreacion: _c, DFechaModificacion: _m, ...typeData } = type;
      const copiedType = await tx.tipoConstruccionAvaluo.create({ data: { ...typeData, IdConstruccionAvaluo: copied.IdConstruccionAvaluo } });
      typeIds.set(typeId, copiedType.IdTipoConstruccionAvaluo);
    }
  }

  const installationIds = new Map<number, number>();
  const installations = await tx.instalacionEspecialAvaluo.findMany({ where: { IdVersionAvaluo: fromVersionId }, orderBy: { IdInstalacionEspecialAvaluo: "asc" } });
  for (const installation of installations) {
    const { IdInstalacionEspecialAvaluo: installationId, DFechaCreacion: _created, DFechaModificacion: _modified, ...data } = installation;
    const copied = await tx.instalacionEspecialAvaluo.create({ data: { ...data, IdVersionAvaluo: toVersionId } });
    installationIds.set(installationId, copied.IdInstalacionEspecialAvaluo);
  }

  const indirects = await tx.costoIndirecto.findMany({ where: { IdVersionAvaluo: fromVersionId }, orderBy: { IdCostoIndirecto: "asc" } });
  if (indirects.length) {
    await tx.costoIndirecto.createMany({
      data: indirects.map(({ IdCostoIndirecto: _id, DFechaCreacion: _created, DFechaModificacion: _modified, ...data }) => ({ ...data, IdVersionAvaluo: toVersionId })),
    });
  }

  const approach = await tx.enfoqueCosto.findUnique({
    where: { IdVersionAvaluo: fromVersionId },
    include: {
      costosTerrenos: { orderBy: { IdCostoTerreno: "asc" } },
      costosConstrucciones: { orderBy: { IdCostoConstruccion: "asc" } },
      costosInstalaciones: { orderBy: { IdCostoInstalacion: "asc" } },
    },
  });
  if (!approach) return;
  const { IdEnfoqueCosto: _id, DFechaCreacion: _created, DFechaModificacion: _modified, costosTerrenos, costosConstrucciones, costosInstalaciones, ...data } = approach;
  const copied = await tx.enfoqueCosto.create({ data: { ...data, IdVersionAvaluo: toVersionId, JConfiguracion: copiedCostConfiguration(approach.JConfiguracion, typeIds, remap) } });
  for (const row of costosTerrenos) {
    const { IdCostoTerreno: _rowId, DFechaCreacion: _c, DFechaModificacion: _m, ...rowData } = row;
    await tx.costoTerreno.create({ data: { ...rowData, IdEnfoqueCosto: copied.IdEnfoqueCosto } });
  }
  for (const row of costosConstrucciones) {
    const typeId = typeIds.get(row.IdTipoConstruccionAvaluo);
    if (!typeId) continue;
    const { IdCostoConstruccion: _rowId, DFechaCreacion: _c, DFechaModificacion: _m, ...rowData } = row;
    await tx.costoConstruccion.create({ data: { ...rowData, IdEnfoqueCosto: copied.IdEnfoqueCosto, IdTipoConstruccionAvaluo: typeId } });
  }
  for (const row of costosInstalaciones) {
    const installationId = installationIds.get(row.IdInstalacionEspecialAvaluo);
    if (!installationId) continue;
    const { IdCostoInstalacion: _rowId, DFechaCreacion: _c, DFechaModificacion: _m, ...rowData } = row;
    await tx.costoInstalacion.create({ data: { ...rowData, IdEnfoqueCosto: copied.IdEnfoqueCosto, IdInstalacionEspecialAvaluo: installationId } });
  }
}
