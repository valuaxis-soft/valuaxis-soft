/**
 * The statistical methods in the dictamen, in the section «MÉTODOS
 * ALTERNATIVOS»: a block per method and market (until 7 Dec 2026 one
 * «MÉTODOS ALTERNATIVOS PARA ESTIMACIÓN DE VALOR» per market with both), every
 * market's regression first and then every market's goal programming. Each
 * with its own criteria and scales and its data, then the regression (a brief
 * table, its equation, constants and variables, and the conclusion last) or
 * the goal programming (its coefficients and the conclusion), only when the
 * appraiser turns "Mostrar en el dictamen" on and it can be computed; and, if
 * asked, the table that sets it beside the market's homologation. None is adopted.
 * The technical tables (sums and products, statistics, analysis of variance,
 * coefficients, deviations and contributions) go to the calculation memory,
 * and to the dictamen only if the appraiser marks them (video 5.3).
 */
import type { GoalProgrammingFit } from "../engine/goal-programming";
import { MAX_PRODUCT_VARIABLES, constantLetters, variableLetters, type RegressionFit } from "../engine/regression";
import type { AppSection, Block, TableContent } from "../model";
import { BINDING_MARGIN_EXTRA_PX } from "../services/page-presentation";
import type { TableNote, TableSummaryBox } from "../services/table";
import { PORTRAIT_CONTENT_WIDTH_PX, planTablePrintFit, type PrintFitColumn } from "../services/table-print-fit";
import { factorDecimals } from "./calculation-precision";
import { parseDecimal } from "./free-formula";
import {
  EMPTY,
  figure,
  figureColumn,
  generatedApartado,
  generatedBlock,
  generatedTable,
  money,
  moneyColumn,
  textColumn,
  whole,
  type GeneratedColumn,
} from "./generated-content";
import { layoutOf } from "./generated-table-layout";
import { GENERATED_BLOCK_PREFIX, replaceGeneratedBlocks } from "./market-document";
import { isRentComparableType, marketScope, type ComparableType } from "./market-types";
import {
  DEFAULT_GOAL_TITLE,
  DEFAULT_REGRESSION_TITLE,
  codedValue,
  codingNote,
  computeStatisticalGoal,
  computeStatisticalRegression,
  fieldLabel,
  goalView,
  GOAL_EXTRA_TABLES,
  REGRESSION_EXTRA_TABLES,
  formatScaleValue,
  scaleValues,
  showsComparison,
  subjectAreaOf,
  type GoalExtraTable,
  type RegressionExtraTable,
  type StatisticalCalculationDto,
  type StatisticalMethod,
  type StatisticalRegressionResult,
  type StatisticalVariableDto,
} from "./statistical-types";

const prefixFor = (type: ComparableType) => `${GENERATED_BLOCK_PREFIX}estadistico-${type.toLowerCase()}`;

/** The columns of each part of a table the appraiser already worked on in parts (`workedSplitTables`). */
export const MAX_PRINTED_COLUMNS = 8;
/** A data table goes on in a second one, with REF again, only when its columns do not fit the page at this letter. */
const MIN_WIDE_TABLE_FONT_PX = 9;
/** The narrowest upright page: with the binding margin. */
const PAGE_WIDTH_PX = PORTRAIT_CONTENT_WIDTH_PX - BINDING_MARGIN_EXTRA_PX.wide;

/** The legend of a statistical value, in plain words (observations of 27 Oct 2026). */
export const STATISTICAL_VALUE_NOTE = "Valor estadístico estimado; se compara con el promedio y la mediana homologados.";
const NOT_ADOPTED_NOTE = "Ningún método se adopta automáticamente: el valor lo concluye el valuador.";
export const NO_CONTRIBUTION_NOTE = "Este criterio no aporta en la solución.";

/** Constants with eight significant figures: a coefficient of 0.0034702172 keeps its digits. */
const significant = new Intl.NumberFormat("es-MX", { maximumSignificantDigits: 8 });
const amount = (value: number) => (Number.isInteger(value) ? whole(value) : figure(value));

/** "Y = 37.242817 + 0.0034702172·X − 0.35639358·Z": the equation with its constants. */
export function regressionEquation(fit: Pick<RegressionFit, "coefficients" | "k">): string {
  const letters = variableLetters(fit.k);
  return `Y = ${significant.format(fit.coefficients[0])}${fit.coefficients.slice(1).map((value, j) =>
    ` ${value < 0 ? "−" : "+"} ${significant.format(Math.abs(value))}·${letters[j]}`).join("")}`;
}

type Column = { column: GeneratedColumn; cells: string[] };

/** What a column asks of the page: its header and its longest values (a hundred and more comparables are not measured one by one). */
const fitColumn = ({ column, cells }: Column): PrintFitColumn => ({
  header: column.name,
  cells: [...cells].sort((a, b) => b.length - a.length).slice(0, 8),
  ...(column.noWrap ? { noWrap: true } : {}),
});

