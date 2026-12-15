/**
 * Valuaxis values tangible goods only (Álvaro, 24 Nov 2026): real estate,
 * land, constructions, machinery and equipment. The names of the concluded
 * values (the approaches, the resumen de valores, the concluded value and the
 * titles of the conclusion) may not conclude on intangibles, a going concern
 * or a business. Free texts are not checked: an observation may mention a
 * trademark without valuing it.
 *
 * Since 15 Dec 2026 («en los títulos de secciones y bloques, así como en los
 * recuadros de valor») the titles of every section, block and subbloque and
 * the names of the «Recuadros de valores» are checked too, with a narrower
 * reading (`mentionsIntangibleValuation`): there «Marca y modelo» is an
 * ordinary heading of a machinery valuation, and only a title that values the
 * trademark is refused.
 *
 * Pure TypeScript — no React, no database.
 */
import { isConclusionCalculatedConcept } from "../calculation/conclusion-document";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { getCaratulaBlockKind } from "./caratula-blocks";

export const INTANGIBLE_REFUSAL_MESSAGE =
  "Valuaxis Soft es para valuar bienes tangibles: inmuebles, terrenos, construcciones, maquinaria y equipo. La valuación de intangibles, negocios en marcha o empresas no es objeto de este software.";

/**
 * The words and phrases, without accents and in lower case; each matches as whole words, singular or plural.
 * These speak of intangibles wherever they are written.
 */
const UNEQUIVOCAL_TERMS = [
  "intangibles?",
  "negocios? en marcha",
  // A business as what is valued, whatever the noun («Valuación de empresas», «Avalúo del negocio»): the platform does not value businesses (operator, 15 Dec 2026).
  "(valor(es)?|valuacion(es)?|valoracion(es)?|avaluos?) (de|del|de la|de las|de los|de un|de una) (empresas?|negocios?)",
  "good\\s*will",
  "credito mercantil",
  "plusvalia mercantil",
  "derechos? de autor",
  "secretos? industrial(es)?",
  "nombres? de dominio",
  "carteras? de clientes",
  "acuerdos? de no competencia",
];

/** These are intangibles as the name of a value, and ordinary words in a heading («Marca y modelo», «Equipo de cómputo y software»). */
const AMBIGUOUS_TERMS = [
  "marcas?",
  "nombres? comercial(es)?",
  "patentes?",
  "franquicias?",
  "concesion(es)?",
  "software",
];

const INTANGIBLE_TERMS = [...UNEQUIVOCAL_TERMS, ...AMBIGUOUS_TERMS];

/** «Valor de la marca», «Valor comercial de las patentes», «Valuación de marca», «Avalúo del software»: the ambiguous word as what is valued. */
const VALUED_TERMS = (() => {
  const value = "(valor(es)?|valuacion(es)?|valoracion(es)?|avaluos?)";
  const qualifier = "(comercial(es)?|de mercado|razonable|justo|estimado|concluido|total|actual|neto|economico)";
  const of = "(de|del|de el|de la|de las|de los|de un|de una|de su|de sus)";
  return `${value}( ${qualifier}){0,2} ${of} (${AMBIGUOUS_TERMS.join("|")})`;
})();

const wholeWords = (terms: readonly string[]) =>
  new RegExp(`(?<![a-z0-9])(${terms.map((term) => term.replace(/ /g, "\\s+")).join("|")})(?![a-z0-9])`);

const INTANGIBLE_PATTERN = wholeWords(INTANGIBLE_TERMS);
const INTANGIBLE_VALUATION_PATTERN = wholeWords([...UNEQUIVOCAL_TERMS, VALUED_TERMS]);

/** Lower case, without accents: «Concesión» and «CONCESION» read alike. */
const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Whether a name speaks of intangibles, a going concern or a business («marcador» and «Marcos» do not). */
export function mentionsIntangibles(text: string): boolean {
  return INTANGIBLE_PATTERN.test(plain(text));
}

/** Why a name of a concluded value is refused, or null when it may be kept. */
export function conclusiveLabelRefusal(text: string): string | null {
  return mentionsIntangibles(text) ? INTANGIBLE_REFUSAL_MESSAGE : null;
}

/**
 * Whether a title or the name of a box values intangibles: the unequivocal
 * words, or an ambiguous one as what a value is of. «Marca y modelo», «Marca
 * del equipo» and «Valor por marca y modelo» do not.
 */
export function mentionsIntangibleValuation(text: string): boolean {
  return INTANGIBLE_VALUATION_PATTERN.test(plain(text));
}

/** Why a title of a section, block or subbloque, or a name of a box of values, is refused, or null when it may be kept. */
export function titleRefusal(text: string): string | null {
  return mentionsIntangibleValuation(text) ? INTANGIBLE_REFUSAL_MESSAGE : null;
}

