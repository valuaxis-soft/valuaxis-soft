import type { AppSection, Block, CaratulaFormData, Concept, HeaderDataSettings, HeaderExtraField } from "@/features/valuations/model";
import { stripTextMarks, withMarkedText } from "./text-marks";
import { isDefaultCoverImageSize, normalizeCoverImageSize, type CoverImageSize } from "./cover-image-focus";
import { normalizeHeaderData, withoutOwnFirmData } from "./document-header-data";

export const COMPANY_HEADER_BLOCK_ID = "caratula-company-header";

/** The extra header data: at most three short pairs, so the carátula stays on one page. */
export const MAX_HEADER_EXTRA_FIELDS = 3;
export const HEADER_EXTRA_LABEL_MAX = 40;
export const HEADER_EXTRA_VALUE_MAX = 120;

/** The concept that keeps the title of the property. */
export const PROPERTY_TITLE_CONCEPT_ID = "caratula-titulo-inmueble";

const companyHeaderFields = [
  { key: "tituloInmueble", id: PROPERTY_TITLE_CONCEPT_ID, label: "Título del inmueble" },
  { key: "direccionEmpresa", id: "caratula-company-header-direccion", label: "Dirección de empresa" },
  { key: "telefonoEmpresa", id: "caratula-company-header-telefono", label: "Teléfono de empresa" },
  { key: "correoEmpresa", id: "caratula-company-header-correo", label: "Correo de empresa" },
] as const;

export type CompanyHeaderData = Pick<
  CaratulaFormData,
  "tituloInmueble" | "direccionEmpresa" | "telefonoEmpresa" | "correoEmpresa"
> & {
  camposEncabezado: HeaderExtraField[];
  /** The firm's data hidden or written here, kept in the block's configuration like the extra data. */
  datosEncabezado?: HeaderDataSettings;
  /** The size of the principal cover image travels with the carátula form and is kept with this block, like the extra data. */
  tamanoImagenPrincipal?: CoverImageSize;
};

const emptyCompanyHeader: CompanyHeaderData = {
  tituloInmueble: "",
  direccionEmpresa: "",
  telefonoEmpresa: "",
  correoEmpresa: "",
  camposEncabezado: [],
};

/**
 * The extra header fields as stored and printed: trimmed, within their
 * lengths, at most three, and only the pairs with a label or a value.
 * Anything that is not a list of pairs is no field at all.
 */
export function normalizeHeaderExtraFields(value: unknown): HeaderExtraField[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      const text = (field: unknown, max: number) => (typeof field === "string" ? field.trim().slice(0, max) : "");
      return { label: text(row.label, HEADER_EXTRA_LABEL_MAX), value: text(row.value, HEADER_EXTRA_VALUE_MAX) };
    })
    .filter((field) => field.label || field.value)
    .slice(0, MAX_HEADER_EXTRA_FIELDS);
}

export function ensureCompanyHeaderFields(sections: AppSection[]) {
  return sections.map((section) => {
    if (section.id !== "caratula") return section;

    const headerBlock = findCompanyHeaderBlock(section);
    if (!headerBlock) return { ...section, blocks: [...section.blocks, createCompanyHeaderBlock()] };

    const concepts = [...headerBlock.concepts];
    for (const field of companyHeaderFields) {
      if (!findFieldConcept(concepts, field.id, field.label)) {
        concepts.push(createConcept(field.id, field.label));
      }
    }

    return {
      ...section,
      blocks: section.blocks.map((block) =>
        block.id === headerBlock.id ? { ...block, concepts } : block,
      ),
    };
  });
}

export function readCompanyHeaderFields(sections: AppSection[]): CompanyHeaderData {
  const section = sections.find((item) => item.id === "caratula");
  const block = section ? findCompanyHeaderBlock(section) : undefined;
  if (!block) return { ...emptyCompanyHeader };

  return companyHeaderFields.reduce<CompanyHeaderData>(
    (data, field) => ({
      ...data,
      // A field of the carátula is plain text; the concept may be linked to one with bold.
      [field.key]: stripTextMarks(findFieldConcept(block.concepts, field.id, field.label)?.value ?? ""),
    }),
    {
      ...emptyCompanyHeader,
      camposEncabezado: normalizeHeaderExtraFields(block.headerFields),
      ...(normalizeHeaderData(block.headerData) ? { datosEncabezado: normalizeHeaderData(block.headerData) } : {}),
      ...(block.coverImageSize ? { tamanoImagenPrincipal: normalizeCoverImageSize(block.coverImageSize) } : {}),
    },
  );
}

export function updateCompanyHeaderFields(
  sections: AppSection[],
  patch: Partial<CompanyHeaderData>,
) {
  return ensureCompanyHeaderFields(sections).map((section) => {
    if (section.id !== "caratula") return section;

    return {
      ...section,
      blocks: section.blocks.map((block) => {
        if (block.id !== COMPANY_HEADER_BLOCK_ID) return block;
        return {
          ...block,
          // The extra data lives in the block's configuration, not as concepts.
          ...(patch.camposEncabezado !== undefined ? { headerFields: normalizeHeaderExtraFields(patch.camposEncabezado) } : {}),
          ...(patch.datosEncabezado !== undefined ? { headerData: normalizeHeaderData(patch.datosEncabezado) } : {}),
          // The default size is no size at all: the block reads as one saved before the size existed.
          ...(patch.tamanoImagenPrincipal !== undefined
            ? { coverImageSize: isDefaultCoverImageSize(patch.tamanoImagenPrincipal) ? undefined : normalizeCoverImageSize(patch.tamanoImagenPrincipal) }
            : {}),
          concepts: block.concepts.map((concept) => {
            const field = companyHeaderFields.find((item) => item.id === concept.id);
            if (!field) return concept;
            const value = patch[field.key];
            return value !== undefined ? { ...concept, value } : concept;
          }),
        };
      }),
    };
  });
}