const fitsThePage = (columns: PrintFitColumn[]): boolean => {
  const fit = planTablePrintFit(columns, PAGE_WIDTH_PX);
  return fit.kind === "natural" || (fit.fits && fit.fontPx >= MIN_WIDE_TABLE_FONT_PX);
};

/**
 * Splits the columns of a table too wide for the page: the first part takes
 * as many as fit; each next one repeats the first column (REF) and goes on.
 * By their width, not by their number (video 8.16, 19:22: the table of sums
 * printed eight columns with room for the ninth, and YZ alone under it).
 * `limit`, the columns of each part of a table already worked on in parts.
 */
export function splitColumns(columns: Column[], limit?: number): Column[][] {
  const parts: Column[][] = [];
  const asked = new Map(columns.map((column) => [column, fitColumn(column)] as const));
  let part: Column[] = [];
  for (const column of columns) {
    const next = [...part, column];
    if (part.length > 1 && (limit ? next.length > limit : !fitsThePage(next.map((item) => asked.get(item)!)))) {
      parts.push(part);
      part = [columns[0], column];
    } else part = next;
  }
  return part.length ? [...parts, part] : parts;
}

/** A table before it is written: the dictamen prints it with `generatedTable`, the calculation memory as plain rows. */
type TableSpec = {
  id: string;
  title: string;
  columns: GeneratedColumn[];
  rows: string[][];
  summaryBoxes?: TableSummaryBox[];
  notes?: TableNote[];
  rowKeys?: string[];
};

/**
 * A table of the block, fitted to its content (video 5.3, 18:27): every table
 * of the alternative methods is brief. A width the appraiser chose in "Formato
 * de la tabla" is kept over this one (`GeneratedTableLayout.widthMode`).
 */
const written = (spec: TableSpec): TableContent => generatedTable(spec.id, spec.title, spec.columns, spec.rows, {
  ...(spec.summaryBoxes ? { summaryBoxes: spec.summaryBoxes } : {}),
  ...(spec.notes ? { notes: spec.notes } : {}),
  ...(spec.rowKeys ? { rowKeys: spec.rowKeys } : {}),
  widthMode: "content",
});

/** One or more tables from a list of columns, REF first, the boxes and notes under the last one. */
function splitTables(id: string, title: string, columns: Column[], options: { summaryBoxes?: TableSummaryBox[]; notes?: TableNote[]; rowKeys?: string[]; worked?: ReadonlySet<string> }): TableSpec[] {
  const parts = splitColumns(columns, options.worked?.has(id) ? MAX_PRINTED_COLUMNS : undefined);
  return parts.map((part, index) => {
    const last = index === parts.length - 1;
    const rows = (part[0]?.cells ?? []).map((_, row) => part.map((item) => item.cells[row]));
    return {
      id: index ? `${id}-${index + 1}` : id,
      title: parts.length > 1 ? `${title} (${index + 1} de ${parts.length})` : title,
      columns: part.map((item) => item.column),
      rows,
      ...(options.rowKeys ? { rowKeys: options.rowKeys } : {}),
      ...(last && options.summaryBoxes ? { summaryBoxes: options.summaryBoxes } : {}),
      ...(last && options.notes ? { notes: options.notes } : {}),
    };
  });
}

/**
 * The conclusion always goes last (video 5.3, 19:28): its box and the note of
 * the statistical value close the last table printed, after any other.
 */
function closedWith(specs: TableSpec[], conclusion: TableSummaryBox): TableSpec[] {
  return specs.map((spec, index) => (index === specs.length - 1
    ? { ...spec, summaryBoxes: [...(spec.summaryBoxes ?? []), conclusion], notes: [...(spec.notes ?? []), { position: "bottom", text: STATISTICAL_VALUE_NOTE }] }
    : spec));
}

/** A value as written, or the number its formula gives ("=180*2" prints 360): the dictamen never prints a formula. */
function writtenValue(text: string): string {
  if (!text.trim().startsWith("=")) return text;
  const value = parseDecimal(text);
  return value === null ? text : formatScaleValue(Number(value.toFixed(6)));
}

/** A criterion's value as the data table prints it: "Regular (2)", "35 (25)" for a contrary one, as written otherwise. */
function printedValue(variable: StatisticalVariableDto, text: string): string {
  if (!text.trim()) return EMPTY;
  const coded = codedValue(variable, text);
  const written = writtenValue(text);
  if (!coded.ok) return written;
  if (variable.coding === "DIRECT") return written;
  const label = variable.coding === "SCALE" ? scaleValues(variable).find((level) => level.value === coded.value)?.label ?? text : written;
  return `${label} (${formatScaleValue(Number(coded.value.toFixed(6)))})`;
}

/** "Escala de CALIDAD: Popular = 1, Medio = 2…" and "VUR: 60 − valor capturado": how each criterion became a number. */
function codingNotes(calculation: StatisticalCalculationDto): TableNote[] {
  const { settings } = calculation;
  return settings.variables.flatMap((variable): TableNote[] => {
    const label = fieldLabel(settings, variable.key);
    if (variable.coding === "SCALE") {
      const levels = scaleValues(variable).map((level) => `${level.label} = ${formatScaleValue(level.value)}`);
      return levels.length ? [{ position: "bottom", label: `Escala de ${label}:`, text: levels.join(", ") }] : [];
    }
    const note = codingNote(variable, label);
    return note ? [{ position: "bottom", text: note }] : [];
  });
}

