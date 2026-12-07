import type { ValuationMeta } from "@/features/valuations/services/valuation-constants";
import type { AppSection } from "@/features/valuations/model";
import { COMPANY_HEADER_BLOCK_ID } from "@/features/valuations/services/caratula-company-header";
import { serializeTableForSave } from "@/features/valuations/services/table-persistence";
import { imageSourceForSave } from "@/features/valuations/services/image-source";
import { workingNotesForSave } from "@/features/valuations/services/working-notes";
import {
  blockMetadataFromContent,
  conceptMetadataFromContent,
  imageMetadataFromContent,
  sectionMetadataFromContent,
  apartadoMetadataFromContent,
} from "@/features/valuations/metadata";

/**
 * A concept hidden in the dictamen («Ocultar en el dictamen», video 9.16,
 * 10:50) is saved as `hidden`, apart from `enabled`, which every concept is
 * saved with as true: concepts of before that carry `enabled: false` keep
 * printing as they always did.
 */
const conceptHiddenForSave = (concept: { enabled?: boolean }) => (concept.enabled === false ? { hidden: true } : {});

/** Serializes the editor sections into the `sections` body of the full save. */
export function buildSectionsPayload(sectionsForSave: AppSection[]) {
  return sectionsForSave.map((s) => ({
    id: s.id,
    label: s.label,
    title: s.title,
    ...sectionMetadataFromContent({ enabled: s.enabled, flowSpacingBeforePx: s.flowSpacingBeforePx, thousandsSeparator: s.thousandsSeparator, bindingMargin: s.bindingMargin, titleBars: s.titleBars, titleBand: s.titleBand, tableFrame: s.tableFrame, documentTitle: s.documentTitle, palette: s.palette, typography: s.typography, pageNumbers: s.pageNumbers, freeBlockOrder: s.freeBlockOrder, advertiserData: s.advertiserData, aiToolsLegend: s.aiToolsLegend, layoutVersion: s.layoutVersion, inheritedTexts: s.inheritedTexts, documentRole: s.documentRole, annexTitle: s.annexTitle, pageBreak: s.pageBreak, excludedFromReport: s.excludedFromReport, captureHeaders: s.captureHeaders, workingNotes: workingNotesForSave(s.workingNotes), pendingBlocks: s.pendingBlocks, custom: s.custom, titleEdited: s.titleEdited, removed: s.removed }),
    sortOrder: sectionsForSave.indexOf(s),
    blocks: s.blocks.map((b, bi) => ({
      id: b.id,
      label: b.sectionLabel,
      title: b.title,
      ...blockMetadataFromContent(b),
      sortOrder: bi,
      concepts: b.concepts.map((c) => ({
        id: c.id,
        label: c.label,
        value: c.value,
        ...conceptMetadataFromContent({ ...c, enabled: true }),
        ...conceptHiddenForSave(c),
        rowId: c.rowId,
      })),
      subBlocks: b.apartados.map((sb, sbi) => ({
        id: sb.id,
        title: sb.title,
        // Its visibility is stored: a hidden apartado stays hidden when the valuation is opened again.
        ...apartadoMetadataFromContent(sb),
        sortOrder: sbi,
        concepts: sb.concepts.map((c) => ({
          id: c.id,
          label: c.label,
          value: c.value,
          ...conceptMetadataFromContent({ ...c, enabled: true }),
          ...conceptHiddenForSave(c),
          rowId: c.rowId,
        })),
        tables: sb.tables.map(serializeTableForSave),
        images: sb.images.map((img) => ({
          id: img.id,
          title: img.title,
          src: imageSourceForSave(s.id, img),
          ...imageMetadataFromContent(img),
        })),
      })),
      tables: b.tables.map(serializeTableForSave),
      images: (s.id === "caratula" && b.id === COMPANY_HEADER_BLOCK_ID ? [] : b.images).map((img) => ({
        id: img.id,
        title: img.title,
        src: imageSourceForSave(s.id, img),
        ...imageMetadataFromContent({ ...img, enabled: true }),
      })),
    })),
  }));
}

/** Valuation metadata sent both to the update and to the full save. */
export function valuationMetaPayload(meta: ValuationMeta) {
  return {
    folio: meta.folio,
    client: meta.client,
    location: meta.location,
    postalCode: meta.postalCode,
    valuationKind: meta.valuationKind,
    propertyKind: meta.propertyKind,
    propertyKindOther: meta.propertyKindOther ?? "",
    valuationKindOther: meta.valuationKindOther ?? "",
    // Sent only once the carátula has them: a valuation of before keeps reading them from its kind.
    ...(meta.appraisalClass ? { appraisalClass: meta.appraisalClass, essence: meta.essence ?? "" } : {}),
    ...(meta.appraisalKind ? { appraisalKind: meta.appraisalKind, appraisalKindOther: meta.appraisalKindOther ?? "" } : {}),
  };
}
