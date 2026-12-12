/**
 * The free trial released by SMS (commercial policies v2, section 2; matrix
 * 1.1, «Verificación por SMS» and «Prueba gratuita»). Signing up opens the
 * account's trial (PruebaGratuita, migration 073) with its expiry, thirty
 * calendar days later, and credits nothing; verifying the phone by SMS credits
 * the three Avalúos Disponibles, once per phone number: a number that already
 * gave a trial to another account (by email or by Google, before or after a
 * change of number) is refused, and the account sees how to ask support. The
 * row keeps the number, the date and the result.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/infrastructure/database/prisma-client";
import { trialExpiryFor } from "./credit-rules";
import { grantTrialCredits } from "./credits.service";

type Tx = Prisma.TransactionClient;

export const TRIAL_STATES = { pending: "PENDIENTE", granted: "OTORGADA", denied: "NEGADA" } as const;

/** What verifying a phone did to the account's trial. */
export type TrialRelease =
  /** The three were credited now. */
  | "granted"
  /** The number already gave a trial to another account. */
  | "denied"
  /** Verified after the thirty days: nothing to release. */
  | "lapsed"
  /** Nothing changes: the trial was already credited, or the account has none (registered before the policies v2). */
  | "unchanged";

/** Called by both sign-ups (email and Google) inside their transaction, right after the personal space exists. */
export async function openTrial(tx: Tx, input: { userId: number; organizationId: number; registeredAt?: Date }) {
  const registeredAt = input.registeredAt ?? new Date();
  await tx.pruebaGratuita.upsert({
    where: { IdUsuario: input.userId },
    update: {},
    create: { IdUsuario: input.userId, IdOrganizacion: input.organizationId, DFechaRegistro: registeredAt, DFechaVencimiento: trialExpiryFor(registeredAt) },
  });
}

const TRIAL_LOCK_NAMESPACE = 7263;

/**
 * After the phone (E.164) was verified: credits the trial when the number
 * never gave one, or records the refusal. One decision per number at a time
 * (an advisory lock on the number, and the partial unique index of migration
 * 073 behind it).
 */
export async function releaseTrialForVerifiedPhone(input: { userId: number; phone: string; now?: Date }): Promise<TrialRelease> {
  const now = input.now ?? new Date();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${TRIAL_LOCK_NAMESPACE}::int, hashtext(${input.phone}))`;
    const trial = await tx.pruebaGratuita.findUnique({ where: { IdUsuario: input.userId } });
    if (!trial || trial.SEstado === TRIAL_STATES.granted || trial.IdOrganizacion === null) return "unchanged";
    if (now.getTime() >= trial.DFechaVencimiento.getTime()) return "lapsed";

    const taken = await tx.pruebaGratuita.findFirst({
      where: { STelefono: input.phone, SEstado: TRIAL_STATES.granted, IdPruebaGratuita: { not: trial.IdPruebaGratuita } },
      select: { IdPruebaGratuita: true },
    });
    if (taken) {
      await tx.pruebaGratuita.update({
        where: { IdPruebaGratuita: trial.IdPruebaGratuita },
        data: { SEstado: TRIAL_STATES.denied, STelefono: input.phone, DFechaVerificacion: now },
      });
      return "denied";
    }
    await tx.pruebaGratuita.update({
      where: { IdPruebaGratuita: trial.IdPruebaGratuita },
      data: { SEstado: TRIAL_STATES.granted, STelefono: input.phone, DFechaVerificacion: now },
    });
    await grantTrialCredits(tx, trial.IdOrganizacion, trial.DFechaRegistro, trial.DFechaVencimiento);
    return "granted";
  });
}

/** The trial as the account sees it before (and apart from) the ledger: null for accounts registered before the policies v2. */
export type TrialOfferDto = {
  state: "pending" | "granted" | "denied" | "lapsed";
  /** Date and time of expiry, shown from the sign-up on (policies v2, 2.2). */
  expiresAt: string;
};

export async function getTrialOffer(organizationId: number, now = new Date()): Promise<TrialOfferDto | null> {
  const trial = await prisma.pruebaGratuita.findFirst({ where: { IdOrganizacion: organizationId }, orderBy: { IdPruebaGratuita: "asc" } });
  if (!trial) return null;
  const expiresAt = trial.DFechaVencimiento.toISOString();
  if (trial.SEstado === TRIAL_STATES.granted) return { state: "granted", expiresAt };
  if (now.getTime() >= trial.DFechaVencimiento.getTime()) return { state: "lapsed", expiresAt };
  return { state: trial.SEstado === TRIAL_STATES.denied ? "denied" : "pending", expiresAt };
}
