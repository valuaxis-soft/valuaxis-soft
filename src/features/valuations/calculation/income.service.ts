/**
 * Income approach of a valuation version: rentable units, deductions and the
 * capitalization rate, and the stored result with its trace. The rent comes
 * from the rent market: the buildings' (INMUEBLE_RENTA) or, in a land
 * valuation, the land's (TERRENO_RENTA; `loadRentMarket`).
 */
import { Prisma } from "@prisma/client";

import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import { ENGINE_VERSION } from "../engine/config";
import { computeIncomeApproach } from "../engine/income";
import { Trace } from "../engine/trace";
import { asRecord, catalogId, conclusionDigits, decimal, findValuation, formulasOrThrow, issuedWithEarlierIncomeRounding, versionPrecision, writableVersion, type Tx } from "./access";
import { storedFormulas } from "./captured-formulas";
import { recomputeConclusion } from "./conclusion.service";
import { loadRentMarket } from "./market.service";
import { toMarketEngineInput } from "./market-types";
import type { IncomeInputPayload } from "./income-schemas";
import {
  DEFAULT_INCOME,
  INCOME_PERCENT_FIELDS,
  RATE_TABLE_OPTIONS,
  incomeEngineConfig,
  incomeRoundingOf,
  rateTableOf,
  ratingColumnsFor,
  toIncomeEngineInput,
  type IncomeCalculationDto,
  type IncomeInputDto,
  type RateTableRowDto,
} from "./income-types";

const CALCULATION_KEY = "MOTOR.INGRESOS";

const EMPTY_RENT_MARKET: IncomeCalculationDto["rentMarket"] = { adoptedUnitRent: null, concludedMonthlyRent: null, subjectArea: null, comparables: [], homologation: null };

async function rentMarket(tx: Tx, versionId: number): Promise<IncomeCalculationDto["rentMarket"]> {
  const rents = await loadRentMarket(tx, versionId);
  const market = await tx.enfoqueMercado.findFirst({
    where: { IdVersionAvaluo: versionId, tipoComparable: { SClave: rents.type } },
    select: { NValorHomologadoUtilizado: true, NSuperficieSujeto: true, NValorMercado: true },
  });
  const homologation = toMarketEngineInput(rents);
  return {
    adoptedUnitRent: decimal(market?.NValorHomologadoUtilizado),
    // The rent market's value: the subject's monthly rent, rounded as the appraiser rounded it there.
    concludedMonthlyRent: decimal(market?.NValorMercado),
    subjectArea: decimal(market?.NSuperficieSujeto),
    comparables: rents.comparables.map((row) => ({ reference: row.reference, location: row.location, area: row.area, price: row.price })),
    homologation: homologation.ok ? homologation.input : null,
  };
}

const optionalRate = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** The rate table as saved: rows with a key and the concept and six options; anything else, the books' table. */
function storedRateTable(value: unknown): RateTableRowDto[] | null {
  if (!Array.isArray(value) || !value.length) return null;
  const rows = value.filter((row): row is RateTableRowDto =>
    typeof row === "object" && row !== null && typeof (row as RateTableRowDto).key === "string"
    && Array.isArray((row as RateTableRowDto).cells) && (row as RateTableRowDto).cells.every((cell) => typeof cell === "string"));
  return rows.length === value.length ? rows.map((row) => ({ key: row.key, cells: Array.from({ length: RATE_TABLE_OPTIONS + 1 }, (_, index) => row.cells[index] ?? "") })) : null;
}

/** The rounding the value takes until one is chosen on it: the conclusion's; none in a dictamen issued before (FAL-45). */
const incomeFollowedDigits = async (tx: Tx, versionId: number) =>
  ((await issuedWithEarlierIncomeRounding(tx, versionId)) ? null : conclusionDigits(tx, versionId));

