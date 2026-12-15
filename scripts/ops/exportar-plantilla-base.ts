/**
 * Exports a firm's template as the structure of a base template of the
 * Provider (docs/VALUATION_SECTIONS.md, «Plantillas base del Proveedor»).
 * Read only: it writes nothing to the database.
 *
 * What leaves the server is the structure already emptied (Términos y
 * condiciones de uso 1.6: «sin información, imágenes, valores ni datos»): no
 * value, table cell, image, caption, file address or storage key. Titles,
 * column headers, the names of the rows of a table (its first column),
 * formats, widths, formulas that read other cells, page breaks, hidden
 * sections and the section's settings stay. What may be either (a fixed
 * paragraph, the cells of a reference table…) is emptied too and listed in
 * `reporte.porConsultar`, to be asked to the client.
 *
 *   pnpm templates:export-base --listar [--org <id>]
 *   pnpm templates:export-base --plantilla <id público | nombre exacto> [--org <id>] [--salida <archivo>]
 *                              [--textos-dudosos <archivo>]
 *
 * `--textos-dudosos` writes, in a file apart that never goes into the
 * repository, the texts of what `porConsultar` lists, to show them to the
 * client.
 *
 * Inside the production container: node --import tsx scripts/ops/exportar-plantilla-base.ts …
 *
 * It is copied into the running container without rebuilding the image, so
 * it imports only modules the image of 14 Dec 2026 already has, and
 * base-template-row-names.ts, which is copied with it; what it needs beyond
 * them lives here (`withoutLeftovers` repeats the one of
 * base-template-document.ts on purpose, and the row names are put back here
 * because the `emptied` of that image does not keep them).
 */
import { writeFileSync } from "node:fs";

import { isGeneratedBlock } from "../../src/features/valuations/calculation/market-document";
import type { Apartado, AppSection, Block } from "../../src/features/valuations/model";
import { emptied } from "../../src/features/valuations/services/base-template-document";
import { withRowNames } from "../../src/features/valuations/services/base-template-row-names";
import { readDocumentTemplate } from "../../src/features/valuations/services/document-template";
import { prisma } from "../../src/infrastructure/database/prisma-client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function parseArgs(argv: string[]) {
  const args = { list: false, template: "", organization: null as number | null, output: "", doubts: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => argv[++index] ?? "";
    if (arg === "--listar") args.list = true;
    else if (arg === "--plantilla") args.template = next().trim();
    else if (arg === "--org") args.organization = Number.parseInt(next(), 10) || null;
    else if (arg === "--salida") args.output = next();
    else if (arg === "--textos-dudosos") args.doubts = next();
    else throw new Error(`Opción desconocida: ${arg}`);
  }
  return args;
}

const activeTemplates = (organization: number | null) => ({
  BEsSistema: false,
  BActivo: true,
  DFechaEliminacion: null,
  ...(organization ? { IdOrganizacion: organization } : { IdOrganizacion: { not: null } }),
});

/** The version in use, as the application reads it (valuation-template.service.ts). */
const versionInUse = { where: { BActiva: true }, orderBy: { INumeroVersion: "desc" as const }, take: 1, select: { INumeroVersion: true, JConfiguracionGeneral: true } };

/* ================================================================== */
/*  Emptying                                                           */
/* ================================================================== */

/** The boxes of a table without the figures typed over the calculation's. */
function withoutTypedFigures(boxes: unknown): unknown {
  if (!isRecord(boxes) || !isRecord(boxes.boxes) || !("typed" in boxes.boxes)) return boxes;
  const { typed: _figures, ...arrangement } = boxes.boxes;
  return { ...boxes, boxes: arrangement };
}

/** A table without what `blockWithoutData` keeps of a method: the values of its setting columns, its notes and the figures typed in its boxes. */
function tableWithoutLeftovers<T extends { rows: unknown; schema?: unknown }>(table: T): T {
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
    rows,
    schema: {
      ...schema,
      ...(schema.ownBoxes ? { ownBoxes: withoutTypedFigures(schema.ownBoxes) } : {}),
      ...(isRecord(schema.generated) ? { generated: { ...schema.generated, layout: withoutTypedFigures(schema.generated.layout) } } : {}),
    },
  };
}

const IMAGE_FILE_NAME = /\.(jpe?g|png|webp|gif|heic|heif|bmp|tiff?|svg|pdf)$/i;