/** The comparables and the subject with their criteria, coded, in as many tables as the width needs. */
function dataTables(calculation: StatisticalCalculationDto, prefix: string, unitColumn: boolean, worked?: ReadonlySet<string>): TableContent[] {
  const { settings } = calculation;
  const rent = isRentComparableType(settings.comparableType);
  const included = calculation.comparables.filter((comparable) => !comparable.excluded);
  const area = (values: Record<string, string>) => parseDecimal(values.area ?? "") ?? 0;
  const columns: Column[] = [
    { column: figureColumn("REF"), cells: ["SUJETO", ...included.map((comparable) => String(comparable.reference))] },
    { column: moneyColumn(rent ? "RENTA $" : "PRECIO $"), cells: [EMPTY, ...included.map((comparable) => (comparable.price ? money(comparable.price) : EMPTY))] },
    ...(unitColumn ? [{
      column: moneyColumn(rent ? "$/M²/MES" : "$/M²"),
      cells: [EMPTY, ...included.map((comparable) => (comparable.price && area(comparable.values) > 0 ? money(comparable.price / area(comparable.values)) : EMPTY))],
    }] : []),
    ...settings.variables.map((variable, j): Column => ({
      column: textColumn(`${variableLetters(settings.variables.length)[j]} (${fieldLabel(settings, variable.key).toUpperCase()})`, "center"),
      cells: [printedValue(variable, settings.subject[variable.key] ?? ""), ...included.map((comparable) => printedValue(variable, comparable.values[variable.key] ?? ""))],
    })),
  ];
  return splitTables(`${prefix}-tabla-datos`, "Datos de los métodos alternativos", columns, {
    worked,
    rowKeys: ["sujeto", ...included.map((comparable) => String(comparable.reference))],
    notes: [
      { position: "top", text: "Criterios de cada comparable y del sujeto; entre paréntesis, el número que toma cada uno con su codificación." },
      ...codingNotes(calculation),
    ],
  }).map(written);
}

/**
 * The regression's tables: the brief one of the dictamen (each comparable's
 * Y and Y estimated, the equation, the constants and the variables), and the
 * technical ones of the calculation memory (Excel's table of sums and
 * products, the statistics, the analysis of variance and the coefficients).
 */
