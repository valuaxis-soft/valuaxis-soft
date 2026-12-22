/**
 * The directory of every person on the platform, for the operator
 * (/operador/usuarios). Who the person is, never what they made: the only
 * thing read from their valuations is how many they created and concluded.
 * No title, client, folio, address or link of a valuation leaves this module,
 * by design (the owner's lawyer: the operator has no access to that content).
 */
import type { Prisma } from "@prisma/client";
import { ACADEMIC_LEVEL_LABELS, toAccreditationStatus, type AccreditationStatus } from "@/features/accreditation/accreditation-rules";
import { prisma } from "@/infrastructure/database/prisma-client";
import { searchTerms, type UserDirectoryParams } from "./user-directory-params";

export type UserDirectoryMembership = {
  organization: string;
  /** «Personal» space or «Equipo». */
  kind: "PERSONAL" | "TEAM";
  role: string;
};

export type UserDirectoryEntry = {
  /** The public id of the person (never the numeric one). */
  publicId: string;
  name: string;
  email: string;
  emailVerified: boolean;
  /** As the person typed it or verified it. */
  phone: string | null;
  /** The phone was verified with a code («Mi cuenta» → «Teléfono»). */
  phoneVerified: boolean;
  /** The operator's discount in force on every avalúo the person buys, in percent; null without one. */
  discountPercent: number | null;
  /** The account is active (not deactivated nor deleted). */
  active: boolean;
  memberships: UserDirectoryMembership[];
  accreditation: AccreditationStatus;
  /** «Maestría», «Especialidad»… as the reviewer recorded it, when there is one. */
  accreditationLevel: string | null;
  /** The program of the constancia ("Maestría en Valuación Inmobiliaria"), when the reviewer recorded it. */
  accreditationProgram: string | null;
  /** When the person sent their constancia (the request in review, or the last one). */
  accreditationRequestedAt: Date | null;
  signedUpAt: Date;
  lastAccessAt: Date | null;
  valuationsCreated: number;
  valuationsConcluded: number;
};

const ACCREDITED: AccreditationStatus = "ACREDITADO";
const IN_REVIEW: AccreditationStatus = "EN_REVISION";

const PHONE_VERIFIED: Prisma.UsuarioWhereInput = { BTelefonoVerificado: true, STelefono: { not: null } };

function whereFor(params: Pick<UserDirectoryParams, "q" | "accredited"> & { phone?: UserDirectoryParams["phone"] }): Prisma.UsuarioWhereInput {
  const and: Prisma.UsuarioWhereInput[] = searchTerms(params.q).map((term) => ({
    OR: [
      { SNombre: { contains: term, mode: "insensitive" } },
      { SApellidoPaterno: { contains: term, mode: "insensitive" } },
      { SApellidoMaterno: { contains: term, mode: "insensitive" } },
      { SCorreo: { contains: term, mode: "insensitive" } },
      { STelefono: { contains: term, mode: "insensitive" } },
    ],
  }));
  if (params.accredited === "si") and.push({ acreditacion: { is: { SEstado: ACCREDITED } } });
  if (params.accredited === "no") and.push({ OR: [{ acreditacion: { is: null } }, { acreditacion: { is: { SEstado: { not: ACCREDITED } } } }] });
  if (params.accredited === "revision") and.push({ acreditacion: { is: { SEstado: IN_REVIEW } } });
  if (params.phone === "si") and.push(PHONE_VERIFIED);
  if (params.phone === "no") and.push({ NOT: PHONE_VERIFIED });
  return and.length ? { AND: and } : {};
}

function orderFor(params: Pick<UserDirectoryParams, "sort" | "direction">): Prisma.UsuarioOrderByWithRelationInput[] {
  const tieBreak: Prisma.UsuarioOrderByWithRelationInput = { IdUsuario: params.direction };
  if (params.sort === "acceso") return [{ DFechaUltimoAcceso: { sort: params.direction, nulls: "last" } }, tieBreak];
  if (params.sort === "solicitud") return [{ acreditacion: { DFechaSolicitud: { sort: params.direction, nulls: "last" } } }, tieBreak];
  return [{ DFechaCreacion: params.direction }, tieBreak];
}

/** Only these columns are read: nothing of a valuation but the two counts. */
const directorySelect = {
  IdUsuario: true,
  UIdentificadorPublico: true,
  SNombre: true,
  SApellidoPaterno: true,
  SApellidoMaterno: true,
  SCorreo: true,
  BCorreoVerificado: true,
  STelefono: true,
  BTelefonoVerificado: true,
  BActivo: true,
  DFechaEliminacion: true,
  DFechaCreacion: true,
  DFechaUltimoAcceso: true,
  // Accounts that only ever signed in with Google kept their last access on the identity, and a long session never signs in again:
  // the latest of the three is when the person was last here.
  identidades: { select: { DFechaUltimoAcceso: true }, orderBy: { DFechaUltimoAcceso: { sort: "desc", nulls: "last" } }, take: 1 },
  sesiones: { select: { DFechaUltimaActividad: true }, orderBy: { DFechaUltimaActividad: { sort: "desc", nulls: "last" } }, take: 1 },
  acreditacion: { select: { SEstado: true, SNivelAcademico: true, SProgramaAcademico: true, DFechaSolicitud: true } },
  descuentos: { where: { DFechaFin: null }, select: { NPorcentaje: true }, take: 1 },
  miembros: {
    where: { BActivo: true },
    orderBy: { DFechaIngreso: "asc" },
    select: {
      organizacion: { select: { SNombre: true, STipoAmbito: true } },
      rol: { select: { SNombre: true } },
    },
  },
  _count: {
    select: {
      avaluosCreados: true,
    },
  },
} satisfies Prisma.UsuarioSelect;

