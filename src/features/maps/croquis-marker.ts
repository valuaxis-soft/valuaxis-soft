/**
 * What makes an image of the document a croquis (V5.7-01, nov 2026): its
 * kind, the frame it was generated with and where the appraiser put the
 * street names. It travels inside the image's own metadata
 * (`ImageContent.croquis`, stored in the node's `JConfiguracion`), so a
 * croquis can sit in any block or subbloque, there can be several per
 * valuation, and copying, duplicating, moving or importing a block carries
 * it like any other image field, under the copy's new id. Pure values.
 */
import { z } from "zod";

import { CROQUIS_IMAGE_IDS, CROQUIS_KINDS, comparablesChoiceSchema, drawnPartsSchema, type ComparablesChoice, type CroquisKind } from "./croquis";
import type { DrawnParts } from "./croquis-pending";
import { MAX_LABEL_PLACEMENTS, croquisLabelPlacementSchema, type CroquisLabelPlacement } from "./highlights";
import { isZoomStep, type CroquisFrame } from "./map-styles";

export interface CroquisImageMarker {
  kind: CroquisKind;
  /** The frame it was generated with; absent, the valuation's frame for its kind. */
  frame?: CroquisFrame;
  /** The street names placed by hand; the others follow their street. */
  labels?: CroquisLabelPlacement[];
  /** Video 8.16: the comparables it was generated with; absent, the valuation's for its kind. */
  comparables?: ComparablesChoice;
  /** What it was drawn with besides its frame and names, so the generator can say what is not in the image yet; absent in the images of before. */
  drawn?: DrawnParts;
}

export const croquisMarkerSchema = z.object({
  kind: z.enum(CROQUIS_KINDS.map((item) => item.kind) as [CroquisKind, ...CroquisKind[]]),
  frame: z.object({ offset: z.tuple([z.number().finite(), z.number().finite()]), zoom: z.number().min(1).max(21).refine(isZoomStep) }).optional(),
  labels: z.array(croquisLabelPlacementSchema).max(MAX_LABEL_PLACEMENTS).optional(),
  // A choice that cannot be read is no choice; the croquis keeps its marker.
  comparables: comparablesChoiceSchema.optional().catch(undefined),
  drawn: drawnPartsSchema.optional().catch(undefined),
});

/** The marker as stored; anything else (an image that is not a croquis, a damaged value) is no marker. */
export function readCroquisMarker(value: unknown): CroquisImageMarker | undefined {
  const parsed = croquisMarkerSchema.safeParse(value);
  return parsed.success ? (parsed.data as CroquisImageMarker) : undefined;
}

const LEGACY_KINDS = new Map(Object.entries(CROQUIS_IMAGE_IDS).map(([kind, id]) => [id, kind as CroquisKind]));

/**
 * Before 13 nov 2026 a croquis was known by its fixed id
 * (`croquis-macrolocalizacion`…): one macro and one micro per valuation.
 * Read with that id and no marker, the image becomes a croquis of that kind,
 * keeping its id, picture, caption and size, so it keeps working and its
 * copies stay croquis too.
 */
export function withLegacyCroquisMarker<T extends { id: string; croquis?: CroquisImageMarker }>(image: T): T {
  if (image.croquis) return image;
  const kind = LEGACY_KINDS.get(image.id);
  return kind ? { ...image, croquis: { kind } } : image;
}