function regressionSpecs(calculation: StatisticalCalculationDto, result: StatisticalRegressionResult, prefix: string, worked?: ReadonlySet<string>) {
  const { settings } = calculation;
  const { fit, data } = result;
  const rent = isRentComparableType(settings.comparableType);
  const decimals = factorDecimals(calculation.precision);
  const letters = variableLetters(fit.k);
  const constants = constantLetters(fit.k);
  const unit = rent ? "$/M²/MES" : "$/M²";
  const yName = settings.dependent === "PRICE" ? (rent ? "RENTA $" : "PRECIO $") : unit;
  const names = new Map<string, string>([["Y", yName], ...letters.map((letter, j): [string, string] => [letter, data.variables[j].toUpperCase()])]);
  const workbook = fit.k <= MAX_PRODUCT_VARIABLES;
  const showResidual = settings.regression.showResidual === true;
  const cell = (value: number) => figure(value, Number.isInteger(value) ? 0 : 2);
  const residuals = new Map(fit.residuals.map((row) => [row.id, row]));
  const references = data.rows.map((row) => String(row.reference));
  const brief: TableSpec = {
    id: `${prefix}-tabla`,
    title: "Regresión lineal",
    columns: [
      figureColumn("REF"), figureColumn(`Y (${yName})`), figureColumn("Y ESTIMADO"),
      ...(showResidual ? [figureColumn("RESIDUO")] : []),
    ],
    rows: data.rows.map((row) => {
      const estimate = residuals.get(String(row.reference));
      return [String(row.reference), cell(row.y), cell(estimate?.fitted ?? Number.NaN), ...(showResidual ? [cell(estimate?.residual ?? Number.NaN)] : [])];
    }),
    rowKeys: references,
    summaryBoxes: [
      { id: "constantes", position: "bottom", align: "start", caption: "CONSTANTES", rows: fit.coefficients.map((value, index) => ({ label: `${constants[index]} =`, value: significant.format(value) })) },
      {
        id: "variables",
        position: "bottom",
        align: "end",
        caption: "VARIABLES",
        rows: [
          ...letters.map((letter, j) => ({ label: `SI: ${letter} (${data.variables[j]}) =`, value: amount(data.subject[j]) })),
          { id: "y", label: "Y =", value: fit.equation.replace("Y = ", "").replaceAll(" ", "") },
        ],
      },
    ],
    notes: [
      { position: "top", text: "Valor de cada comparable (Y) y el que estima la ecuación; los criterios están en la tabla de datos." },
      // First the equation, then its constants and variables (video 5.3, 19:03).
      { position: "table", label: "Ecuación de regresión lineal:", text: regressionEquation(fit) },
    ],
  };
  const productColumns: Column[] = fit.columns.map((column): Column => ({
    column: figureColumn(column.name === "N" ? "N" : names.has(column.name) ? `${column.name} (${names.get(column.name)})` : column.name),
    cells: [...data.rows.map((row, index) => (column.name === "N" ? String(row.reference) : cell(column.values[index]))), column.name === "N" ? `N = ${whole(fit.n)}` : workbook ? cell(column.sum) : EMPTY],
  }));
  const products = splitTables(`${prefix}-productos`, workbook ? "Tabla de sumas y productos" : "Datos codificados de la regresión", productColumns, {
    worked,
    notes: [{ position: "table", text: workbook ? "Datos codificados de los comparables con sus productos y, en el último renglón, las sumas de la tabla de valores." : "Datos codificados de los comparables." }],
  });
  const stat = (value: number | null) => figure(value, decimals);
  const statistics: TableSpec = {
    id: `${prefix}-estadisticas`,
    title: "Estadísticas de la regresión",
    columns: [textColumn("ESTADÍSTICAS DE LA REGRESIÓN"), figureColumn("VALOR")],
    rows: [
      ["Coeficiente de correlación múltiple (R)", stat(fit.multipleR)],
      ["Coeficiente de determinación R²", stat(fit.rSquared)],
      ["R² ajustado", stat(fit.adjustedRSquared)],
      ["Error típico", stat(fit.standardError)],
      ["Observaciones", whole(fit.n)],
    ],
  };
  const anova = fit.anova;
  const anovaTable: TableSpec | null = anova ? {
    id: `${prefix}-anova`,
    title: "Análisis de varianza",
    columns: [
      textColumn("ANÁLISIS DE VARIANZA"), figureColumn("GRADOS DE LIBERTAD"), figureColumn("SUMA DE CUADRADOS"),
      figureColumn("PROMEDIO DE LOS CUADRADOS"), figureColumn("F"), figureColumn("VALOR CRÍTICO DE F"),
    ],
    rows: [
      ["Regresión", whole(anova.regression.df), stat(anova.regression.sumSquares), stat(anova.regression.meanSquare), stat(anova.f), anova.significanceF === null ? EMPTY : figure(anova.significanceF, Math.max(decimals, 4))],
      ["Residuos", whole(anova.residual.df), stat(anova.residual.sumSquares), stat(anova.residual.meanSquare), "", ""],
      ["Total", whole(anova.total.df), stat(anova.total.sumSquares), "", "", ""],
    ],
    notes: [{ position: "table", text: "Valor crítico de F: probabilidad de obtener una F así de grande si los criterios no explicaran el precio, como lo reporta Excel." }],
  } : null;
  const unitValue = result.unitValue === null ? [] : [{ id: "unitario", label: rent ? "RENTA ESTIMADA/M²/MES:" : "PRECIO ESTIMADO/M²:", value: money(result.unitValue), emphasis: "strong" as const }];
  const conclusion: TableSummaryBox = {
    id: "conclusiones",
    position: "bottom",
    align: "end",
    caption: "CONCLUSIONES",
    rows: [...unitValue, { id: "valor", label: rent ? "RENTA MENSUAL ESTIMADA:" : "VALOR ESTIMADO DEL INMUEBLE:", value: money(result.value), emphasis: "total" }],
  };
  const extras: Record<RegressionExtraTable, TableSpec[]> = {
    products,
    statistics: [statistics],
    anova: anovaTable ? [anovaTable] : [],
    coefficients: [coefficientsSpec(fit, `${prefix}-coeficientes`, decimals)],
    contributions: [regressionContributionSpec(fit, data.subject, `${prefix}-contribucion`, yName)],
  };
  return { brief, extras, conclusion };
}

/** The title Álvaro gives the table of each criterion's part in the subject's value (video 7.3, 30:58). */
export const CONTRIBUTION_TABLE_TITLE = "Tabla de contribución de criterios";

/** One line of the regression's table of contributions: the constant or a criterion, its coefficient, the subject's value and their product. */
export type RegressionContribution = { constant: string; name: string; coefficient: number; subjectValue: number; contribution: number };

/**
 * What each criterion contributes to the subject's Y in the regression (V7.3-29),
 * as the goal programming's table: the intercept (× 1) and each coefficient
 * times the subject's value; their sum is the Y the equation estimates.
 */
export function regressionContributions(fit: Pick<RegressionFit, "coefficientTable">, subject: readonly number[]): RegressionContribution[] {
  return fit.coefficientTable.map((row, index) => {
    const subjectValue = index === 0 ? 1 : subject[index - 1] ?? 0;
    return { constant: row.constant, name: row.name, coefficient: row.coefficient, subjectValue, contribution: row.coefficient * subjectValue };
  });
}

