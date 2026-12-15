/**
 * Turns the machinery and equipment calculation into the dictamen: one
 * generated block in the cost section and one in the market section, laid out
 * as the sheets «IV. ENF. COSTOS» and «V. ENF. MERCADO» of the firm's MEH book
 * print them. A vehicle (an automobile, a truck…) prints as the automobile
 * book does: the same tables, with its use in km where a machine's is in
 * hours.
 */
import { printableMachineryContact } from "../services/advertiser-data";
import { amountInWords } from "../engine/amount-in-words";
import { effectiveUsefulLife } from "../engine/factors";
import { ageFormulaUsesRating, conservationFactor, machineryAgeFactorCellFormula, type MachineryCostResult, type MachineryMarketResult } from "../engine/machinery";
import { describe, type HomologationStats } from "../engine/market";
import type { Apartado, Block } from "../model";
import type { TableNote, TableSummaryBox, TableSummaryRow } from "../services/table";
import { formatComparableId } from "./comparable-card";
import { withSummaryBox } from "./cost-document";
import {
  EMPTY,
  figure,
  figureColumn,
  resultantColumn,
  generatedApartado,
  generatedBlock,
  generatedColumnId,
  generatedRowIds,
  generatedTable,
  money,
  moneyColumn,
  offerOptionsTable,
  percent,
  textColumn,
  EDITOR_LONG_TEXT_PX,
  whole,
  gridColumn,
  type GeneratedCell,
  type GeneratedFigure,
} from "./generated-content";
import {
  MACHINERY_EXPENSES,
  MACHINERY_FACTORS,
  QUOTATION_KINDS,
  appliedExchangeRate,
  isAttachmentComplete,
  isOfferComplete,
  machineryAgeFormulaText,
  machineryCostFigures,
  machineryFactorColumns,
  machineryOfferFactor,
  machineryStatisticsOf,
  type MachineryCostDto,
  type MachineryItemDto,
  type MachineryFactorColumn,
  type MachineryLinkTable,
  marketSubjectOf,
  type MachineryMarketDto,
  type MachineryOfferDto,
  type MachineryFigure,
} from "./machinery-types";
import { machineryFieldLabel, machineryLinkedFields, machineryOwnFieldLabel } from "./machinery-market-columns";
import { FACTOR_JUSTIFICATION_TITLE, GENERATED_BLOCK_PREFIX } from "./market-document";
import type { FormulaCellPlace } from "../services/live-formulas";
import { extraStatisticText, statisticLabel } from "./market-statistics";
import { linkedColumnId } from "./market-table-columns";
import { offerLabelsOf, offerMarkOf, type PrintedStatistics, type StatisticKey } from "./market-types";
import { printedNotes } from "../comparable-search/normalize";

/** Prefix of every block the machinery calculation writes. */
export const MACHINERY_BLOCK_PREFIX = `${GENERATED_BLOCK_PREFIX}maquinaria`;
const COST_PREFIX = `${MACHINERY_BLOCK_PREFIX}-costos`;
const MARKET_PREFIX = `${MACHINERY_BLOCK_PREFIX}-mercado`;

export const isMachineryCostBlock = (block: Pick<Block, "id">) => block.id.startsWith(COST_PREFIX);
export const isMachineryMarketBlock = (block: Pick<Block, "id">) => block.id.startsWith(MARKET_PREFIX);

const DEPRECIATION = "Factores de Depreciación";
const HOMOLOGATION = "Factores de Homologación";
const cell = (value: string) => value.trim() || EMPTY;
const mark = (marked: boolean) => (marked ? "( X )" : "(   )");
/** An expense rate: "9%" as the book prints it, with decimals only when it has them. */
const rate = (value: number) => percent(value, Number.isInteger(Math.round(value * 1e6) / 1e4) ? 0 : 2);

/** FEd of the item, by the cells of its row (Edad in B, Vida útil in C); past its life, the life of age + 1. */
function costAgeFormula(cost: MachineryCostDto, age: number, usefulLife: number, ratingFactor: number) {
  const life = effectiveUsefulLife(age, usefulLife, true);
  if (cost.ageFormula && cost.ageFormula.method !== "rossHeidecke") return machineryAgeFactorCellFormula(cost.ageFormula, age, life, ratingFactor);
  return `=(1-(B#/${life === usefulLife ? "C#" : life})^1.4)*${ratingFactor}`;
}

/** The factor of the item's conservation rating its FEd reads; 1 when the method does not read it or it is not captured. */
const ratingFactorOf = (cost: MachineryCostDto) =>
  (ageFormulaUsesRating(cost.ageFormula) && cost.item.rating !== null && cost.item.rating >= 1 ? conservationFactor(cost.item.rating) : 1);

/** The value that closes a page, with its amount in words under it, as the book prints it. */
const closingBox = (label: string, value: number): TableSummaryBox => ({
  id: "valor",
  position: "bottom",
  align: "end",
  rows: [{ id: "valor", label, value: money(value), emphasis: "total" }, { id: "letras", label: "Cifra en letras:", value: amountInWords(value) }],
});

/** Whether the valuation is of a vehicle (appraisal-subject.ts, `isVehicleEssence`): its use is read in km. */
export type MachineryDocumentOptions = {
  vehicle?: boolean;
  /** The contact table prints the advertiser's name, phone and email (the carátula's «Incluir datos del anunciante…»; off by default). */
  advertiserData?: boolean;
  /**
   * The dictamen keeps the structure of the page while the calculation has no
   * result yet: its tables with «—» (video 9.9, 12:38–14:10: «en los
   * cálculos, por favor, no me oculten nada, sino que sí se muestre la tabla»).
   */
  structure?: boolean;
};

