/**
 * «Formato de celda» and «Alineación» of a concept (videos 9.7, 05:23–09:17
 * and 9.8, 05:10–07:16). Each concept has its own: marking one no longer
 * shades its neighbour in the row, which is how «Renglón» worked (it was the
 * row's). A row styled that way keeps printing so: its concepts read its
 * style until one of them is given its own.
 *
 * Pure: no React.
 */
import type { Concept, ConceptAlign, ConceptCellStyle, ContentLayout, ContentLayoutRowV2 } from "../model";
import { rowPrintsAsTags } from "./content-layout";

export const CELL_STYLE_CHOICES: ReadonlyArray<{ value: ConceptCellStyle | undefined; label: string }> = [
  { value: undefined, label: "Libre" },
  { value: "shaded", label: "Sombreado" },
  { value: "boxed", label: "Fondo blanco con recuadro" },
  { value: "shaded-boxed", label: "Recuadro sombreado" },
  { value: "color", label: "Con color" },
];

export const CELL_FIT_CHOICES: ReadonlyArray<{ value: "content" | undefined; label: string }> = [
  { value: undefined, label: "Ancho de la columna" },
  { value: "content", label: "Ajustado al texto" },
];

export const ALIGN_CHOICES: ReadonlyArray<{ value: ConceptAlign | undefined; label: string }> = [
  { value: undefined, label: "Predeterminada (título y dato en su guía)" },
  { value: "left", label: "Izquierda" },
  { value: "center", label: "Centro" },
  { value: "right", label: "Derecha" },
  { value: "justify", label: "Justificado" },
];

/** What a row styled as labels («Renglón» of before) prints its concepts as. */
const ROW_STYLE: Record<NonNullable<ContentLayoutRowV2["tagStyle"]>, ConceptCellStyle> = { white: "boxed", shaded: "shaded-boxed" };

/** What a row printed as labels gives its concepts. */
export const rowTagCellStyle = (tagStyle: ContentLayoutRowV2["tagStyle"]): ConceptCellStyle | undefined => (tagStyle ? ROW_STYLE[tagStyle] : undefined);

/** The cell style a concept prints with: its own, or its row's when it has none. */
export function effectiveCellStyle(concept: Pick<Concept, "cellStyle">, row?: Pick<ContentLayoutRowV2, "tagStyle" | "columns">): ConceptCellStyle | undefined {
  if (concept.cellStyle) return concept.cellStyle;
  if (!row?.tagStyle || !rowPrintsAsTags(row.tagStyle, row.columns.flatMap((column) => column.items))) return undefined;
  return ROW_STYLE[row.tagStyle];
}

/** What «Formato de celda» or «Alineación» writes on a concept: a key absent puts back the default. */
export type ConceptCellPatch = Partial<Record<"cellStyle" | "cellFit" | "align", unknown>> & Partial<Pick<Concept, "cellStyle" | "cellFit" | "align">>;

type Container = { concepts: Concept[]; contentLayout?: ContentLayout };

/**
 * The container with the chosen concepts given the format. A row of them
 * that printed as labels gives its style to each of its concepts first and
 * loses it, so the others print as before and only the chosen ones change.
 */
export function applyConceptCellFormat<T extends Container>(container: T, layout: ContentLayout, conceptIds: Iterable<string>, patch: ConceptCellPatch): T {
  const chosen = new Set(conceptIds);
  const inherited = new Map<string, ConceptCellStyle>();
  const rows = layout.rows.map((row) => {
    const touched = row.columns.some((column) => column.items.some((item) => item.type === "concept" && chosen.has(item.id)));
    if (!touched || !row.tagStyle) return row;
    const style = effectiveCellStyle({}, row);
    if (style) for (const column of row.columns) for (const item of column.items) if (item.type === "concept") inherited.set(item.id, style);
    const { tagStyle: _moved, ...rest } = row;
    return rest;
  });
  const concepts = container.concepts.map((concept) => {
    let next: Concept = !concept.cellStyle && inherited.has(concept.id) ? { ...concept, cellStyle: inherited.get(concept.id) } : concept;
    if (chosen.has(concept.id)) {
      next = { ...next };
      for (const key of ["cellStyle", "cellFit", "align"] as const) {
        if (!(key in patch)) continue;
        if (patch[key] === undefined) delete next[key];
        else (next as Record<string, unknown>)[key] = patch[key];
      }
      // A width only goes with a background or a frame.
      if (!next.cellStyle) delete next.cellFit;
    }
    return next;
  });
  return { ...container, concepts, contentLayout: { ...layout, rows } };
}

/**
 * What a concept's own «Formato de celda», «Alineación» and «Espacio antes/después»
 * say over it in the editor: they print, the editor shows them (the room too, QA 4 dic 2026:
 * nothing said which concept had it).
 */
export function conceptFormatNote(concept: Concept): string | null {
  const parts = [
    concept.cellStyle ? CELL_STYLE_CHOICES.find((choice) => choice.value === concept.cellStyle)?.label : undefined,
    concept.cellStyle && concept.cellFit === "content" ? "ajustado al texto" : undefined,
    concept.align ? `alineación: ${ALIGN_CHOICES.find((choice) => choice.value === concept.align)?.label.toLowerCase()}` : undefined,
  ].filter(Boolean);
  const room = [
    concept.spacingBefore ? `antes ${concept.spacingBefore} pt` : undefined,
    concept.spacingAfter ? `después ${concept.spacingAfter} pt` : undefined,
  ].filter(Boolean);
  const notes = [
    parts.length ? `Formato de celda: ${parts.join(" · ")}` : undefined,
    room.length ? `Espacio ${room.join(", ")}` : undefined,
  ].filter(Boolean);
  return notes.length ? notes.join(" · ") : null;
}