function regressionContributionSpec(fit: RegressionFit, subject: readonly number[], id: string, yName: string): TableSpec {
  const rows = regressionContributions(fit, subject);
  const total = rows.reduce((sum, row) => sum + row.contribution, 0);
  return {
    id,
    title: `${CONTRIBUTION_TABLE_TITLE} (regresión)`,
    columns: [textColumn("CRITERIO"), figureColumn("COEFICIENTE"), figureColumn("SUJETO"), figureColumn("CONTRIBUCIÓN")],
    rows: [
      ...rows.map((row) => [
        row.name === "Intercepción" ? `${row.constant} (Intercepción)` : `${row.constant} (${row.name})`,
        significant.format(row.coefficient), amount(row.subjectValue), figure(row.contribution),
      ]),
      [`VALOR Y ESTIMADO (${yName})`, "", "", figure(total)],
    ],
    rowKeys: [...rows.map((row) => row.constant), "total"],
    notes: [{ position: "table", text: "Contribución = coeficiente × valor del sujeto en cada criterio; la intercepción entra una vez. Su suma es la Y que estima la ecuación." }],
  };
}

/** Under the coefficients table: what the probability and the limits mean, in plain words. */
export const COEFFICIENTS_NOTE =
  "Probabilidad: la de obtener un estadístico t así de grande si el coeficiente fuera cero; menor a 0.05, el criterio pesa en el precio. Los límites son el intervalo de confianza al 95 %, como los reporta Excel.";

/**
 * The criteria whose coefficient is not told from zero at 95 %, named with
 * their probability: a notice for the appraiser in the panel, never a block
 * nor a recommendation (FAL-39). Null when there is none.
 */
export function notSignificantNote(fit: Pick<RegressionFit, "coefficientTable">): string | null {
  const criteria = fit.coefficientTable.filter((row) => row.name !== "Intercepción" && row.p !== null && row.p >= 0.05);
  if (!criteria.length) return null;
  const names = criteria.map((row) => `${row.name} (${figure(row.p, 4)})`).join(", ");
  return criteria.length > 1
    ? `Con estos datos, los coeficientes de ${names} no se distinguen de cero: su probabilidad es de 0.05 o más.`
    : `Con estos datos, el coeficiente de ${names} no se distingue de cero: su probabilidad es de 0.05 o más.`;
}

/**
 * Excel's coefficients table: a row for the intercept and one per variable
 * with the coefficient, its standard error, t, the probability and the 95 %
 * limits. The statistics are blank when the fit is exact.
 */
function coefficientsSpec(fit: RegressionFit, id: string, decimals: number): TableSpec {
  const stat = (value: number | null) => (value === null ? EMPTY : figure(value, Math.max(decimals, 4)));
  return {
    id,
    title: "Coeficientes de la regresión",
    columns: [
      textColumn("CRITERIO"), figureColumn("COEFICIENTES"), figureColumn("ERROR TÍPICO"), figureColumn("ESTADÍSTICO t"),
      figureColumn("PROBABILIDAD"), figureColumn("INFERIOR 95 %"), figureColumn("SUPERIOR 95 %"),
    ],
    rows: fit.coefficientTable.map((row) => [
      row.name === "Intercepción" ? row.name : `${row.constant} (${row.name})`,
      significant.format(row.coefficient), stat(row.standardError), stat(row.t), stat(row.p), stat(row.lower95), stat(row.upper95),
    ]),
    rowKeys: fit.coefficientTable.map((row) => row.constant),
    notes: [{ position: "table", text: COEFFICIENTS_NOTE }],
  };
}

/**
 * The goal programming's tables: the brief one of the dictamen (each
 * criterion's coefficient and the subject's value, video 5.3, 20:56) and the
 * technical ones of the calculation memory (the deviation of each comparable
 * and the part of each criterion in the subject's value).
 */
function goalSpecs(calculation: StatisticalCalculationDto, fit: GoalProgrammingFit, prefix: string) {
  const rent = isRentComparableType(calculation.settings.comparableType);
  const brief: TableSpec = {
    id: `${prefix}-coeficientes`,
    title: "Coeficientes de la programación por metas",
    columns: [textColumn("CRITERIO"), figureColumn("COEFICIENTE"), figureColumn("VALOR SUJETO")],
    rows: fit.contributions.map((row) => [row.name, significant.format(row.coefficient), amount(row.subjectValue)]),
    notes: [{ position: "table", text: "Valor del sujeto = Σ coeficiente × valor del sujeto en cada criterio." }],
  };
  const deviations: TableSpec = {
    id: `${prefix}-desviaciones`,
    title: "Desviaciones de la programación por metas",
    columns: [
      figureColumn("REF"), moneyColumn(rent ? "RENTA $" : "PRECIO $"), moneyColumn("ESTIMADO $"),
      moneyColumn("p (POR DEBAJO)"), moneyColumn("n (POR ENCIMA)"), textColumn("OBSERVACIÓN", "center"),
    ],
    rows: fit.deviations.map((row) => [row.id, money(row.observed), money(row.fitted), money(row.positive), money(row.negative), row.observe ? "A observar" : EMPTY]),
    rowKeys: fit.deviations.map((row) => row.id),
    notes: [
      { position: "top", text: "Modelo: mínimo de Σ (p + n) sujeto a Σ criterio × coeficiente + p − n = precio de cada comparable; coeficientes y desviaciones ≥ 0, sin ordenada al origen." },
      { position: "table", text: `«A observar»: el modelo no alcanza su precio; conviene revisar ese comparable. Suma de desviaciones: ${money(fit.objective)}.` },
    ],
  };
  const contributions: TableSpec = {
    id: `${prefix}-contribucion`,
    title: `${CONTRIBUTION_TABLE_TITLE} (programación por metas)`,
    columns: [textColumn("CRITERIO"), figureColumn("COEFICIENTE"), figureColumn("VALOR SUJETO"), moneyColumn("CONTRIBUCIÓN $"), textColumn("NOTA")],
    rows: fit.contributions.map((row) => [row.name, significant.format(row.coefficient), amount(row.subjectValue), money(row.contribution), row.contributes ? "" : NO_CONTRIBUTION_NOTE]),
  };
  const conclusion: TableSummaryBox = {
    id: "conclusiones",
    position: "bottom",
    align: "end",
    caption: "CONCLUSIONES",
    rows: [{ id: "valor", label: rent ? "RENTA MENSUAL ESTIMADA:" : "VALOR ESTIMADO DEL INMUEBLE:", value: money(fit.estimate), emphasis: "total" }],
  };
  const extras: Record<GoalExtraTable, TableSpec[]> = { deviations: [deviations], contributions: [contributions] };
  return { brief, extras, conclusion };
}

