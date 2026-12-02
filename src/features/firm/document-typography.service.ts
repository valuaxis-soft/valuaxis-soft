/**
 * Despacho → Letra del dictamen: the typeface and size the firm's new
 * valuations and new templates start with. Kept as the palette is
 * (document-palette.service.ts): a custom field of the firm, without a
 * migration, and a copy of its own on the carátula of each valuation, so
 * changing it never reprints one that already exists.
 */
import type { AuthUser } from "@/features/auth/model";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { getCanonicalSectionKey } from "@/features/valuations/sections/section-registry";
import { readDocumentTypography, type DocumentTypography } from "@/features/valuations/services/document-typography";
import { prisma } from "@/infrastructure/database/prisma-client";
import type { Prisma } from "@prisma/client";
import { writeFirmField } from "./firm-field";

export const DOCUMENT_TYPOGRAPHY_FIELD_KEY = "LETRA_DICTAMEN";

export type FirmDocumentTypographyDto = {
  /** Null while the firm prints with the letter of the format. */
  typography: DocumentTypography | null;
};

type Client = Prisma.TransactionClient | typeof prisma;

const fieldWhere = (organizationId: number) => ({
  IdOrganizacion: organizationId,
  SClave: DOCUMENT_TYPOGRAPHY_FIELD_KEY,
  DFechaEliminacion: null,
}) satisfies Prisma.CampoPersonalizadoWhereInput;

export async function getFirmDocumentTypography(organizationId: number, client: Client = prisma): Promise<FirmDocumentTypographyDto> {
  const field = await client.campoPersonalizado.findFirst({ where: fieldWhere(organizationId), select: { JConfiguracion: true } });
  return { typography: readDocumentTypography(field?.JConfiguracion) ?? null };
}

/** Saves the firm's letter; null (or the format's own) goes back to the default. */
export async function saveFirmDocumentTypography(user: AuthUser, input: DocumentTypography | null): Promise<FirmDocumentTypographyDto> {
  const organizationId = user.organizationId;
  const typography = readDocumentTypography(input);
  await prisma.$transaction(async (tx) => {
    if (!typography) {
      await tx.campoPersonalizado.updateMany({ where: fieldWhere(organizationId), data: { BActivo: false, DFechaEliminacion: new Date() } });
      return;
    }
    await writeFirmField(tx, organizationId, {
      key: DOCUMENT_TYPOGRAPHY_FIELD_KEY,
      name: "Letra del dictamen",
      description: "Tipo y tamaño de letra con que nacen los avalúos y las plantillas del despacho (Despacho → Letra del dictamen).",
      section: "CARATULA",
    }, typography as unknown as Prisma.InputJsonObject);
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organizationId),
    action: typography ? "DOCUMENT_TYPOGRAPHY_SAVE" : "DOCUMENT_TYPOGRAPHY_RESET",
    result: "EXITOSO",
    metadata: typography ? { ...typography } : undefined,
  });
  return getFirmDocumentTypography(organizationId);
}

/** A new document takes the firm's letter on its carátula section, unless it already carries one of its own. */
export function withFirmDocumentTypography<T extends { id?: string; typography?: unknown }>(sections: T[], typography: DocumentTypography | null): T[] {
  if (!typography) return sections;
  const cover = sections.find((section) => section.id !== undefined && getCanonicalSectionKey(section.id) === "CARATULA");
  if (!cover || readDocumentTypography(cover.typography)) return sections;
  return sections.map((section) => (section === cover ? { ...section, typography } : section));
}

/** The firm's letter on the carátula section of a version just created, as its first save would have left it. */
export async function applyFirmDocumentTypography(tx: Prisma.TransactionClient, versionId: number, organizationId: number) {
  const { typography } = await getFirmDocumentTypography(organizationId, tx);
  if (!typography) return;
  const sections = await tx.seccionDocumento.findMany({
    where: { IdVersionAvaluo: versionId },
    select: { IdSeccionDocumento: true, SClave: true, JConfiguracion: true },
  });
  const cover = sections.find((section) => getCanonicalSectionKey(section.SClave) === "CARATULA");
  if (!cover) return;
  const config = cover.JConfiguracion && typeof cover.JConfiguracion === "object" && !Array.isArray(cover.JConfiguracion) ? cover.JConfiguracion : {};
  if (readDocumentTypography(config.typography)) return;
  await tx.seccionDocumento.update({
    where: { IdSeccionDocumento: cover.IdSeccionDocumento },
    data: { JConfiguracion: { ...config, typography } as unknown as Prisma.InputJsonObject },
  });
}
