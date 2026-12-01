/**
 * Document templates ("plantillas") — the structure of a valuation kept to
 * start others from: its sections, Blocks, Apartados, concept titles and
 * types, tables with their headers and formulas, and, when chosen, the
 * images.
 *
 * By default the client's and the property's data do not go into a template
 * (2 Nov 2026: "Departamentos Jalisco" carried a real client): every
 * captured value is left blank except the texts of Consideraciones, the
 * system's wording nobody edited («Cómo se concluye») and the appraiser's
 * long texts and paragraphs he chose («Textos que se lleva la plantilla»,
 * template-texts.ts). Until 30 Nov 2026 all of them stayed, and one client's
 * conclusion reached another's valuation. Formats, units,
 * labels and formulas stay; a formula that reads nothing («=1345*235») is a
 * captured figure and does not. A text written in the template's own editor
 * is the template's and starts every valuation made with it.
 *
 * «Incluir datos del inmueble» (26 Nov 2026, video 8.5, 1:16: a template
 * saved from a valuation to import its blocks «con todo y datos») keeps every
 * value and table but the personal data: names of people, phones and emails
 * (personal-data.ts). A new valuation made from a template never takes its
 * data (`stripClientDataFromSections`); only «Importar» brings them.
 *
 * What the calculation writes is never kept: its Blocks come back from the
 * calculation of each valuation. Images of Datos generales are files of the
 * source valuation and stay with it.
 *
 * Pure: no side effects, no rendering.
 */

import { isGeneratedBlock } from "../calculation/market-document";
import type { Apartado, AppSection, Block, Concept, TableContent } from "../model";
import { createInitialSections, getInitialSectionTemplate } from "../sections";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { createBlock } from "../components/workspace/model/content-factories";
import { storedImageUrl } from "@/features/files/services/stored-image-url";
import { extractStorageKey, isRelationManagedImageSection, isS3Source } from "./image-source";
import { readCompanyHeaderFields } from "./caratula-company-header";
import { clientFactsOf, tellsProperty, travellingDocumentTitle, type ClientFacts } from "./client-facts";
import { isPersonalDataTitle, withoutContactData, withoutNames } from "./personal-data";
import { blockWithoutData, structureLockReason, type CopyOptions } from "./structure-transfer";

/** The shape of what a template stores; a later shape changes the number. */
export const DOCUMENT_TEMPLATE_FORMAT = 1;

export type DocumentTemplateContent = {
  format: typeof DOCUMENT_TEMPLATE_FORMAT;
  includeData: boolean;
  includeImages: boolean;
  sections: AppSection[];
  /**
   * The kind of property it is meant for (TipoInmueble.SClave: CASA,
   * MAQUINARIA…), chosen in «Nueva plantilla» or «Datos de la plantilla»; the
   * kind of valuation is the template's own column. Absent: any kind.
   */
  propertyTypeKey?: string | null;
  /**
   * The carátula's principal image, saved «con imágenes» (24 Nov 2026): the
   * stored file (Archivo's public id) a valuation made from the template takes.
   */
  coverImage?: TemplateCoverImage;
  /**
   * The long texts and paragraphs («section/concept») that are data of the
   * valuation it was saved from («con datos del inmueble»): only «Importar»
   * brings them, or left out by the appraiser in the template's editor. The
   * others are the template's own. Absent in a template saved before
   * 30 Nov 2026, which does not say: all travel, and the valuation made with
   * it asks to review them (template-texts.ts).
   */
  valuationTexts?: string[];
};