/** The tables the dictamen prints of a method: the brief one, the technical ones the appraiser marked, and the conclusion last. */
function printedTables<K extends string>(specs: { brief: TableSpec; extras: Record<K, TableSpec[]>; conclusion: TableSummaryBox }, order: readonly K[], marked: readonly K[] | undefined): TableContent[] {
  const chosen = new Set(marked ?? []);
  return closedWith([specs.brief, ...order.filter((key) => chosen.has(key)).flatMap((key) => specs.extras[key])], specs.conclusion).map(written);
}

/** A technical table of the calculation memory: its title, headers, rows and notes, as written. */
export type StatisticalMemoryTable = { title: string; columns: string[]; rows: string[][]; notes: string[] };

const memoryTable = (spec: TableSpec): StatisticalMemoryTable => ({
  title: spec.title,
  columns: spec.columns.map((column) => column.name),
  rows: spec.rows,
  notes: (spec.notes ?? []).map((note) => [note.label, note.text].filter(Boolean).join(" ")),
});

/**
 * What the calculation memory prints of the alternative methods besides their
 * steps (video 5.3, 18:03–23:20): the table of sums and products, the
 * statistics, the analysis of variance and the coefficients of the
 * regression, and the deviations and contributions of the goal programming.
 * Whatever the dictamen shows.
 */
export function statisticalMemoryTables(calculation: StatisticalCalculationDto): StatisticalMemoryTable[] {
  const prefix = prefixFor(calculation.settings.comparableType);
  const regression = computeStatisticalRegression(calculation);
  const goal = computeStatisticalGoal(calculation);
  const tables: TableSpec[] = [];
  if (regression?.ok) {
    const specs = regressionSpecs(calculation, regression.result, `${prefix}-regresion`);
    tables.push(...REGRESSION_EXTRA_TABLES.flatMap((key) => specs.extras[key]).map((spec) => (spec.id.includes("-productos") ? { ...spec, title: `Regresión lineal: ${spec.title.toLowerCase()}` } : spec)));
  }
  if (goal?.outcome.ok) {
    const specs = goalSpecs(calculation, goal.outcome.fit, `${prefix}-metas`);
    tables.push(...GOAL_EXTRA_TABLES.flatMap((key) => specs.extras[key]));
  }
  // The memory has room for a wide table: the parts of a split one print as one.
  const merged = new Map<string, StatisticalMemoryTable>();
  for (const spec of tables) {
    const base = spec.title.replace(/ \(\d+ de \d+\)$/, "");
    const table = memoryTable({ ...spec, title: base });
    const previous = merged.get(base);
    if (!previous) merged.set(base, table);
    else merged.set(base, { ...previous, columns: [...previous.columns, ...table.columns.slice(1)], rows: previous.rows.map((row, index) => [...row, ...(table.rows[index] ?? []).slice(1)]) });
  }
  return [...merged.values()];
}

/** RLM, PM and the market's homologation side by side: a reference, none adopted. */
export type MethodComparisonRow = { method: string; unitValue: number | null; value: number | null };

/**
 * The rows of the comparison: the market's and each method that resolves.
 * `printed`, the dictamen's: only the methods it prints (a method with
 * "Mostrar en el dictamen" off does not appear in its comparison either).
 */
