/**
 * Turns the cost calculation into the dictamen: one generated block in the
 * cost section, laid out as the appraiser's own format (A land, B
 * constructions, C special installations, D indirect costs, each with its
 * boxed value, and the physical value at the end). The tables of the
 * construction section are the capture of the types and the installations
 * (construction-capture.ts).
 */
import { demeritPreview, type CostApproachResult } from "../engine/costs";
import { effectiveUsefulLife } from "../engine/factors";
import { roundIfSet } from "../engine/rounding";
import type { Trace } from "../engine/trace";
import type { Apartado, Block, TableContent } from "../model";
import { ensureTableV2, type TableSummaryBox } from "../services/table";
import {
  LAND_FACTORS,
  LAND_FACTOR_SHORT_LABELS,
  costColumnsOf,
  costEngineConfig,
  conservationText,
  DEFAULT_EXTRA_VALUE_LABEL,
  costAdditionsOf,
  costHasCapture,
  effectiveConservation,
  extraFactorLabel,
  extraFactorsOf,
  landReferenceArea,
  type CostBoxAmount,
  type CostCalculationDto,
  type DemeritColumnsDto,
  type LandFigure,
  type RowFigure,
} from "./cost-types";
import type { FormulaCellPlace } from "../services/live-formulas";
import { factorDecimals } from "./calculation-precision";
import {
  EMPTY,
  figure,
  figureColumn,
  generatedApartado,
  generatedBlock,
  generatedColumnId,
  generatedRowIds,
  generatedTable,
  gridColumn,
  money,
  moneyColumn,
  percent,
  resultantColumn,
  squareMetres,
  textColumn,
  whole,
  type FormulaGrid,
  type GeneratedCell,
  type GeneratedFigure,
} from "./generated-content";
import { GENERATED_BLOCK_PREFIX } from "./market-document";

const PREFIX = `${GENERATED_BLOCK_PREFIX}costos-enfoque`;

/** «D) COSTOS INDIRECTOS»: its subbloque, deleted with the indirects it holds (video 8.16, 22:15). */
export const COST_INDIRECTS_APARTADO_ID = `${PREFIX}-indirectos`;

/** Template blocks of the cost section that the generated blocks stand in for. */
export const COST_TEMPLATE_BLOCK_IDS = [
  "costos-block-1-terreno",
  "costos-block-2-construcciones",
  "costos-block-3-instalaciones-especiales-elementos-accesorios-y-obras-complementarias",
  "costos-block-4-resumen-del-enfoque-de-costos",
];

const DEMERIT = "Factores de Demérito";
const NEW_VALUE = "Valor de Reposición Nuevo (VRN)";
const NET_VALUE = "Valor Neto de Reposición (VNR)";
/** Cons., Edad, "Otro" as the appraiser named it, the factors added after it and FRe, in bold. */
const demeritColumns = (columns: DemeritColumnsDto) => [
  ...["Cons.", "Edad", columns.other].map((name) => figureColumn(name, { group: DEMERIT })),
  ...columns.extra.map((_, index) => figureColumn(extraFactorLabel(columns, index), { group: DEMERIT })),
  resultantColumn("FRe", DEMERIT),
];
const INDIRECT_COLUMNS = [textColumn("Concepto"), figureColumn("Porcentaje"), moneyColumn("Base $"), moneyColumn("Importe $")];
/** A number as a formula writes it. */
const plainNumber = (value: number) => String(Number(value.toPrecision(12)));
const remainingLife = (usefulLife: number | null, age: number | null) =>
  (usefulLife !== null && age !== null ? whole(Math.max(usefulLife - age, 0)) : EMPTY);

/** The name an installation prints with in the cost approach: its own (unlinked) or the description. */
export const installationName = (row: { description: string; costName?: string | null }) => row.costName?.trim() || row.description;

/**
 * The block of the cost section. None while nothing is captured, unless the
 * structure is asked for; from then on the land, every construction and
 * every installation print as they are, at $0.00 while their value is empty
 * or zero (video 8.16, 06:50: «no porque tengan cero me deben de ocultar
 * esto… es parte de calcularlo y evidenciarlo»): only what the appraiser
 * hides is left out.
 *
 * `structure`: the page as the dictamen prints an approach that is in the
 * report, with its tables though data are missing (video 10.2, 12:39: «así
 * me falten datos… no quiero que me oculten las tablas»): A, B and C with
 * their rows, empty where nothing is captured yet, and the physical value.
 */
