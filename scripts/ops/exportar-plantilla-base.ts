/**
 * Exports a firm's template as the structure of a base template of the
 * Provider (docs/VALUATION_SECTIONS.md, «Plantillas base del Proveedor»).
 * Read only: it writes nothing to the database.
 *
 * What leaves the server is the structure already emptied (Términos y
 * condiciones de uso 1.6: «sin información, imágenes, valores ni datos»): no
 * value, figure, image, caption, file address or storage key. Titles, column
 * headers, formats, widths, formulas that read other cells, page breaks,
 * hidden sections and the section's settings stay, and so do the few texts
 * that are structure too (base-template-kept-texts.ts): the names of the rows
 * of a table, the filler of dots, the short legends and what classifies a row.
 * The report lists each of them (`reporte.conservado`) and what was written
 * and emptied (`reporte.porConsultar`), to be read before the file goes up.
 *
 *   pnpm templates:export-base --listar [--org <id>]
 *   pnpm templates:export-base --plantilla <id público | nombre exacto> [--org <id>] [--salida <archivo>]
 *                              [--textos-dudosos <archivo>] [--conservar-marcas] [--conservar-notas]
 *
 * `--conservar-marcas` and `--conservar-notas` keep the marks «X» of a table
 * and the notes printed with it: sample values, kept only by a decision of
 * the operator, which the file records (`valoresDeMuestra`) and the report
 * counts. `--textos-dudosos` writes, in a file apart that never goes into the
 * repository, the texts of what `porConsultar` lists, to show them to the
 * client.
 *
 * Inside the production container: node --import tsx scripts/ops/exportar-plantilla-base.ts …
 */
import { writeFileSync } from "node:fs";

import { isGeneratedBlock } from "../../src/features/valuations/calculation/market-document";
import type { Apartado, AppSection, Block } from "../../src/features/valuations/model";
import { emptied } from "../../src/features/valuations/services/base-template-document";
import { isFiller, keptTextsOf, type KeptKind, type SampleValues } from "../../src/features/valuations/services/base-template-kept-texts";
import { readDocumentTemplate } from "../../src/features/valuations/services/document-template";
import { prisma } from "../../src/infrastructure/database/prisma-client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function parseArgs(argv: string[]) {
  const args = { list: false, template: "", organization: null as number | null, output: "", doubts: "", sample: { marks: false, notes: false } as SampleValues };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => argv[++index] ?? "";
    if (arg === "--listar") args.list = true;
    else if (arg === "--plantilla") args.template = next().trim();
    else if (arg === "--org") args.organization = Number.parseInt(next(), 10) || null;
    else if (arg === "--salida") args.output = next();
    else if (arg === "--textos-dudosos") args.doubts = next();
    else if (arg === "--conservar-marcas") args.sample.marks = true;
    else if (arg === "--conservar-notas") args.sample.notes = true;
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
/*  Report                                                             */
/* ================================================================== */

const written = (text: unknown): text is string => typeof text === "string" && text.trim() !== "";

type Doubt = { tipo: string; ubicacion: string; detalle: string };
type DoubtText = Doubt & { texto: unknown };
/** A text the structure keeps by the rule of base-template-kept-texts.ts, with the rule that keeps it. */
type KeptEntry = { regla: string; ubicacion: string; texto: string };

const RULES: Record<Exclude<KeptKind, "name" | "filler"> | "note", string> = {
  paragraph: "Párrafo corto sin cifras (leyenda)",
  type: "Clave en una columna «Tipo»",
  unit: "Unidad en una columna «Unidad»",
  mark: "Marca «X» (valor de muestra, por decisión del operador)",
  note: "Nota de tabla (valor de muestra, por decisión del operador)",
};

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

/**
 * What the source holds written: what the structure keeps of it, one by one
 * (the filler, counted by place), and what it does not, counted and listed
 * to be asked to the client.
 */
