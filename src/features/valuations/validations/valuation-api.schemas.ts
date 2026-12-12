/**
 * Input validation for the valuation API. Limits are generous for real
 * valuations and exist to reject malformed or abusive payloads. Objects are
 * "loose": the editor sends presentation metadata (layouts, spacing, formats)
 * that is stored as-is in JConfiguracion, so unknown keys are kept.
 */
import { z } from "zod";
import { documentTypographySchema } from "@/features/valuations/services/document-typography";
import { OWN_NAME_MAX } from "@/features/firm/valuation-identity";
import { documentPaletteSchema } from "@/features/valuations/services/document-palette";
import { BLOCK_TITLE_STYLES } from "@/features/valuations/services/block-title";
import { DOCUMENT_TITLE_MAX } from "@/features/valuations/services/page-presentation";
import { WORKING_NOTE_TITLE_MAX, WORKING_NOTES_MAX } from "@/features/valuations/services/working-notes";
import { APPRAISAL_CLASSES, MAX_ESSENCE_LENGTH } from "@/features/valuations/services/appraisal-subject";
import { BASE_TEMPLATE_KEYS } from "@/features/valuations/services/base-templates";

const id = z.string().trim().min(1).max(200);
const shortText = z.string().max(250);
const longText = z.string().max(20_000);
const positiveId = z.coerce.number().int().positive();

export const createValuationSchema = z.object({
  title: z.string().trim().min(1).max(250),
  clientName: shortText.optional(),
  /** «Nombre para ubicarlo»: how the firm finds it in its lists (firm/valuation-identity.ts). */
  ownName: z.string().trim().max(OWN_NAME_MAX).optional(),
  appraisalTypeId: positiveId,
  propertyTypeId: positiveId,
  operationTypeId: positiveId,
  templateId: positiveId.nullish(),
  /** A base template of the Provider (base-templates.ts) instead of `templateId`. */
  baseTemplate: z.enum(BASE_TEMPLATE_KEYS).nullish(),
  responsibleUserId: positiveId.nullish(),
  /** «¿Cuál?» of a kind chosen as «Otro»: required then, checked on creation. */
  appraisalTypeOther: z.string().trim().max(120).optional(),
  propertyTypeOther: z.string().trim().max(120).optional(),
  operationTypeOther: z.string().trim().max(120).optional(),
  /** «Clase de avalúo» and «¿Qué se está valuando?»; with them, the «Tipo de bien» follows from what is valued. */
  appraisalClass: z.enum(APPRAISAL_CLASSES).optional(),
  essence: z.string().trim().max(MAX_ESSENCE_LENGTH).optional(),
});

const valuationMetaShape = {
  folio: z.string().max(80).optional(),
  /** The valuation's title; absent, it stays as it is. */
  title: z.string().trim().min(1).max(220).optional(),
  client: shortText.optional(),
  location: z.string().max(500).optional(),
  postalCode: z.string().max(10).optional(),
  valuationKind: z.string().max(64).optional(),
  propertyKind: z.string().max(64).optional(),
  /** The name of a kind of the appraiser's own ("Otro…"). */
  propertyKindOther: z.string().trim().max(120).optional(),
  valuationKindOther: z.string().trim().max(120).optional(),
  /** «Clase de avalúo», «¿Qué se está valuando?» and «Tipo de avalúo» (Comercial…, «otro» with its name) of the carátula. */
  appraisalClass: z.enum(APPRAISAL_CLASSES).optional(),
  essence: z.string().trim().max(MAX_ESSENCE_LENGTH).optional(),
  appraisalKind: z.string().max(64).optional(),
  appraisalKindOther: z.string().trim().max(120).optional(),
  status: z.string().max(64).optional(),
};

export const updateValuationMetaSchema = z.object(valuationMetaShape);

const conceptSchema = z.looseObject({
  id: id.optional(),
  label: z.string().max(1_000).optional(),
  value: z.union([longText, z.number(), z.boolean(), z.null()]).optional(),
});