async function loadInput(tx: Tx, versionId: number) {
  const [approach, digits] = await Promise.all([
    tx.enfoqueIngreso.findUnique({
      where: { IdVersionAvaluo: versionId },
      include: { deduccionesIngreso: { orderBy: { IOrden: "asc" } } },
    }),
    incomeFollowedDigits(tx, versionId),
  ]);
  if (!approach) return { input: { ...DEFAULT_INCOME, ...incomeRoundingOf({}, digits), formulas: {} }, configured: false };
  const configuration = asRecord(approach.JConfiguracion) as Partial<IncomeInputDto>;
  const rateTable = storedRateTable(configuration.rateTable);
  const split = configuration.deductionsSplit;
  return {
    configured: true,
    input: {
      method: configuration.method ?? DEFAULT_INCOME.method,
      annuity: { ...DEFAULT_INCOME.annuity, ...configuration.annuity },
      marketRate: { ...DEFAULT_INCOME.marketRate, ...configuration.marketRate },
      rentableUnits: configuration.rentableUnits?.length ? configuration.rentableUnits : DEFAULT_INCOME.rentableUnits,
      deductions: approach.deduccionesIngreso.map((row) => ({ concept: row.SConcepto, rate: decimal(row.NPorcentaje) })),
      // As many ratings as the criteria of the table.
      ratingColumns: ratingColumnsFor(rateTableOf({ rateTable }), configuration.ratingColumns ?? DEFAULT_INCOME.ratingColumns),
      rateTable,
      deductionsSplit: typeof split === "number" && Number.isInteger(split) && split > 0 ? split : null,
      appliedRate: decimal(approach.NTasaMercado),
      rateFromMarket: optionalRate(configuration.rateFromMarket),
      weightedRate: optionalRate(configuration.weightedRate),
      ...incomeRoundingOf(configuration, digits),
      formulas: storedFormulas(configuration.formulas),
    } satisfies IncomeInputDto,
  };
}

export async function getIncomeCalculation(publicId: string, organizationId: number): Promise<IncomeCalculationDto> {
  return prisma.$transaction(async (tx) => {
    const avaluo = await findValuation(tx, publicId, organizationId);
    const versionId = avaluo.IdVersionTrabajo ?? avaluo.IdVersionFinal;
    if (!versionId) {
      return { ...DEFAULT_INCOME, formulas: {}, rentMarket: EMPTY_RENT_MARKET, configured: false, locked: avaluo.BBloqueado };
    }
    const [{ input, configured }, market, precision] = await Promise.all([loadInput(tx, versionId), rentMarket(tx, versionId), versionPrecision(tx, versionId)]);
    return { ...input, rentMarket: market, configured, locked: avaluo.BBloqueado, precision };
  });
}

function storedRounding(payload: Pick<IncomeInputPayload, "rounding" | "roundingChosen">) {
  const chosen = payload.roundingChosen ?? typeof payload.rounding === "number";
  return chosen ? { rounding: payload.rounding ?? null, roundingChosen: true } : { rounding: null };
}

export async function saveIncomeCalculation(publicId: string, user: AuthUser, payload: IncomeInputPayload) {
  return prisma.$transaction(async (tx) => {
    const { versionId } = await writableVersion(tx, publicId, user);
    const { input: previous } = await loadInput(tx, versionId);
    const configuration = {
      method: payload.method,
      annuity: payload.annuity,
      marketRate: payload.marketRate,
      rentableUnits: payload.rentableUnits,
      ratingColumns: payload.ratingColumns,
      rateTable: payload.rateTable ?? null,
      deductionsSplit: payload.deductionsSplit ?? null,
      rateFromMarket: payload.rateFromMarket ?? null,
      weightedRate: payload.weightedRate ?? null,
      // Only a choice is kept: «Sin redondeo» says so, and one that follows the conclusion is not stored.
      ...storedRounding(payload),
      formulas: formulasOrThrow({
        next: { ...payload, rateFromMarket: payload.rateFromMarket ?? null, weightedRate: payload.weightedRate ?? null },
        sent: payload.formulas,
        previous,
        previousFormulas: previous.formulas ?? {},
        percent: INCOME_PERCENT_FIELDS,
      }),
    };
    // NTasaMercado keeps the rate the appraiser captured; NTasaAplicada, the one used.
    const approach = await tx.enfoqueIngreso.upsert({
      where: { IdVersionAvaluo: versionId },
      create: { IdVersionAvaluo: versionId, JConfiguracion: configuration, NTasaMercado: payload.appliedRate },
      update: { JConfiguracion: configuration, NTasaMercado: payload.appliedRate },
    });
    await tx.deduccionIngreso.deleteMany({ where: { IdEnfoqueIngreso: approach.IdEnfoqueIngreso } });
    if (payload.deductions.length) {
      await tx.deduccionIngreso.createMany({
        data: payload.deductions.map((row, index) => ({
          IdEnfoqueIngreso: approach.IdEnfoqueIngreso,
          SConcepto: row.concept,
          NPorcentaje: row.rate,
          IOrden: index,
        })),
      });
    }
    await recomputeIncome(tx, versionId);
  });
}

