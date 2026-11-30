/**
 * Access to the version a calculation reads or writes: the version the editor
 * shows (working, or final once concluded), and the working version for
 * edits, which concluded valuations do not allow.
 */
import { Prisma } from "@prisma/client";

import type { AuthUser } from "@/features/auth/model";
import { DEFAULT_ENGINE_CONFIG, type RoundingDigits } from "../engine/config";
import { printVersionOf, printsWith } from "../services/print-version";
import { ValuationWorkflowError } from "../services/valuation-workflow/errors";
import { ensureWorkingVersion } from "../services/valuation-workflow/working-version";
import { reconcileFormulas, type CapturedFormulas } from "./captured-formulas";
import { precisionOf, type CalculationPrecision } from "./calculation-precision";

export type Tx = Prisma.TransactionClient;

export const decimal = (value: Prisma.Decimal | null | undefined) => (value === null || value === undefined ? null : Number(value));
export const asRecord = (value: Prisma.JsonValue | null) =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** The months a comparable of the firm's base stays valid unless it was captured with its own. */
export async function firmComparableMonths(tx: Tx, organizationId: number): Promise<number> {
  const organization = await tx.organizacion.findUnique({ where: { IdOrganizacion: organizationId }, select: { IMesesVigenciaComparables: true } });
  return organization?.IMesesVigenciaComparables ?? 6;
}

/** The precision a version calculates with (decimals shown, calculating with them or not). */
export async function versionPrecision(tx: Tx, versionId: number): Promise<CalculationPrecision> {
  const version = await tx.versionAvaluo.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracionCalculo: true } });
  return precisionOf(version?.JConfiguracionCalculo ?? null);
}

/**
 * Concluded with print rules before 2, when the summary rounded the income
 * value that its section printed as it was (FAL-45): it stays as issued.
 */
export async function issuedWithEarlierIncomeRounding(tx: Tx, versionId: number): Promise<boolean> {
  const version = await tx.versionAvaluo.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracionCalculo: true, DFechaFinalizacion: true } });
  return Boolean(version) && !printsWith(printVersionOf(version!.JConfiguracionCalculo, version!.DFechaFinalizacion !== null), 2);
}

/** The digits the conclusion of a version rounds to: the appraiser's, or the starting ones; null, none. */
export async function conclusionDigits(tx: Tx, versionId: number): Promise<RoundingDigits> {
  const summary = await tx.resumenValor.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracion: true } });
  const stored = asRecord(summary?.JConfiguracion ?? null).rounding;
  return stored === null || typeof stored === "number" ? stored : DEFAULT_ENGINE_CONFIG.rounding.conclusion;
}

export async function findValuation(tx: Tx, publicId: string, organizationId: number) {
  const avaluo = await tx.avaluo.findFirst({
    where: { UIdentificadorPublico: publicId, IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null },
    select: {
      IdAvaluo: true,
      IdVersionTrabajo: true,
      IdVersionFinal: true,
      BBloqueado: true,
      IdTipoInmueble: true,
      organizacion: { select: { UIdentificadorPublico: true } },
    },
  });
  if (!avaluo) throw new ValuationWorkflowError("Avalúo no encontrado", 404);
  return avaluo;
}

export async function writableVersion(tx: Tx, publicId: string, user: AuthUser) {
  const avaluo = await findValuation(tx, publicId, user.organizationId);
  if (avaluo.BBloqueado) throw new ValuationWorkflowError("El avalúo está concluido; reábrelo para editarlo.", 409);
  const versionId = avaluo.IdVersionTrabajo ?? (await ensureWorkingVersion({ avaluoId: avaluo.IdAvaluo, userId: user.id, tx }));
  return { avaluo, versionId };
}

/** The formulas to store with a capture (see captured-formulas.ts); a formula that does not give its value is rejected. */
export function formulasOrThrow(input: Parameters<typeof reconcileFormulas>[0]): CapturedFormulas {
  const result = reconcileFormulas(input);
  if (!result.ok) throw new ValuationWorkflowError(result.message, 400);
  return result.formulas;
}

export async function catalogId<T extends { SClave: string }>(
  find: (key: string) => Promise<T | null>,
  key: string,
  pick: (row: T) => number,
) {
  const row = await find(key);
  if (!row) throw new ValuationWorkflowError(`Falta la clave ${key} en el catálogo.`, 500);
  return pick(row);
}

/**
 * A comparable of the firm's base: one of an alive valuation of the
 * organization, or one kept in its base without a valuation (migration 048).
 */
export const inFirmBase = (organizationId: number) => ({
  OR: [
    { avaluo: { IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null } },
    { IdAvaluo: null, IdOrganizacion: organizationId },
  ],
}) satisfies Prisma.ComparableAvaluoWhereInput;