function reviewOf(sections: AppSection[], sample: SampleValues) {
  const counts = {
    conceptosConTexto: 0, conceptosDeRelleno: 0, celdasConTexto: 0, celdasDeRelleno: 0, marcasX: 0, imagenesConArchivo: 0, piesDeImagen: 0,
    notasDeTabla: 0, apuntes: 0, bloquesDelCalculo: 0,
  };
  const keptCounts = { nombresDeRenglon: 0, conceptosDeRelleno: 0, celdasDeRelleno: 0, parrafos: 0, clavesDeTipo: 0, unidades: 0, marcasX: 0, notasDeTabla: 0 };
  const kept: KeptEntry[] = [];
  const filler: Array<{ ubicacion: string; conceptos: number; celdas: number }> = [];
  const doubts: DoubtText[] = [];
  const doubt = (tipo: string, ubicacion: string, detalle: string, texto: unknown) => doubts.push({ tipo, ubicacion, detalle, texto });
  const keeps = keptTextsOf(sections, sample);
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
        const fillerHere = { ubicacion: at, conceptos: 0, celdas: 0 };
        for (const concept of container.concepts) {
          const inConcept = `${at} › ${named("Concepto", concept.label)}`;
          if (concept.formulaDisplay) {
            if (written(concept.value) || written(concept.formulaDisplay.legend)) {
              doubt("Fórmula mostrada", inConcept, "Fórmula escrita como en un libro (y su leyenda «Donde: …»); no calcula.", { formula: concept.value, leyenda: concept.formulaDisplay.legend ?? "" });
            }
            continue;
          }
          if (!written(concept.value)) continue;
          const rule = keeps.concept(concept);
          if (rule === "filler") {
            keptCounts.conceptosDeRelleno += 1;
            fillerHere.conceptos += 1;
          } else if (rule === "paragraph") {
            keptCounts.parrafos += 1;
            kept.push({ regla: RULES.paragraph, ubicacion: inConcept, texto: concept.value });
          } else if (isFiller(concept.value)) {
            counts.conceptosDeRelleno += 1;
            doubt("Relleno no conservado", inConcept, "Puntos en un concepto que no es de texto, que lee una fórmula, que escribe el cálculo o que está en el encabezado de la carátula.", concept.value);
          } else {
            counts.conceptosConTexto += 1;
            if (concept.type === "paragraph" || concept.type === "longText") {
              doubt(concept.type === "paragraph" ? "Párrafo" : "Texto largo", inConcept, `Texto fijo de ${concept.value.trim().length} caracteres${concept.type === "paragraph" ? ", largo o con cifras" : ""} (¿leyenda o redacción de la plantilla?).`, concept.value);
            }
          }
        }
        for (const table of container.tables) {
          const inTable = `${at} › ${named("Tabla", table.title)}`;
          const rows = tableRows(table);
          const keptCells = new Map<string, KeptKind>();
          for (const item of keeps.table(table)) {
            if (item.kind === "note") {
              keptCounts.notasDeTabla += 1;
              kept.push({ regla: RULES.note, ubicacion: inTable, texto: item.text });
              continue;
            }
            const cell = item.cell!;
            keptCells.set(`${cell.row}:${cell.column}`, item.kind);
            if (item.kind === "name") keptCounts.nombresDeRenglon += 1;
            else if (item.kind === "filler") {
              keptCounts.celdasDeRelleno += 1;
              fillerHere.celdas += 1;
            } else {
              keptCounts[item.kind === "type" ? "clavesDeTipo" : item.kind === "unit" ? "unidades" : "marcasX"] += 1;
              kept.push({ regla: RULES[item.kind], ubicacion: `${inTable} › renglón ${cell.row + 1}, columna ${cell.column + 1} («${cell.header}»)`, texto: item.text });
            }
          }
          const gone = { text: 0, filler: 0, marks: 0 };
          rows.forEach((row, rowIndex) => row.forEach((cell, column) => {
            if (!written(cell) || keptCells.has(`${rowIndex}:${column}`)) return;
            if (isFiller(cell)) gone.filler += 1;
            else if (/^[xX]$/.test(cell.trim())) gone.marks += 1;
            else gone.text += 1;
          }));
          counts.celdasConTexto += gone.text;
          counts.celdasDeRelleno += gone.filler;
          counts.marcasX += gone.marks;
          if (gone.text) {
            doubt("Tabla con celdas escritas", inTable,
              `${gone.text} celda(s) con texto vaciadas de ${rows.length} renglones en ${rows[0]?.length ?? 0} columnas (cifras, valores de muestra o tabla de referencia).`, rows);
          }
          if (gone.marks) doubt("Marcas «X»", inTable, `${gone.marks} marca(s) «X» vaciadas: son valores de muestra; se conservan con --conservar-marcas.`, rows);
          if (gone.filler) doubt("Relleno no conservado", inTable, `${gone.filler} celda(s) de puntos vaciadas: las lee una fórmula, las captura el cálculo de Costos o la tabla es de un método.`, rows);
          const schema = isRecord(table.schema) ? table.schema : {};
          if (Array.isArray(schema.settingColumns) && schema.settingColumns.length) {
            doubt("Ajustes de un método", inTable, `${schema.settingColumns.length} columna(s) de ajustes del método (pesos, exponente, factores).`, rows);
          }
          if (Array.isArray(schema.notes) && schema.notes.length && !sample.notes) {
            counts.notasDeTabla += schema.notes.length;
            doubt("Notas de tabla", inTable, `${schema.notes.length} nota(s) impresas con la tabla («Fuente: …») vaciadas: se conservan con --conservar-notas.`, schema.notes);
          }
        }
        if (fillerHere.conceptos + fillerHere.celdas) filler.push(fillerHere);
        for (const image of container.images) {
          if (written(image.src)) counts.imagenesConArchivo += 1;
          if (written(image.captionText) || image.captions?.length) counts.piesDeImagen += 1;
        }
      }
    }
  }
  return { counts, keptCounts, kept, filler, doubts };
}

/** The dashes, the bullet and the ellipsis a filler or a legend is written with: every font has them. */
const COMMON_PUNCTUATION: ReadonlySet<number> = new Set([0x2013, 0x2014, 0x2022, 0x2026]);