/** The book's names of the use of the good: hours of a machine; km of a vehicle (automobile book, H18, U22 and B63). */
export function machineryUseLabels(options: MachineryDocumentOptions = {}) {
  return options.vehicle
    ? { cost: "Kilometraje", summary: "Kms", characteristic: "Kilómetros" }
    : { cost: "Horas", summary: "Horas", characteristic: "Horas" };
}

/** The tables of the cost page, by name: where the editor captures each datum (one table, 20 nov 2026; video 9.9: «todo es editable, son tablas»). */
export type MachineryCostTable = "identificacion" | "estado" | "cotizacion" | "vrn-unitario" | "indexacion" | "vrn-instalado" | "vnr" | "aditamentos" | "aditamentos-vnr";
export const machineryCostTableId = (name: MachineryCostTable) => `${COST_PREFIX}-tabla-${name}`;
/** The label of the second row of «V.R.N. instalado del bien»: the amount of each expense, in pesos. */
export const MACHINERY_EXPENSE_AMOUNTS_LABEL = "Importe de los gastos (MXN)";

/** What «V.R.N. Unitario» says with the indexation on: it is not the quotation in pesos. */
export const MACHINERY_INDEXED_UNIT_NOTE = "V.R.N. unitario: el V.R.N. ajustado por indexación (pesos mexicanos) por «Otro».";

/** The subbloque of the V.R.N. by indexation, which the appraiser adds or takes out. */
export const MACHINERY_INDEXATION_APARTADO_ID = `${COST_PREFIX}-indexacion`;

/** What the exchange rate's cell prints: «No aplica» for a national quotation (video 9.9, 04:36). */
export const exchangeRateText = (item: Pick<MachineryItemDto, "exchangeRate" | "exchangeRateApplies">) =>
  (item.exchangeRateApplies === false ? "No aplica" : figure(item.exchangeRate, 4));

/** The depreciation factors of the item that are columns of its V.N.R. (the FCo only when it is applied twice, as the book). */
export const machineryItemFactors = (cost: Pick<MachineryCostDto, "conservationTwice">) =>
  MACHINERY_FACTORS.filter((factor) => cost.conservationTwice || factor.key !== "conservation");

/**
 * The block of the cost section, in the order of the book's sheet «V. ENF.
 * FÍSICO O DE COSTOS». None while the item cannot be computed, except in the
 * editor (`capture`), where the structure is always there to capture in,
 * with every attachment, also those still being written (video 9.9: «que
 * todo es editable… son tablas, son subbloques»).
 */
