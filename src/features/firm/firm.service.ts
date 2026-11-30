/**
 * Datos del despacho: the organization's letterhead (name, legal name, RFC,
 * address, phone, email, logo) and the defaults every new valuation starts
 * with (signatures, validity months, folio prefix).
 */
import { randomUUID } from "node:crypto";

import type { AuthUser } from "@/features/auth/model";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { saveUpload } from "@/features/files/services/upload";
import type { Letterhead } from "@/features/valuations/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import { buildOrganizationAssetKey } from "@/infrastructure/storage/storage-keys";
import { getStorageConfig } from "@/infrastructure/storage/storage";
import { storageProvider } from "@/infrastructure/storage/storage-provider";
import { Prisma } from "@prisma/client";
import { resolveFactorCatalog, type FactorCatalog } from "@/features/valuations/calculation/factor-catalog";
import { accreditedSpecialty, resolveSignatures, signatureErrors, withAccreditedSpecialties } from "@/features/valuations/services/valuation-signatures";
import { removeCriterionFrom, resolveSavedCriteria, saveCriterionTo, type CriterionScope, type SavedConservationCriterion } from "./conservation-criteria";
import { addCustomFactorTo, resolveCustomFactors, type CustomFactor } from "./custom-factors";
import { addCustomUnitTo, removeCustomUnitFrom, renameCustomUnitIn, resolveCustomUnits } from "./custom-units";
import { addFirmListItemTo, removeFirmListItemFrom, resolveFirmLists, withUnits, type FirmListItem, type FirmLists } from "./firm-lists";
import { todayInMexico } from "./firm-rules";
import type { FirmSettingsInput } from "./firm-schemas";

const LOGO_ENTITY = "ORGANIZACION_LOGO";
const LOGO_FILE_TYPE = "LOGOTIPO";
const LOGO_RELATION_TYPE = "ORGANIZACION";
export const LOGO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type FirmSettingsDto = FirmSettingsInput & { name: string; logoUrl: string | null };

async function findOrganization(organizationId: number) {
  const organization = await prisma.organizacion.findFirst({
    where: { IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null },
  });
  if (!organization) throw new Error("ORGANIZATION_NOT_FOUND");
  return organization;
}

async function findLogo(organization: { IdOrganizacion: number; UIdentificadorPublico: string }) {
  const relation = await prisma.relacionArchivo.findFirst({
    where: {
      SEntidad: LOGO_ENTITY,
      SIdentificadorEntidad: organization.UIdentificadorPublico,
      BPrincipal: true,
      archivo: { IdOrganizacion: organization.IdOrganizacion, BActivo: true, DFechaEliminacion: null },
    },
    include: { archivo: { select: { IdArchivo: true, UIdentificadorPublico: true, SClaveObjeto: true } } },
    orderBy: { DFechaCreacion: "desc" },
  });
  return relation?.archivo ?? null;
}

/**
 * A stable address for the logo: the page, the preview window and the PDF can
 * use it for as long as they are open. It redirects to a freshly signed URL;
 * a signed URL in the page itself would expire after 15 minutes.
 */
async function logoUrl(organization: { IdOrganizacion: number; UIdentificadorPublico: string }) {
  const logo = await findLogo(organization);
  if (!logo) return null;
  // Local storage serves its files from a fixed path (as stableDownloadUrl): the redirect's absolute http address would
  // be upgraded to https by the page's policy, and the logo of a local PDF broke.
  if (getStorageConfig().driver !== "s3") return `/${logo.SClaveObjeto}`;
  return `/api/organizacion/despacho/logo?v=${logo.UIdentificadorPublico}`;
}

/** A freshly signed URL of the organization's logo, or null when it has none. */
export async function signedLogoUrl(organizationId: number) {
  const logo = await findLogo(await findOrganization(organizationId));
  return logo ? storageProvider.getPrivateDownloadUrl(logo.SClaveObjeto) : null;
}