type HeaderState = { caratula: CaratulaFormData; sections: AppSection[] };

/** The concepts of the header block that keep a field of the carátula, by the field. */
function headerConcepts(sections: AppSection[]) {
  const block = sections.find((section) => section.id === "caratula")?.blocks.find((item) => item.id === COMPANY_HEADER_BLOCK_ID);
  return companyHeaderFields.flatMap((field) => {
    const concept = block?.concepts.find((item) => item.id === field.id);
    return concept ? [{ key: field.key, concept }] : [];
  });
}

/**
 * What was written in a field of the carátula, on every concept linked to its
 * datum (a concept linked with «Título del inmueble»), keeping the bold of
 * what is left of it. Writing over a formula takes it away, as in any concept.
 */
export function withHeaderFieldsLinked(previous: HeaderState, next: HeaderState): AppSection[] {
  if (previous.caratula === next.caratula) return next.sections;
  const before = new Map(headerConcepts(previous.sections).map(({ key, concept }) => [key, concept.value]));
  const written = new Map(headerConcepts(next.sections).flatMap(({ key, concept }) =>
    concept.valueKey && previous.caratula[key] !== next.caratula[key] ? [[concept.valueKey, withMarkedText(before.get(key) ?? "", next.caratula[key])] as const] : []));
  if (!written.size) return next.sections;
  const linked = <T extends { concepts: Concept[] }>(container: T): T => {
    if (!container.concepts.some((concept) => written.has(concept.valueKey ?? ""))) return container;
    return {
      ...container,
      concepts: container.concepts.map((concept) => {
        const value = written.get(concept.valueKey ?? "");
        return value === undefined ? concept : { ...concept, value, formula: undefined };
      }),
    };
  };
  return next.sections.map((section) => ({ ...section, blocks: section.blocks.map((block) => ({ ...linked(block), apartados: block.apartados.map(linked) })) }));
}

/** The carátula with what was written in a concept linked to one of its fields, as plain text: the field and the concept are one datum. */
export function withLinkedHeaderFields(previous: HeaderState, next: HeaderState): CaratulaFormData {
  if (previous.sections === next.sections) return next.caratula;
  const before = new Map(headerConcepts(previous.sections).map(({ key, concept }) => [key, concept.value]));
  const patch = Object.fromEntries(headerConcepts(next.sections).flatMap(({ key, concept }) => {
    const value = stripTextMarks(concept.value);
    return concept.valueKey && value !== next.caratula[key] && before.has(key) && before.get(key) !== concept.value ? [[key, value]] : [];
  }));
  return Object.keys(patch).length ? { ...next.caratula, ...patch } : next.caratula;
}

/** The concepts that keep the firm's address, phone and email written in a valuation. */
const FIRM_DATA_CONCEPT_IDS = new Set<string>(companyHeaderFields.filter((field) => field.key !== "tituloInmueble").map((field) => field.id));

/**
 * The sections without the firm's data written in a valuation (address,
 * phone, email, name and RFC): a template, and a valuation started from one,
 * follow «Datos del despacho» (video 10.1: a new valuation kept an address of
 * before). Which data the header hides stays, as a choice of the format.
 */
export function withoutFirmHeaderData(sections: AppSection[]): AppSection[] {
  return sections.map((section) => {
    if (section.id !== "caratula") return section;
    return {
      ...section,
      blocks: section.blocks.map((block) => {
        if (block.id !== COMPANY_HEADER_BLOCK_ID) return block;
        const { headerData, ...rest } = block;
        const kept = withoutOwnFirmData(headerData);
        return {
          ...rest,
          ...(kept ? { headerData: kept } : {}),
          concepts: block.concepts.map((concept) => (FIRM_DATA_CONCEPT_IDS.has(concept.id) && !concept.coverLine ? { ...concept, value: "" } : concept)),
        };
      }),
    };
  });
}

export function createCompanyHeaderBlock(): Block {
  return {
    id: COMPANY_HEADER_BLOCK_ID,
    title: "DATOS DE EMPRESA VALUADORA",
    sectionLabel: "",
    enabled: true,
    required: false,
    concepts: companyHeaderFields.map((field) => createConcept(field.id, field.label)),
    apartados: [],
    tables: [],
    images: [],
  };
}

function createConcept(id: string, label: string): Concept {
  return { id, label, value: "", enabled: true };
}

function findCompanyHeaderBlock(section: AppSection) {
  return section.blocks.find(
    (block) => block.id === COMPANY_HEADER_BLOCK_ID || normalize(block.title) === "DATOS DE EMPRESA VALUADORA",
  );
}

function findFieldConcept(concepts: Concept[], id: string, label: string) {
  return concepts.find((concept) => concept.id === id || normalize(concept.label) === normalize(label));
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}
