/**
 * The document of a base template of the Provider (base-templates.ts): the
 * sections a new valuation of its kind starts with, as «Nueva plantilla»
 * builds them, and the carátula of that kind with its blocks and fields; all
 * of it emptied, so it holds no information, images, values or data
 * (Términos y condiciones de uso 1.6). What stays is the structure: section,
 * block, subbloque, concept and column titles, their order, the concept
 * types and formats, the formulas that read other cells, and the places for
 * images without a picture.
 *
 * The structure is the system's while Álvaro prepares the final ones
 * (docs/VALUATION_SECTIONS.md, «Plantillas base del Proveedor», says how
 * they are replaced). Whatever it becomes, it goes through `emptied`, and
 * `tests/base-templates.test.ts` refuses one that carries content.
 */
import { isGeneratedBlock } from "../calculation/market-document";
import { MACHINERY_PROPERTY_TYPE } from "../calculation/machinery-types";
import { initialSectionsFor } from "../components/workspace/model/initial-hydration";
import type { Apartado, AppSection, Block, ImageContent } from "../model";
import { newValuationSections } from "../repositories/valuation.repository";
import { getInitialSectionTemplate } from "../sections";
import { initiallyHiddenSections } from "../sections/section-registry";
import { classOfPropertyKind } from "./appraisal-subject";
import { baseTemplateOf, type BaseTemplateKey } from "./base-templates";
import { blankTemplateSections } from "./document-template";
import { blockWithoutData } from "./structure-transfer";

/** The kind a base template is built with when the valuation's is of another class. */
const DEFAULT_KIND: Record<BaseTemplateKey, string> = {
  TERRENO_URBANO_CONSTRUCCION: "CASA_HABITACION",
  EQUIPO_MAQUINARIA: MACHINERY_PROPERTY_TYPE,
};

/** A place for an image, without the picture or anything written under it. */
function emptyImage({ captionText: _text, captions: _captions, captionEnabled: _shown, rotation: _rotation, framing: _framing, croquis: _croquis, ...image }: ImageContent): ImageContent {
  return { ...image, src: "" };
}

function withEmptyImages<T extends Block | Apartado>(container: T): T {
  return { ...container, images: container.images.map(emptyImage) };
}

/** The block without any value, table cell or picture; its titles, order, formats and formulas stay. */
function emptyBlock(block: Block): Block {
  const blank = blockWithoutData(block, { includeData: false, includeImages: true });
  return { ...withEmptyImages(blank), apartados: blank.apartados.map(withEmptyImages) };
}

/** The sections with nothing captured in them: only their structure. */
export function emptied(sections: AppSection[]): AppSection[] {
  return sections.map(({ workingNotes: _notes, inheritedTexts: _texts, documentTitle: _title, ...section }) => ({
    ...section,
    blocks: section.blocks.filter((block) => !isGeneratedBlock(block)).map(emptyBlock),
  }));
}

/**
 * The base template's sections for a valuation of `propertyKind` (TipoInmueble.SClave)
 * and `essence`: the carátula of a vehicle asks for the vehicle's fields. A kind of
 * the other class builds it with the template's own.
 */
export function baseTemplateSections(key: BaseTemplateKey, propertyKind?: string | null, essence?: string | null): AppSection[] {
  const template = baseTemplateOf(key);
  if (!template) throw new Error(`Unknown base template: ${key}`);
  const sameClass = propertyKind && classOfPropertyKind(propertyKind) === template.appraisalClass;
  const kind = (sameClass ? propertyKind : DEFAULT_KIND[key]).toUpperCase();
  const caratula = getInitialSectionTemplate("CARATULA", kind, sameClass ? essence : null);
  const sections = blankTemplateSections(
    initialSectionsFor({ sections: newValuationSections(kind.toLowerCase()) }),
    initiallyHiddenSections(kind),
  ).map((section) => (section.id === "caratula" && caratula ? { ...section, blocks: caratula.blocks } : section));
  return emptied(sections);
}