function containerWithoutLeftovers<T extends Block | Apartado>(container: T): T {
  return {
    ...container,
    concepts: container.concepts.map((concept) => {
      if (!concept.formulaDisplay) return concept;
      const { legend: _legend, ...display } = concept.formulaDisplay;
      return { ...concept, value: "", formulaDisplay: display };
    }),
    tables: container.tables.map(tableWithoutLeftovers),
    // An uploaded picture is titled with its file's name: the place stays, without it.
    images: container.images.map((image) => (IMAGE_FILE_NAME.test(image.title.trim()) ? { ...image, title: "" } : image)),
  };
}

/**
 * What `emptied` leaves that is not structure: a formula shown and its
 * legend, a method's settings, the notes of a table, the figures typed in its
 * boxes, the file names of the pictures, and in the carátula the firm's data written in the header, the title
 * of its value box and what it says of its principal image.
 */
function withoutLeftovers(sections: AppSection[]): AppSection[] {
  return sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((source) => {
      const { headerData, valueTitle: _title, coverImageRemoved: _removed, coverImageCaptions: _captions, ...block } = source;
      const cleaned = containerWithoutLeftovers(block as Block);
      return {
        ...cleaned,
        ...(headerData?.hidden?.length ? { headerData: { hidden: headerData.hidden } } : {}),
        ...(cleaned.headerFields ? { headerFields: cleaned.headerFields.map((field) => ({ ...field, value: "" })) } : {}),
        apartados: cleaned.apartados.map(containerWithoutLeftovers),
      };
    }),
  }));
}

/* ================================================================== */
/*  Report                                                             */
/* ================================================================== */

/** Dots, dashes and blanks: what a template is filled with to see its shape. */
const isFiller = (text: string) => /^[\s.·•…_\-–—]*$/.test(text);
const written = (text: unknown): text is string => typeof text === "string" && text.trim() !== "";

type Doubt = { tipo: string; ubicacion: string; detalle: string };
type DoubtText = Doubt & { texto: unknown };

const named = (kind: string, title: unknown) => `${kind} «${written(title) ? title.trim() : "sin título"}»`;

/** Every text of a value, with the path of keys to it. */
function textsOf(value: unknown, path = ""): Array<{ path: string; text: string }> {
  if (typeof value === "string") return value ? [{ path, text: value }] : [];
  if (Array.isArray(value)) return value.flatMap((item, index) => textsOf(item, `${path}[${index}]`));
  if (isRecord(value)) return Object.entries(value).flatMap(([key, item]) => textsOf(item, path ? `${path}.${key}` : key));
  return [];
}

/** The cells of a table of either shape, as texts by row. */
function tableRows(table: { rows: unknown; columns: unknown }): string[][] {
  const columns = Array.isArray(table.columns) ? table.columns : [];
  return (Array.isArray(table.rows) ? table.rows : []).map((row) => {
    if (Array.isArray(row)) return row.map((cell) => String(cell ?? ""));
    if (!isRecord(row) || !isRecord(row.cells)) return [];
    const cells = row.cells;
    return columns.map((column) => {
      const cell = isRecord(column) ? cells[String(column.id)] : undefined;
      return isRecord(cell) && cell.kind === "value" && typeof cell.value === "string" ? cell.value : "";
    });
  });
}