export function methodComparison(calculation: StatisticalCalculationDto, printed?: { regression: boolean; goal: boolean }): MethodComparisonRow[] {
  const regression = !printed || printed.regression ? computeStatisticalRegression(calculation) : null;
  const goal = !printed || printed.goal ? computeStatisticalGoal(calculation) : null;
  const market = calculation.market;
  const area = subjectAreaOf(calculation.settings) ?? market?.subjectArea ?? null;
  const times = (unit: number | null) => (unit !== null && area ? unit * area : null);
  const over = (value: number | null) => (value !== null && area ? value / area : null);
  const rows: MethodComparisonRow[] = [];
  if (market) {
    rows.push({ method: "Tradicional (homologación, valor de mercado)", unitValue: market.adoptedUnitValue, value: market.value });
    if (market.mean !== null) rows.push({ method: "Promedio homologado", unitValue: market.mean, value: times(market.mean) });
    if (market.median !== null) rows.push({ method: "Mediana homologada", unitValue: market.median, value: times(market.median) });
  }
  if (regression?.ok) rows.push({ method: "Regresión lineal múltiple (RLM)", unitValue: regression.result.unitValue, value: regression.result.value });
  if (goal?.outcome.ok) rows.push({ method: "Programación por metas (PM)", unitValue: over(goal.outcome.fit.estimate), value: goal.outcome.fit.estimate });
  return rows;
}

function comparisonTable(calculation: StatisticalCalculationDto, prefix: string, printed: { regression: boolean; goal: boolean }): TableContent | null {
  const rows = methodComparison(calculation, printed);
  if (rows.length < 2) return null;
  const rent = isRentComparableType(calculation.settings.comparableType);
  return generatedTable(`${prefix}-comparacion`, "Comparación de métodos", [
    textColumn("MÉTODO"), moneyColumn(rent ? "RENTA UNITARIA $/M²/MES" : "VALOR UNITARIO $/M²"), moneyColumn(rent ? "RENTA MENSUAL $" : "VALOR $"),
  ], rows.map((row) => [row.method, row.unitValue === null ? EMPTY : money(row.unitValue), row.value === null ? EMPTY : money(row.value)]), {
    notes: [{ position: "bottom", text: NOT_ADOPTED_NOTE }],
    widthMode: "content",
  });
}

/**
 * The tables of a stored block that print in several parts and whose second
 * part (or a further one) the appraiser changed: a row or a note of his, a
 * column renamed or hidden, a format. Those go on in parts, so nothing of his
 * is lost; the others print in one part when their columns fit the page.
 */
export function workedSplitTables(blocks: Block[]): ReadonlySet<string> {
  return new Set(blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]).flatMap((table) => {
    const part = /^(.+)-\d+$/.exec(table.id);
    return part && Object.keys(layoutOf(table)).length ? [part[1]] : [];
  }));
}

/** The block of each method in the section: `motor-estadistico-<tipo>-metodo-regresion`, `…-metodo-metas`. */
const methodBlockId = (type: ComparableType, method: StatisticalMethod) => `${prefixFor(type)}-metodo-${method === "regression" ? "regresion" : "metas"}`;

/** The title of each method's block (audio of 7 Dec 2026: «todo lo referente a un cálculo… y todo lo del otro»). */
const METHOD_BLOCK_TITLES: Record<StatisticalMethod, string> = {
  regression: "REGRESIÓN LINEAL MÚLTIPLE",
  goal: "PROGRAMACIÓN POR METAS",
};

/**
 * The blocks of the apartado, or none while nothing is to print: one per
 * method (audio of 7 Dec 2026), each with its own comparables and criteria,
 * its tables and its conclusion, and its comparison with the market if asked.
 * The regression keeps the ids its tables had in the block of both methods,
 * so the format the appraiser gave them stays. `worked`: see `workedSplitTables`.
 */
export function statisticalDocumentBlocks(calculation: StatisticalCalculationDto, worked?: ReadonlySet<string>): Block[] {
  const { settings } = calculation;
  // "Agregar al informe valuatorio" off, or the calculation taken away: nothing of this type prints.
  if (settings.excludedFromReport || settings.removed) return [];
  const type = settings.comparableType;
  const prefix = prefixFor(type);
  const scope = marketScope(type);
  const regression = settings.regression.enabled && settings.regression.showInDictamen ? computeStatisticalRegression(calculation) : null;
  const goal = settings.goal.enabled && settings.goal.showInDictamen ? computeStatisticalGoal(calculation) : null;
  const regressionShown = regression?.ok ? regression.result : null;
  const goalShown = goal?.outcome.ok ? goal.outcome.fit : null;
  const comparison = (method: StatisticalMethod, id: string) => (showsComparison(settings, method)
    ? comparisonTable(calculation, id, { regression: method === "regression", goal: method === "goal" })
    : null);
  const blocks: Block[] = [];
  if (regressionShown) {
    const table = comparison("regression", `${prefix}-comparacion`);
    blocks.push(generatedBlock(methodBlockId(type, "regression"), `${METHOD_BLOCK_TITLES.regression} ${scope}`, {
      apartados: [
        generatedApartado(`${prefix}-datos`, `CRITERIOS, CODIFICACIÓN Y DATOS ${scope}`, { tables: dataTables(calculation, prefix, settings.dependent === "UNIT_VALUE", worked) }),
        generatedApartado(`${prefix}-regresion`, `${(settings.regression.title || DEFAULT_REGRESSION_TITLE).toUpperCase()} ${scope}`, {
          tables: printedTables(regressionSpecs(calculation, regressionShown, `${prefix}-regresion`, worked), REGRESSION_EXTRA_TABLES, settings.regression.printedTables),
        }),
        ...(table ? [generatedApartado(`${prefix}-comparacion`, `COMPARACIÓN CON EL ENFOQUE DE MERCADO ${scope}`, { tables: [table] })] : []),
      ],
    }));
  }
  if (goalShown) {
    const table = comparison("goal", `${prefix}-metas-comparacion`);
    blocks.push(generatedBlock(methodBlockId(type, "goal"), `${METHOD_BLOCK_TITLES.goal} ${scope}`, {
      apartados: [
        generatedApartado(`${prefix}-metas-datos`, `CRITERIOS, CODIFICACIÓN Y DATOS ${scope}`, { tables: dataTables(goalView(calculation), `${prefix}-metas`, false, worked) }),
        generatedApartado(`${prefix}-metas`, `${(settings.goal.title || DEFAULT_GOAL_TITLE).toUpperCase()} ${scope}`, {
          tables: printedTables(goalSpecs(calculation, goalShown, `${prefix}-metas`), GOAL_EXTRA_TABLES, settings.goal.printedTables),
        }),
        ...(table ? [generatedApartado(`${prefix}-metas-comparacion`, `COMPARACIÓN CON EL ENFOQUE DE MERCADO ${scope}`, { tables: [table] })] : []),
      ],
    }));
  }
  return blocks;
}