export function machineryCostBlocks(
  cost: MachineryCostDto,
  result: MachineryCostResult | null,
  options: MachineryDocumentOptions & { capture?: boolean } = {},
): Block[] {
  const capture = options.capture === true;
  const shape = capture || options.structure === true;
  if (!result && !shape) return [];
  const { item } = cost;
  const itemFactors = machineryItemFactors(cost);
  const amountOr = (value: number | undefined) => (value === undefined ? EMPTY : money(value));
  // Being captured, each figure goes with its decimals and its formula (video 9.3, 25:08).
  const fig = (text: string, value: number | undefined, formula?: string | null): GeneratedCell => (capture ? { text, value, ...(formula ? { formula } : {}) } : text);
  const chosenKind = QUOTATION_KINDS.some((kind) => kind === item.quotationKind);
  const quotation = chosenKind || capture
    ? [generatedTable(machineryCostTableId("cotizacion"), "Cotización",
        QUOTATION_KINDS.map((kind) => figureColumn(kind)),
        // The dictamen prints no headers in a plain table: each option goes with its name, the chosen one marked (video 9.9, 05:46).
        [QUOTATION_KINDS.map((kind) => (capture ? mark(kind === item.quotationKind) : `${kind} ${mark(kind === item.quotationKind)}`))],
        // Plain in the dictamen; being captured it shows as a table so its options can be clicked (the editor leaves plain tables out).
        { plain: !capture, notes: [{ position: "top", text: "Cotización:" }] })]
    : [];
  const indexation = cost.indexation?.enabled ? cost.indexation : null;
  // Without the whole result, the figures the captured data already give (video 9.16, 21:40).
  const figures = result ? result.item : machineryCostFigures(cost);
  const indexed = figures.indexation;
  // «Valor de Cotización en MXN» is the quotation times the exchange rate (D×E), also with the indexation on:
  // then the V.R.N. comes from the indexation, not from it (QA of 6 Dec 2026: it printed the indexed V.R.N.).
  const exchangeRate = appliedExchangeRate(item);
  const quotationInPesos = item.quotedPrice !== null && Number.isFinite(item.quotedPrice) && Number.isFinite(exchangeRate) && exchangeRate > 0
    ? item.quotedPrice * exchangeRate
    : undefined;

  const apartados: Apartado[] = [
    generatedApartado(`${COST_PREFIX}-identificacion`, "IDENTIFICACIÓN DEL BIEN", {
      tables: [
        generatedTable(machineryCostTableId("identificacion"), "Identificación del bien",
          [textColumn("Nombre del Bien"), textColumn("Marca", "center"), textColumn("Modelo", "center"), textColumn("No. Serie", "center"), textColumn("No. Motor", "center"), textColumn("No. Matrícula", "center")],
          [[cell(item.name), cell(item.brand), cell(item.model), cell(item.serial), cell(item.engineNumber), cell(item.plate)]]),
        generatedTable(machineryCostTableId("estado"), "Estado del bien",
          [textColumn("Otro"), textColumn(machineryUseLabels(options).cost, "center"), textColumn("Estado Físico", "center"), textColumn("Deficiencias"), textColumn("Piezas Especiales / Aditamentos"), textColumn("Notas")],
          [[cell(item.other), cell(item.hours), cell(item.physicalState), cell(item.deficiencies), cell(item.attachmentsNote), cell(item.notes)]]),
      ],
    }),
    generatedApartado(`${COST_PREFIX}-vrn-unitario`, "V.R.N. UNITARIO DEL BIEN", {
      tables: [
        ...quotation,
        generatedTable(machineryCostTableId("vrn-unitario"), "V.R.N. unitario del bien",
          [
            textColumn("Proveedor"), textColumn("Teléfono / Email"), textColumn("País de origen", "center"),
            moneyColumn("Costo Moneda Origen"), figureColumn("Tipo de Cambio"), textColumn("Fecha Actualiza", "center"),
            moneyColumn("Valor de Cotización en MXN"), figureColumn("Otro"), moneyColumn("V.R.N. Unitario"),
          ],
          [[
            cell(item.supplier), cell(item.contact), cell(item.originCountry),
            item.quotedPrice === null && capture ? EMPTY : money(item.quotedPrice ?? 0), exchangeRateText(item), cell(item.quotationDate),
            indexation
              ? fig(amountOr(quotationInPesos), quotationInPesos, "=D#*E#")
              : fig(amountOr(figures.quotedMxn), figures.quotedMxn, indexed ? null : "=D#*E#"),
            figure(item.otherFactor),
            fig(amountOr(figures.newReplacementValue), figures.newReplacementValue, indexation ? null : "=G#*H#"),
          ]],
          indexation ? { notes: [{ position: "table", small: true, text: MACHINERY_INDEXED_UNIT_NOTE }] } : {}),
      ],
    }),
  ];
  if (indexation) {
    // The automobile book's rows 30–34, for an old vehicle: its V.R.N. by the cost indices stands for the quotation.
    const price = indexation.price ?? item.quotedPrice;
    apartados.push(generatedApartado(MACHINERY_INDEXATION_APARTADO_ID, "VALOR DE REPOSICIÓN NUEVO POR INDEXACIÓN", {
      tables: [generatedTable(machineryCostTableId("indexacion"), "V.R.N. por indexación",
        [
          moneyColumn("Precio de venta sugerido por fabricante"), figureColumn("Año de origen"), figureColumn("Índice de costo de origen"),
          figureColumn("Año actual"), figureColumn("Índice de costo actual"), figureColumn("Factor de Indexación"),
          moneyColumn("Precio ajustado a la fecha"), figureColumn("Tipo de cambio"), moneyColumn("V.R.N. Ajustado (Pesos Mexicanos)"),
        ],
        [[
          price === null ? EMPTY : money(price), cell(indexation.originYear), figure(indexation.originIndex), cell(indexation.currentYear), figure(indexation.currentIndex),
          fig(indexed ? figure(indexed.factor) : EMPTY, indexed?.factor, "=E#/C#"),
          fig(amountOr(indexed?.adjustedPrice), indexed?.adjustedPrice, "=A#*F#"),
          exchangeRateText(item),
          fig(amountOr(indexed ? figures.quotedMxn : undefined), indexed ? figures.quotedMxn : undefined, "=G#*H#"),
        ]],
        { notes: [{ position: "table", small: true, text: "El V.R.N. ajustado por indexación sustituye al de la cotización; la depreciación sigue de él." }] })],
    }));
  }
  apartados.push(
    generatedApartado(`${COST_PREFIX}-vrn-instalado`, "V.R.N. INSTALADO DEL BIEN", {
      tables: [generatedTable(machineryCostTableId("vrn-instalado"), "V.R.N. instalado del bien",
        [...MACHINERY_EXPENSES.map((expense) => figureColumn(expense.label)), figureColumn("Suma de Gastos"), moneyColumn("V.R.N. Instalado")],
        [
          [
            ...MACHINERY_EXPENSES.map((expense) => rate(item[expense.key])),
            fig(figures.expensesRate === undefined ? EMPTY : rate(figures.expensesRate), figures.expensesRate, "=SUM(A#:F#)"),
            fig(amountOr(figures.installedValue), figures.installedValue),
          ],
          // As the book: customs and freight on the quotation in pesos, the rest on the unit V.R.N.
          [
            ...MACHINERY_EXPENSES.map((expense) => (figures.quotedMxn !== undefined && figures.newReplacementValue !== undefined
              ? money(item[expense.key] * (expense.key === "customs" || expense.key === "freight" ? figures.quotedMxn : figures.newReplacementValue))
              : EMPTY)),
            figures.expensesRate !== undefined && figures.newReplacementValue !== undefined ? money(figures.expensesRate * figures.newReplacementValue) : EMPTY,
            // What the row is, in the cell it leaves free (video 9.16, 21:56: «no sé de qué o en base a qué»).
            MACHINERY_EXPENSE_AMOUNTS_LABEL,
          ],
        ],
        item.expensesNotes.trim() ? { notes: [{ position: "table", label: "Notas:", text: item.expensesNotes.trim() }] } : {})],
    }),
    generatedApartado(`${COST_PREFIX}-vnr`, "V.N.R. UNITARIO INSTALADO DEL BIEN", {
      tables: [generatedTable(machineryCostTableId("vnr"), "V.N.R. unitario instalado del bien",
        [
          textColumn("Tipo de Mantenimiento", "center"), figureColumn("Edad"), figureColumn("Vida Útil Total"),
          figureColumn("Factor Edad FEd", { group: DEPRECIATION }),
          ...itemFactors.map((factor) => figureColumn(factor.label, { group: DEPRECIATION })),
          resultantColumn("FRe", DEPRECIATION),
          moneyColumn("V.N.R. Unitario Instalado"),
        ],
        [[
          cell(item.maintenanceKind), figure(item.age, 0), figure(item.usefulLife, 0),
          // The editor shows the formula of each factor on clicking it (video 9.3); the dictamen prints the same text.
          figures.ageFactor !== undefined
            ? { text: figure(figures.ageFactor), value: figures.ageFactor, formula: costAgeFormula(cost, item.age ?? 0, item.usefulLife ?? 0, result ? result.item.ratingFactor : ratingFactorOf(cost)) }
            : EMPTY,
          ...itemFactors.map((factor) => figure(item[factor.key])),
          figures.resultantFactor !== undefined
            ? { text: figure(figures.resultantFactor), value: figures.resultantFactor, formula: `=${["D", ...itemFactors.map((_, index) => String.fromCharCode(69 + index))].map((column) => `${column}#`).join("*")}` }
            : EMPTY,
          fig(amountOr(figures.value), figures.value),
        ]],
        { summaryBoxes: result ? [{ id: "vnr", position: "bottom", align: "end", rows: [{ label: "Valor Neto de Reposición del Bien (V.N.R.):", value: money(result.item.value), emphasis: "strong" }] }] : [] })],
    }),
  );

  const attachments = capture ? cost.attachments : cost.attachments.filter(isAttachmentComplete);
  const computed = new Map(result?.attachments.map((row) => [row.ref, row]) ?? []);
  if (attachments.length || capture) {
    apartados.push(generatedApartado(`${COST_PREFIX}-aditamentos`, "V.N.R. UNITARIO DE PIEZAS ESPECIALES / ADITAMENTOS", {
      tables: [
        generatedTable(machineryCostTableId("aditamentos"), "Piezas especiales y aditamentos",
          [figureColumn("REF"), textColumn("Aditamento"), textColumn("Marca", "center"), textColumn("Proveedor", "center"), textColumn("Fuente"), moneyColumn("Cotización en MXN"), textColumn("Cotización", "center")],
          attachments.map((row) => [cell(row.ref), cell(row.description), cell(row.brand), cell(row.supplier), cell(row.source), row.quotedPrice === null && capture ? EMPTY : money(row.quotedPrice ?? 0), cell(row.quotationKind)])),
        generatedTable(machineryCostTableId("aditamentos-vnr"), "V.N.R. de piezas especiales y aditamentos",
          [
            figureColumn("REF"), figureColumn("F.E.E.S."), figureColumn("Gastos Ing."), figureColumn("Gastos Instal."), figureColumn("Σ Gast"),
            moneyColumn("V.R.N. Instalado"), figureColumn("Edad"), figureColumn("VUT"), figureColumn("VUR"),
            figureColumn("FEd", { group: DEPRECIATION }), figureColumn("FCo", { group: DEPRECIATION }), figureColumn("FMt", { group: DEPRECIATION }),
            figureColumn("Obs. Tecno", { group: DEPRECIATION }), figureColumn("Obs. Eco", { group: DEPRECIATION }), resultantColumn("FRe", DEPRECIATION),
            moneyColumn("V.N.R. Unitario Instalado"),
          ],
          attachments.map((row) => {
            const values = computed.get(row.ref);
            const age = row.age;
            const life = row.usefulLife;
            return [
              // With a figure typed over (video 9.17, 00:00), the calculation's own: what it prints is what it calculates with.
              cell(row.ref), rate(row.fees), rate(row.engineering), rate(row.installation),
              fig(rate(values?.expensesRate ?? row.fees + row.engineering + row.installation), values?.expensesRate ?? row.fees + row.engineering + row.installation, "=SUM(B#:D#)"),
              fig(amountOr(values?.installedValue), values?.installedValue), figure(age, 0), figure(life, 0),
              values && row.figures?.remainingLife !== undefined
                ? fig(figure(values.remainingLife, 0), values.remainingLife, "=H#-G#")
                : fig(age === null || life === null ? EMPTY : figure(Math.max(life - age, 0), 0), age === null || life === null ? undefined : Math.max(life - age, 0), "=H#-G#"),
              fig(figure(values?.ageFactor), values?.ageFactor, "=(H#-G#)/H#"), figure(row.conservation), figure(row.maintenance), figure(row.technological), figure(row.economic),
              fig(figure(values?.resultantFactor), values?.resultantFactor, "=J#*K#*L#*M#*N#"),
              fig(amountOr(values?.value), values?.value, "=F#*O#"),
            ];
          }),
          { summaryBoxes: result && attachments.some(isAttachmentComplete) ? [{ id: "aditamentos", position: "bottom", align: "end", rows: [{ label: "Total V.N.R. de Piezas Especiales / Aditamentos:", value: money(result.attachmentsTotal), emphasis: "strong" }] }] : [] }),
      ],
    }));
  }

  if (!result) return [generatedBlock(COST_PREFIX, "ENFOQUE FÍSICO O DE COSTOS", { apartados })];
  // The physical value closes the page, under the last table.
  const last = apartados[apartados.length - 1];
  const closed = { ...last, tables: last.tables.map((table, index) => (index === last.tables.length - 1 ? withSummaryBox(table, closingBox("VALOR FÍSICO DEL BIEN V.N.R.:", result.physicalValue)) : table)) };
  return [generatedBlock(COST_PREFIX, "ENFOQUE FÍSICO O DE COSTOS", { apartados: [...apartados.slice(0, -1), closed] })];
}

/** The tables of the market's page, by name: where the editor captures each datum (one table, 20 nov 2026). */
export type MachineryMarketTable = "oferta" | "resumen" | "contacto" | "caracteristicas" | "homologacion";
export const machineryMarketTableId = (name: MachineryMarketTable) => `${MARKET_PREFIX}-tabla-${name}`;

/** The columns of the homologation the calculation writes, by their ids: the same ones before and after factors are added or taken out. */
export const MACHINERY_HOMOLOGATION_COLUMNS = { ref: "col-1", price: "col-2", fees: "col-3", installation: "col-4", expenses: "col-5", onSite: "col-6", age: "col-7", resultant: "col-12", value: "col-13" } as const;
const BOOK_FACTOR_COLUMNS: Record<string, string> = { conservation: "col-8", maintenance: "col-9", technological: "col-10", economic: "col-11" };
/** The column of a factor: the book's keep the places they always had, the appraiser's their own id. */
export const machineryFactorColumnId = (key: string) => BOOK_FACTOR_COLUMNS[key] ?? `factor-${key.toLowerCase()}`;
/** The factor a column of the homologation is, by its id; null for the other columns. */
export const machineryFactorAt = (columns: readonly MachineryFactorColumn[], columnId: string) =>
  columns.findIndex((column) => machineryFactorColumnId(column.key) === columnId.toLowerCase());

/** The columns of the technical characteristics: the concept, the subject and one per offer. */
export const machineryCharacteristicColumn = { label: "col-1", subject: "col-2", offer: (place: number) => generatedColumnId(place + 2) } as const;

/** Rows of the technical characteristics the calculation writes before the appraiser's own (Marca, Modelo, Año, use, Ubicación). */
const DESCRIPTION_ROWS = 5;

/**
 * Where each datum of the offers sits in the tables of the page: the row of
 * each offer in the summary, the contact and the homologation, and in the
 * technical characteristics the row of each of the appraiser's own concepts
 * and those of the age and the useful life. In the editor every offer has
 * its rows, also those still being written.
 */
export function machineryCaptureRows(market: Pick<MachineryMarketDto, "offers" | "characteristics">) {
  const count = market.offers.length;
  const rows = (name: MachineryMarketTable) => generatedRowIds(machineryMarketTableId(name), count);
  const characteristics = generatedRowIds(machineryMarketTableId("caracteristicas"), DESCRIPTION_ROWS + market.characteristics.length + 4);
  return {
    resumen: rows("resumen"),
    contacto: rows("contacto"),
    homologacion: rows("homologacion"),
    characteristics: {
      /** Marca, Modelo, Año and the use (hours or km), the rows the subject's own data are typed in. */
      brand: characteristics[0],
      model: characteristics[1],
      year: characteristics[2],
      hours: characteristics[3],
      free: characteristics.slice(DESCRIPTION_ROWS, DESCRIPTION_ROWS + market.characteristics.length),
      age: characteristics[DESCRIPTION_ROWS + market.characteristics.length],
      usefulLife: characteristics[DESCRIPTION_ROWS + market.characteristics.length + 1],
      remaining: characteristics[DESCRIPTION_ROWS + market.characteristics.length + 2],
    },
  };
}

/** The statistics of the homologated values of the offers, as a real estate market's (the offers' are their asking prices). */
export function machineryStatistics(market: Pick<MachineryMarketDto, "offers">, result: MachineryMarketResult | null): HomologationStats | null {
  if (!result?.offers.length) return null;
  const prices = new Map(market.offers.map((offer) => [offer.ref, offer.price ?? 0]));
  return describe(result.offers.map((row) => row.value), result.offers.map((row) => prices.get(row.id) ?? row.adjustedPrice));
}

/** A statistic of the box as it prints: in pesos, a dispersion with two decimals; «—» when it cannot be computed. */
export function machineryStatisticText(key: StatisticKey, choice: PrintedStatistics, stats: HomologationStats, values: readonly number[]): string {
  const extra = choice.extra?.find((item) => item.id === key);
  if (extra) return extraStatisticText(extra, stats, values) ?? EMPTY;
  switch (key) {
    case "initialDispersion": return figure(stats.initialDispersion, 2);
    case "dispersion": return figure(stats.dispersion, 2);
    case "offerMin": case "offerMax": case "min": case "max": case "mean": case "median": return money(stats[key]);
    default: return EMPTY;
  }
}

/**
 * Right under the homologation, before its values (video 8.13, 02:02), the
 * appraiser's justification of the factors, with its title on a line of its
 * own, in the tones of the document's palette.
 */
const justificationNotes = (market: Pick<MachineryMarketDto, "justification" | "showJustification">): TableNote[] => {
  // Left out of the dictamen with «Se imprime en el dictamen» (video 9.10); its summary still goes to the annex.
  if (market.showJustification === false) return [];
  const text = market.justification?.trim();
  return text
    ? [{ position: "table", justification: true, heading: true, text: FACTOR_JUSTIFICATION_TITLE }, { position: "table", justification: true, text }]
    : [];
};

/**
 * Under the homologation, which formula gives the FEd, with its name (video
 * 9.11, 07:58: «debería de salir con su nombre… el nombre de la fórmula y la
 * fórmula»). None once the FEd column was taken out.
 */
function ageMethodNotes(market: Pick<MachineryMarketDto, "ageFormula">): TableNote[] {
  const text = machineryAgeFormulaText(market.ageFormula);
  if (!text) return [];
  const legend = ageFormulaUsesRating(market.ageFormula) ? "E = edad, VUT = vida útil total, Fcal = factor de la calificación de conservación" : "E = edad, VUT = vida útil total";
  return [{ position: "table", small: true, label: "Factor de edad (FEd):", text: `${text.name}. ${text.formula}, donde ${legend}.` }];
}

/**
 * The block of the market section, with the subject of the cost capture next
 * to the offers, in the order of the book's sheet «V. ENF. MERCADO»: the
 * offer level, the summary of the comparables and their contact, the
 * technical characteristics against the subject, and the homologation with
 * its factors as columns, the statistics and the value. The structure is
 * there without offers too, in the editor to capture in (video 8.7: «que sí
 * se vea la estructura siempre») and in the dictamen with «—» (video 9.9);
 * the editor (`capture`) has every offer, also those still being written.
 */
export function machineryMarketBlocks(
  market: MachineryMarketDto,
  costSubject: MachineryCostDto["item"],
  result: MachineryMarketResult | null,
  /** `additionalAmount`: its line is being added, at zero until it is written; never saved. */
  options: MachineryDocumentOptions & { capture?: boolean; additionalAmount?: boolean } = {},
): Block[] {
  const capture = options.capture === true;
  // What the appraiser typed in the subject's column goes before the cost capture's (video 9.11, 00:00).
  const subject = marketSubjectOf(costSubject, market.subject);
  const use = machineryUseLabels(options);
  // Named as the real estate markets: what is for sale, in capitals, after its titles.
  const scope = options.vehicle ? "(VEHÍCULOS EN VENTA)" : "(MAQUINARIA EN VENTA)";
  // A row of the characteristics reads the book's name, or the one the appraiser gave the datum in a column.
  const rowLabel = (key: string, book: string) => machineryOwnFieldLabel(market, key) ?? book;
  // Each offer keeps its place in the capture: the free characteristics carry one value per place.
  const places = market.offers.map((row, place) => ({ row, place })).filter(({ row }) => capture || row.ref.trim());
  const offers = places.map(({ row }) => row);
  // Without offers yet, the dictamen still shows the structure of the market with «—» (video 9.9, 12:38: «no me oculten nada»):
  // the dictamen asks for it with `structure`, as for the cost page.
  if (!offers.length && !capture && !options.structure) return [];
  const apartados: Apartado[] = [];

  // The offer level of the research: the options of the book (or the appraiser's), with an X on the one observed.
  // The editor always has its place, where it is chosen; the dictamen prints it once one is marked.
  const offerMark = offerMarkOf({ offerMark: market.offerMark ?? undefined, offerLevel: market.offerLevel, offerLabels: market.offerLabels });
  if (offerMark !== null || capture) {
    apartados.push(generatedApartado(MACHINERY_OFFER_APARTADO_ID, "BIENES SIMILARES EN VENTA", {
      tables: [offerOptionsTable(machineryMarketTableId("oferta"), market.offerIntro?.trim() || MACHINERY_OFFER_INTRO, offerLabelsOf({ offerLabels: market.offerLabels }), offerMark ?? -1)],
    }));
  }

  const linked = (table: MachineryLinkTable) => machineryLinkedFields(market, table);
  const linkedColumns = (table: MachineryLinkTable) => linked(table).map((field) => ({
    ...(field.figure ? figureColumn(plainLabel(field.key)) : { ...textColumn(plainLabel(field.key)), editorMaxWidth: EDITOR_LONG_TEXT_PX }),
    id: linkedColumnId(field.key),
  }));
  const linkedCells = (table: MachineryLinkTable, offer: MachineryOfferDto) => linked(table).map((field) => field.text(offer));
  // The card's number in the firm's base, beside the reference, once an offer has one (the AI search's).
  const withFolio = offers.some((offer) => offer.folio);
  const plainLabel = (key: string) => machineryFieldLabel(market, key, options);

  apartados.push(generatedApartado(`${MARKET_PREFIX}-datos`, `DATOS DE COMPARABLES ${scope}`, {
    tables: [
      generatedTable(machineryMarketTableId("resumen"), "Resumen de comparables",
        [
          { ...figureColumn("REF."), id: "col-1" },
          ...(withFolio ? [{ ...figureColumn(plainLabel("folio")), id: "col-folio" }] : []),
          // Its long texts cut in the editor, as a comparable's characteristics (video obs1, 14 Dec 2026); the dictamen prints them whole.
          { ...textColumn(plainLabel("description")), id: "col-2", editorMaxWidth: EDITOR_LONG_TEXT_PX },
          { ...textColumn(plainLabel("brand"), "center"), id: "col-3" },
          { ...textColumn(plainLabel("model"), "center"), id: "col-4" },
          { ...figureColumn(plainLabel("year")), id: "col-5" },
          { ...figureColumn(plainLabel("hours")), id: "col-6" },
          { ...textColumn(plainLabel("attachments")), id: "col-7", editorMaxWidth: EDITOR_LONG_TEXT_PX },
          { ...figureColumn(plainLabel("date")), id: "col-8" },
          { ...moneyColumn(plainLabel("price")), id: "col-9" },
          ...linkedColumns("resumen"),
        ],
        offers.map((row) => [
          row.ref, ...(withFolio ? [formatComparableId(row.folio) ?? EMPTY] : []),
          cell(row.description), cell(row.brand), cell(row.model), cell(row.year), cell(row.hours), cell(row.attachments), cell(row.date),
          row.price === null ? (capture ? EMPTY : money(0)) : money(row.price),
          ...linkedCells("resumen", row),
        ]),
        { notes: [{ position: "top", label: "Obtención del valor unitario.", text: "Comparables de bienes en venta semejantes en uso al sujeto que se valúa." }] }),
      generatedTable(machineryMarketTableId("contacto"), "Información de contacto",
        [
          { ...figureColumn("REF."), id: "col-1" },
          { ...textColumn(plainLabel("contact")), id: "col-2" },
          { ...textColumn(plainLabel("company")), id: "col-3" },
          { ...figureColumn(plainLabel("phone")), id: "col-4" },
          { ...textColumn(plainLabel("email")), id: "col-5" },
          { ...textColumn(plainLabel("link")), id: "col-6" },
          { ...textColumn(plainLabel("location")), id: "col-7" },
          { ...textColumn(plainLabel("notes")), id: "col-8" },
          ...linkedColumns("contacto"),
        ],
        // The editor sees the advertiser's data it captured; the dictamen prints them only when the carátula says so.
        offers.map((offer) => ({ offer, shown: printableMachineryContact(offer, capture || options.advertiserData === true) }))
          .map(({ offer, shown: row }) => [
            row.ref, cell(row.contact), cell(row.company), cell(row.phone), cell(row.email), cell(row.link), cell(row.location), cell(printedNotes(row.notes) ?? ""),
            ...linkedCells("contacto", offer),
          ])),
    ],
  }));

  const life = (row: { usefulLife: number | null }) => row.usefulLife ?? market.usefulLife;
  const remaining = (age: number | null, usefulLife: number | null) => (age === null || usefulLife === null ? EMPTY : whole(Math.max(usefulLife - age, 0)));
  type Characteristic = [string, string, (row: (typeof offers)[number]) => string];
  // What the subject has no datum for here (it has no offer price, G75 of the book is blank; its location is the
  // valuation's, not one of these rows): blank, not the «—» of a datum still to capture, which the editor marks as missing.
  const NOT_APPLICABLE = "";
  // As the book: what describes the equipment first, the appraiser's own rows after it, and the lives and the price at the end.
  const description: Characteristic[] = [
    [rowLabel("brand", "Marca"), cell(subject.brand), (row) => cell(row.brand)],
    [rowLabel("model", "Modelo"), cell(subject.model), (row) => cell(row.model)],
    [rowLabel("year", "Año"), cell(subject.year), (row) => cell(row.year)],
    [rowLabel("hours", use.characteristic), cell(subject.hours), (row) => cell(row.hours)],
    [rowLabel("location", "Ubicación"), NOT_APPLICABLE, (row) => cell(row.location)],
  ];
  const figures: Characteristic[] = [
    [rowLabel("age", "Edad"), whole(subject.age), (row) => whole(row.age)],
    [rowLabel("usefulLife", "V.U.T."), whole(subject.usefulLife), (row) => whole(life(row))],
    ["V.U.R.", remaining(subject.age, subject.usefulLife), (row) => remaining(row.age, life(row))],
    [rowLabel("price", "Precio Oferta"), NOT_APPLICABLE, (row) => (row.price === null ? EMPTY : money(row.price))],
  ];
  const fixed = ([concept, subjectValue, value]: Characteristic) => [concept, subjectValue, ...offers.map(value)];
  // The editor keeps the rows still without a concept, to write it in them.
  const free = market.characteristics
    .filter((row) => capture || row.label.trim())
    .map((row) => [row.label.trim() || EMPTY, cell(row.subject), ...places.map(({ place }) => cell(row.values[place] ?? ""))]);
  apartados.push(generatedApartado(`${MARKET_PREFIX}-caracteristicas`, "CARACTERÍSTICAS TÉCNICAS", {
    tables: [generatedTable(machineryMarketTableId("caracteristicas"), "Características técnicas",
      // Each column mixes texts and figures by row: never a numeric column (video 9.9, 18:08).
      [textColumn("Concepto"), { ...figureColumn("Sujeto"), text: true }, ...offers.map((row) => ({ ...figureColumn(`Comparable ${row.ref}`), text: true }))],
      [...description.map(fixed), ...free, ...figures.map(fixed)])],
  }));

  // Being captured, each figure goes with its decimals and the formula it is calculated with (video 9.3, 25:08).
  const fig = (text: string, value: number | null | undefined, more: Omit<GeneratedFigure, "text" | "value"> = {}): GeneratedCell => (capture ? { text, value, ...more } : text);
  const needsRating = ageFormulaUsesRating(market.ageFormula);
  const homologated = capture ? offers : offers.filter((row) => isOfferComplete(row, market.usefulLife, needsRating));
  // The FEd column, unless the appraiser took it out (video 9.11, 07:30): then the factors start where it was.
  const withAge = market.ageFormula?.method !== "none";
  const shift = withAge ? 0 : -1;
  const computed = new Map(result?.offers.map((row) => [row.id, row]) ?? []);
  if ((result && homologated.length) || capture || options.structure) {
    const factors = machineryFactorColumns(market);
    const columns = MACHINERY_HOMOLOGATION_COLUMNS;
    const choice = machineryStatisticsOf(market);
    const stats = machineryStatistics(market, result);
    const values = result?.offers.map((row) => row.value) ?? [];
    const statisticRows: TableSummaryRow[] = stats
      ? choice.order.filter((key) => !choice.hidden.includes(key)).map((key) => ({ id: key, label: `${statisticLabel(choice, key)}:`, value: machineryStatisticText(key, choice, stats, values) }))
      : [];
    apartados.push(generatedApartado(`${MARKET_PREFIX}-homologacion`, `CÁLCULO DE V.N.R. HOMOLOGADO ${scope}`, {
      tables: [generatedTable(machineryMarketTableId("homologacion"), "V.N.R. homologado",
        [
          { ...figureColumn("REF."), id: columns.ref },
          { ...moneyColumn(plainLabel("price")), id: columns.price },
          { ...figureColumn(plainLabel("fees")), id: columns.fees },
          { ...figureColumn(plainLabel("installation")), id: columns.installation },
          { ...figureColumn("Σ Gast"), id: columns.expenses },
          { ...moneyColumn("Valor de oferta puesto en sitio"), id: columns.onSite },
          ...(withAge ? [{ ...figureColumn("FEd", { group: HOMOLOGATION }), id: columns.age }] : []),
          ...factors.map((factor) => ({ ...figureColumn(factor.label, { group: HOMOLOGATION }), id: machineryFactorColumnId(factor.key) })),
          { ...resultantColumn("FRe", HOMOLOGATION), id: columns.resultant },
          { ...moneyColumn("V.N.R. Unitario Instalado"), id: columns.value },
          ...linkedColumns("homologacion"),
        ],
        homologated.map((row) => {
          const values = computed.get(row.ref);
          const at = market.offers.indexOf(row);
          const captured = (text: string, value: number | null, field: string) => fig(text, value, { typed: market.formulas?.[`offers.${at}.${field}`] ?? null });
          const typed = (name: MachineryFigure) => market.formulas?.[`offers.${at}.figures.${name}`] ?? (row.figures?.[name] === undefined ? undefined : null);
          const usefulLife = life(row);
          const applied = row.age === null || usefulLife === null ? null : effectiveUsefulLife(row.age, usefulLife, true);
          return [
            row.ref, captured(row.price === null ? EMPTY : money(row.price), row.price, "price"),
            captured(rate(row.fees), row.fees, "fees"), captured(rate(row.installation), row.installation, "installation"),
            fig(rate(row.fees + row.installation), row.fees + row.installation, { formula: "=C#+D#" }),
            fig(values ? money(values.adjustedPrice) : EMPTY, values?.adjustedPrice, { formula: "=B#*(1+E#)", typed: typed("onSite") }),
            ...(withAge ? [fig(values ? figure(values.ageFactor) : EMPTY, values?.ageFactor, {
              formula: applied === null || row.age === null || (needsRating && row.rating === null)
                ? null
                : machineryAgeFactorCellFormula(market.ageFormula, row.age, applied, row.rating === null ? 1 : conservationFactor(row.rating)),
            })] : []),
            ...factors.map((factor): GeneratedCell => fig(figure(machineryOfferFactor(row, factor.key)), machineryOfferFactor(row, factor.key), { typed: null })),
            fig(values ? figure(values.resultantFactor) : EMPTY, values?.resultantFactor, {
              formula: `=${[...(withAge ? ["G#"] : []), ...factors.map((_, index) => `${gridColumn(7 + shift + index)}#`)].join("*") || "1"}`, typed: typed("resultant"),
            }),
            fig(values ? money(values.value) : EMPTY, values?.value, { formula: `=${gridColumn(7 + shift + factors.length)}#*F#`, typed: typed("value") }),
            ...linkedCells("homologacion", row),
          ];
        }),
        {
          summaryBoxes: result ? [
            { id: "valores", position: "bottom", align: "end", caption: "Valores homologados resultantes", rows: statisticRows },
            {
              id: "valor",
              position: "bottom",
              align: "end",
              rows: [
                // The value the appraiser adopts, as a real estate market's (video 9.12, 01:01); the median while none is typed.
                { id: "adoptado", label: "Valor homologado a utilizar:", value: money(result.adopted), emphasis: "strong" as const },
                ...(market.additionalAmount || options.additionalAmount ? [{ id: "adicional", label: "Monto adicional a considerar:", value: money(market.additionalAmount ?? 0) }] : []),
                { id: "valor", label: "VALOR COMPARATIVO DE MERCADO:", value: money(result.value), emphasis: "total" as const },
                { id: "letras", label: "Cifra en letras:", value: amountInWords(result.value) },
              ],
            },
          ] : [],
          notes: [...ageMethodNotes(market), ...justificationNotes(market)],
        })],
    }));
  }

  return [generatedBlock(MARKET_PREFIX, `ENFOQUE COMPARATIVO DE MERCADO ${scope}`, { apartados })];
}

/** The sentence over the offer level, unless the appraiser writes another. */
/** The subbloque of the offer level. */
export const MACHINERY_OFFER_APARTADO_ID = `${MARKET_PREFIX}-oferta`;
export const MACHINERY_OFFER_INTRO = "Nivel de oferta observada durante la investigación de mercado.";


/** The cell of the homologation each captured figure of an offer sits in, by its path ("offers.0.figures.resultant"). */
export function machineryFormulaPlaces(market: Pick<MachineryMarketDto, "offers" | "characteristics">): (path: string) => FormulaCellPlace | null {
  const rows = machineryCaptureRows(market).homologacion;
  return (path) => {
    const [list, index, name, figure] = path.split(".");
    const rowId = list === "offers" && name === "figures" ? rows[Number(index)] : undefined;
    const columnId = MACHINERY_HOMOLOGATION_COLUMNS[figure as MachineryFigure];
    return rowId && columnId ? { tableId: machineryMarketTableId("homologacion"), rowId, columnId } : null;
  };
}