/** What the source held that the structure does not: counted, and listed when it may be structure the client wants. */
function removedFrom(sections: AppSection[]) {
  const counts = {
    conceptosConTexto: 0, conceptosDeRelleno: 0, celdasConTexto: 0, celdasDeRelleno: 0, imagenesConArchivo: 0, piesDeImagen: 0,
    notasDeTabla: 0, apuntes: 0, bloquesDelCalculo: 0, nombresDeRenglonConservados: 0,
  };
  const doubts: DoubtText[] = [];
  const doubt = (tipo: string, ubicacion: string, detalle: string, texto: unknown) => doubts.push({ tipo, ubicacion, detalle, texto });
  for (const section of sections) {
    const inSection = named("Sección", section.title);
    counts.apuntes += section.workingNotes?.length ?? 0;
    if (written(section.documentTitle)) doubt("Título del documento", inSection, "Nombre del documento en la banda de cada página.", section.documentTitle);
    for (const block of section.blocks) {
      const inBlock = `${inSection} › ${named("Bloque", block.title)}`;
      if (isGeneratedBlock(block)) {
        counts.bloquesDelCalculo += 1;
        continue;
      }
      if (written(block.valueTitle)) doubt("Título del recuadro del valor", inBlock, "Título escrito a mano en el recuadro del valor de la carátula.", block.valueTitle);
      if (block.headerData?.own?.length || written(block.headerData?.nombre) || written(block.headerData?.rfc)) counts.conceptosConTexto += 1;
      counts.piesDeImagen += block.coverImageCaptions?.length ?? 0;
      for (const container of [block, ...block.apartados]) {
        const at = container === block ? inBlock : `${inBlock} › ${named("Subbloque", container.title)}`;
        for (const concept of container.concepts) {
          const inConcept = `${at} › ${named("Concepto", concept.label)}`;
          if (concept.formulaDisplay) {
            if (written(concept.value) || written(concept.formulaDisplay.legend)) {
              doubt("Fórmula mostrada", inConcept, "Fórmula escrita como en un libro (y su leyenda «Donde: …»); no calcula.", { formula: concept.value, leyenda: concept.formulaDisplay.legend ?? "" });
            }
            continue;
          }
          if (!written(concept.value)) continue;
          if (isFiller(concept.value)) counts.conceptosDeRelleno += 1;
          else {
            counts.conceptosConTexto += 1;
            if (concept.type === "paragraph" || concept.type === "longText") {
              doubt(concept.type === "paragraph" ? "Párrafo" : "Texto largo", inConcept, `Texto fijo de ${concept.value.trim().length} caracteres (¿leyenda o redacción de la plantilla?).`, concept.value);
            }
          }
        }
        for (const table of container.tables) {
          const inTable = `${at} › ${named("Tabla", table.title)}`;
          const rows = tableRows(table);
          const cells = rows.flat().filter(written);
          const real = cells.filter((cell) => !isFiller(cell));
          counts.celdasConTexto += real.length;
          counts.celdasDeRelleno += cells.length - real.length;
          const realRows = rows.filter((row) => row.some((cell) => written(cell) && !isFiller(cell)));
          if (realRows.length) {
            const labelled = realRows.filter((row) => written(row[0]) && !isFiller(row[0])).length;
            doubt("Tabla con celdas escritas", inTable,
              `${realRows.length} de ${rows.length} renglones con texto en ${rows[0]?.length ?? 0} columnas; ${labelled} con texto en la primera columna, que se conserva como nombre del renglón (¿las demás celdas son de referencia?).`, rows);
          }
          const schema = isRecord(table.schema) ? table.schema : {};
          if (Array.isArray(schema.settingColumns) && schema.settingColumns.length) {
            doubt("Ajustes de un método", inTable, `${schema.settingColumns.length} columna(s) de ajustes del método (pesos, exponente, factores).`, rows);
          }
          if (Array.isArray(schema.notes) && schema.notes.length) {
            counts.notasDeTabla += schema.notes.length;
            doubt("Notas de tabla", inTable, `${schema.notes.length} nota(s) impresas con la tabla («Fuente: …»).`, schema.notes);
          }
        }
        for (const image of container.images) {
          if (written(image.src)) counts.imagenesConArchivo += 1;
          if (written(image.captionText) || image.captions?.length) counts.piesDeImagen += 1;
        }
      }
    }
  }
  return { counts, doubts };
}

/** Code points the PDF's fonts may not have: outside Latin-1 and basic Greek. */
const isUnusual = (codePoint: number) => codePoint > 0xff && !(codePoint >= 0x370 && codePoint <= 0x3ff);

const codeOf = (codePoint: number) => `U+${codePoint.toString(16).toUpperCase().padStart(4, "0")}`;

type Kept = { ubicacion: string; campo: string; texto: string };

/** Every text the structure keeps, with where it is. */
function keptTexts(sections: AppSection[]): Kept[] {
  const kept: Kept[] = [];
  const add = (ubicacion: string, value: unknown) => {
    for (const { path, text } of textsOf(value)) kept.push({ ubicacion, campo: path, texto: text });
  };
  for (const { blocks, ...section } of sections) {
    const inSection = named("Sección", section.title);
    add(inSection, section);
    for (const { apartados, ...block } of blocks) {
      const inBlock = `${inSection} › ${named("Bloque", block.title)}`;
      for (const container of [block, ...apartados] as Array<Omit<Block, "apartados"> | Apartado>) {
        const at = container === block ? inBlock : `${inBlock} › ${named("Subbloque", container.title)}`;
        const { concepts, tables, images, ...own } = container;
        add(at, own);
        for (const concept of concepts) add(`${at} › ${named("Concepto", concept.label)}`, concept);
        for (const table of tables) {
          const inTable = `${at} › ${named("Tabla", table.title)}`;
          const { columns, ...rest } = table;
          add(inTable, rest);
          (columns as unknown[]).forEach((column, index) => add(`${inTable} › Columna ${index + 1}`, isRecord(column) ? column : { name: column }));
        }
        for (const image of images) add(`${at} › ${named("Imagen", image.title)}`, image);
      }
    }
  }
  return kept;
}