export function costDocumentBlocks(
  calculation: CostCalculationDto,
  result: CostApproachResult | null,
  trace: Trace | null,
  /** `capture`: the page as the editor captures in it, with the land and every construction though they have no value yet; never saved. */
  options: { capture?: boolean; structure?: boolean } = {},
): Block[] {
  const capture = Boolean(options.capture);
  // Captured or printed as structure, A, B and C are always on the page: where each is captured, and what it adds.
  const shape = capture || Boolean(options.structure);
  const capturedInstallations = calculation.installations;
  if ((!result || !trace) && !costHasCapture(calculation) && !shape) return [];
  const value = (key: string) => trace?.find(key)?.value;
  const input = (key: string, name: string) => {
    const found = trace?.find(key)?.inputs[name];
    return typeof found === "number" ? found : undefined;
  };
  const amount = (key: string) => money(value(key) ?? 0);
  const totals: CostApproachResult = result ?? { land: 0, constructions: 0, specialInstallations: 0, otherAssets: 0, indirects: 0, physicalValue: 0 };
  const columns = costColumnsOf(calculation.columns);
  // Factors with the decimals of the valuation (two unless it chose four).
  const decimals = factorDecimals(calculation.precision);
  const factor = (found: number | null | undefined) => figure(found, decimals);
  // Being captured, the Cons. cell holds what is written in it («Nuevo = 0.98»), so its column is as wide as that; printed, the factor.
  const consCell = (row: { conservation: number | null; conservationRating?: number | null; conservationState?: string | null }) =>
    (capture && row.conservationState && row.conservation !== null ? conservationText(row) : factor(effectiveConservation(row)));
  // An amount of a box written with the rounding the appraiser chose for it (none: as calculated).
  const boxAmount = (key: CostBoxAmount, found: number | undefined) => money(roundIfSet(found ?? 0, calculation.rounding?.boxes?.[key] ?? null));
  // Edad and FRe of a row that does not enter the calculation yet, as the calculation would give them.
  const config = costEngineConfig(calculation);
  const demeritOf = (
    key: string,
    row: CostCalculationDto["constructions"][number] | CostCalculationDto["installations"][number],
    table: DemeritColumnsDto,
  ) => {
    if (value(`${key}.vnrParcial`) !== undefined) return { age: value(`${key}.factorEdad`), resultant: value(`${key}.factorResultante`) };
    const extras = extraFactorsOf(row, table);
    const preview = demeritPreview({
      ref: row.ref, age: row.age, usefulLife: row.usefulLife, conservation: effectiveConservation(row), otherFactor: row.otherFactor,
      ...(row.ageFactor === null ? {} : { ageFactor: row.ageFactor }),
      ...(row.resultantFactor === null ? {} : { resultantFactor: row.resultantFactor }),
      ...(extras.length ? { extraFactors: extras } : {}),
    }, config);
    return { age: preview.ageFactor, resultant: preview.resultantFactor };
  };
  const apartados: Apartado[] = [];
  // Being captured, each figure goes with its decimals and the formula it is calculated with, for the appraiser to see and
  // write over (video 9.3, 25:08); the document keeps only what it prints.
  const fig = (text: string, found: number | null | undefined, more: Omit<GeneratedFigure, "text" | "value"> = {}): GeneratedCell =>
    (capture ? { text, value: found, ...more } : text);
  /** What is typed at a path: its formula, null for a plain number, nothing while the calculation's formula stands. */
  const typedAt = (path: string, typed: number | null | undefined): string | null | undefined =>
    calculation.formulas?.[path] ?? (typed === null || typed === undefined ? undefined : null);
  /** A datum captured: a number or a formula of the appraiser's. */
  const captured = (text: string, found: number | null | undefined, path: string) => fig(text, found, { typed: calculation.formulas?.[path] ?? null });
  const life = (row: { age: number | null; usefulLife: number | null }) => (row.usefulLife !== null && row.age !== null ? Math.max(row.usefulLife - row.age, 0) : null);
  /** Edad as the system computes it, with the life it takes when the age reached the useful one. */
  const ageFormula = (row: { age: number | null; usefulLife: number | null }, age: string, usefulLife: string) => {
    const extended = row.age !== null && row.usefulLife !== null && effectiveUsefulLife(row.age, row.usefulLife, config.ageFactor.extendUsefulLife) !== row.usefulLife;
    const formula = `1-(${age}#/${extended ? `(${age}#+1)` : `${usefulLife}#`})^${config.ageFactor.exponent}`;
    // With the useful life extended to age + 1 it never falls under its floor.
    return config.ageFactor.floor === null || config.ageFactor.extendUsefulLife ? `=${formula}` : `=MAX(${formula};${config.ageFactor.floor})`;
  };
  /** The demerit columns of a row, from the first of them (Cons.) at `start`. */
  const demeritFigures = (
    list: "constructions" | "installations", index: number, row: CostCalculationDto["constructions"][number] | CostCalculationDto["installations"][number],
    key: string, start: number, age: string, usefulLife: string,
  ): GeneratedCell[] => {
    const table = columns[list];
    const found = demeritOf(key, row, table);
    const at = (field: string) => `${list}.${index}.${field}`;
    const letters = [0, 1, 2, ...table.extra.map((_, position) => 3 + position)].map((place) => `${gridColumn(start + place)}#`);
    return [
      fig(consCell(row), effectiveConservation(row), { typed: null }),
      fig(factor(found.age), found.age, { typed: typedAt(at("ageFactor"), row.ageFactor), formula: ageFormula(row, age, usefulLife) }),
      captured(factor(row.otherFactor), row.otherFactor, at("otherFactor")),
      ...extraFactorsOf(row, table).map((extra, position) => captured(factor(extra), extra, at(`extraFactors.${position}`))),
      fig(factor(found.resultant), found.resultant, { typed: typedAt(at("resultantFactor"), row.resultantFactor), formula: `=${letters.join("*")}` }),
      captured(percent(row.completion), row.completion, at("completion")),
      captured(percent(row.undivided), row.undivided, at("undivided")),
    ];
  };
  /** An amount the calculation gives, by its step, with the figure typed over it. */
  const step = (key: string, formula: string, path: string, typed: number | undefined): GeneratedCell =>
    fig(amount(key), value(key), { formula, typed: typedAt(path, typed), step: key });
  /** The table of the items, for the formulas of the values below it. */
  const itemsGrid = (name: string, refs: string[], count: number): FormulaGrid => {
    const id = `${PREFIX}-tabla-${name}`;
    return { id, columnIds: Array.from({ length: count }, (_, index) => generatedColumnId(index)), rowIds: generatedRowIds(id, refs.length, refs) };
  };

  const land = calculation.land;
  const area = land.subjectArea ?? calculation.market.subjectArea ?? 0;
  // The land prints with its surface or its unit value, the other at zero while it is not there.
  if (area > 0 || (land.unitValue ?? 0) > 0 || shape) {
    const referenceArea = input("costos.terreno.factorSuperficie", "loteTipo") ?? area;
    const againstSubject = landReferenceArea(calculation).source === "subject";
    const group = "Factores de Homologación";
    apartados.push(generatedApartado(`${PREFIX}-terreno`, "A) TERRENO EN ESTUDIO", {
      tables: [generatedTable(`${PREFIX}-tabla-terreno`, "Terreno",
        [
          figureColumn("Fracción"), figureColumn("Superficie de Sujeto (m²)"), moneyColumn("Valor Unitario ($/m²)"),
          ...LAND_FACTORS.map((factor) => figureColumn(LAND_FACTOR_SHORT_LABELS[factor.key], { group })),
          resultantColumn("FRe", group),
          moneyColumn("Valor Unitario Neto $/m²"), moneyColumn("Valor Parcial $"),
        ],
        [[
          "I", captured(figure(area), area, "land.subjectArea"),
          captured(amount("costos.terreno.valorUnitario"), value("costos.terreno.valorUnitario"), "land.unitValue"),
          ...LAND_FACTORS.map((item) => {
            if (item.key !== "surface") return captured(factor(land.factors[item.key]), land.factors[item.key], `land.factors.${item.key}`);
            const surface = value("costos.terreno.factorSuperficie");
            const [over, under] = config.surfaceOrientation.costs === "reference-over-subject" ? [plainNumber(referenceArea), "B#"] : ["B#", plainNumber(referenceArea)];
            return fig(factor(surface), surface, {
              typed: typedAt("land.surfaceFactor", land.surfaceFactor),
              formula: againstSubject ? "=(B#/B#)^(1/" + plainNumber(land.surfacePower) + ")" : `=(${over}/${under})^(1/${plainNumber(land.surfacePower)})`,
            });
          }),
          fig(factor(value("costos.terreno.factorResultante")), value("costos.terreno.factorResultante"), {
            typed: typedAt("land.resultantFactor", land.resultantFactor),
            formula: `=${LAND_FACTORS.map((_, index) => `${gridColumn(3 + index)}#`).join("*")}`,
          }),
          step("costos.terreno.valorUnitarioNeto", `=${gridColumn(3 + LAND_FACTORS.length)}#*C#`, "land.figures.netUnit", land.figures?.netUnit),
          step("costos.terreno.valorParcial", `=${gridColumn(4 + LAND_FACTORS.length)}#*B#`, "land.figures.value", land.figures?.value),
        ]],
        { summaryBoxes: [
          // Homologated against the subject (no lote tipo), the measure is the subject's and says so.
          { id: "lote-tipo", position: "top", align: "start", rows: [{ label: againstSubject ? "Lote Sujeto:" : "Lote Tipo:", value: squareMetres(referenceArea) }] },
          { id: "valor-mercado", position: "top", align: "end", rows: [{ label: "Valor comparativo de Mercado ($/m²):", value: boxAmount("landMarket", value("costos.terreno.valorUnitario")) }] },
          { id: "superficie", position: "bottom", align: "start", rows: [{ label: "Superficie valuada:", value: squareMetres(area) }] },
          { id: "medio", position: "bottom", align: "center", rows: [{ label: "Valor Unitario Medio ($/m²):", value: boxAmount("landMean", value("costos.terreno.valorUnitarioNeto")) }] },
          { id: "valor", position: "bottom", align: "end", rows: [{ label: "A) Valor del Terreno:", value: money(totals.land), emphasis: "strong" }] },
        ] })],
    }));
  }

  const constructions = calculation.constructions;
  // Being captured, B) is always on the page, with no row yet: it is where a construction is added (video 8.14, 42:27:
  // «me desaparecieron… B», the page showed only A and C while the valuation had no construction type). Its rows print
  // with or without their unit value (video 8.16, 06:48: B vanished while it was empty).
  if (constructions.length || shape) {
    const builtArea = constructions.reduce((sum, row) => sum + (row.area ?? 0), 0);
    const type = [figureColumn("Ref."), textColumn("Tipo de Construcción"), figureColumn("Superficie Construida (m²)")];
    apartados.push(generatedApartado(`${PREFIX}-construcciones`, "B) CONSTRUCCIONES", {
      tables: [
        generatedTable(`${PREFIX}-tabla-construcciones-tipos`, "Tipos de construcción",
          [
            ...type, figureColumn("Edad"), figureColumn("Vida útil"), figureColumn("Vida remanente"),
            ...demeritColumns(columns.constructions), figureColumn("Grado de terminación"), figureColumn("Indiviso"),
          ],
          constructions.map((row, index) => [
            row.ref, row.description || EMPTY, captured(figure(row.area), row.area, `constructions.${index}.area`),
            captured(whole(row.age), row.age, `constructions.${index}.age`), captured(whole(row.usefulLife), row.usefulLife, `constructions.${index}.usefulLife`),
            fig(remainingLife(row.usefulLife, row.age), life(row), { formula: "=MAX(E#-D#;0)" }),
            ...demeritFigures("constructions", index, row, `costos.construcciones.${row.ref}`, 6, "D", "E"),
          ]),
          { rowKeys: constructions.map((row) => row.ref) }),
        generatedTable(`${PREFIX}-tabla-construcciones-valores`, "Valor de las construcciones",
          [
            ...type,
            moneyColumn("Valor Unit. $", NEW_VALUE), moneyColumn("Valor Parcial VRN $", NEW_VALUE),
            resultantColumn("Factor Resultante"),
            moneyColumn("Valor Unit. $", NET_VALUE), moneyColumn("Valor Parcial VNR $", NET_VALUE),
          ],
          constructions.map((row, index) => {
            const key = `costos.construcciones.${row.ref}`;
            const resultant = demeritOf(key, row, columns.constructions).resultant;
            const typed = (name: "vrn" | "netUnit" | "vnr") => [`constructions.${index}.figures.${name}`, row.figures?.[name]] as const;
            return [
              row.ref, row.description || EMPTY, fig(figure(row.area), row.area, { formula: "=tipos!C#" }),
              captured(money(row.unitReplacementCost ?? 0), row.unitReplacementCost ?? 0, `constructions.${index}.unitReplacementCost`),
              step(`${key}.vrnParcial`, "=D#*C#", ...typed("vrn")),
              fig(factor(resultant), resultant, { formula: `=tipos!${gridColumn(9 + columns.constructions.extra.length)}#` }),
              step(`${key}.vnrUnitario`, "=F#*D#", ...typed("netUnit")),
              step(`${key}.vnrParcial`, `=G#*C#*tipos!${gridColumn(10 + columns.constructions.extra.length)}#*tipos!${gridColumn(11 + columns.constructions.extra.length)}#`, ...typed("vnr")),
            ];
          }),
          { rowKeys: constructions.map((row) => row.ref), formulaTables: { tipos: itemsGrid("construcciones-tipos", constructions.map((row) => row.ref), 12 + columns.constructions.extra.length) }, summaryBoxes: [
            { id: "subtotal", position: "bottom", align: "end", rows: [{ label: "Subtotal:", value: boxAmount("constructionsSubtotal", input("costos.construcciones.valor", "subtotal") ?? totals.constructions) }] },
            { id: "superficie", position: "bottom", align: "start", rows: [{ label: "Superficie valuada:", value: squareMetres(builtArea) }] },
            { id: "medio", position: "bottom", align: "center", rows: [{ label: "Valor Unitario Medio ($/m²):", value: boxAmount("constructionsMean", value("costos.construcciones.valorUnitarioMedio")) }] },
            { id: "valor", position: "bottom", align: "end", rows: [{ label: "B) Valor de las Construcciones:", value: money(totals.constructions), emphasis: "strong" }] },
          ] }),
      ],
    }));
  }

  // An installation that does not enter the calculation yet prints what it has: its Edad and FRe as the calculation would give them, and its values at zero.
  const installations = capturedInstallations;
  const valued = installations.filter((row) => value(`costos.instalaciones.${row.ref}.vnrParcial`) !== undefined);
  // C) too, empty: a land valuation without constructions still has its bardas, mallas or pozos (video 10.2, 07:16).
  if (installations.length || shape) {
    const demerit = (row: (typeof installations)[number]) => demeritOf(`costos.instalaciones.${row.ref}`, row, columns.installations);
    const extraCount = columns.installations.extra.length;
    const totalNewValue = valued.reduce((sum, row) => sum + (value(`costos.instalaciones.${row.ref}.vrnParcial`) ?? 0), 0);
    const item = [figureColumn("P/C"), figureColumn("Ref."), textColumn("Descripción"), figureColumn("Unidad"), figureColumn("Cant.")];
    const itemCells = (row: (typeof installations)[number]) => [row.share, row.ref, installationName(row) || EMPTY, row.unit || EMPTY, figure(row.quantity)];
    apartados.push(generatedApartado(`${PREFIX}-instalaciones`, "C) INSTALACIONES ESPECIALES, ELEMENTOS ACCESORIOS Y OBRAS COMPLEMENTARIAS (IE, EA, OC)", {
      tables: [
        generatedTable(`${PREFIX}-tabla-instalaciones-partidas`, "Partidas de instalaciones especiales",
          [
            ...item, figureColumn("Edad"), figureColumn("Vida útil"), figureColumn("Vida remanente"),
            ...demeritColumns(columns.installations), figureColumn("Grado de terminación"), figureColumn("Indiviso"),
          ],
          installations.map((row, index) => [
            ...itemCells(row).slice(0, 4), captured(figure(row.quantity), row.quantity, `installations.${index}.quantity`),
            captured(whole(row.age), row.age, `installations.${index}.age`), captured(whole(row.usefulLife), row.usefulLife, `installations.${index}.usefulLife`),
            fig(remainingLife(row.usefulLife, row.age), life(row), { formula: "=MAX(G#-F#;0)" }),
            ...demeritFigures("installations", index, row, `costos.instalaciones.${row.ref}`, 8, "F", "G"),
          ]),
          { rowKeys: installations.map((row) => row.ref) }),
        generatedTable(`${PREFIX}-tabla-instalaciones-valores`, "Valor de las instalaciones especiales",
          [
            ...item,
            moneyColumn("Valor Unit. $", NEW_VALUE), moneyColumn("Valor Parcial VRN $", NEW_VALUE),
            resultantColumn("F. Result."),
            moneyColumn("Valor Unit. $", NET_VALUE), moneyColumn("Valor Parcial VNR $", NET_VALUE),
          ],
          installations.map((row, index) => {
            const key = `costos.instalaciones.${row.ref}`;
            const typed = (name: "vrn" | "netUnit" | "vnr") => [`installations.${index}.figures.${name}`, row.figures?.[name]] as const;
            return [
              ...itemCells(row).slice(0, 4), fig(figure(row.quantity), row.quantity, { formula: "=partidas!E#" }),
              captured(money(row.unitReplacementCost ?? 0), row.unitReplacementCost ?? 0, `installations.${index}.unitReplacementCost`),
              step(`${key}.vrnParcial`, "=E#*F#", ...typed("vrn")),
              fig(factor(demerit(row).resultant), demerit(row).resultant, { formula: `=partidas!${gridColumn(11 + extraCount)}#` }),
              step(`${key}.vnrUnitario`, "=H#*F#", ...typed("netUnit")),
              step(`${key}.vnrParcial`, `=I#*E#*partidas!${gridColumn(13 + extraCount)}#*partidas!${gridColumn(12 + extraCount)}#`, ...typed("vnr")),
            ];
          }),
          { rowKeys: installations.map((row) => row.ref), formulaTables: { partidas: itemsGrid("instalaciones-partidas", installations.map((row) => row.ref), 14 + extraCount) }, summaryBoxes: [
            // The total of the VRN column, then the sums and the VNR, as the appraiser's book (video 8.7, 11:55).
            {
              id: "vrn",
              position: "bottom",
              align: "center",
              rows: [{ id: "total", label: "Valor de Reposición Nuevo (V.R.N.):", value: boxAmount("newValue", totalNewValue) }],
            },
            {
              id: "sumas",
              position: "bottom",
              align: "end",
              // Their ids are their places of before, so a label the appraiser renamed stays on its row.
              rows: [
                { id: "0", label: "Suma Privativa (P):", value: boxAmount("privateSum", value("costos.instalaciones.privativas")) },
                { id: "1", label: "Suma Común (C):", value: boxAmount("commonSum", value("costos.instalaciones.comunes")) },
                { id: "2", label: "Valor Neto de Reposición (V.N.R.):", value: boxAmount("netValue", input("costos.instalaciones.valor", "subtotal") ?? totals.specialInstallations) },
              ],
            },
            {
              id: "valor",
              position: "bottom",
              align: "end",
              rows: [{
                label: "C) Valor de Instalaciones Especiales, Elementos Accesorios y Obras Complementarias:",
                value: money(totals.specialInstallations),
                emphasis: "strong",
              }],
            },
          ] }),
      ],
    }));
  }

  // The engine numbers the indirects it receives: the rows with a concept and a percentage. The others print after them, at zero.
  const entersIndirects = (row: (typeof calculation.indirects)[number]) => Boolean(row.concept.trim()) && (row.percentage ?? 0) > 0;
  const valuedIndirects = calculation.indirects.filter(entersIndirects);
  const pendingIndirects = calculation.indirects.filter((row) => !entersIndirects(row) && (capture || row.concept.trim() !== ""));
  const hasIndirects = valuedIndirects.length + pendingIndirects.length > 0;
  if (hasIndirects) {
    const base = (row: (typeof calculation.indirects)[number]) => row.base || totals.constructions + totals.specialInstallations;
    // Without a base of its own, on B and C: the sums of their values while nothing rounds them.
    const values = (name: string, refs: string[], count: number) => itemsGrid(name, refs, count);
    const indirectTables = {
      construcciones: values("construcciones-valores", constructions.map((row) => row.ref), 8),
      instalaciones: values("instalaciones-valores", installations.map((row) => row.ref), 10),
    };
    const partSum = (digits: number | null, formula: string) => (digits === null ? formula : `REDONDEAR(${formula};${digits})`);
    const indirectsBase = `=${[
      ...(constructions.length ? [partSum(config.rounding.costs.constructions, `SUMA(construcciones!H1:H${constructions.length})`)] : []),
      ...(installations.length ? [partSum(config.rounding.costs.installations, `SUMA(instalaciones!J1:J${installations.length})`)] : []),
    ].join("+") || "0"}`;
    // Letter D and the wording of the appraiser's TCH book ("D) Costos Indirectos"); the table prints here, not in an annex.
    apartados.push(generatedApartado(COST_INDIRECTS_APARTADO_ID, "D) COSTOS INDIRECTOS", {
      tables: [generatedTable(`${PREFIX}-tabla-indirectos`, "Indirectos", INDIRECT_COLUMNS,
        [
          ...valuedIndirects.map((row, index) => {
            const key = `costos.indirectos.${index + 1}`;
            const path = `indirects.${calculation.indirects.indexOf(row)}`;
            return [
              row.concept, captured(percent(row.percentage ?? 0, 2), row.percentage, `${path}.percentage`),
              fig(money(input(key, "base") ?? base(row)), input(key, "base") ?? base(row), { typed: typedAt(`${path}.base`, row.base), formula: indirectsBase }),
              step(key, "=B#*C#", `${path}.figures.amount`, row.figures?.amount),
            ];
          }),
          ...pendingIndirects.map((row) => {
            const path = `indirects.${calculation.indirects.indexOf(row)}`;
            return [
              row.concept, captured(percent(row.percentage ?? 0, 2), row.percentage, `${path}.percentage`),
              fig(money(base(row)), base(row), { typed: typedAt(`${path}.base`, row.base), formula: indirectsBase }), money(0),
            ];
          }),
        ],
        { formulaTables: indirectTables, summaryBoxes: [{ id: "valor", position: "bottom", align: "end", rows: [{ label: "D) Costos Indirectos:", value: money(totals.indirects), emphasis: "strong" }] }] })],
    }));
  }

  // The physical value closes the page, under the last table, with the parts it adds up.
  const last = apartados.at(-1);
  if (!last) return [];
  // A, B and C are always listed, with what each one adds (zero when there is none), and D when there are
  // indirects: the sum reads as the appraiser's book, and a part missing shows (video 8.14, 43:08: «valor del terreno, valor de las
  // construcciones y valor de las instalaciones»; the sum said A+C and nobody saw that B was not there).
  // Being captured, one just added is a row of the box too, at zero: its amount is written there (video 9.2, 14:20: «otro valor, aquí yo lo estoy viendo, pero acá no»).
  const additions = capture
    ? (calculation.columns?.extraValues ?? []).map((item) => ({ ...item, label: item.label.trim() || DEFAULT_EXTRA_VALUE_LABEL, amount: item.amount ?? 0 }))
    : costAdditionsOf(calculation.columns);
  const parts = [
    { letter: "A", label: "A) Valor del Terreno:", amount: totals.land },
    { letter: "B", label: "B) Valor de las Construcciones:", amount: totals.constructions },
    { letter: "C", label: "C) Valor de Instalaciones Especiales:", amount: totals.specialInstallations },
    ...(hasIndirects ? [{ letter: "D", label: "D) Costos Indirectos:", amount: totals.indirects }] : []),
    // The values the appraiser added, each with the next letter (E, F…), as lines of the same summary that the sum adds.
    ...additions.map((item, index) => {
      const letter = String.fromCharCode("E".charCodeAt(0) + index);
      return { letter, label: `${letter}) ${item.label.replace(/:$/, "")}:`, amount: item.amount, id: costExtraValueRowId(item.id) };
    }),
  ];
  // The part whose own box closes the same table is written once, here, with the wording of its own box («C) Valor de
  // Instalaciones Especiales, Elementos Accesorios y Obras Complementarias:», as N65 of his book).
  const lastTable = last.tables.at(-1);
  const folded = lastTable ? ensureTableV2(lastTable).schema?.summaryBoxes?.find((box) => box.id === PART_BOX)?.rows[0]?.label : undefined;
  const foldedLetter = ({ [`${PREFIX}-terreno`]: "A", [`${PREFIX}-construcciones`]: "B", [`${PREFIX}-instalaciones`]: "C", [COST_INDIRECTS_APARTADO_ID]: "D" } as Record<string, string>)[last.id];
  const closing: TableSummaryBox = {
    id: COST_PHYSICAL_VALUE_BOX,
    position: "bottom",
    align: "end",
    rows: [
      // Every part the sum adds is a row of the box, in order: the label «(A+B+C+D)» lists what the rows show
      // (QA of video 8.14, 43:08: B at $0 was left out under «(A+B+C)», and D never showed although it was added).
      ...parts.map((part) => ({
        id: "id" in part ? part.id : part.letter,
        label: folded && part.letter === foldedLetter ? folded : part.label,
        value: money(part.amount),
        // Every concluded value in bold, its label and its figure (video 8.16, 08:47).
        emphasis: "bold" as const,
      })),
      // As the appraiser's current book closes the page (Bugambilias, video of 20 Oct 2026; REAL_ARANDAS).
      { id: "total", label: `VALOR FÍSICO DE REPOSICIÓN (${parts.map((part) => part.letter).join("+")}):`, value: money(totals.physicalValue), emphasis: "total" },
    ],
  };
  // Each part once, as his TCH book closes the page (VI. ENF. COSTOS: N65 C), N67 D), N69 VALOR FÍSICO (A+B+C+D)):
  // the own box of the part that closes the last table folds into the physical value as its row, not printed
  // beside it again (video 8.7, 11:40: «me muestran C y luego otra vez C»).
  const closed = { ...last, tables: last.tables.map((item, index) => (index === last.tables.length - 1 ? withSummaryBox(withoutPartBox(item), closing) : item)) };
  return [generatedBlock(PREFIX, "ENFOQUE FÍSICO O DE COSTOS", { apartados: [...apartados.slice(0, -1), closed] })];
}

/** The box of the physical value, under the last table of the page. */
export const COST_PHYSICAL_VALUE_BOX = "valor-fisico";

/** The row of the physical value's box that prints a value the appraiser added. */
export const costExtraValueRowId = (id: string) => `extra-${id}`;

/** The table of the page whose boxes close it with the physical value; null while there is none. */
export function costPhysicalValueTable(blocks: Block[]): string | null {
  for (const block of blocks) {
    for (const apartado of block.apartados) {
      for (const item of apartado.tables) {
        if (ensureTableV2(item).schema?.summaryBoxes?.some((box) => box.id === COST_PHYSICAL_VALUE_BOX)) return item.id;
      }
    }
  }
  return null;
}

/**
 * The place of each captured indirect in the table of the page being
 * captured: the ones that enter the calculation first, as it numbers them,
 * then the ones still being written. Each item is the index of the indirect.
 */
export function costIndirectOrder(indirects: Array<{ concept: string; percentage: number | null }>): number[] {
  const enters = (row: { concept: string; percentage: number | null }) => Boolean(row.concept.trim()) && (row.percentage ?? 0) > 0;
  const indexes = indirects.map((_, index) => index);
  return [...indexes.filter((index) => enters(indirects[index])), ...indexes.filter((index) => !enters(indirects[index]))];
}

/**
 * Where each datum the cost approach captures sits in the tables of its page
 * (the table and the column the calculation writes it in), so the editor
 * captures it there. Kept beside the columns above: they are the same ones.
 */
export function costCaptureColumns(columns: { constructions: DemeritColumnsDto; installations: DemeritColumnsDto }) {
  const table = (name: string) => `${PREFIX}-tabla-${name}`;
  /** Cons., Edad, Otro, the factors added, FRe, Grado de terminación and Indiviso, from the first of them. */
  const demerit = (start: number, extra: number) => ({
    conservation: generatedColumnId(start),
    ageFactor: generatedColumnId(start + 1),
    otherFactor: generatedColumnId(start + 2),
    extraFactors: Array.from({ length: extra }, (_, index) => generatedColumnId(start + 3 + index)),
    resultantFactor: generatedColumnId(start + 3 + extra),
    completion: generatedColumnId(start + 4 + extra),
    undivided: generatedColumnId(start + 5 + extra),
  });
  const rowsOf = (name: string) => (keys: string[]) => generatedRowIds(table(name), keys.length, keys);
  return {
    land: {
      table: table("terreno"),
      row: generatedRowIds(table("terreno"), 1)[0],
      subjectArea: generatedColumnId(1),
      unitValue: generatedColumnId(2),
      factors: Object.fromEntries(LAND_FACTORS.map((factor, index) => [factor.key, generatedColumnId(3 + index)])) as Record<(typeof LAND_FACTORS)[number]["key"], string>,
      resultantFactor: generatedColumnId(3 + LAND_FACTORS.length),
      figures: { netUnit: generatedColumnId(4 + LAND_FACTORS.length), value: generatedColumnId(5 + LAND_FACTORS.length) } satisfies Record<LandFigure, string>,
    },
    constructions: {
      table: table("construcciones-tipos"),
      rows: rowsOf("construcciones-tipos"),
      ref: generatedColumnId(0),
      // The type's own data, written here as in INF. CONSTRUCCIÓN (video 8.14, 43:20).
      description: generatedColumnId(1),
      area: generatedColumnId(2),
      age: generatedColumnId(3),
      usefulLife: generatedColumnId(4),
      ...demerit(6, columns.constructions.extra.length),
    },
    constructionValues: { table: table("construcciones-valores"), rows: rowsOf("construcciones-valores"), unitReplacementCost: generatedColumnId(3), figures: { vrn: generatedColumnId(4), netUnit: generatedColumnId(6), vnr: generatedColumnId(7) } satisfies Record<RowFigure, string> },
    installations: {
      table: table("instalaciones-partidas"),
      rows: rowsOf("instalaciones-partidas"),
      share: generatedColumnId(0),
      ref: generatedColumnId(1),
      description: generatedColumnId(2),
      unit: generatedColumnId(3),
      quantity: generatedColumnId(4),
      age: generatedColumnId(5),
      usefulLife: generatedColumnId(6),
      ...demerit(8, columns.installations.extra.length),
    },
    installationValues: { table: table("instalaciones-valores"), rows: rowsOf("instalaciones-valores"), unitReplacementCost: generatedColumnId(5), figures: { vrn: generatedColumnId(6), netUnit: generatedColumnId(8), vnr: generatedColumnId(9) } satisfies Record<RowFigure, string> },
    indirects: {
      table: table("indirectos"),
      rows: (count: number) => generatedRowIds(table("indirectos"), count),
      concept: generatedColumnId(0),
      percentage: generatedColumnId(1),
      base: generatedColumnId(2),
      amount: generatedColumnId(3),
    },
  };
}

/** Where each amount of the boxes that is not a concluded value prints: the table and the row of its box. */
export const COST_BOX_PLACES: Record<CostBoxAmount, { table: string; box: string }> = {
  landMarket: { table: `${PREFIX}-tabla-terreno`, box: "valor-mercado.0" },
  landMean: { table: `${PREFIX}-tabla-terreno`, box: "medio.0" },
  constructionsSubtotal: { table: `${PREFIX}-tabla-construcciones-valores`, box: "subtotal.0" },
  constructionsMean: { table: `${PREFIX}-tabla-construcciones-valores`, box: "medio.0" },
  newValue: { table: `${PREFIX}-tabla-instalaciones-valores`, box: "vrn.total" },
  privateSum: { table: `${PREFIX}-tabla-instalaciones-valores`, box: "sumas.0" },
  commonSum: { table: `${PREFIX}-tabla-instalaciones-valores`, box: "sumas.1" },
  netValue: { table: `${PREFIX}-tabla-instalaciones-valores`, box: "sumas.2" },
};

/** The figure of a row of a box of the pages, as it prints; null when the pages do not have it. */
export function costBoxText(blocks: Block[], place: { table: string; box: string }): string | null {
  const table = blocks.flatMap((block) => block.apartados.flatMap((apartado) => apartado.tables)).find((item) => item.id === place.table);
  if (!table) return null;
  for (const box of ensureTableV2(table).schema?.summaryBoxes ?? []) {
    const row = box.rows.find((item, index) => `${box.id}.${item.id ?? index}` === place.box);
    if (row) return row.value;
  }
  return null;
}

/** The own box of a part (A, B, C or D), «valor»: folded into the physical value when it closes the same table. */
const PART_BOX = "valor";

/** The row of the physical value's box that prints a part (A, B, C, D): where its rounding sits when its own box is folded there. */
export const costPartRowId = (letter: "A" | "B" | "C" | "D") => letter;

function withoutPartBox(tableItem: TableContent): TableContent {
  const normalized = ensureTableV2(tableItem);
  const boxes = normalized.schema?.summaryBoxes;
  if (!boxes?.some((box) => box.id === PART_BOX)) return tableItem;
  return { ...normalized, schema: { ...normalized.schema!, summaryBoxes: boxes.filter((box) => box.id !== PART_BOX) } } as unknown as TableContent;
}

/** The table with one more summary box after the ones it has. */
export function withSummaryBox(tableItem: TableContent, box: TableSummaryBox): TableContent {
  const normalized = ensureTableV2(tableItem);
  const schema = normalized.schema ?? { zones: [] };
  return { ...normalized, schema: { ...schema, summaryBoxes: [...(schema.summaryBoxes ?? []), box] } } as unknown as TableContent;
}

/**
 * The cell of the pages each captured datum sits in, by its path
 * ("installations.0.resultantFactor"): a formula typed there reads the other
 * cells of its row and only what is calculated with it is circular.
 */
export function costFormulaPlaces(calculation: { constructions: Array<{ ref: string }>; installations: Array<{ ref: string }>; indirects: Array<{ concept: string; percentage: number | null }>; columns?: unknown }): (path: string) => FormulaCellPlace | null {
  const at = costCaptureColumns(costColumnsOf(calculation.columns));
  const rowsOf = {
    constructions: calculation.constructions.map((row) => row.ref),
    installations: calculation.installations.map((row) => row.ref),
  };
  const rowIds = {
    constructions: [at.constructions.rows(rowsOf.constructions), at.constructionValues.rows(rowsOf.constructions)],
    installations: [at.installations.rows(rowsOf.installations), at.installationValues.rows(rowsOf.installations)],
  };
  return (path) => {
    const [list, key, name, last] = path.split(".");
    const cell = (tableId: string, rowId: string | undefined, columnId: string | undefined) => (rowId && columnId ? { tableId, rowId, columnId } : null);
    if (list === "land") {
      const columnId = key === "factors" ? at.land.factors[name as keyof typeof at.land.factors]
        : key === "figures" ? at.land.figures[name as LandFigure]
          : key === "surfaceFactor" ? at.land.factors.surface
            : ({ subjectArea: at.land.subjectArea, unitValue: at.land.unitValue, resultantFactor: at.land.resultantFactor } as Record<string, string>)[key];
      return cell(at.land.table, at.land.row, columnId);
    }
    const index = Number(key);
    if (list === "constructions" || list === "installations") {
      const items = at[list];
      const values = list === "constructions" ? at.constructionValues : at.installationValues;
      if (name === "unitReplacementCost") return cell(values.table, rowIds[list][1][index], values.unitReplacementCost);
      if (name === "figures") return cell(values.table, rowIds[list][1][index], values.figures[last as RowFigure]);
      const columnId = name === "extraFactors" ? items.extraFactors[Number(last)] : (items as unknown as Record<string, string | undefined>)[name];
      return cell(items.table, rowIds[list][0][index], typeof columnId === "string" ? columnId : undefined);
    }
    if (list === "indirects") {
      const place = costIndirectOrder(calculation.indirects).indexOf(index);
      const columnId = name === "figures" ? at.indirects.amount : ({ percentage: at.indirects.percentage, base: at.indirects.base } as Record<string, string>)[name];
      return cell(at.indirects.table, at.indirects.rows(calculation.indirects.length)[place], columnId);
    }
    return null;
  };
}