export type TemplateCoverImage = { fileId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The carátula image a template keeps, read back; anything else is none. */
function readCoverImage(value: unknown): TemplateCoverImage | undefined {
  return isRecord(value) && typeof value.fileId === "string" && UUID.test(value.fileId) ? { fileId: value.fileId } : undefined;
}

/** `includeData`: keep the property's data, without the personal ones (see the module). */
export type TemplateOptions = Required<Pick<CopyOptions, "includeImages">> & Pick<CopyOptions, "includeData" | "personalNames"> & {
  /** Written in the template's own editor, not in a valuation: its long texts and paragraphs are the template's. */
  ownTexts?: boolean;
  /** Of a valuation's long texts and paragraphs, the ones that become the template's («section/concept»). */
  chosenTexts?: readonly string[];
  /** What else identifies the client (its folio, its address), beyond what the document says: for the name of the document. */
  clientFacts?: ClientFacts;
};

/** The section whose captured texts are the template's wording: the appraiser's considerations. */
const keepsEveryText = (section: Pick<AppSection, "id">) => getCanonicalSectionKey(section.id) === "CONSIDERACIONES";

/** A text of the appraiser's own, not a datum of the client or the property. */
const isNarrativeConcept = (concept: Pick<Concept, "type">) => concept.type === "longText" || concept.type === "paragraph";

const sameText = (text: string) => text.replace(/\s+/g, " ").trim();

let systemWording: { texts: ReadonlySet<string>; byId: ReadonlyMap<string, string> } | null = null;

/** The long texts and paragraphs the system's sections start with, by their text and by concept. */
function systemTexts() {
  if (systemWording) return systemWording;
  const byId = new Map<string, string>();
  for (const section of [...createInitialSections(), getInitialSectionTemplate("CARATULA", "maquinaria")].filter((item) => item !== null)) {
    for (const block of section.blocks) {
      for (const container of [block, ...block.apartados]) {
        for (const concept of container.concepts) if (isNarrativeConcept(concept) && concept.value.trim()) byId.set(concept.id, concept.value);
      }
    }
  }
  systemWording = { texts: new Set([...byId.values()].map(sameText)), byId };
  return systemWording;
}

/** A text the system wrote and nobody edited. */
const isSystemText = (concept: Pick<Concept, "value">) => systemTexts().texts.has(sameText(concept.value));

export const textKey = (section: Pick<AppSection, "id">, concept: Pick<Concept, "id">) => `${section.id}/${concept.id}`;

/** Whether a long text or paragraph is the template's own. */
type OwnText = (section: Pick<AppSection, "id">, concept: Concept) => boolean;

/**
 * The narrative concepts of `original` on the blank copy: the template's own
 * texts as they are, and a text of the valuation as the system starts it
 * (its wording, when the concept is one of the system's), or blank.
 */
function withNarrativeTexts<T extends Pick<Block | Apartado, "concepts">>(
  section: Pick<AppSection, "id">, copy: T, original: Pick<Block | Apartado, "concepts">, isOwn: OwnText, names: readonly string[],
): T {
  const texts = new Map(original.concepts.filter(isNarrativeConcept).map((concept) => [
    concept.id,
    isSystemText(concept) ? concept.value
      // Whatever travels, without names of people, phones or emails.
      : isOwn(section, concept) ? (isPersonalDataTitle(concept.label) ? "" : withoutContactData(withoutNames(concept.value, names)))
        : systemTexts().byId.get(concept.id) ?? "",
  ]));
  if (!texts.size) return copy;
  return { ...copy, concepts: copy.concepts.map((concept) => (texts.has(concept.id) ? { ...concept, value: texts.get(concept.id) ?? "" } : concept)) };
}

/** Values of Consideraciones that are data (a date, an amount), not its texts. */
const DATA_TYPES: ReadonlySet<string> = new Set(["date", "phone", "email", "number", "currency", "measurement"]);

/** A block of Consideraciones with its texts and nothing else: no amounts or dates, its tables blank, no names, phones or emails. */
function considerationsBlock(block: Block, options: Pick<CopyOptions, "includeImages" | "personalNames">): Block {
  const texts = blockWithoutData(block, { ...options, includeData: true, withoutPersonalData: true });
  const blank = blockWithoutData(block, { ...options, includeData: false });
  const blankTables = new Map<string, TableContent>([blank, ...blank.apartados].flatMap((container) => container.tables.map((table) => [table.id, table])));
  const container = <T extends Block | Apartado>(item: T): T => ({
    ...item,
    concepts: item.concepts.map((concept) => (concept.type && DATA_TYPES.has(concept.type) ? { ...concept, value: "" } : concept)),
    tables: item.tables.map((table) => blankTables.get(table.id) ?? table),
  });
  const own = container(texts);
  return { ...own, apartados: own.apartados.map(container) };
}

/**
 * The block without the client's and the property's data: its concepts blank
 * (the texts of Consideraciones, the system's and the template's own kept),
 * its tables with their headers and formulas, its images only when asked.
 * Ids stay: the template starts a document of its own from them.
 */
function stripClientData(section: Pick<AppSection, "id">, block: Block, options: Pick<CopyOptions, "includeImages" | "personalNames">, isOwn: OwnText): Block {
  const includeImages = Boolean(options.includeImages) && !isRelationManagedImageSection(section.id);
  const copy = { includeImages, personalNames: options.personalNames ?? [] };
  if (keepsEveryText(section)) return considerationsBlock(block, copy);
  const blank = blockWithoutData(block, { ...copy, includeData: false, withoutPersonalData: true });
  const originals = new Map(block.apartados.map((apartado) => [apartado.id, apartado]));
  return {
    ...withNarrativeTexts(section, blank, block, isOwn, copy.personalNames),
    apartados: blank.apartados.map((apartado) => {
      const original = originals.get(apartado.id);
      return original ? withNarrativeTexts(section, apartado, original, isOwn, copy.personalNames) : apartado;
    }),
  };
}

/**
 * The sections of a template without the client's data, as a new valuation
 * reads them. `valuationTexts`: the template's (DocumentTemplateContent);
 * absent (a template of before), every text travels.
 */
export function stripClientDataFromSections(sections: AppSection[], options: Pick<CopyOptions, "includeImages"> & { valuationTexts?: readonly string[] }): AppSection[] {
  const fromValuation = options.valuationTexts ? new Set(options.valuationTexts) : null;
  const isOwn: OwnText = (section, concept) => !fromValuation?.has(textKey(section, concept));
  // Of a template «con datos» its own document says whose it is; the name written in the editor of a template of its own stays.
  const facts = clientFactsOf({}, sections);
  const propertyTitle = propertyTitleOf(sections);
  const title = (name: string) => (facts.names.length + facts.places.length > 0 && travellingDocumentTitle(name, facts) === undefined || tellsProperty(name, propertyTitle) ? undefined : name);
  return sections.map((section) => ({
    ...section,
    ...(section.documentTitle !== undefined ? { documentTitle: title(section.documentTitle) } : {}),
    blocks: withoutCoverData(section).blocks.filter((block) => !isGeneratedBlock(block)).map((block) => stripClientData(section, block, options, isOwn)),
  }));
}

/** What «Importar» offers of a template: all it keeps when saved «con datos»; without them, not the texts the appraiser left out. */
export function importableTemplateSections(content: Pick<DocumentTemplateContent, "sections" | "includeData" | "valuationTexts">): AppSection[] {
  return content.includeData ? content.sections : stripClientDataFromSections(content.sections, { includeImages: true, valuationTexts: content.valuationTexts });
}

/** The long texts and paragraphs of the document, outside Consideraciones, that are not the system's wording. */
export function writtenTexts(sections: ReadonlyArray<Pick<AppSection, "id" | "blocks">>): Array<{ key: string; sectionId: string; conceptId: string; value: string }> {
  return sections.filter((section) => !keepsEveryText(section)).flatMap((section) => section.blocks.filter((block) => !isGeneratedBlock(block)).flatMap((block) =>
    [block, ...block.apartados].flatMap((container) => container.concepts
      .filter((concept) => isNarrativeConcept(concept) && concept.value.trim() !== "" && !isSystemText(concept))
      .map((concept) => ({ key: textKey(section, concept), sectionId: section.id, conceptId: concept.id, value: concept.value })))));
}

/**
 * The template's texts that still do not travel once it is edited: the ones
 * left as they were; one rewritten is the template's. `chosen`: the ones the
 * appraiser chose in its editor, which settles them all. Undefined in a
 * template of before until he chooses.
 */
export function valuationTextsAfterEdit(
  stored: Pick<DocumentTemplateContent, "sections" | "valuationTexts">, sections: AppSection[], chosen?: readonly string[],
): string[] | undefined {
  if (chosen) return writtenTexts(sections).map((text) => text.key).filter((key) => !chosen.includes(key));
  if (!stored.valuationTexts) return undefined;
  const before = new Map(writtenTexts(stored.sections).map((text) => [text.key, text.value]));
  const listed = new Set(stored.valuationTexts);
  return writtenTexts(sections).filter((text) => listed.has(text.key) && before.get(text.key) === text.value).map((text) => text.key);
}

/**
 * Whether the sections still carry data of a client or a property: a value
 * in a concept that is not the appraiser's text, outside Consideraciones.
 * Templates saved before 2 Nov 2026 with "Incluir datos" do.
 */
export function templateContainsData(sections: ReadonlyArray<Pick<AppSection, "id" | "blocks">>): boolean {
  const holdsData = (container: Pick<Block | Apartado, "concepts">) =>
    container.concepts.some((concept) => !isNarrativeConcept(concept) && concept.value.trim() !== "");
  return sections.some((section) => !keepsEveryText(section)
    && section.blocks.some((block) => !isGeneratedBlock(block) && (holdsData(block) || block.apartados.some(holdsData))));
}

function templateBlock(section: AppSection, block: Block, options: TemplateOptions): Block {
  const includeImages = Boolean(options.includeImages) && !isRelationManagedImageSection(section.id);
  const kept = options.includeData
    ? blockWithoutData(block, { includeData: true, includeImages, withoutPersonalData: true, personalNames: options.personalNames ?? [] })
    : stripClientData(section, block, options, (owner, concept) => options.ownTexts === true || Boolean(options.chosenTexts?.includes(textKey(owner, concept))));
  // The template keeps the address of a stored image that does not expire, not a signed one that does.
  const durable = <T extends { images: Block["images"] }>(container: T): T => ({
    ...container,
    images: container.images.map((image) => (isS3Source(image.src) ? { ...image, src: storedImageUrl(extractStorageKey(image.src)) } : image)),
  });
  return { ...durable(kept), apartados: kept.apartados.map(durable) };
}

const propertyTitleOf = (sections: readonly AppSection[]) => readCompanyHeaderFields([...sections]).tituloInmueble;

/** The carátula without what it says of its principal image: that it was taken out, and its captions. They are of that valuation. */
function withoutCoverData<T extends Pick<AppSection, "id" | "blocks">>(section: T): T {
  if (section.id !== "caratula" || !section.blocks.some((block) => block.coverImageRemoved || block.coverImageCaptions)) return section;
  return { ...section, blocks: section.blocks.map(({ coverImageRemoved: _removed, coverImageCaptions: _captions, ...block }) => block) };
}

/** The template of a valuation's document: without the client's data, or with the property's but no personal data. */
export function buildDocumentTemplate(sections: AppSection[], options: TemplateOptions): DocumentTemplateContent {
  // What a valuation made with another template still has to review is not of this one.
  const own = clientFactsOf({ names: options.personalNames }, sections);
  const facts = { names: [...own.names, ...(options.clientFacts?.names ?? [])], places: [...own.places, ...(options.clientFacts?.places ?? [])], folios: options.clientFacts?.folios ?? [] };
  const kept = sections.map(({ inheritedTexts: _toReview, ...section }) => ({
    ...section,
    // The name of the document is the template's own when it is written in its editor; a valuation's goes when it is generic.
    ...(section.documentTitle !== undefined && !options.ownTexts ? { documentTitle: tellsProperty(section.documentTitle, propertyTitleOf(sections)) ? undefined : travellingDocumentTitle(section.documentTitle, facts) } : {}),
    blocks: withoutCoverData(section).blocks
      .filter((block) => !isGeneratedBlock(block))
      .map((block) => templateBlock(section, block, options)),
  }));
  return {
    format: DOCUMENT_TEMPLATE_FORMAT,
    includeData: options.includeData === true,
    includeImages: options.includeImages,
    sections: kept,
    valuationTexts: options.includeData && !options.ownTexts
      ? writtenTexts(kept).map((text) => text.key).filter((key) => !options.chosenTexts?.includes(key))
      : [],
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSection = (value: unknown): value is AppSection =>
  isRecord(value) && typeof value.id === "string" && typeof value.title === "string" && Array.isArray(value.blocks)
  && value.blocks.every((block) => isRecord(block) && typeof block.id === "string" && Array.isArray(block.concepts)
    && Array.isArray(block.apartados) && Array.isArray(block.tables) && Array.isArray(block.images));

/** Whether a document holds any image, in a block or an apartado: a template edited in the editor keeps the ones put there. */
export function documentHasImages(sections: ReadonlyArray<Pick<AppSection, "blocks">>): boolean {
  // An image place without a picture (the sections' defaults) is not an image.
  const pictured = (images: Block["images"]) => images.some((image) => Boolean(image.src?.trim()));
  return sections.some((section) => section.blocks.some((block) => pictured(block.images) || block.apartados.some((apartado) => pictured(apartado.images))));
}

/** The template stored in the database, or null when it is not one this code reads. */
export function readDocumentTemplate(value: unknown): DocumentTemplateContent | null {
  if (!isRecord(value) || value.format !== DOCUMENT_TEMPLATE_FORMAT || !Array.isArray(value.sections)) return null;
  if (!value.sections.every(isSection)) return null;
  return {
    format: DOCUMENT_TEMPLATE_FORMAT,
    includeData: value.includeData === true,
    includeImages: value.includeImages === true,
    sections: value.sections as AppSection[],
    ...(typeof value.propertyTypeKey === "string" && value.propertyTypeKey ? { propertyTypeKey: value.propertyTypeKey } : {}),
    ...(Array.isArray(value.valuationTexts) ? { valuationTexts: value.valuationTexts.filter((key): key is string => typeof key === "string") } : {}),
    ...(readCoverImage(value.coverImage) ? { coverImage: readCoverImage(value.coverImage) } : {}),
  };
}

/**
 * The document «Nueva plantilla» starts from: the sections of a new valuation
 * of the system, with the ones a valuation of that kind of property starts
 * hidden (machinery) hidden too. A section without default blocks gets the
 * empty block with its name that a new valuation stores for it, so it is
 * numbered and has a place to add to, as in a valuation.
 */
export function blankTemplateSections(newSections: AppSection[], hiddenSectionKeys: ReadonlySet<string>): AppSection[] {
  return newSections.map((section) => ({
    ...section,
    ...(hiddenSectionKeys.has(getCanonicalSectionKey(section.id)) ? { enabled: false } : {}),
    blocks: section.blocks.length ? section.blocks : [{ ...createBlock(), title: section.title.toUpperCase(), concepts: [] }],
  }));
}

export type ImportableBlock = { sectionId: string; sectionTitle: string; block: Block };

/**
 * The Blocks of a document that can be brought into another one: the
 * calculation's Blocks, the carátula's and the fixed ones stay where they are.
 */
export function importableBlocks(sections: AppSection[]): ImportableBlock[] {
  // The carátula's Blocks fill the carátula the new document already has.
  return sections.filter((section) => section.id !== "caratula").flatMap((section) => section.blocks
    .filter((block) => !isGeneratedBlock(block) && structureLockReason(section, block.id) === null)
    .map((block) => ({ sectionId: section.id, sectionTitle: section.title || section.label || section.id, block })));
}