/** The order the markets print in: land before buildings for sale, buildings before land for rent. */
const PRINT_ORDER: ComparableType[] = ["TERRENO_VENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA", "TERRENO_RENTA"];

const STATISTICAL_BLOCK = new RegExp(`^${GENERATED_BLOCK_PREFIX}estadistico-(${PRINT_ORDER.map((type) => type.toLowerCase()).join("|")})(?:-metodo-(regresion|metas))?$`);

/**
 * Where a block of the apartado prints: first every market's regression, then
 * every market's goal programming, each in the books' order of the markets
 * (audio of 7 Dec 2026: «primero muestro todo lo de terrenos y luego todo lo de
 * inmuebles, pero dentro de su pestañita de regresión lineal»). The block of
 * both methods of before goes where its regression would. Null: not one of them.
 */
export function statisticalBlockRank(block: Pick<Block, "id">): number | null {
  const match = STATISTICAL_BLOCK.exec(block.id.toLowerCase());
  if (!match) return null;
  const type = PRINT_ORDER.findIndex((item) => item.toLowerCase() === match[1]);
  return (match[2] === "metas" ? PRINT_ORDER.length : 0) + type;
}

/** The method a block of the apartado prints; null for the block of both methods of before, or another block. */
export function statisticalBlockMethod(block: Pick<Block, "id">): StatisticalMethod | null {
  const match = STATISTICAL_BLOCK.exec(block.id.toLowerCase());
  return match?.[2] === "metas" ? "goal" : match?.[2] === "regresion" ? "regression" : null;
}

/** The section with the blocks of the apartado in their order, each in a place one of them held; the appraiser's own blocks stay where they are. */
function inStatisticalOrder(section: AppSection): AppSection {
  const places = section.blocks.flatMap((block, index) => (statisticalBlockRank(block) === null ? [] : [index]));
  const ordered = places.map((index) => section.blocks[index]).sort((a, b) => (statisticalBlockRank(a) as number) - (statisticalBlockRank(b) as number));
  if (ordered.every((block, index) => block === section.blocks[places[index]])) return section;
  const blocks = [...section.blocks];
  places.forEach((place, index) => { blocks[place] = ordered[index]; });
  return { ...section, blocks };
}

/**
 * A market's blocks in the section «Métodos alternativos» (V7.3-19): where
 * they were, or before the first block that prints after them, so the
 * methods and the markets keep their order (`statisticalBlockRank`) whichever
 * is captured first.
 */
export function withStatisticalBlocks(section: AppSection, type: ComparableType, blocks: Block[]): AppSection {
  const prefix = prefixFor(type);
  const first = Math.min(...blocks.map((block) => statisticalBlockRank(block) ?? Number.POSITIVE_INFINITY));
  const replaced = replaceGeneratedBlocks(section, (block) => block.id.startsWith(prefix), blocks, {
    position: "end",
    placeAmong: (kept) => {
      const next = kept.findIndex((block) => (statisticalBlockRank(block) ?? -1) > first);
      return next === -1 ? null : next;
    },
  });
  return inStatisticalOrder(replaced);
}

/**
 * The block a market section kept from before the methods had a section of
 * their own: it leaves the market and the methods' section prints it,
 * written again from the methods' own data, so nothing captured is lost.
 */
export function withoutStatisticalBlocks(section: AppSection, type: ComparableType): AppSection {
  const prefix = prefixFor(type);
  return section.blocks.some((block) => block.id.startsWith(prefix))
    ? { ...section, blocks: section.blocks.filter((block) => !block.id.startsWith(prefix)) }
    : section;
}
