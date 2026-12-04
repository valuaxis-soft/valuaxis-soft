import assert from "node:assert/strict";
import { test } from "node:test";
import { money } from "../src/features/valuations/calculation/generated-content";
import { DEFAULT_HOMOLOGATION_NOTE, FICHA_PHOTO_FRAMING, marketDocumentBlocks, marketPhotoBlocks, withGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { defaultMarketSettings, toMarketEngineInput, type ComparableDto, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { computeMarketApproach } from "../src/features/valuations/engine/market";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { ensureTableV2, getTableHeaderLayout } from "../src/features/valuations/services/table";

function comparable(reference: number, area: number, price: number): ComparableDto {
  return {
    id: `c-${reference}`, reference, location: `Comparable ${reference}`, area, price,
    landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null, notes: null,
    sourceName: "Altos 360", contactName: null, contactPhone: "348 249 3129", url: null, offerDate: null,
    photos: reference === 1 ? [{ id: "foto-1", title: "Fachada", url: "/organizaciones/x/foto-1.jpg" }] : [],
    factors: [{ type: "NEGOCIACION", value: 0.95, subjectRating: null, comparableRating: null, justification: null }],
  };
}

const villaToledo: ComparableDto = {
  ...comparable(1, 140, 1260000),
  location: "Calle Villa Toledo, Arandas, Jalisco.",
  landUse: "AU-I/CS-D (Área Urbana-Incorporada / Comercial y Servicios Distrital)",
  shape: "Regular", zone: "Calle Inferior", frontage: 8, depth: 17.5, topography: "Plano (<6%)", services: "Completos", offerDate: "2026-05-04",
};

const calculation: MarketCalculationDto = {
  settings: { ...defaultMarketSettings("TERRENO_VENTA"), subjectArea: 169.78, surfacePower: 6, adoptedUnitValue: 9000 },
  comparables: [villaToledo, comparable(2, 192.5, 2032590), comparable(3, 196.62, 2261130), comparable(4, 140, 1330000)],
  locked: false,
};

function compute(target: MarketCalculationDto) {
  const input = toMarketEngineInput(target);
  assert.ok(input.ok);
  return computeMarketApproach(input.input, DEFAULT_ENGINE_CONFIG);
}
const result = () => compute(calculation);

/** A generated table as the dictamen prints it: header groups, column names, rows of texts and the schema. */
function printed(table: TableContent) {
  const v2 = ensureTableV2(table);
  return {
    title: v2.title,
    groups: getTableHeaderLayout(v2).topRow.flatMap((cell) => (cell.kind === "group-title" ? [[cell.group.title, cell.colSpan]] : [])),
    columns: v2.columns.map((column) => column.name),
    rows: v2.rows.map((row) => v2.columns.map((column) => {
      const cell = row.cells[column.id];
      return cell?.kind === "value" ? cell.value : "";
    })),
    align: v2.columns.map((column) => v2.schema?.columnPresentation?.[column.id]?.align ?? "left"),
    schema: v2.schema,
  };
}
const boxRows = (table: TableContent, id: string) => printed(table).schema?.summaryBoxes?.find((box) => box.id === id)?.rows.map((row) => [row.label, row.value]);

const templateBlock = (id: string): Block => ({ id, title: id, sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images: [] });
const section = (blocks: Block[]): AppSection => ({ id: "mercadoVenta", label: "VII", title: "MERCADO", sourceFile: "", enabled: true, required: false, blocks });

test("the market page is one block with the comparables data and the homologation, as the appraiser's format", () => {
  const blocks = marketDocumentBlocks(calculation, result());
  assert.deepEqual(blocks.map((block) => [block.id, block.title]), [
    ["motor-mercado-terreno_venta-enfoque", "ENFOQUE COMPARATIVO DE MERCADO (TERRENOS EN VENTA)"],
  ]);
  const [data, homologation] = blocks[0].apartados;
  assert.deepEqual(blocks[0].apartados.map((apartado) => apartado.title), ["DATOS DE COMPARABLES (TERRENOS EN VENTA)", "HOMOLOGACIÓN (TERRENOS EN VENTA)"]);

  const characteristics = printed(data.tables[0]);
  // V9.4 (08:05): without the ID of the base, which is added as a datum of the card when wanted.
  assert.deepEqual(characteristics.columns, ["REF.", "UBICACIÓN", "USO DE SUELO", "CARACTERÍSTICAS"], "Ref., location, land use and characteristics, as the Excel (video 8.10, 11:13)");
  assert.deepEqual(characteristics.rows[0], [
    "1",
    "Calle Villa Toledo, Arandas, Jalisco.",
    "AU-I/CS-D (Área Urbana-Incorporada / Comercial y Servicios Distrital)",
    "USO DE SUELO: AU-I/CS-D ; FORMA: Regular ; ZONA: Calle Inferior ; FRENTE: 8.00 m ; FONDO: 17.50 m ; SUPERFICIE: 140.00 m² ; "
      + "TOPOGRAFÍA: Plano (<6%) ; SERVICIOS: Completos ; OFERTA: $1,260,000.00",
  ]);
  assert.equal(characteristics.rows[1][3], "SUPERFICIE: 192.50 m² ; OFERTA: $2,032,590.00", "what was not captured is left out");
  assert.equal(characteristics.schema?.hideCaption, true, "the table's name is not printed as a caption");

  const offers = printed(data.tables[1]);
  // The source, the phone and the contact apart, named as the card names them (video 8.9, 03:20: «esto no es contacto, es fuente»).
  assert.deepEqual(offers.columns, ["REF.", "FUENTE O PORTAL", "TELÉFONO", "CONTACTO", "FECHA DE LA OFERTA", "SUPERFICIE DE TERRENO (m²)", "OFERTA $ (TERRENO)", "$/m²"]);
  // The advertiser's name and phone print only when the appraiser includes them (matrix 1.5 bis): off by default.
  assert.deepEqual(offers.rows[0], ["1", "Altos 360", "—", "—", "04/05/2026", "140.00", "$ 1,260,000.00", "$ 9,000.00"]);
  const included = printed(marketDocumentBlocks(calculation, result(), { advertiserData: true })[0].apartados[0].tables[1]);
  assert.deepEqual(included.rows[0].slice(0, 3), ["1", "Altos 360", "348 249 3129"]);
  assert.equal(offers.rows[1][4], "—", "no offer date");
  // The editor sees the phone the card has, and says the dictamen does not print it (video 8.9, 00:01).
  const capture = printed(marketDocumentBlocks(calculation, result(), { capture: true })[0].apartados.find((apartado) => apartado.id.endsWith("-datos"))!.tables[1]);
  assert.equal(capture.rows[0][2], "348 249 3129");
  assert.match(JSON.stringify(capture.schema?.notes ?? []), /Incluir datos del anunciante/);
  assert.deepEqual(offers.align.slice(-2), ["right", "right"], "amounts are right-aligned");

  const table = printed(homologation.tables[0]);
  assert.deepEqual(table.columns, [
    "REF", "OFERTA $ (TERRENO)", "SUP. TERRENO (m²)", "Valor unitario $/m²",
    "Neg.", "Ubic.", "Sup.", "Zona", "Frente", "Uso", "FRe", "Valor Unitario Homologado $/m²",
  ]);
  assert.deepEqual(table.groups, [["FACTORES DE HOMOLOGACIÓN", 7]], "the factors and the resultant share one header");
  assert.equal(table.rows.length, 4);
  assert.deepEqual(table.rows[0].slice(0, 6), ["1", "$ 1,260,000.00", "140.00", "$ 9,000.00", "0.95", "1.00"]);
  assert.match(table.rows[0][11], /^\$ \d,\d{3}\.\d{2}$/);
});

test("the boxes of the homologation lead from the homologated values to the value of the approach", () => {
  const [, homologation] = marketDocumentBlocks(calculation, result())[0].apartados;
  const table = homologation.tables[0];
  const boxes = printed(table).schema?.summaryBoxes ?? [];
  assert.deepEqual(boxes.map((box) => [box.id, box.position, box.align]), [
    ["base", "top", "start"], ["sujeto", "bottom", "start"], ["dispersion", "bottom", "start"], ["valores", "bottom", "end"], ["valor", "bottom", "end"],
  ]);
  // Before and after homologating: the lowest and highest values and the dispersion of each, two decimals.
  const dispersion = boxRows(table, "dispersion") ?? [];
  assert.deepEqual(dispersion.map(([label]) => label), [
    "Mínimo de oferta ($/m²):", "Máximo de oferta ($/m²):", "Dispersión inicial:",
    "Mínimo homologado ($/m²):", "Máximo homologado ($/m²):", "Dispersión final:",
  ]);
  assert.match(dispersion[2][1], /^\d\.\d{2}$/);
  assert.match(dispersion[5][1], /^\d\.\d{2}$/);
  assert.deepEqual(boxes[0].rows, [
    { label: "Lote Tipo:", value: "—", mark: false },
    { label: "Lote Sujeto:", value: "169.78 m²", mark: true },
  ], "without a lote tipo the homologation is against the subject; the box gives both options, as the format");
  assert.deepEqual(boxRows(table, "sujeto"), [["Superficie del sujeto (m²):", "169.78 m²"]]);
  // The median prints beside the mean again (video 8.10, 00:16), then the value adopted.
  assert.match(boxRows(table, "valores")?.[1].join(" ") ?? "", /^Valor Mediana Homologado \(\$\/m²\): \$ \d,\d{3}\.\d{2}$/);
  assert.deepEqual(boxRows(table, "valores")?.[2], ["Valor homologado a utilizar ($/m²):", "$ 9,000.00"]);
  assert.match(boxRows(table, "valores")?.[0].join(" ") ?? "", /^Valor Prom\. Homologado \(\$\/m²\): \$ \d,\d{3}\.\d{2}$/);
  assert.deepEqual(boxRows(table, "valor"), [
    ["Superficie del sujeto:", "169.78 m²"],
    ["Subtotal:", "$ 1,528,020.00"],
    ["VALOR COMPARATIVO DE MERCADO (TERRENOS EN VENTA):", "$ 1,528,000.00"],
  ]);
  assert.equal(boxes[4].rows.at(-1)?.emphasis, "total", "the value of the approach is the dark bar");
  assert.deepEqual(printed(table).schema?.notes, [{ position: "table", text: DEFAULT_HOMOLOGATION_NOTE }], "no justification: only the legend, right under the table");
});

test("a lote tipo, an additional amount and the justification show only when captured", () => {
  const withLoteTipo: MarketCalculationDto = {
    ...calculation,
    settings: { ...calculation.settings, baseArea: 140, additionalAmount: 25000, justification: "Dentro del rango." },
  };
  const computed = compute(withLoteTipo);
  const table = marketDocumentBlocks(withLoteTipo, computed)[0].apartados[1].tables[0];
  assert.deepEqual(printed(table).schema?.summaryBoxes?.[0].rows, [
    { label: "Lote Tipo:", value: "140.00 m²", mark: true },
    { label: "Lote Sujeto:", value: "169.78 m²", mark: false },
  ]);
  const rows = boxRows(table, "valor") ?? [];
  // With a lote tipo the subject is not homologated here (9 Oct 2026): the subtotal is area × adopted value, as the book's T53.
  assert.deepEqual(rows.map(([label]) => label), [
    "Superficie del sujeto:", "Subtotal:", "Monto adicional a considerar:", "VALOR COMPARATIVO DE MERCADO (TERRENOS EN VENTA):",
  ]);
  assert.equal(rows[1][1], money(169.78 * computed.adoptedUnitValue));
  assert.equal(rows[2][1], "$ 25,000.00");
  assert.deepEqual(printed(table).schema?.notes, [
    { position: "table", text: DEFAULT_HOMOLOGATION_NOTE },
    { position: "table", justification: true, heading: true, text: "Justificación de los factores utilizados" },
    { position: "table", justification: true, text: "Dentro del rango." },
  ]);
});

test("rents and built properties use the same page with their own wording", () => {
  const rents: MarketCalculationDto = {
    settings: { ...defaultMarketSettings("INMUEBLE_RENTA"), subjectArea: 467.27, adoptedUnitValue: 30 },
    comparables: [comparable(1, 410, 9500), comparable(2, 400, 9000), comparable(3, 380, 8300), comparable(4, 350, 8000)],
    locked: false,
  };
  const [block] = marketDocumentBlocks(rents, compute(rents));
  assert.equal(block.id, "motor-mercado-inmueble_renta-enfoque");
  assert.equal(block.title, "MERCADO DE RENTAS (INMUEBLES EN RENTA)");
  assert.deepEqual(block.apartados.map((apartado) => apartado.title), ["DATOS DE COMPARABLES (INMUEBLES EN RENTA)", "HOMOLOGACIÓN (INMUEBLES EN RENTA)"]);
  assert.deepEqual(printed(block.apartados[0].tables[1]).columns.slice(-3), ["SUP. RENTABLE (m²)", "RENTA MENSUAL $", "$/m²/mes"]);
  assert.equal(printed(block.apartados[0].tables[1]).columns[4], "CONSERVACIÓN", "buildings give the conservation where land gives the date");
  const homologation = block.apartados[1].tables[0];
  assert.equal(printed(homologation).columns.at(-1), "Renta Unitaria Homologada $/m²/mes");
  assert.deepEqual(boxRows(homologation, "valores")?.at(-1), ["Renta homologada a utilizar ($/m²/mes):", "$ 30.00"]);
  assert.equal(boxRows(homologation, "valor")?.at(-1)?.[0], "RENTA MENSUAL ESTIMADA DEL SUJETO:");

  const built: MarketCalculationDto = { ...calculation, settings: { ...calculation.settings, comparableType: "INMUEBLE_VENTA" } };
  const [builtBlock] = marketDocumentBlocks(built, compute(built));
  assert.equal(builtBlock.title, "ENFOQUE COMPARATIVO DE MERCADO (INMUEBLES EN VENTA)");
  const builtOffers = printed(builtBlock.apartados.find((apartado) => apartado.title.startsWith("DATOS"))!.tables[1]);
  assert.equal(builtOffers.columns[4], "CONSERVACIÓN");
  assert.equal(builtOffers.rows[0][4], built.comparables[0].conservation ?? "—");
  assert.equal(boxRows(builtBlock.apartados[1].tables[0], "valor")?.at(-1)?.[0], "VALOR COMPARATIVO DE MERCADO (INMUEBLES EN VENTA):");
});

test("without a result the page keeps the data and shows its values at zero", () => {
  const pending = { ...calculation, settings: { ...calculation.settings, subjectArea: null } };
  const [block] = marketDocumentBlocks(pending, null);
  assert.equal(printed(block.apartados[1].tables[0]).rows[0][3], "—");
  // Not hidden (video 8.16, 07:21): the boxes are there, at zero.
  const boxes = printed(block.apartados[1].tables[0]).schema?.summaryBoxes ?? [];
  assert.equal(boxes.find((box) => box.id === "valor")?.rows.at(-1)?.value, "$ 0.00");
  // No comparables yet: the dictamen still shows the structure, with no rows (video 9.9, 12:38: «no me oculten nada»).
  const [empty] = marketDocumentBlocks({ ...calculation, comparables: [] }, null);
  assert.ok(empty, "no comparables, still its page");
  assert.ok(empty.apartados.some((apartado) => apartado.title.startsWith("DATOS")));
  assert.ok(empty.apartados.some((apartado) => apartado.title.startsWith("HOMOLOGACIÓN")));
});

test("a factor the appraiser renamed keeps its name in the homologation", () => {
  const renamed: MarketCalculationDto = {
    ...calculation,
    settings: { ...calculation.settings, factorSlots: [{ type: "NEGOCIACION", label: "Comercialización" }, { type: "SUPERFICIE", label: "Superficie" }] },
  };
  const table = printed(marketDocumentBlocks(renamed, compute(renamed))[0].apartados[1].tables[0]);
  assert.deepEqual(table.columns.slice(4, 7), ["Comercialización", "Sup.", "FRe"]);
  assert.deepEqual(table.groups, [["FACTORES DE HOMOLOGACIÓN", 3]]);
});

test("the generated blocks replace the template placeholders, only once there is content", () => {
  const placeholders = ["mercadoVenta-block-1", "mercadoVenta-block-2"];
  const untouched = section([templateBlock("mercadoVenta-block-1"), templateBlock("mercadoVenta-block-2"), templateBlock("nota-del-perito")]);
  assert.equal(withGeneratedBlocks(untouched, "TERRENO_VENTA", [], { placeholderIds: placeholders }), untouched, "sin comparables no cambia");

  const blocks = marketDocumentBlocks(calculation, result());
  const updated = withGeneratedBlocks(untouched, "TERRENO_VENTA", blocks, { placeholderIds: placeholders });
  assert.deepEqual(updated.blocks.map((block) => block.id), [...blocks.map((block) => block.id), "nota-del-perito"]);

  // Saved documents return block ids in lower case.
  const saved = section([templateBlock("mercadoventa-block-1"), templateBlock("nota-del-perito")]);
  const updatedSaved = withGeneratedBlocks(saved, "TERRENO_VENTA", blocks, { placeholderIds: ["mercadoVenta-block-1"] });
  assert.deepEqual(updatedSaved.blocks.map((block) => block.id), [...blocks.map((block) => block.id), "nota-del-perito"]);
});

test("a valuation saved with the former three blocks gets the page in their place, with nothing left behind", () => {
  const former = ["comparables", "homologacion", "resumen"].map((part) => templateBlock(`motor-mercado-terreno_venta-${part}`));
  const saved = section([templateBlock("introduccion"), ...former, templateBlock("nota-del-perito"), templateBlock("motor-mercado-inmueble_venta-comparables")]);
  const updated = withGeneratedBlocks(saved, "TERRENO_VENTA", marketDocumentBlocks(calculation, result()));
  assert.deepEqual(updated.blocks.map((block) => block.id), [
    "introduccion", "motor-mercado-terreno_venta-enfoque", "nota-del-perito", "motor-mercado-inmueble_venta-comparables",
  ], "the blocks of another comparable type wait for their own calculation");
  assert.equal(withGeneratedBlocks(updated, "TERRENO_VENTA", marketDocumentBlocks(calculation, result())), updated, "and the next calculation changes nothing");
});

test("a reloaded document with the same results is left as is, so opening a valuation does not mark it modified", () => {
  const blocks = marketDocumentBlocks(calculation, result());
  // Saving and reloading renumbers labels and returns the stored schema with its keys in another order.
  const stored = (table: TableContent) => {
    const v2 = ensureTableV2(table);
    const schema = v2.schema as unknown as Record<string, unknown>;
    return { ...v2, schema: JSON.parse(JSON.stringify(Object.fromEntries(Object.keys(schema).sort().reverse().map((key) => [key, schema[key]])))) } as unknown as TableContent;
  };
  const reloaded = section(blocks.map((block, index) => ({
    ...block,
    sectionLabel: `VII.${index + 1}`,
    apartados: block.apartados.map((apartado) => ({ ...apartado, id: apartado.id.toUpperCase(), tables: apartado.tables.map(stored) })),
  })));
  assert.equal(withGeneratedBlocks(reloaded, "TERRENO_VENTA", marketDocumentBlocks(calculation, result())), reloaded);

  const changed = { ...calculation, settings: { ...calculation.settings, adoptedUnitValue: 9500 } };
  const input = toMarketEngineInput(changed);
  assert.ok(input.ok);
  const next = withGeneratedBlocks(reloaded, "TERRENO_VENTA", marketDocumentBlocks(changed, computeMarketApproach(input.input, DEFAULT_ENGINE_CONFIG)));
  assert.notEqual(next, reloaded, "otro valor adoptado cambia el dictamen");
});

test("photos go to the annex after the appraiser's own blocks", () => {
  const annex = section([templateBlock("croquis")]);
  const photos = marketPhotoBlocks(calculation);
  assert.equal(photos[0].images.length, 1);
  const updated = withGeneratedBlocks(annex, "TERRENO_VENTA", photos, { kind: "fotos", position: "end" });
  assert.deepEqual(updated.blocks.map((block) => block.id), ["croquis", "motor-mercado-terreno_venta-fotos"]);
  // The photo block and the calculation blocks of the same type do not replace each other.
  const withCalculation = withGeneratedBlocks(updated, "TERRENO_VENTA", marketDocumentBlocks(calculation, result()));
  assert.ok(withCalculation.blocks.some((block) => block.id === "motor-mercado-terreno_venta-fotos"));
});

test("video 8.14: each comparable prints as a ficha, its main photo with its number, location, price, surface and observations", () => {
  const withData: MarketCalculationDto = {
    ...calculation,
    comparables: calculation.comparables.map((item, index) => ({
      ...item,
      notes: index === 0 ? "Esquina, frente a parque" : null,
      photos: [
        { id: `principal-${index}`, title: "Fachada", url: `/api/archivos/imagen?key=p${index}` },
        { id: `otra-${index}`, title: "Interior", url: `/api/archivos/imagen?key=o${index}` },
      ],
    })),
  };
  const [block] = marketPhotoBlocks(withData);
  assert.equal(block.images.length, withData.comparables.length, "one ficha per comparable, not one image per photo");
  const first = block.images[0];
  assert.equal(first.src, "/api/archivos/imagen?key=p0", "the first photo of its gallery");
  // Video 9.6, 15:58: every line under the photo, the number and location first.
  assert.ok(first.captions?.every((caption) => caption.position === "bottom"));
  const lines = first.captions?.map((caption) => caption.text) ?? [];
  assert.match(lines[0], new RegExp(`^C-${withData.comparables[0].reference} · `));
  const bottom = lines.join("\n");
  assert.match(bottom, /Precio: \$/);
  assert.match(bottom, /Superficie: .*m²/);
  assert.match(bottom, /Observaciones: Esquina, frente a parque/);
  assert.doesNotMatch(block.images[1].captions?.map((caption) => caption.text).join("\n") ?? "", /Observaciones/, "only when captured");
  // Without photos, no ficha.
  assert.deepEqual(marketPhotoBlocks({ ...calculation, comparables: calculation.comparables.map((item) => ({ ...item, photos: [] })) }), []);
});

test("V5.5-06: the «Encuadre» and «Zoom» of a comparable's photo print in the annex, and changing them rewrites it", () => {
  const annex = section([templateBlock("croquis")]);
  const plain = withGeneratedBlocks(annex, "TERRENO_VENTA", marketPhotoBlocks(calculation), { kind: "fotos", position: "end" });
  // Video 8.14: without a framing of its own, a ficha's photo fills its frame, centered (no white bars at its sides).
  assert.deepEqual(plain.blocks[1].images[0].framing, FICHA_PHOTO_FRAMING);
  const framing = { focus: { x: 50, y: 20 }, size: { fit: "cover" as const, scale: 140 } };
  const framed: MarketCalculationDto = {
    ...calculation,
    comparables: calculation.comparables.map((item) => (item.reference === 1 ? { ...item, photos: item.photos.map((photo) => ({ ...photo, framing })) } : item)),
  };
  const updated = withGeneratedBlocks(plain, "TERRENO_VENTA", marketPhotoBlocks(framed), { kind: "fotos", position: "end" });
  assert.notEqual(updated, plain, "a new framing rewrites the photo block");
  assert.deepEqual(updated.blocks[1].images[0].framing, framing);
});

test("the engine input skips incomplete comparables and explains what is missing", () => {
  assert.deepEqual(toMarketEngineInput({ ...calculation, settings: { ...calculation.settings, subjectArea: null } }), {
    ok: false,
    reason: "Captura la superficie del sujeto.",
  });
  const withDraft = { ...calculation, comparables: [...calculation.comparables, { ...comparable(5, 150, 0), price: null }] };
  const input = toMarketEngineInput(withDraft);
  assert.ok(input.ok);
  assert.equal(input.input.comparables.length, 4);
});

/* ------------------------------------------------------------------ */
/*  Captures of the appraiser's format                                 */
/* ------------------------------------------------------------------ */

test("the offer level is the first apartado, with an X on the option observed; without it the page is as before", () => {
  const withLevel: MarketCalculationDto = { ...calculation, settings: { ...calculation.settings, offerLevel: "MEDIA_BAJA" } };
  const [block] = marketDocumentBlocks(withLevel, result());
  assert.equal(block.id, "motor-mercado-terreno_venta-enfoque", "the block keeps its id");
  assert.deepEqual(block.apartados.map((apartado) => [apartado.id, apartado.title]), [
    ["motor-mercado-terreno_venta-enfoque-oferta", "TERRENOS SIMILARES EN VENTA"],
    ["motor-mercado-terreno_venta-enfoque-datos", "DATOS DE COMPARABLES (TERRENOS EN VENTA)"],
    ["motor-mercado-terreno_venta-enfoque-homologacion", "HOMOLOGACIÓN (TERRENOS EN VENTA)"],
  ]);
  // The books print the six options in two rows of three, each followed by its mark (B15:O16 of the sheet).
  const offer = printed(block.apartados[0].tables[0]);
  assert.deepEqual(offer.rows, [
    ["MUY ALTA", "(   )", "MEDIA", "(   )", "BAJA", "(   )"],
    ["ALTA", "(   )", "MEDIA BAJA", "( X )", "NULA", "(   )"],
  ]);
  assert.equal(offer.schema?.plain, true, "a grid of labels and marks: its header row is not printed");
  assert.deepEqual(offer.align, ["left", "center", "left", "center", "left", "center"]);
  assert.deepEqual(offer.schema?.notes, [{ position: "top", text: "Nivel de oferta observada durante la investigación de mercado de terrenos." }]);
  assert.equal(printed(block.apartados[1].tables[0]).schema?.plain, undefined, "the other tables keep their header");

  const titles = (target: MarketCalculationDto) => marketDocumentBlocks(target, result())[0].apartados.map((apartado) => apartado.title);
  assert.deepEqual(titles({ ...calculation, settings: { ...calculation.settings, offerLevel: null } }), titles(calculation));
  assert.equal(titles(calculation).length, 2, "not captured, not printed");

  const rents: MarketCalculationDto = { ...calculation, settings: { ...calculation.settings, comparableType: "INMUEBLE_RENTA", offerLevel: "NULA" } };
  const rentOffer = marketDocumentBlocks(rents, null)[0].apartados[0];
  assert.equal(rentOffer.title, "INMUEBLES SIMILARES EN RENTA");
  assert.deepEqual(printed(rentOffer.tables[0]).rows.map((row) => row.filter((cell) => cell.startsWith("("))), [
    ["(   )", "(   )", "(   )"],
    ["(   )", "(   )", "( X )"],
  ], "NULA is the last option of the second row");
});

test("the typical frontage and depth of the zone print beside the lote tipo, each only when captured", () => {
  const boxes = (settings: Partial<MarketCalculationDto["settings"]>, computed = true) => {
    const target = { ...calculation, settings: { ...calculation.settings, ...settings } };
    const table = marketDocumentBlocks(target, computed ? compute(target) : null)[0].apartados[1].tables[0];
    return printed(table).schema?.summaryBoxes ?? [];
  };
  const both = boxes({ baseArea: 140, typicalFrontage: 8, typicalDepth: 17.5 });
  assert.deepEqual(both.map((box) => [box.id, box.position, box.align]).slice(0, 3), [
    ["base", "top", "start"], ["zona", "top", "end"], ["sujeto", "bottom", "start"],
  ], "on the line of the lote tipo, to its right");
  assert.deepEqual(both[1].rows, [
    { id: "frente", label: "Frente tipo en la zona:", value: "8.00 m" },
    { id: "fondo", label: "Fondo tipo en la zona:", value: "17.50 m" },
  ]);
  assert.deepEqual(boxes({ baseArea: 140, typicalDepth: 20 })[1].rows, [{ id: "fondo", label: "Fondo tipo en la zona:", value: "20.00 m" }]);
  // Against the subject they are the subject's own.
  assert.deepEqual(boxes({ typicalFrontage: 7.5, typicalDepth: 22.6 })[1].rows, [
    { id: "frente", label: "Frente del sujeto:", value: "7.50 m" },
    { id: "fondo", label: "Fondo del sujeto:", value: "22.60 m" },
  ]);
  assert.deepEqual(boxes({ typicalFrontage: null, typicalDepth: null }), boxes({}), "empty, the boxes are the ones of before");
  assert.equal(boxes({}).some((box) => box.id === "zona"), false);
  assert.deepEqual(boxes({ typicalFrontage: 7, subjectArea: null }, false).map((box) => box.id), ["zona", "sujeto", "dispersion", "valores", "valor"], "they do not wait for the subject area");
});

test("fronts, the land use key, conservation and quality print where the format has them", () => {
  const rows = (comparables: ComparableDto[], type: MarketCalculationDto["settings"]["comparableType"] = "TERRENO_VENTA") =>
    // REF., UBICACIÓN, USO DE SUELO, CARACTERÍSTICAS (the ID of the base is no column since video 9.4).
    printed(marketDocumentBlocks({ ...calculation, settings: { ...calculation.settings, comparableType: type }, comparables }, null)[0].apartados[0].tables[0]).rows;
  const description = "Área Urbana-Incorporada / Comercial y Servicios Distrital";

  const [separate, legacy, keyOnly, plain] = rows([
    { ...villaToledo, frontCount: 2, landUseKey: "AU-I/CS-D", landUse: description },
    { ...villaToledo, frontCount: 1, landUseKey: "AU-I/CS-D" },
    { ...comparable(3, 100, 500000), landUseKey: "H-3", frontCount: null },
    { ...comparable(4, 100, 500000), landUse: "Habitacional" },
  ]);
  assert.equal(separate[2], `AU-I/CS-D (${description})`, "key and description");
  assert.match(separate[3], /^N\. FRENTES: 2 ; USO DE SUELO: AU-I\/CS-D ; FORMA: Regular ; /);
  assert.equal(legacy[2], villaToledo.landUse, "a description that already carries the key is not doubled");
  assert.match(legacy[3], /^N\. FRENTES: 1 ; USO DE SUELO: AU-I\/CS-D ; /);
  assert.deepEqual(keyOnly.slice(2), ["H-3", "USO DE SUELO: H-3 ; SUPERFICIE: 100.00 m² ; OFERTA: $500,000.00"]);
  assert.deepEqual(plain.slice(2), ["Habitacional", "USO DE SUELO: Habitacional ; SUPERFICIE: 100.00 m² ; OFERTA: $500,000.00"]);

  const [rent] = rows([{ ...comparable(1, 410, 9500), frontCount: 1, conservation: "Buena", quality: "Media" }], "INMUEBLE_RENTA");
  assert.equal(rent[3], "N. FRENTES: 1 ; SUP. RENTABLE: 410.00 m² ; CONSERVACIÓN: Buena ; CALIDAD: Media ; RENTA MENSUAL: $9,500.00");
});

test("the new captures do not reach the engine", () => {
  const captured: MarketCalculationDto = {
    ...calculation,
    settings: { ...calculation.settings, offerLevel: "ALTA", typicalFrontage: 8, typicalDepth: 17.5 },
    comparables: calculation.comparables.map((item) => ({ ...item, frontCount: 2, landUseKey: "H-3", conservation: "Buena", quality: "Media" })),
  };
  assert.deepEqual(toMarketEngineInput(captured), toMarketEngineInput(calculation));
});

test("a page regenerated after capturing the offer level replaces the one saved, in its place", () => {
  const saved = marketDocumentBlocks(calculation, result());
  const own = templateBlock("propio");
  const next = marketDocumentBlocks({ ...calculation, settings: { ...calculation.settings, offerLevel: "ALTA", typicalFrontage: 8 } }, result());
  const updated = withGeneratedBlocks(section([own, ...saved]), "TERRENO_VENTA", next);
  assert.deepEqual(updated.blocks.map((block) => block.id), ["propio", "motor-mercado-terreno_venta-enfoque"]);
  assert.equal(updated.blocks[1].apartados.length, 3);
  assert.equal(withGeneratedBlocks(updated, "TERRENO_VENTA", next), updated, "and then it is left as is");
});
