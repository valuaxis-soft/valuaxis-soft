import type { Apartado, AppSection, Block, Concept, ConceptCreationKind, TableContent } from "@/features/valuations/model";
import { createIndependentConcept } from "@/features/valuations/concept-links";
import { conceptCreationPreset } from "@/features/valuations/services/concept-types";
import { UNTITLED_CARATULA_CONCEPT } from "@/features/valuations/services/caratula-blocks";
import { NEW_SECTION_TITLE } from "@/features/valuations/services/section-edit-operations";
import { CUSTOM_SECTION_ID_PREFIX } from "@/features/valuations/sections/section-registry";
import { DEFAULT_TABLE_TITLE, type TableV2 } from "@/features/valuations/services/table";
import type { SectionDocumentRole } from "@/features/valuations/services/document-structure";

export const newId = () => crypto.randomUUID();

/**
 * A section the appraiser adds: one block titled like the section, so the
 * printed banner reads the tab's name, with the same building blocks as any
 * other section. Its number follows its position among the tabs.
 */
export function createCustomSection(role: SectionDocumentRole = "chapter"): AppSection {
  const title = NEW_SECTION_TITLE;
  return {
    id: `${CUSTOM_SECTION_ID_PREFIX}${newId()}`,
    label: "",
    title,
    sourceFile: "",
    enabled: true,
    required: false,
    custom: true,
    titleEdited: true,
    documentRole: role,
    blocks: [{ ...createBlock(), title }],
  };
}

/** A concept of the kind "+ Concepto" offers: a type, or a number already in % ("percent"). */
export function createConcept(label?: string, kind?: ConceptCreationKind): Concept {
  // No «Nuevo concepto», «Fecha» or «Teléfono» written for him to erase: the field shows it, gray, until he writes (video 9.8, 07:20).
  const resolvedLabel = label && label !== UNTITLED_CARATULA_CONCEPT ? label : "";
  const preset = conceptCreationPreset(kind);
  const concept = createIndependentConcept({ id: newId(), label: resolvedLabel, value: "", type: preset.type, valueFormat: preset.valueFormat });
  return {
    ...concept,
    ...(preset.options ? { options: preset.options } : {}),
    ...(preset.formulaDisplay ? { formulaDisplay: preset.formulaDisplay } : {}),
  };
}

export function createBlock(conceptLabel?: string): Block {
  return {
    id: newId(),
    title: "NUEVO BLOQUE",
    sectionLabel: "",
    enabled: true,
    required: false,
    startOnNewPage: false,
    concepts: [createConcept(conceptLabel)],
    apartados: [],
    tables: [],
    images: [],
  };
}

export function createApartado(): Apartado {
  return {
    id: newId(),
    title: "NUEVO SUBBLOQUE",
    enabled: true,
    startOnNewPage: false,
    concepts: [createConcept()],
    tables: [],
    images: [],
  };
}

/** What «+ Agregar» adds as a table: one with its grid, or boxes of concluded values alone. */
export type NewTableKind = "table" | "boxes";

const VALUE_BOXES_TITLE = "Recuadro de valores";

/**
 * The name the editor gives boxes alone: the ones added before video 10.2 were
 * saved as «Recuadro de conclusión» and are named as the new ones (it never
 * prints: their title is hidden).
 */
export const valueBoxesTitle = (title: string) => (title.trim() === "Recuadro de conclusión" ? VALUE_BOXES_TITLE : title);

/** «Recuadro de valores» (named «de conclusión» until video 10.2, 05:42): a box with its first row to write, and no grid (video 9.2, 08:55). */
export function createConclusionBoxes(): TableContent {
  const table = createTable() as unknown as TableV2;
  return {
    ...table,
    title: VALUE_BOXES_TITLE,
    schema: {
      zones: [],
      hideCaption: true,
      boxesOnly: true,
      ownBoxes: { boxes: { own: [{ id: "recuadro-1" }] }, boxRows: { "recuadro-1": { extra: [{ id: "propio-1", label: "", value: "" }] } } },
    },
  } as unknown as TableContent;
}

export function createTable(): TableContent {
  // Create directly as V2 to avoid mixed-state issues
  const id = `tbl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const colConcepto = `col-concepto-${id}`;
  const colDato = `col-dato-${id}`;
  const colObservacion = `col-observacion-${id}`;
  return {
    id,
    title: DEFAULT_TABLE_TITLE,
    version: 2,
    columns: [
      { id: colConcepto, name: "Concepto" },
      { id: colDato, name: "Dato" },
      { id: colObservacion, name: "Observación" },
    ],
    rows: [{
      id: `row-${id}-1`,
      cells: {
        [colConcepto]: { kind: "value", value: "" },
        [colDato]: { kind: "value", value: "" },
        [colObservacion]: { kind: "value", value: "" },
      },
    }],
    enabled: true,
  } as unknown as TableContent;
}