/** Code points the PDF's fonts may not have: outside Latin-1 and basic Greek. */
const isUnusual = (codePoint: number) => codePoint > 0xff && !(codePoint >= 0x370 && codePoint <= 0x3ff) && !COMMON_PUNCTUATION.has(codePoint);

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

/** What a kept text must never be: an email, an address, a phone or an amount (a file is told by FILE_LIKE). */
const SENSITIVE: Array<[string, RegExp]> = [
  ["correo", /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/],
  ["dirección web", /https?:|www\./i],
  ["teléfono", /(?:\d[\s().-]?){8,}/],
  ["importe", /\$\s*\d|\d{1,3}(?:,\d{3})+|\d+\.\d{2}\b|\bM\.\s?N\.|\bpesos\b/i],
  ["archivo", FILE_LIKE],
];

/** The written values and cells the structure keeps (names of rows, filler, legends, classifiers, marks, notes): the texts SENSITIVE looks at. */
function keptValues(sections: AppSection[]): Array<{ ubicacion: string; texto: string }> {
  const found: Array<{ ubicacion: string; texto: string }> = [];
  for (const section of sections) {
    for (const block of section.blocks) {
      for (const container of [block, ...block.apartados]) {
        const at = `${named("Sección", section.title)} › ${named(container === block ? "Bloque" : "Subbloque", container.title)}`;
        for (const concept of container.concepts) if (written(concept.value)) found.push({ ubicacion: `${at} › ${named("Concepto", concept.label)}`, texto: concept.value });
        for (const table of container.tables) {
          const inTable = `${at} › ${named("Tabla", table.title)}`;
          for (const cell of tableRows(table).flat().filter(written)) found.push({ ubicacion: inTable, texto: cell });
          const notes = isRecord(table.schema) && Array.isArray(table.schema.notes) ? table.schema.notes : [];
          for (const { text } of textsOf(notes)) found.push({ ubicacion: `${inTable} › nota`, texto: text });
        }
      }
    }
  }
  return found;
}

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
    const { counts, keptCounts } = reviewOf(sections, { marks: false, notes: false });
    console.log([
      row.IdOrganizacion, row.organizacion?.SNombre ?? "", row.UIdentificadorPublico, row.versiones[0]?.INumeroVersion ?? "-",
      content ? sections.length : "sin documento", sections.reduce((total, section) => total + section.blocks.length, 0),
      counts.conceptosConTexto + counts.conceptosDeRelleno + counts.celdasConTexto + counts.celdasDeRelleno + counts.marcasX + keptCounts.conceptosDeRelleno + keptCounts.celdasDeRelleno + keptCounts.parrafos > 0 ? "sí" : "no",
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

  const sections = emptied(stored.sections, args.sample);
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
  // Nor anything written that reads like a contact or an amount: a filler, a legend or a unit never does.
  const sensitive = keptValues(sections).flatMap((item) => SENSITIVE.filter(([, pattern]) => pattern.test(item.texto)).map(([kind]) => `  ${item.ubicacion}: parece ${kind}`));
  if (sensitive.length) {
    throw new Error(`La estructura conserva ${sensitive.length} texto(s) que parecen un correo, una dirección, un teléfono, un archivo o un importe; no se exporta. Están en:\n${sensitive.join("\n")}`);
  }
  const { counts, keptCounts, kept: keptByRule, filler, doubts } = reviewOf(stored.sections, args.sample);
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
    // The sample values kept by a decision of the operator; `emptied` reads it when the file is loaded.
    valoresDeMuestra: { marcas: args.sample.marks, notas: args.sample.notes },
    reporte: {
      conteo: countsOf(sections),
      quitado: counts,
      conservado: {
        conteo: keptCounts,
        porDecisionDelOperador: { marcasX: keptCounts.marcasX, notasDeTabla: keptCounts.notasDeTabla },
        textos: keptByRule,
        rellenoPorUbicacion: filler,
      },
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
  note(`Se quitó: ${counts.conceptosConTexto} conceptos con texto y ${counts.conceptosDeRelleno} de relleno, ${counts.celdasConTexto} celdas con texto, ${counts.celdasDeRelleno} de relleno y ${counts.marcasX} marcas «X», ${counts.notasDeTabla} notas de tabla, ${counts.imagenesConArchivo} imágenes, ${counts.bloquesDelCalculo} bloques del cálculo.`);
  note(`Se conservó: ${keptCounts.nombresDeRenglon} nombres de renglón, relleno de puntos en ${keptCounts.conceptosDeRelleno} conceptos y ${keptCounts.celdasDeRelleno} celdas, ${keptCounts.parrafos} párrafos cortos, ${keptCounts.clavesDeTipo} claves de tipo y ${keptCounts.unidades} unidades (cada uno en reporte.conservado).`);
  note(`Conservado por decisión del operador: ${keptCounts.marcasX} marcas «X» (${args.sample.marks ? "--conservar-marcas" : "sin --conservar-marcas"}), ${keptCounts.notasDeTabla} notas de tabla (${args.sample.notes ? "--conservar-notas" : "sin --conservar-notas"}).`);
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
