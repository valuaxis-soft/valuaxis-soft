/**
 * Despacho → Cómo se ven tus avalúos: what names a valuation and the firm's
 * statuses. Without a migration: custom fields of the firm, like its palette.
 */
import type { Prisma } from "@prisma/client";

import type { AuthUser } from "@/features/auth/model";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { prisma } from "@/infrastructure/database/prisma-client";
import { writeFirmField } from "./firm-field";
import { resolveIdentity, type IdentityPart } from "./valuation-identity";
import { resolveStatusCatalog, type StatusCatalog, type StatusItemInput } from "./valuation-statuses";

export const IDENTITY_FIELD_KEY = "IDENTIFICACION_AVALUOS";
export const STATUSES_FIELD_KEY = "ESTADOS_AVALUOS";

export type ValuationDisplayDto = { parts: IdentityPart[]; statuses: StatusCatalog };

/** What names the firm's valuations and its statuses, in one read. */
export async function getValuationDisplay(organizationId: number): Promise<ValuationDisplayDto> {
  const fields = await prisma.campoPersonalizado.findMany({
    where: { IdOrganizacion: organizationId, SClave: { in: [IDENTITY_FIELD_KEY, STATUSES_FIELD_KEY] }, DFechaEliminacion: null },
    select: { SClave: true, JConfiguracion: true },
  });
  const stored = (key: string) => fields.find((field) => field.SClave === key)?.JConfiguracion ?? null;
  return { parts: resolveIdentity(stored(IDENTITY_FIELD_KEY)), statuses: resolveStatusCatalog(stored(STATUSES_FIELD_KEY)) };
}

const audit = (user: AuthUser, action: string, metadata: Prisma.InputJsonObject) => recordAuditEvent({
  typeKey: "MODIFICACION", organizationId: user.organizationId, userId: user.id,
  entity: "Organizacion", entityId: String(user.organizationId), action, result: "EXITOSO", metadata,
});

export async function saveValuationIdentity(user: AuthUser, parts: IdentityPart[]): Promise<ValuationDisplayDto> {
  await writeFirmField(prisma, user.organizationId, {
    key: IDENTITY_FIELD_KEY,
    name: "Identificación de los avalúos",
    description: "Con qué datos se nombra cada avalúo en las listas del despacho (Despacho → Cómo se ven tus avalúos). No se imprime.",
    section: "CARATULA",
  }, { parts });
  await audit(user, "VALUATION_IDENTITY_SAVE", { parts });
  return getValuationDisplay(user.organizationId);
}

export async function saveValuationStatuses(user: AuthUser, statuses: StatusItemInput[]): Promise<ValuationDisplayDto> {
  await writeFirmField(prisma, user.organizationId, {
    key: STATUSES_FIELD_KEY,
    name: "Estados de los avalúos",
    description: "Los estados del despacho: nombre, color, orden y cuáles se usan (Despacho → Cómo se ven tus avalúos).",
    section: "CARATULA",
  }, { statuses });
  await audit(user, "VALUATION_STATUSES_SAVE", { estados: statuses.map((item) => `${item.label}${item.hidden ? " (oculto)" : ""}`) });
  return getValuationDisplay(user.organizationId);
}