type LabelledConcept = { id?: string; label?: string; calculationKey?: string };
type TitledBlock = {
  id?: string;
  title?: string;
  concepts?: LabelledConcept[];
  /** Its subbloques: the editor's (`apartados`) or the saved payload's (`subBlocks`). */
  apartados?: TitledBlock[];
  subBlocks?: TitledBlock[];
};
type TitledSection = { id?: string; blocks?: TitledBlock[] };

/**
 * The names a section gives its concluded values: in the conclusion, the
 * titles of its blocks and the names of the values the calculation writes;
 * in the carátula, the title of its conclusion and of its commercial value.
 */
function conclusiveNames(section: TitledSection): string[] {
  const key = getCanonicalSectionKey(section.id ?? "");
  if (key !== "CONCLUSIONES" && key !== "CARATULA") return [];
  const calculated = (container: TitledBlock) => (container.concepts ?? []).filter((concept) =>
    isConclusionCalculatedConcept(key, { id: concept.id ?? "", label: concept.label ?? "", calculationKey: concept.calculationKey }));
  return (section.blocks ?? []).flatMap((block) => {
    const titled = key === "CONCLUSIONES" || getCaratulaBlockKind({ id: block.id ?? "", title: block.title ?? "" }) === "conclusion";
    // The conclusion's subbloques (resumen, concluded value…) since 27 Nov 2026: their titles and values too.
    const parts = key === "CONCLUSIONES" ? [...(block.apartados ?? []), ...(block.subBlocks ?? [])] : [];
    return [
      ...(titled && block.title ? [block.title] : []),
      ...calculated(block).map((concept) => concept.label ?? ""),
      ...parts.flatMap((part) => [...(part.title ? [part.title] : []), ...calculated(part).map((concept) => concept.label ?? "")]),
    ];
  });
}

/** The first name of a concluded value in the document that speaks of intangibles, or null. */
export function intangibleConclusiveName(sections: readonly TitledSection[]): string | null {
  for (const section of sections) {
    const name = conclusiveNames(section).find(mentionsIntangibles);
    if (name) return name;
  }
  return null;
}

/* ── Titles and boxes of values (15 Dec 2026) ──────────────────────── */

type BoxNames = { boxLabels?: Record<string, string>; boxRows?: Record<string, { extra?: Array<{ id?: string; label?: string }> }> };
type BoxedTable = { id?: string; schema?: unknown };
type TitledContainer = { id?: string; title?: string; tables?: BoxedTable[] };
type TitledDocumentBlock = TitledContainer & { apartados?: TitledContainer[]; subBlocks?: TitledContainer[] };
type TitledDocumentSection = { id?: string; title?: string; blocks?: TitledDocumentBlock[] };

/** What the appraiser set on the boxes of a table, his own or the calculation's (`boxLayoutOf` of conclusion-boxes.ts, read from a payload). */
function boxNamesOf(table: BoxedTable): BoxNames | null {
  const schema = table.schema as { generated?: { layout?: BoxNames }; ownBoxes?: BoxNames } | null | undefined;
  return schema?.generated?.layout ?? schema?.ownBoxes ?? null;
}

/** The names he wrote in the boxes of a table: the rows and titles he renamed and the rows of his own. */
function writtenBoxNames(table: BoxedTable): string[] {
  const names = boxNamesOf(table);
  if (!names) return [];
  return [
    ...Object.values(names.boxLabels ?? {}),
    ...Object.values(names.boxRows ?? {}).flatMap((rows) => (rows?.extra ?? []).map((row) => row.label ?? "")),
  ].filter((name): name is string => typeof name === "string" && name.trim() !== "");
}

const subBlocksOf = (block: TitledDocumentBlock) => [...(block.apartados ?? []), ...(block.subBlocks ?? [])];

/** Every title of the document (sections, blocks and subbloques) and every name written in its boxes of values. */
export function documentTitles(sections: readonly TitledDocumentSection[]): string[] {
  return sections.flatMap((section) => [
    section.title ?? "",
    ...(section.blocks ?? []).flatMap((block) => [block, ...subBlocksOf(block)].flatMap((container) => [
      container.title ?? "",
      ...(container.tables ?? []).flatMap(writtenBoxNames),
    ])),
  ]).filter((name) => name.trim() !== "");
}

/** Two names that read alike: «Valor de la Marca» and «VALOR DE LA  MARCA». */
const sameName = (name: string) => plain(name).replace(/\s+/g, " ").trim();

/**
 * The first title or name of a box that values intangibles and the document
 * did not have (`kept`: its titles as they were). What it already had is let
 * through: a valuation written before 15 Dec 2026 keeps saving, and only a
 * title new to it is refused.
 */
