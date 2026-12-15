/**
 * The document of a base template of the Provider (base-templates.ts): the
 * sections a new valuation of its kind starts with, as «Nueva plantilla»
 * builds them, and the carátula of that kind with its blocks and fields; all
 * of it emptied, so it holds no information, images, values or data
 * (Términos y condiciones de uso 1.6). What stays is the structure: section,
 * block, subbloque, concept and column titles, their order, the concept types
 * and formats, the formulas that read other cells, the places for images
 * without a picture, and the few texts that are structure too
 * (base-template-kept-texts.ts): the names of the rows of a table, the filler
 * of dots, the short legends and what classifies a row.
 *
 * The structure is the client's once its file is in `base-template-data/`
 * (an export of his own template, `pnpm templates:export-base`; see
 * docs/VALUATION_SECTIONS.md, «Plantillas base del Proveedor»), and the
 * system's until then. The client's is taken whole, his carátula and what he
 * hid included: only the kind of valuation chooses between the two. Whatever
 * it is, it goes through `emptied`, and `tests/base-templates.test.ts` refuses
 * a file that carries content.
 */
import { isGeneratedBlock } from "../calculation/market-document";
import { MACHINERY_PROPERTY_TYPE } from "../calculation/machinery-types";
import { initialSectionsFor } from "../components/workspace/model/initial-hydration";
import type { Apartado, AppSection, Block, Concept, ImageContent, TableContent } from "../model";
import { newValuationSections } from "../repositories/valuation.repository";
import { getInitialSectionTemplate } from "../sections";
import { initiallyHiddenSections } from "../sections/section-registry";
import { classOfPropertyKind } from "./appraisal-subject";
import { baseTemplateOf, type BaseTemplateKey } from "./base-templates";
import storedMachinery from "./base-template-data/equipo-maquinaria.json";
import storedLand from "./base-template-data/terreno-urbano-construccion.json";
import { NO_SAMPLE_VALUES, sampleValuesOf, withKeptTexts, type SampleValues } from "./base-template-kept-texts";
import { blankTemplateSections, readDocumentTemplate } from "./document-template";
import { blockWithoutData } from "./structure-transfer";

/** The kind a base template is built with when the valuation's is of another class. */
const DEFAULT_KIND: Record<BaseTemplateKey, string> = {
  TERRENO_URBANO_CONSTRUCCION: "CASA_HABITACION",
  EQUIPO_MAQUINARIA: MACHINERY_PROPERTY_TYPE,
};

const IMAGE_FILE_NAME = /\.(jpe?g|png|webp|gif|heic|heif|bmp|tiff?|svg|pdf)$/i;