/** A firm saved before signatures were a list has its single appraiser as the first one. */
const firmSigners = (organization: { JFirmas: Prisma.JsonValue | null; SNombrePerito: string | null; SRegistroPerito: string | null }) =>
  resolveSignatures(organization.JFirmas, { name: organization.SNombrePerito, registration: organization.SRegistroPerito });

export async function getFirmSettings(organizationId: number): Promise<FirmSettingsDto> {
  const organization = await findOrganization(organizationId);
  return {
    name: organization.SNombre,
    legalName: organization.SRazonSocial,
    rfc: organization.SRFC,
    address: organization.SDireccion,
    phone: organization.STelefono,
    email: organization.SCorreo,
    signers: firmSigners(organization),
    validityMonths: organization.IMesesVigencia,
    folioPrefix: organization.SPrefijoFolio,
    logoUrl: await logoUrl(organization),
    comparableValidityMonths: organization.IMesesVigenciaComparables,
  };
}

export async function saveFirmSettings(user: AuthUser, input: FirmSettingsInput) {
  const organization = await findOrganization(user.organizationId);
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: {
      SRazonSocial: input.legalName,
      SRFC: input.rfc,
      SDireccion: input.address,
      STelefono: input.phone,
      SCorreo: input.email,
      JFirmas: input.signers,
      // The single-appraiser columns follow the first signature.
      SNombrePerito: input.signers[0]?.name ?? null,
      SRegistroPerito: input.signers[0]?.cedula ?? null,
      IMesesVigencia: input.validityMonths,
      SPrefijoFolio: input.folioPrefix,
      ...(input.comparableValidityMonths === undefined ? {} : { IMesesVigenciaComparables: input.comparableValidityMonths }),
    },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "FIRM_SETTINGS",
    result: "EXITOSO",
    metadata: { folioPrefix: input.folioPrefix, validityMonths: input.validityMonths },
  });
}

/** The letterhead the document header falls back to. */
export async function getLetterhead(organizationId: number): Promise<Letterhead> {
  const organization = await findOrganization(organizationId);
  return {
    name: organization.SNombre,
    legalName: organization.SRazonSocial,
    rfc: organization.SRFC,
    address: organization.SDireccion,
    phone: organization.STelefono,
    email: organization.SCorreo,
    logoUrl: await logoUrl(organization),
  };
}

/** What a new valuation starts with: folio prefix, signatures, date and validity months. */
export async function getValuationDefaults(tx: Prisma.TransactionClient, organizationId: number, now = new Date()) {
  const organization = await tx.organizacion.findUniqueOrThrow({
    where: { IdOrganizacion: organizationId },
    select: { SPrefijoFolio: true, JFirmas: true, SNombrePerito: true, SRegistroPerito: true, IMesesVigencia: true },
  });
  const valuationDate = todayInMexico(now);
  // Only complete signatures: one without cédula would stop the valuation from saving.
  const signers = firmSigners(organization).filter((signer) => Object.keys(signatureErrors(signer)).length === 0);
  // The specialty the report prints (matrix 1.7) comes from the verified accreditation of a member with that cédula.
  const accreditations = signers.length
    ? await tx.acreditacionUsuario.findMany({
        where: {
          SEstado: "ACREDITADO",
          SNumeroCedula: { not: null },
          usuario: { miembros: { some: { IdOrganizacion: organizationId, BActivo: true } } },
        },
        select: { SEstado: true, SNumeroCedula: true, SProgramaAcademico: true },
      })
    : [];
  return {
    folioPrefix: organization.SPrefijoFolio,
    signers: withAccreditedSpecialties(signers, accreditations.flatMap((row) => {
      const specialty = accreditedSpecialty(row);
      return specialty && row.SNumeroCedula ? [{ cedula: row.SNumeroCedula, specialty }] : [];
    })),
    valuationDate,
    validityMonths: organization.IMesesVigencia,
  };
}