export function newIntangibleTitle(sections: readonly TitledDocumentSection[], kept: Iterable<string>): string | null {
  const refused = documentTitles(sections).filter(mentionsIntangibleValuation);
  if (!refused.length) return null;
  const had = new Set([...kept].map(sameName));
  return refused.find((name) => !had.has(sameName(name))) ?? null;
}

type EditedTable = BoxedTable & { id: string };
type EditedContainer = { id: string; title: string; tables: EditedTable[] };
type EditedBlock = EditedContainer & { apartados: EditedContainer[] };
type EditedSection = { id: string; title: string; blocks: EditedBlock[] };

/** A table with the names of its boxes the document refuses taken back: as `was` had them, or none. */
function withBoxNamesKept<T extends EditedTable>(table: T, was: EditedTable | undefined, refused: (name: string) => boolean): T {
  if (!writtenBoxNames(table).some(refused)) return table;
  const before = was ? boxNamesOf(was) : null;
  const names = boxNamesOf(table) ?? {};
  const boxLabels = Object.fromEntries(Object.entries(names.boxLabels ?? {}).flatMap(([key, name]) => {
    if (!refused(name)) return [[key, name]];
    const previous = before?.boxLabels?.[key];
    return previous && !refused(previous) ? [[key, previous]] : [];
  }));
  const boxRows = Object.fromEntries(Object.entries(names.boxRows ?? {}).map(([boxId, rows]) => [boxId, !rows?.extra ? rows : {
    ...rows,
    extra: rows.extra.map((row) => {
      if (!refused(row.label ?? "")) return row;
      const previous = before?.boxRows?.[boxId]?.extra?.find((item) => item.id === row.id)?.label ?? "";
      return { ...row, label: refused(previous) ? "" : previous };
    }),
  }]));
  const kept = { ...names, ...(names.boxLabels ? { boxLabels } : {}), ...(names.boxRows ? { boxRows } : {}) };
  const schema = table.schema as { generated?: { layout?: BoxNames } };
  return { ...table, schema: schema.generated ? { ...schema, generated: { ...schema.generated, layout: kept } } : { ...schema, ownBoxes: kept } };
}

/**
 * The editor's net under its fields: whatever wrote it (a field, a menu, a
 * paste, an import), a title or a name of a box that values intangibles and
 * the document did not have is not kept. The title goes back to what it was;
 * one that comes with new content comes without it (`untitled` for a
 * section). Sections, blocks and tables that did not change are not read
 * again, and the array is the same reference when nothing is refused.
 */
export function withIntangibleTitlesRefused<S extends EditedSection>(previous: readonly S[], next: S[], untitled: string): { sections: S[]; refused: boolean } {
  if (next === previous) return { sections: next, refused: false };
  let had: Set<string> | null = null;
  let found = false;
  const refused = (name: string) => {
    if (!mentionsIntangibleValuation(name)) return false;
    had ??= new Set(documentTitles(previous).map(sameName));
    if (had.has(sameName(name))) return false;
    found = true;
    return true;
  };
  const byId = <T extends { id: string }>(items: readonly T[] | undefined) => new Map((items ?? []).map((item) => [item.id, item]));
  const container = <C extends EditedContainer>(item: C, was: EditedContainer | undefined): C => {
    const tablesBefore = byId(was?.tables);
    const tables = item.tables.map((table) => (tablesBefore.get(table.id) === table ? table : withBoxNamesKept(table, tablesBefore.get(table.id), refused)));
    const title = refused(item.title) ? was?.title ?? "" : item.title;
    return title === item.title && tables.every((table, index) => table === item.tables[index]) ? item : { ...item, title, tables };
  };
  const sectionsBefore = byId(previous);
  const sections = next.map((section) => {
    const was = sectionsBefore.get(section.id);
    if (was === section) return section;
    const blocksBefore = byId(was?.blocks);
    const blocks = section.blocks.map((block) => {
      const blockWas = blocksBefore.get(block.id);
      if (blockWas === block) return block;
      const kept = container(block, blockWas);
      const partsBefore = byId(blockWas?.apartados);
      const apartados = block.apartados.map((part) => (partsBefore.get(part.id) === part ? part : container(part, partsBefore.get(part.id))));
      return apartados.every((part, index) => part === block.apartados[index]) ? kept : { ...kept, apartados };
    });
    const title = refused(section.title) ? was?.title ?? untitled : section.title;
    return title === section.title && blocks.every((block, index) => block === section.blocks[index]) ? section : { ...section, title, blocks };
  });
  return found ? { sections, refused: true } : { sections: next, refused: false };
}