/** Recomputes the approach from what is stored, saves the result and its trace, and updates the conclusion. */
export async function recomputeIncome(tx: Tx, versionId: number) {
  await recomputeIncomeValues(tx, versionId);
  await recomputeConclusion(tx, versionId);
}

async function recomputeIncomeValues(tx: Tx, versionId: number) {
  const approach = await tx.enfoqueIngreso.findUnique({ where: { IdVersionAvaluo: versionId } });
  if (!approach) return;
  const [{ input }, market, precision] = await Promise.all([loadInput(tx, versionId), rentMarket(tx, versionId), versionPrecision(tx, versionId)]);
  const engineInput = toIncomeEngineInput({ ...input, rentMarket: market });
  await tx.ejecucionCalculo.deleteMany({ where: { IdVersionAvaluo: versionId, SClaveCalculo: CALCULATION_KEY } });
  if (!engineInput.ok) {
    await tx.enfoqueIngreso.update({
      where: { IdEnfoqueIngreso: approach.IdEnfoqueIngreso },
      data: {
        NIngresoBrutoMensual: null, NPorcentajeDeducciones: null, NRentaNetaMensual: null, NRentaNetaAnual: null,
        NTasaResultante: null, NTasaAplicada: null, NValorCapitalizacion: null,
      },
    });
    return;
  }
  const trace = new Trace();
  const result = computeIncomeApproach(engineInput.input, incomeEngineConfig({ precision }), trace);
  await tx.enfoqueIngreso.update({
    where: { IdEnfoqueIngreso: approach.IdEnfoqueIngreso },
    data: {
      NIngresoBrutoMensual: result.grossMonthlyRent,
      NPorcentajeDeducciones: result.deductionsRate,
      NRentaNetaMensual: result.netMonthlyRent,
      NRentaNetaAnual: result.netAnnualRent,
      NTasaResultante: result.tableRate,
      NTasaAplicada: result.appliedRate,
      // A value that follows the conclusion's rounding is kept exact: the conclusion rounds it when it reads it, with its digits of then.
      NValorCapitalizacion: input.roundingChosen ? result.value : result.unroundedValue,
    },
  });
  const deductions = await tx.deduccionIngreso.findMany({ where: { IdEnfoqueIngreso: approach.IdEnfoqueIngreso } });
  for (const row of deductions) {
    await tx.deduccionIngreso.update({
      where: { IdDeduccionIngreso: row.IdDeduccionIngreso },
      data: { NValor: row.NPorcentaje === null ? null : Number(row.NPorcentaje) * result.grossMonthlyRent },
    });
  }
  const calculation = await catalogId(
    (key) => tx.calculoPermitido.findUnique({ where: { SClave: key } }),
    "CAPITALIZACION",
    (row) => row.IdCalculoPermitido,
  );
  await tx.ejecucionCalculo.create({
    data: {
      IdVersionAvaluo: versionId,
      IdCalculoPermitido: calculation,
      SClaveCalculo: CALCULATION_KEY,
      SVersionCalculo: ENGINE_VERSION,
      JValoresEntrada: engineInput.input as unknown as Prisma.InputJsonValue,
      JValoresSalida: { ...result, rentMarket: null } as unknown as Prisma.InputJsonValue,
      BExitoso: true,
      resultados: {
        create: trace.steps.map((step, index) => ({
          SClaveResultado: step.key.slice(0, 120),
          NValorNumerico: Number.isFinite(step.value) ? step.value : null,
          IOrden: index,
        })),
      },
    },
  });
}