export async function replaceFirmLogo(user: AuthUser, file: File) {
  const organization = await findOrganization(user.organizationId);
  const filePublicId = randomUUID();
  const key = buildOrganizationAssetKey(organization.UIdentificadorPublico, "perfil", ["logotipo"], filePublicId, "jpg");
  const previous = await findLogo(organization);
  const upload = await saveUpload(file, { allowedMimeTypes: LOGO_MIME_TYPES, generateDownloadUrl: false, key });

  try {
    await prisma.$transaction(async (tx) => {
      const [fileType, relationType] = await Promise.all([
        tx.tipoArchivo.findFirstOrThrow({ where: { SClave: LOGO_FILE_TYPE, BActivo: true } }),
        tx.tipoRelacionArchivo.findFirstOrThrow({ where: { SClave: LOGO_RELATION_TYPE, BActivo: true } }),
      ]);
      if (previous) {
        await tx.relacionArchivo.updateMany({
          where: { SEntidad: LOGO_ENTITY, SIdentificadorEntidad: organization.UIdentificadorPublico, BPrincipal: true },
          data: { BPrincipal: false },
        });
        await tx.archivo.update({ where: { IdArchivo: previous.IdArchivo }, data: { BActivo: false, DFechaEliminacion: new Date() } });
      }
      const archivo = await tx.archivo.create({
        data: {
          UIdentificadorPublico: filePublicId,
          IdOrganizacion: organization.IdOrganizacion,
          IdUsuarioCarga: user.id,
          IdTipoArchivo: fileType.IdTipoArchivo,
          SBucket: upload.bucket,
          SClaveObjeto: upload.key,
          SNombreOriginal: upload.filename,
          SNombreAlmacenado: upload.storedFilename,
          STipoMime: upload.mimeType,
          SExtension: ".jpg",
          ITamanoBytes: BigInt(upload.size),
          SChecksum: upload.checksum,
          BPrivado: true,
          JMetadatos: { uso: LOGO_ENTITY },
        },
      });
      await tx.relacionArchivo.create({
        data: {
          IdArchivo: archivo.IdArchivo,
          IdTipoRelacionArchivo: relationType.IdTipoRelacionArchivo,
          SEntidad: LOGO_ENTITY,
          SIdentificadorEntidad: organization.UIdentificadorPublico,
          BPrincipal: true,
          IOrden: 0,
        },
      });
      await tx.cargaArchivo.create({
        data: {
          IdUsuario: user.id,
          IdOrganizacion: organization.IdOrganizacion,
          IdArchivo: archivo.IdArchivo,
          SIdentificadorCarga: filePublicId,
          STipoMimeEsperado: upload.mimeType,
          ITamanoEsperadoBytes: BigInt(upload.size),
          BCompletada: true,
          DFechaFinalizacion: new Date(),
        },
      });
    });
  } catch (error) {
    await storageProvider.deleteObject(upload.key).catch((cleanup) => console.error("[FIRM_LOGO_CLEANUP]", cleanup));
    throw error;
  }

  if (previous) {
    await storageProvider.deleteObject(previous.SClaveObjeto).catch((cleanup) => console.error("[FIRM_LOGO_CLEANUP]", cleanup));
  }
  await recordAuditEvent({
    typeKey: "CARGA_ARCHIVO",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Archivo",
    entityId: filePublicId,
    action: "FIRM_LOGO",
    result: "EXITOSO",
  });
  return logoUrl(organization);
}

export async function deleteFirmLogo(user: AuthUser) {
  const organization = await findOrganization(user.organizationId);
  const previous = await findLogo(organization);
  if (!previous) return;
  await prisma.$transaction([
    prisma.relacionArchivo.updateMany({
      where: { SEntidad: LOGO_ENTITY, SIdentificadorEntidad: organization.UIdentificadorPublico, BPrincipal: true },
      data: { BPrincipal: false },
    }),
    prisma.archivo.update({ where: { IdArchivo: previous.IdArchivo }, data: { BActivo: false, DFechaEliminacion: new Date() } }),
  ]);
  await storageProvider.deleteObject(previous.SClaveObjeto).catch((cleanup) => console.error("[FIRM_LOGO_CLEANUP]", cleanup));
}

/** The firm's homologation factor catalog; `customized` is false while it keeps none. */
export async function getFactorCatalog(organizationId: number): Promise<{ catalog: FactorCatalog; customized: boolean }> {
  const organization = await findOrganization(organizationId);
  return { catalog: resolveFactorCatalog(organization.JCatalogoFactores), customized: organization.JCatalogoFactores !== null };
}

