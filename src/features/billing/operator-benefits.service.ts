/**
 * What the operator gives a user (Álvaro, 4 Dec 2026; docs/COBRO.md):
 *
 * - **Gifts.** Avalúos Disponibles abonados to the user's own space: an
 *   AJUSTE of the credit ledger tagged OPERATOR_GIFT, with the description the
 *   user reads in «Movimientos». Gifts do not expire, like paid ones.
 * - **Discounts.** A percent off the unit price Stripe charges whenever that
 *   user buys for their own space, until the operator removes it
 *   (DescuentoUsuario, migration 072). The Stripe catalog and the published
 *   price never change: the checkout charges the discounted amount for that
 *   session only.
 *
 * Both apply only to the user's own space (Álvaro, 7 Dec 2026: «Aplica
 * únicamente para su cuenta personal»): the personal space they own, or the
 * firm it became when they converted it to a team (they are its founder). A
 * firm where they are only a member pays and receives like anyone else.
 *
 * Every action is written to the audit log with the operator who did it
 * (OPERATOR_CREDITS_GIFTED, OPERATOR_DISCOUNT_SET, OPERATOR_DISCOUNT_REMOVED).
 */
import { Prisma } from "@prisma/client";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { prisma } from "@/infrastructure/database/prisma-client";
import { CREDIT_KINDS, CREDIT_MOVEMENT_TYPES } from "./credit-rules";
import { MAX_GIFT_CREDITS, isValidDiscountPercent } from "./operator-benefit-rules";
import { adjustCredits, getCreditSummary } from "./credits.service";

type Db = Prisma.TransactionClient | typeof prisma;

/** Who acts: the signed-in operator (OPERATOR_EMAILS). */
export type OperatorActor = { id: number; email: string; organizationId: number };

export class OperatorBenefitError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
    this.name = "OperatorBenefitError";
  }
}

export type ActiveDiscount = { percent: number; since: Date; reason: string | null };

/**
 * The organizations that are the user's own space: the personal space they
 * own, or the team it became (a converted space keeps them as founder,
 * team.service saveTeamSettings).
 */
const ownedBy = (userId: number) => ({ OR: [{ IdUsuarioPropietario: userId }, { IdUsuarioFundador: userId }] });

/** Whether the organization is the user's own space (see ownedBy). */
async function isOwnSpace(userId: number, organizationId: number, db: Db) {
  return (await db.organizacion.count({ where: { IdOrganizacion: organizationId, ...ownedBy(userId) } })) > 0;
}

/**
 * The discount in force for a user buying for `organizationId`, or null. It
 * applies only in the user's own space: in a firm they do not own they pay
 * the published price.
 */
export async function getActiveDiscount(userId: number, organizationId: number, db: Db = prisma): Promise<ActiveDiscount | null> {
  if (!(await isOwnSpace(userId, organizationId, db))) return null;
  const row = await db.descuentoUsuario.findFirst({
    where: { IdUsuario: userId, DFechaFin: null },
    select: { NPorcentaje: true, DFechaInicio: true, SMotivo: true },
  });
  return row ? { percent: row.NPorcentaje.toNumber(), since: row.DFechaInicio, reason: row.SMotivo } : null;
}

async function findUser(publicId: string) {
  const user = await prisma.usuario.findUnique({
    where: { UIdentificadorPublico: publicId },
    select: { IdUsuario: true, SCorreo: true, BActivo: true, DFechaEliminacion: true },
  });
  if (!user || user.DFechaEliminacion) throw new OperatorBenefitError("No existe ese usuario.", 404);
  return user;
}

/**
 * Gifts `credits` Avalúos Disponibles to the user in their own space (their
 * personal space, or the firm it became), where they must still be an active
 * member. A firm where they are only a member is refused. Answers the
 * resulting balance of that space.
 */