type DirectoryRow = Prisma.UsuarioGetPayload<{ select: typeof directorySelect }>;

/** How many of the valuations each person created are concluded. */
async function concludedCounts(userIds: number[]): Promise<Map<number, number>> {
  if (!userIds.length) return new Map();
  const groups = await prisma.avaluo.groupBy({
    by: ["IdUsuarioCreador"],
    where: { IdUsuarioCreador: { in: userIds }, DFechaConclusion: { not: null } },
    _count: { _all: true },
  });
  return new Map(groups.map((group) => [group.IdUsuarioCreador, group._count._all]));
}

function toEntry(row: DirectoryRow, concluded: Map<number, number>): UserDirectoryEntry {
  const level = row.acreditacion?.SNivelAcademico as keyof typeof ACADEMIC_LEVEL_LABELS | null | undefined;
  return {
    publicId: row.UIdentificadorPublico,
    name: [row.SNombre, row.SApellidoPaterno, row.SApellidoMaterno].filter(Boolean).join(" ").trim(),
    email: row.SCorreo,
    emailVerified: row.BCorreoVerificado,
    phone: row.STelefono?.trim() || null,
    phoneVerified: Boolean(row.BTelefonoVerificado && row.STelefono?.trim()),
    discountPercent: row.descuentos[0]?.NPorcentaje.toNumber() ?? null,
    active: row.BActivo && !row.DFechaEliminacion,
    memberships: row.miembros.map((member) => ({
      organization: member.organizacion.SNombre,
      kind: member.organizacion.STipoAmbito === "TEAM" ? "TEAM" : "PERSONAL",
      role: member.rol.SNombre,
    })),
    accreditation: toAccreditationStatus(row.acreditacion?.SEstado),
    accreditationLevel: level ? ACADEMIC_LEVEL_LABELS[level] ?? null : null,
    accreditationProgram: row.acreditacion?.SProgramaAcademico?.trim() || null,
    accreditationRequestedAt: row.acreditacion?.DFechaSolicitud ?? null,
    signedUpAt: row.DFechaCreacion,
    lastAccessAt: latestDate(row.DFechaUltimoAcceso, row.identidades[0]?.DFechaUltimoAcceso, row.sesiones[0]?.DFechaUltimaActividad),
    valuationsCreated: row._count.avaluosCreados,
    valuationsConcluded: concluded.get(row.IdUsuario) ?? 0,
  };
}

async function readDirectory(params: Omit<UserDirectoryParams, "page">, skip: number, take: number) {
  const where = whereFor(params);
  const [rows, total] = await Promise.all([
    prisma.usuario.findMany({ where, orderBy: orderFor(params), skip, take, select: directorySelect }),
    prisma.usuario.count({ where }),
  ]);
  const concluded = await concludedCounts(rows.map((row) => row.IdUsuario));
  return { items: rows.map((row) => toEntry(row, concluded)), total };
}

/**
 * How many people of the search are «Acreditado» (cédula verified), how many
 * «No acreditado» (everyone else) and how many verified their phone, whatever
 * the filters (Álvaro, 4 Dec 2026: registered, accredited, phone verified),
 * and how many requests wait for the operator's review.
 */
export async function countUserDirectoryKinds(params: Pick<UserDirectoryParams, "q">) {
  const [accredited, unaccredited, phoneVerified, inReview] = await Promise.all([
    prisma.usuario.count({ where: whereFor({ q: params.q, accredited: "si" }) }),
    prisma.usuario.count({ where: whereFor({ q: params.q, accredited: "no" }) }),
    prisma.usuario.count({ where: whereFor({ q: params.q, accredited: "todos", phone: "si" }) }),
    prisma.usuario.count({ where: whereFor({ q: params.q, accredited: "revision" }) }),
  ]);
  return { accredited, unaccredited, phoneVerified, inReview };
}

export function listUserDirectoryPage(params: UserDirectoryParams, pageSize: number) {
  return readDirectory(params, (params.page - 1) * pageSize, pageSize);
}

/** Every page of the search, up to `limit` rows (the export). */
export function listUserDirectoryForExport(params: UserDirectoryParams, limit: number) {
  return readDirectory(params, 0, limit);
}

function latestDate(...dates: Array<Date | null | undefined>): Date | null {
  return dates.reduce<Date | null>((latest, date) => (date && (!latest || date > latest) ? date : latest), null);
}