/** A place for an image, without the picture, anything written under it or the name of its file. */
function emptyImage({ captionText: _text, captions: _captions, captionEnabled: _shown, rotation: _rotation, framing: _framing, croquis: _croquis, ...image }: ImageContent): ImageContent {
  return { ...image, src: "", title: IMAGE_FILE_NAME.test(image.title.trim()) ? "" : image.title };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The boxes of a table without the figures typed over the calculation's. */
function withoutTypedFigures(boxes: unknown): unknown {
  if (!isRecord(boxes) || !isRecord(boxes.boxes) || !("typed" in boxes.boxes)) return boxes;
  const { typed: _figures, ...arrangement } = boxes.boxes;
  return { ...boxes, boxes: arrangement };
}

/** A table without what a template of the firm keeps of a method: the values of its setting columns, its notes and the figures typed in its boxes. */
function emptyTable(table: TableContent): TableContent {
  if (!isRecord(table.schema)) return table;
  const { notes: _notes, ...schema } = table.schema;
  const settings = new Set(Array.isArray(schema.settingColumns) ? schema.settingColumns : []);
  const rows = (table.rows as unknown[]).map((row) => {
    if (!isRecord(row) || !isRecord(row.cells)) return row;
    return {
      ...row,
      cells: Object.fromEntries(Object.entries(row.cells).map(([columnId, cell]) =>
        [columnId, settings.has(columnId) && isRecord(cell) && cell.kind === "value" ? { ...cell, value: "" } : cell])),
    };
  });
  return {
    ...table,
    rows: rows as TableContent["rows"],
    schema: {
      ...schema,
      ...(schema.ownBoxes ? { ownBoxes: withoutTypedFigures(schema.ownBoxes) } : {}),
      ...(isRecord(schema.generated) ? { generated: { ...schema.generated, layout: withoutTypedFigures(schema.generated.layout) } } : {}),
    },
  };
}

/** A formula shown is written text too, and so is its legend: its place and size stay. */
function emptyConcept(concept: Concept): Concept {
  if (!concept.formulaDisplay) return concept;
  const { legend: _legend, ...display } = concept.formulaDisplay;
  return { ...concept, value: "", formulaDisplay: display };
}

function emptyContainer<T extends Block | Apartado>(container: T): T {
  return { ...container, concepts: container.concepts.map(emptyConcept), tables: container.tables.map(emptyTable), images: container.images.map(emptyImage) };
}

/**
 * The block without any value, table cell or picture; its titles, order,
 * formats and formulas stay. Of the carátula's header, neither the firm's data
 * written in it, the title written in its value box nor what it says of its
 * principal image: which data it hides is a choice of the format, and stays.
 */
function emptyBlock({ headerData, valueTitle: _title, coverImageRemoved: _removed, coverImageCaptions: _captions, ...block }: Block): Block {
  const blank = emptyContainer(blockWithoutData(block, { includeData: false, includeImages: true }));
  return {
    ...blank,
    ...(headerData?.hidden?.length ? { headerData: { hidden: headerData.hidden } } : {}),
    ...(blank.headerFields ? { headerFields: blank.headerFields.map((field) => ({ ...field, value: "" })) } : {}),
    apartados: blank.apartados.map(emptyContainer),
  };
}

/**
 * The sections with nothing captured in them: only their structure, with what
 * a base template keeps written (base-template-kept-texts.ts): the names of
 * the rows of their tables, the filler of dots, the short legends and what
 * classifies a row. `sample`: the marks and notes the operator decided to keep.
 */
export function emptied(sections: AppSection[], sample: SampleValues = NO_SAMPLE_VALUES): AppSection[] {
  return withKeptTexts(sections, sections.map(({ workingNotes: _notes, inheritedTexts: _texts, documentTitle: _title, ...section }) => ({
    ...section,
    blocks: section.blocks.filter((block) => !isGeneratedBlock(block)).map(emptyBlock),
  })), sample);
}

/**
 * The files of the definitive structures, as `pnpm templates:export-base`
 * writes them; `null` until the client's arrive, and the template is then the
 * system's. Replaced only by the tests, to start a valuation from a fixture.
 */
export const storedBaseTemplateFiles: Record<BaseTemplateKey, unknown> = {
  TERRENO_URBANO_CONSTRUCCION: storedLand,
  EQUIPO_MAQUINARIA: storedMachinery,
};

/** The structure an export file holds, emptied again; null when the file holds none. */
export function storedBaseTemplateSections(file: unknown): AppSection[] | null {
  if (file === null || file === undefined) return null;
  const content = isRecord(file) && file.exportacion === 1 ? readDocumentTemplate(file.plantilla) : null;
  if (!content?.sections.length) throw new Error("The stored base template is not an export of `pnpm templates:export-base`.");
  return emptied(content.sections, sampleValuesOf(file));
}

/**
 * The base template's sections: the structure of its stored file when there
 * is one, the same for every kind of property. Without it, the system's for a
 * valuation of `propertyKind` (TipoInmueble.SClave) and `essence`: the
 * carátula of a vehicle asks for the vehicle's fields, and a kind of the other
 * class builds it with the template's own.
 */
export function baseTemplateSections(
  key: BaseTemplateKey, propertyKind?: string | null, essence?: string | null, file: unknown = storedBaseTemplateFiles[key],
): AppSection[] {
  const template = baseTemplateOf(key);
  if (!template) throw new Error(`Unknown base template: ${key}`);
  const stored = storedBaseTemplateSections(file);
  if (stored) return stored;
  const sameClass = propertyKind && classOfPropertyKind(propertyKind) === template.appraisalClass;
  const kind = (sameClass ? propertyKind : DEFAULT_KIND[key]).toUpperCase();
  const caratula = getInitialSectionTemplate("CARATULA", kind, sameClass ? essence : null);
  const sections = blankTemplateSections(
    initialSectionsFor({ sections: newValuationSections(kind.toLowerCase()) }),
    initiallyHiddenSections(kind),
  ).map((section) => (section.id === "caratula" && caratula ? { ...section, blocks: caratula.blocks } : section));
  return emptied(sections);
}