export async function giftCredits(
  operator: OperatorActor,
  input: { userPublicId: string; organizationPublicId: string; credits: number; description: string },
) {
  if (!Number.isInteger(input.credits) || input.credits < 1 || input.credits > MAX_GIFT_CREDITS) {
    throw new OperatorBenefitError(`Regala de 1 a ${MAX_GIFT_CREDITS} avalúos.`);
  }
  const description = input.description.trim().replace(/\s+/g, " ");
  if (!description) throw new OperatorBenefitError("Escribe la descripción que verá el usuario en sus movimientos.");
  const user = await findUser(input.userPublicId);
  const membership = await prisma.miembroOrganizacion.findFirst({
    where: {
      IdUsuario: user.IdUsuario,
      BActivo: true,
      organizacion: { UIdentificadorPublico: input.organizationPublicId, BActivo: true, DFechaEliminacion: null },
    },
    select: { organizacion: { select: { IdOrganizacion: true, SNombre: true } } },
  });
  if (!membership) throw new OperatorBenefitError("El usuario ya no forma parte de ese espacio. Vuelve a cargar la página.", 409);
  const organization = membership.organizacion;
  if (!(await isOwnSpace(user.IdUsuario, organization.IdOrganizacion, prisma))) {
    throw new OperatorBenefitError(
      `Los regalos van solo al espacio propio de la persona (su espacio personal o el despacho que fundó). «${organization.SNombre}» no es suyo: solo es miembro.`,
      409,
    );
  }

  const { balance } = await adjustCredits({
    organizationId: organization.IdOrganizacion,
    credits: input.credits,
    reason: description,
    userId: user.IdUsuario,
    metadata: { kind: CREDIT_KINDS.operatorGift, operator: operator.email },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: operator.organizationId,
    userId: operator.id,
    entity: "MovimientoCreditos",
    entityId: input.organizationPublicId,
    action: "OPERATOR_CREDITS_GIFTED",
    result: "OK",
    metadata: { beneficiario: user.SCorreo, espacio: organization.SNombre, creditos: input.credits, descripcion: description, saldo: balance },
  });
  return { balance, organizationName: organization.SNombre, credits: input.credits };
}

/**
 * Gives the user a discount of `percent` on the unit price, in force until the
 * operator removes it. A discount already in force is closed and replaced, so
 * the history keeps both.
 */
export async function setUserDiscount(operator: OperatorActor, input: { userPublicId: string; percent: number; reason?: string | null }) {
  if (!isValidDiscountPercent(input.percent)) throw new OperatorBenefitError("El descuento va de 0.5 % a 99.5 %, en medios por ciento.");
  const user = await findUser(input.userPublicId);
  const reason = input.reason?.trim().replace(/\s+/g, " ").slice(0, 500) || null;
  const previous = await prisma.$transaction(async (tx) => {
    // One discount in force per user (the partial unique index of migration 072).
    const current = await tx.descuentoUsuario.findFirst({ where: { IdUsuario: user.IdUsuario, DFechaFin: null } });
    if (current) {
      await tx.descuentoUsuario.update({
        where: { IdDescuentoUsuario: current.IdDescuentoUsuario },
        data: { DFechaFin: new Date(), SRetiradoPor: operator.email },
      });
    }
    await tx.descuentoUsuario.create({
      data: { IdUsuario: user.IdUsuario, NPorcentaje: new Prisma.Decimal(input.percent), SMotivo: reason, SOtorgadoPor: operator.email },
    });
    return current ? current.NPorcentaje.toNumber() : null;
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: operator.organizationId,
    userId: operator.id,
    entity: "DescuentoUsuario",
    entityId: input.userPublicId,
    action: "OPERATOR_DISCOUNT_SET",
    result: "OK",
    metadata: { beneficiario: user.SCorreo, porcentaje: input.percent, anterior: previous, motivo: reason },
  });
  return { percent: input.percent, previous };
}

/** Ends the user's discount: from the next purchase the published price applies. */
export async function removeUserDiscount(operator: OperatorActor, input: { userPublicId: string }) {
  const user = await findUser(input.userPublicId);
  const current = await prisma.descuentoUsuario.findFirst({ where: { IdUsuario: user.IdUsuario, DFechaFin: null } });
  if (!current) throw new OperatorBenefitError("Este usuario no tiene descuento.", 409);
  await prisma.descuentoUsuario.update({
    where: { IdDescuentoUsuario: current.IdDescuentoUsuario },
    data: { DFechaFin: new Date(), SRetiradoPor: operator.email },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: operator.organizationId,
    userId: operator.id,
    entity: "DescuentoUsuario",
    entityId: input.userPublicId,
    action: "OPERATOR_DISCOUNT_REMOVED",
    result: "OK",
    metadata: { beneficiario: user.SCorreo, porcentaje: current.NPorcentaje.toNumber() },
  });
  return { removed: current.NPorcentaje.toNumber() };
}

export type OperatorUserSpace = {
  publicId: string;
  name: string;
  kind: "PERSONAL" | "TEAM";
  role: string;
  /** The user's own space (personal, or the firm it became): the only one gifts and the discount apply to. */
  own: boolean;
  /** Avalúos Disponibles of the space (paid, gifts and trial); the trial part apart. */
  balance: number;
  trialAvailable: number;
};