/** Keys whose texts are ids, references and choices of a list of the code, not words on the page. */
const CODE_KEY = /(^|\.)(id|type|kind|key|rowId|columnId|tableId|apartadoId|conceptId|labelKey|valueKey|calculationKey|sourceFile|presetId|zoneId|expression|raw|[a-zA-Z]*Ids?)(\[\d+\])?$/;

/** What must never leave: an address, a file or a storage key anywhere in the structure. */
const FILE_LIKE = /(https?:|data:|blob:|s3:|\/api\/|\/uploads\/|amazonaws|\.(jpe?g|png|webp|gif|heic|pdf|kmz)\b)/i;

function countsOf(sections: AppSection[]) {
  const containers = sections.flatMap((section) => section.blocks.flatMap((block) => [block, ...block.apartados]));
  const tables = containers.flatMap((container) => container.tables);
  return {
    secciones: sections.length,
    seccionesVisibles: sections.filter((section) => section.enabled && !section.removed).length,
    seccionesOcultas: sections.filter((section) => !section.enabled && !section.removed).length,
    seccionesEliminadas: sections.filter((section) => section.removed).length,
    seccionesPropias: sections.filter((section) => section.custom).length,
    bloques: sections.reduce((total, section) => total + section.blocks.length, 0),
    subbloques: sections.reduce((total, section) => total + section.blocks.reduce((sum, block) => sum + block.apartados.length, 0), 0),
    conceptos: containers.reduce((total, container) => total + container.concepts.length, 0),
    conceptosConFormula: containers.reduce((total, container) => total + container.concepts.filter((concept) => concept.formula).length, 0),
    tablas: tables.length,
    columnas: tables.reduce((total, table) => total + table.columns.length, 0),
    lugaresDeImagen: containers.reduce((total, container) => total + container.images.length, 0),
  };
}

/* ================================================================== */
/*  Commands                                                           */
/* ================================================================== */

async function list(organization: number | null) {
  const rows = await prisma.plantillaAvaluo.findMany({
    where: activeTemplates(organization),
    orderBy: [{ IdOrganizacion: "asc" }, { SNombre: "asc" }],
    select: {
      UIdentificadorPublico: true, SNombre: true, IdOrganizacion: true,
      organizacion: { select: { SNombre: true } },
      versiones: versionInUse,
    },
  });
  if (!rows.length) throw new Error(organization ? `La organización ${organization} no tiene plantillas.` : "No hay plantillas de ningún despacho.");
  console.log(["org", "despacho", "id público", "versión", "secciones", "bloques", "datos", "imágenes", "nombre"].join("\t"));
  for (const row of rows) {
    const content = readDocumentTemplate(row.versiones[0]?.JConfiguracionGeneral);
    const sections = content?.sections ?? [];
    const { counts } = removedFrom(sections);
    console.log([
      row.IdOrganizacion, row.organizacion?.SNombre ?? "", row.UIdentificadorPublico, row.versiones[0]?.INumeroVersion ?? "-",
      content ? sections.length : "sin documento", sections.reduce((total, section) => total + section.blocks.length, 0),
      counts.conceptosConTexto + counts.conceptosDeRelleno + counts.celdasConTexto + counts.celdasDeRelleno > 0 ? "sí" : "no",
      counts.imagenesConArchivo, row.SNombre,
    ].join("\t"));
  }
}