const tableSchema = z.looseObject({
  id: id.optional(),
  title: z.string().max(1_000).optional(),
  version: z.number().optional(),
  columns: z.array(z.unknown()).max(60).optional(),
  columnKeys: z.array(z.string().max(200)).max(60).optional(),
  rows: z.array(z.unknown()).max(2_000).optional(),
});

const imageSchema = z.looseObject({
  id: id.optional(),
  title: z.string().max(1_000).optional(),
  src: z.string().max(4_000).optional(),
});

const contentShape = {
  concepts: z.array(conceptSchema).max(500).optional(),
  tables: z.array(tableSchema).max(50).optional(),
  images: z.array(imageSchema).max(100).optional(),
};

const apartadoSchema = z.looseObject({
  id: id.optional(),
  title: z.string().max(1_000).optional(),
  ...contentShape,
});

const blockSchema = z.looseObject({
  id: id.optional(),
  title: z.string().max(1_000).optional(),
  label: z.string().max(250).optional(),
  titleStyle: z.enum(BLOCK_TITLE_STYLES).optional(),
  ...contentShape,
  subBlocks: z.array(apartadoSchema).max(100).optional(),
});

const sectionSchema = z.looseObject({
  id: id.optional(),
  label: z.string().max(250).optional(),
  title: z.string().max(250).optional(),
  blocks: z.array(blockSchema).max(200).optional(),
  /** The name of the document, in the band of every page. */
  documentTitle: z.string().max(DOCUMENT_TITLE_MAX).optional(),
  // The document's colours end up in its style: only "#RRGGBB".
  palette: documentPaletteSchema.optional(),
  // Its letter too: only one of the ones offered.
  typography: documentTypographySchema.optional(),
  // And the numbers on the foot of its pages: only the choices offered.
  pageNumbers: z.object({
    position: z.enum(["left", "center", "right"]),
    format: z.enum(["page-of", "page", "number"]),
    cover: z.boolean(),
    annexes: z.enum(["continue", "none", "roman"]),
  }).optional(),
  // «Apuntes»: images of the section, never printed in the dictamen.
  workingNotes: z.array(z.object({
    id,
    src: z.string().min(1).max(4_000),
    title: z.string().max(WORKING_NOTE_TITLE_MAX).optional(),
  })).max(WORKING_NOTES_MAX).optional(),
});

export const saveFullValuationSchema = z.object({
  ...valuationMetaShape,
  sections: z.array(sectionSchema).max(40).optional(),
  // The rules of signatures and validity months are checked when the carátula is saved.
  // The cover image framing is clamped to 0–100 there too.
  caratula: z.object({
    firmas: z.array(z.unknown()).max(100).optional(),
    enfoqueImagenPrincipal: z.object({ x: z.number(), y: z.number() }).optional(),
    // The extra header data travels with the carátula form; it is stored with the header block of the sections.
    camposEncabezado: z.array(z.object({ label: z.string().max(250), value: z.string().max(1_000) })).max(10).optional(),
    // The size of the cover image too; it is clamped when read back.
    tamanoImagenPrincipal: z.object({ fit: z.enum(["cover", "contain"]), scale: z.number() }).optional(),
    // The firm's data hidden or written here (video 10.1); it is normalized with the header block.
    datosEncabezado: z.object({
      hidden: z.array(z.string().max(20)).max(10).optional(),
      own: z.array(z.string().max(20)).max(10).optional(),
      nombre: z.string().max(1_000).optional(),
      rfc: z.string().max(100).optional(),
    }).optional(),
  })
    .catchall(z.union([z.string().max(5_000), z.number(), z.null()]))
    .optional(),
});

export const reopenValuationSchema = z.object({
  reason: z.string().trim().min(1, "El motivo es obligatorio").max(1_000),
  acceptedText: z.string().trim().min(1, "La aceptación de términos es obligatoria").max(2_000),
});