export type OperatorUserBenefits = {
  user: { publicId: string; name: string; email: string; phoneVerified: boolean; accredited: boolean };
  spaces: OperatorUserSpace[];
  discount: { percent: number; since: string; reason: string | null; grantedBy: string } | null;
  discounts: Array<{ percent: number; reason: string | null; since: string; until: string | null; grantedBy: string; removedBy: string | null }>;
  gifts: Array<{ credits: number; description: string | null; space: string; at: string; operator: string | null }>;
};

/**
 * What the operator page of one user shows: the spaces where the user works
 * with their balance, the discount in force and its history, and the gifts.
 * Nothing of a valuation's content, as in the rest of the operator pages.
 */
export async function getOperatorUserBenefits(userPublicId: string): Promise<OperatorUserBenefits | null> {
  const user = await prisma.usuario.findUnique({
    where: { UIdentificadorPublico: userPublicId },
    select: {
      IdUsuario: true,
      UIdentificadorPublico: true,
      SNombre: true,
      SApellidoPaterno: true,
      SApellidoMaterno: true,
      SCorreo: true,
      BTelefonoVerificado: true,
      STelefono: true,
      DFechaEliminacion: true,
      acreditacion: { select: { SEstado: true } },
      miembros: {
        where: { BActivo: true, organizacion: { BActivo: true, DFechaEliminacion: null } },
        orderBy: { DFechaIngreso: "asc" },
        select: {
          organizacion: {
            select: { IdOrganizacion: true, UIdentificadorPublico: true, SNombre: true, STipoAmbito: true, IdUsuarioPropietario: true, IdUsuarioFundador: true },
          },
          rol: { select: { SNombre: true } },
        },
      },
      descuentos: { orderBy: [{ DFechaInicio: "desc" }, { IdDescuentoUsuario: "desc" }] },
    },
  });
  if (!user || user.DFechaEliminacion) return null;

  const [spaces, giftRows] = await Promise.all([
    Promise.all(
      user.miembros.map(async (member): Promise<OperatorUserSpace> => {
        const summary = await getCreditSummary(member.organizacion.IdOrganizacion);
        return {
          publicId: member.organizacion.UIdentificadorPublico,
          name: member.organizacion.SNombre,
          kind: member.organizacion.STipoAmbito === "TEAM" ? "TEAM" : "PERSONAL",
          role: member.rol.SNombre,
          own: member.organizacion.IdUsuarioPropietario === user.IdUsuario || member.organizacion.IdUsuarioFundador === user.IdUsuario,
          balance: summary.balance,
          trialAvailable: summary.trial?.available ?? 0,
        };
      }),
    ),
    prisma.movimientoCreditos.findMany({
      where: { IdUsuario: user.IdUsuario, STipo: CREDIT_MOVEMENT_TYPES.adjustment, JMetadatos: { path: ["kind"], equals: CREDIT_KINDS.operatorGift } },
      orderBy: { DFechaCreacion: "desc" },
      take: 50,
      select: { ICreditos: true, SDescripcion: true, DFechaCreacion: true, JMetadatos: true, organizacion: { select: { SNombre: true } } },
    }),
  ]);
  const active = user.descuentos.find((row) => row.DFechaFin === null) ?? null;
  return {
    user: {
      publicId: user.UIdentificadorPublico,
      name: [user.SNombre, user.SApellidoPaterno, user.SApellidoMaterno].filter(Boolean).join(" ").trim(),
      email: user.SCorreo,
      phoneVerified: Boolean(user.BTelefonoVerificado && user.STelefono),
      accredited: user.acreditacion?.SEstado === "ACREDITADO",
    },
    spaces,
    discount: active && { percent: active.NPorcentaje.toNumber(), since: active.DFechaInicio.toISOString(), reason: active.SMotivo, grantedBy: active.SOtorgadoPor },
    discounts: user.descuentos.map((row) => ({
      percent: row.NPorcentaje.toNumber(),
      reason: row.SMotivo,
      since: row.DFechaInicio.toISOString(),
      until: row.DFechaFin?.toISOString() ?? null,
      grantedBy: row.SOtorgadoPor,
      removedBy: row.SRetiradoPor,
    })),
    gifts: giftRows.map((row) => ({
      credits: row.ICreditos,
      description: row.SDescripcion,
      space: row.organizacion.SNombre,
      at: row.DFechaCreacion.toISOString(),
      operator: typeof (row.JMetadatos as { operator?: unknown } | null)?.operator === "string" ? String((row.JMetadatos as { operator: string }).operator) : null,
    })),
  };
}