/** Saves the firm's catalog; null goes back to the proposed defaults. */
export async function saveFactorCatalog(user: AuthUser, catalog: FactorCatalog | null) {
  const organization = await findOrganization(user.organizationId);
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JCatalogoFactores: catalog === null ? Prisma.DbNull : (catalog as unknown as Prisma.InputJsonValue) },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: catalog === null ? "FACTOR_CATALOG_RESET" : "FACTOR_CATALOG_SAVE",
    result: "EXITOSO",
  });
  return getFactorCatalog(organization.IdOrganizacion);
}

/** The units the firm typed in "Formato del valor" and confirmed, in the order they were added. */
export async function getCustomUnits(organizationId: number): Promise<string[]> {
  const organization = await findOrganization(organizationId);
  return resolveCustomUnits(organization.JUnidadesPersonalizadas);
}

/** Keeps a unit for the firm; one already kept (however it was written) changes nothing. */
export async function addCustomUnit(user: AuthUser, unit: string): Promise<string[]> {
  const organization = await findOrganization(user.organizationId);
  const next = addCustomUnitTo(resolveCustomUnits(organization.JUnidadesPersonalizadas), unit);
  if (!next.added) return next.units;
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JUnidadesPersonalizadas: withUnits(organization.JUnidadesPersonalizadas, next.units) as Prisma.InputJsonValue },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "CUSTOM_UNIT_ADD",
    result: "EXITOSO",
    metadata: { unit: next.units.at(-1) },
  });
  return next.units;
}

/** Writes a unit of the firm under another name; the concepts that use it keep the name they had. */
export async function renameCustomUnit(user: AuthUser, unit: string, nextUnit: string): Promise<string[]> {
  const organization = await findOrganization(user.organizationId);
  const next = renameCustomUnitIn(resolveCustomUnits(organization.JUnidadesPersonalizadas), unit, nextUnit);
  if (!next.renamed) return next.units;
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JUnidadesPersonalizadas: withUnits(organization.JUnidadesPersonalizadas, next.units) as Prisma.InputJsonValue },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "CUSTOM_UNIT_RENAME",
    result: "EXITOSO",
    metadata: { unit, nextUnit },
  });
  return next.units;
}

/** Takes a unit out of the firm's list; the concepts that use it keep it as "Otra unidad". */
export async function removeCustomUnit(user: AuthUser, unit: string): Promise<string[]> {
  const organization = await findOrganization(user.organizationId);
  const next = removeCustomUnitFrom(resolveCustomUnits(organization.JUnidadesPersonalizadas), unit);
  if (!next.removed) return next.units;
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JUnidadesPersonalizadas: withUnits(organization.JUnidadesPersonalizadas, next.units) as Prisma.InputJsonValue },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "CUSTOM_UNIT_REMOVE",
    result: "EXITOSO",
    metadata: { unit },
  });
  return next.units;
}

/** What the firm values of each class and its kinds of valuation of its own (firm-lists.ts). */
export async function getFirmLists(organizationId: number): Promise<FirmLists> {
  const organization = await findOrganization(organizationId);
  return resolveFirmLists(organization.JUnidadesPersonalizadas);
}

/**
 * Keeps an item in one of the firm's lists («¿Qué se está valuando?», «Tipo
 * de avalúo»); one already kept (however it was written) changes nothing.
 * `tx`: inside the creation of the valuation that ticked it.
 */
export async function addFirmListItem(user: AuthUser, item: FirmListItem, tx: Prisma.TransactionClient = prisma): Promise<FirmLists> {
  const organization = await tx.organizacion.findUniqueOrThrow({
    where: { IdOrganizacion: user.organizationId },
    select: { IdOrganizacion: true, JUnidadesPersonalizadas: true },
  });
  const next = addFirmListItemTo(organization.JUnidadesPersonalizadas, item);
  if (!next.added) return resolveFirmLists(next.stored);
  await tx.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JUnidadesPersonalizadas: next.stored as Prisma.InputJsonValue },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "FIRM_LIST_ITEM_ADD",
    result: "EXITOSO",
    metadata: { list: item.list, appraisalClass: item.appraisalClass ?? null, name: item.name },
  });
  return resolveFirmLists(next.stored);
}