async function exportTemplate(args: ReturnType<typeof parseArgs>) {
  const matches = await prisma.plantillaAvaluo.findMany({
    where: {
      ...activeTemplates(args.organization),
      ...(UUID.test(args.template) ? { UIdentificadorPublico: args.template } : { SNombre: args.template }),
    },
    select: { UIdentificadorPublico: true, SNombre: true, IdOrganizacion: true, versiones: versionInUse },
  });
  if (!matches.length) throw new Error(`No hay una plantilla con ese id público o ese nombre exacto${args.organization ? ` en la organización ${args.organization}` : ""}. Usa --listar.`);
  if (matches.length > 1) {
    throw new Error(`Hay ${matches.length} plantillas con ese nombre; usa el id público: ${matches.map((row) => `${row.UIdentificadorPublico} (org ${row.IdOrganizacion})`).join(", ")}`);
  }
  const [row] = matches;
  const stored = readDocumentTemplate(row.versiones[0]?.JConfiguracionGeneral);
  if (!stored) throw new Error("La versión en uso de esa plantilla no tiene un documento que se pueda leer.");

  const sections = withoutLeftovers(withRowNames(stored.sections, emptied(stored.sections)));
  const kept = keptTexts(sections);
  // Nothing that reads like a file or an address leaves, wherever it is: the export stops instead.
  // (`sourceFile` is the name the system gives the section in its registry, not a file.)
  const leaks = kept.filter((item) => FILE_LIKE.test(item.texto) && item.campo !== "sourceFile");
  if (leaks.length) {
    throw new Error(`La estructura conserva ${leaks.length} texto(s) que parecen un archivo o una dirección; no se exporta. Están en:\n${leaks.map((item) => `  ${item.ubicacion} (${item.campo})`).join("\n")}`);
  }
  const words = kept.filter((item) => !CODE_KEY.test(item.campo));
  const unusual = words.flatMap((item) => [...new Set([...item.texto].filter((character) => isUnusual(character.codePointAt(0)!)))].map((character) => ({
    caracter: character, codigo: codeOf(character.codePointAt(0)!), ubicacion: item.ubicacion, campo: item.campo, texto: item.texto,
  })));
  const { counts, doubts } = removedFrom(stored.sections);
  // The only cells the structure keeps written: the names of the rows.
  counts.nombresDeRenglonConservados = sections
    .flatMap((section) => section.blocks.flatMap((block) => [block, ...block.apartados]))
    .reduce((total, container) => total + container.tables.reduce((sum, table) => sum + tableRows(table).flat().filter(written).length, 0), 0);
  const fields: Record<string, number> = {};
  for (const item of words) {
    const field = item.campo.replace(/\[\d+\]/g, "[]");
    fields[field] = (fields[field] ?? 0) + 1;
  }

  const result = {
    exportacion: 1,
    origen: {
      nombre: row.SNombre,
      idPublico: row.UIdentificadorPublico,
      version: row.versiones[0]?.INumeroVersion ?? null,
      tipoDeBien: stored.propertyTypeKey ?? null,
      fecha: new Date().toISOString(),
    },
    reporte: {
      conteo: countsOf(sections),
      quitado: counts,
      porConsultar: doubts.map(({ texto: _text, ...item }) => item),
      caracteresRaros: unusual,
      textosConservadosPorCampo: fields,
    },
    plantilla: { format: stored.format, includeData: false, includeImages: false, sections },
  };
  const json = `${JSON.stringify(result, null, 2)}\n`;
  if (args.output) writeFileSync(args.output, json);
  else process.stdout.write(json);
  if (args.doubts) writeFileSync(args.doubts, `${JSON.stringify({ origen: result.origen, porConsultar: doubts }, null, 2)}\n`);

  const note = (text: string) => console.error(text);
  note(`«${row.SNombre}» (versión ${result.origen.version}): ${result.reporte.conteo.secciones} secciones, ${result.reporte.conteo.bloques} bloques, ${result.reporte.conteo.conceptos} conceptos.`);
  note(`Se quitó: ${counts.conceptosConTexto} conceptos con texto y ${counts.conceptosDeRelleno} de relleno, ${counts.celdasConTexto} celdas con texto (menos ${counts.nombresDeRenglonConservados} nombres de renglón, que se conservan) y ${counts.celdasDeRelleno} de relleno, ${counts.imagenesConArchivo} imágenes, ${counts.bloquesDelCalculo} bloques del cálculo.`);
  note(`Por consultar con el cliente: ${doubts.length}. Caracteres fuera de Latin-1 y griego en títulos: ${unusual.length}.`);
  if (args.output) note(`Estructura escrita en ${args.output}.`);
  if (args.doubts) note(`Textos por consultar escritos en ${args.doubts} (no va al repositorio).`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.list) return list(args.organization);
  if (!args.template) throw new Error("Falta --plantilla <id público | nombre exacto>, o --listar.");
  return exportTemplate(args);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