/** Takes an item out of one of the firm's lists; the valuations that use it keep its name. */
export async function removeFirmListItem(user: AuthUser, item: FirmListItem): Promise<FirmLists> {
  const organization = await findOrganization(user.organizationId);
  const next = removeFirmListItemFrom(organization.JUnidadesPersonalizadas, item);
  if (!next.removed) return resolveFirmLists(next.stored);
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JUnidadesPersonalizadas: next.stored as Prisma.InputJsonValue },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "FIRM_LIST_ITEM_REMOVE",
    result: "EXITOSO",
    metadata: { list: item.list, appraisalClass: item.appraisalClass ?? null, name: item.name },
  });
  return resolveFirmLists(next.stored);
}

/** The homologation factors the firm created, in the order they were added. */
export async function getCustomFactors(organizationId: number): Promise<CustomFactor[]> {
  const organization = await findOrganization(organizationId);
  return resolveCustomFactors(organization.JFactoresPersonalizados);
}

/** Keeps a factor for the firm and answers the list and that factor; one already kept (however it was written) changes nothing. */
export async function addCustomFactor(user: AuthUser, label: string): Promise<{ factors: CustomFactor[]; factor: CustomFactor | null }> {
  const organization = await findOrganization(user.organizationId);
  const next = addCustomFactorTo(resolveCustomFactors(organization.JFactoresPersonalizados), label);
  if (!next.added) return { factors: next.factors, factor: next.factor };
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JFactoresPersonalizados: next.factors },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "CUSTOM_FACTOR_ADD",
    result: "EXITOSO",
    metadata: { factor: next.factor?.label ?? null },
  });
  return { factors: next.factors, factor: next.factor };
}

/** The conservation criteria the user sees: the firm's and his own (conservation-criteria.ts). */
export async function getSavedCriteria(user: AuthUser): Promise<SavedConservationCriterion[]> {
  const organization = await findOrganization(user.organizationId);
  return resolveSavedCriteria(organization.JUnidadesPersonalizadas, user.id);
}

/** Keeps a «Criterio propio» for the firm (its team) or for the user alone; one of the same name and scope is replaced. */
export async function saveCriterion(user: AuthUser, criterion: SavedConservationCriterion): Promise<SavedConservationCriterion[]> {
  const organization = await findOrganization(user.organizationId);
  const stored = saveCriterionTo(organization.JUnidadesPersonalizadas, criterion, user.id);
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JUnidadesPersonalizadas: stored as Prisma.InputJsonValue },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "CONSERVATION_CRITERION_SAVE",
    result: "EXITOSO",
    metadata: { name: criterion.name, scope: criterion.scope },
  });
  return resolveSavedCriteria(stored, user.id);
}

/** Takes a kept criterion out; the valuations that use it keep their states and factors. */
export async function removeCriterion(user: AuthUser, name: string, scope: CriterionScope): Promise<SavedConservationCriterion[]> {
  const organization = await findOrganization(user.organizationId);
  const next = removeCriterionFrom(organization.JUnidadesPersonalizadas, name, scope, user.id);
  if (!next.removed) return resolveSavedCriteria(next.stored, user.id);
  await prisma.organizacion.update({
    where: { IdOrganizacion: organization.IdOrganizacion },
    data: { JUnidadesPersonalizadas: next.stored as Prisma.InputJsonValue },
  });
  await recordAuditEvent({
    typeKey: "MODIFICACION",
    organizationId: organization.IdOrganizacion,
    userId: user.id,
    entity: "Organizacion",
    entityId: String(organization.IdOrganizacion),
    action: "CONSERVATION_CRITERION_REMOVE",
    result: "EXITOSO",
    metadata: { name, scope },
  });
  return resolveSavedCriteria(next.stored, user.id);
}
