/**
 * The alternative methods of the appraiser's machinery workbook as blocks
 * ready to fill in (video 9.2, 6:46: «que tuviera estos métodos
 * alternativos… los pueden recrear, son tablas, valores»): the formula as it
 * prints with its «Donde:», the description of the good, the tables of the
 * method and its value with its amount in words. Their tables are ordinary
 * ones with live formulas, the workbook's
 * (docs/fase0/metodologia/04-estructura-conclusion.md): the appraiser changes
 * anything, and nothing of the engine reads them.
 *
 * Pure: no React, no side effects.
 */
import { createIndependentConcept } from "../concept-links";
import { MAX_OFFSET_PX } from "./concept-presentation";
import type { Apartado, AppSection, Block, Concept, ContentLayoutItemRef, TableContent } from "../model";
import { buildFormulaIndex, compileFormula, type FormulaScope } from "./formula-references";
import { DEFAULT_FORMULA_DISPLAY } from "./formula-notation";
import { FORMULA_TEMPLATES } from "./formula-templates";
import { ensureTableV2, type TableCellFormat, type TableCellV2, type TableFormula, type TableV2 } from "./table";

export type MethodTemplate = { key: string; name: string; build: (newId: () => string) => Block };

/** `setting`: the method's, not the property's (a weight, an exponent, a residual value): a template keeps it. */
type Column = { name: string; format?: TableCellFormat; align?: "left" | "center" | "right"; width?: number; setting?: true };
/** `settings`: a table of the method's factors, every column its setting. */
type TableInput = { title: string; printsTitle?: boolean; narrow?: boolean; settings?: true; goalProgram?: "comparables" | "coefficients"; columns: Column[]; rows: string[][] };
/** `tablesPerRow`: its tables side by side, as the workbook sets the factors. */
type PartInput = { title: string; formula?: string; text?: string; tables?: TableInput[]; tablesPerRow?: 1 | 2; result?: { label: string; formula: string } };

const MONEY: TableCellFormat = { type: "currency", unit: "mxn", precision: 2 };
const PERCENT: TableCellFormat = { type: "percent", precision: 0 };
const number = (precision: number): TableCellFormat => ({ type: "number", precision });

function tableOf(input: TableInput, newId: () => string): TableContent {
  const id = newId();
  const columns = input.columns.map((column, index) => ({ id: `${id}-c${index + 1}`, name: column.name, ...(column.format ? { format: column.format } : {}) }));
  const settingColumns = columns.filter((_, index) => input.settings || input.columns[index].setting).map((column) => column.id);
  const table: TableV2 = {
    id,
    title: input.title,
    version: 2,
    columns,
    rows: input.rows.map((cells, index) => ({
      id: `${id}-r${index + 1}`,
      cells: Object.fromEntries(columns.map((column, at): [string, TableCellV2] => [column.id, { kind: "value", value: cells[at] ?? "" }])),
    })),
    enabled: true,
    schema: {
      zones: [],
      // As thin as the workbook's; «Formato de la tabla» changes it.
      headerHeight: "compact",
      rowHeight: "compact",
      ...(input.printsTitle ? {} : { hideCaption: true }),
      ...(input.narrow ? { widthMode: "content" as const } : {}),
      ...(settingColumns.length ? { settingColumns } : {}),
      ...(input.goalProgram ? { goalProgram: input.goalProgram } : {}),
      columnPresentation: Object.fromEntries(columns.map((column, at) => [column.id, { align: input.columns[at].align ?? "center", ...(input.columns[at].width ? { width: input.columns[at].width } : {}) }])),
    },
  };
  return table as unknown as TableContent;
}

function partOf(input: PartInput, newId: () => string): Apartado {
  const concepts: Concept[] = [];
  const add = (concept: Parameters<typeof createIndependentConcept>[0], extra: Partial<Concept> = {}) => concepts.push({ ...createIndependentConcept(concept), ...extra });
  if (input.formula) {
    const template = FORMULA_TEMPLATES.find((item) => item.key === input.formula);
    if (template) {
      add({ id: newId(), label: "", value: template.source, type: "paragraph", formulaDisplay: { ...DEFAULT_FORMULA_DISPLAY, ...(template.legend ? { legend: template.legend } : {}) } });
    }
  }
  if (input.text !== undefined) add({ id: newId(), label: "", value: input.text, type: "paragraph" });
  const tables = (input.tables ?? []).map((table) => tableOf(table, newId));
  if (input.result) {
    add({ id: newId(), label: input.result.label, value: input.result.formula, type: "currency", valueFormat: "mxn-mn" });
    add({ id: newId(), label: "Cifra en letras", value: input.result.formula, type: "currency", valueFormat: "words" });
  }
  // The formula or the description first, then the tables, then the value and its words, each on a line.
  const results = input.result ? concepts.slice(-2) : [];
  const own = concepts.filter((concept) => !results.includes(concept));
  const perRow = input.tablesPerRow ?? 1;
  const items: ContentLayoutItemRef[][] = [
    ...own.map((concept): ContentLayoutItemRef[] => [{ type: "concept", id: concept.id }]),
    ...Array.from({ length: Math.ceil(tables.length / perRow) }, (_, index) => tables.slice(index * perRow, (index + 1) * perRow).map((table): ContentLayoutItemRef => ({ type: "table", id: table.id }))),
    ...results.map((concept): ContentLayoutItemRef[] => [{ type: "concept", id: concept.id }]),
  ];
  return {
    id: newId(),
    title: input.title,
    enabled: true,
    startOnNewPage: false,
    concepts,
    tables,
    images: [],
    contentLayout: { version: 2, rows: items.map((row, index) => ({ id: `r-${index}`, columns: row.map((item, column) => ({ id: `c-${index * 3 + column}`, items: [item] })) })) },
    ...(results.length ? { conceptPresentation: { mode: "custom" as const, labelGuideOffsetPx: MAX_OFFSET_PX } } : {}),
  };
}

/** The block with what starts with «=» as the live formula it is; one that could not be read would be a mistake of the template. */
function withLiveFormulas(block: Block): Block {
  const index = buildFormulaIndex([{ id: "method", label: "", title: "", sourceFile: "", enabled: true, required: false, blocks: [block] } satisfies AppSection]);
  const live = (text: string, scope: FormulaScope): TableFormula => {
    const compiled = compileFormula(text, scope);
    if (!compiled.ok) throw new Error(`${text}: ${compiled.message}`);
    return compiled.formula;
  };
  const table = (content: TableContent): TableContent => {
    const v2 = ensureTableV2(content);
    // A result prints as its column says.
    const formats = new Map(v2.columns.map((column) => [column.id, column.format]));
    return {
      ...v2,
      rows: v2.rows.map((row) => ({
        ...row,
        cells: Object.fromEntries(Object.entries(row.cells).map(([columnId, cell]): [string, TableCellV2] => [
          columnId,
          cell.kind === "value" && cell.value.startsWith("=")
            ? { kind: "formula", formula: live(cell.value, { index, table: v2 }), ...(formats.get(columnId) ? { format: formats.get(columnId) } : {}) }
            : cell,
        ])),
      })),
    } as unknown as TableContent;
  };
  return {
    ...block,
    apartados: block.apartados.map((apartado) => ({
      ...apartado,
      concepts: apartado.concepts.map((concept) => (concept.value.startsWith("=") ? { ...concept, value: "", formula: live(concept.value, { index }) } : concept)),
      tables: apartado.tables.map(table),
    })),
  };
}

function methodBlock(title: string, parts: PartInput[], newId: () => string): Block {
  return withLiveFormulas({
    id: newId(),
    title,
    sectionLabel: "",
    enabled: true,
    required: false,
    startOnNewPage: false,
    concepts: [],
    apartados: parts.map((part) => partOf(part, newId)),
    tables: [],
    images: [],
  });
}

const DESCRIPTION: PartInput = { title: "Descripción del bien a valuar", text: "" };

const CAPACITY_ROWS = 5;

/** Comparables of the regression, as the automobile workbook asks (at least ten; «I. Buscar al menos 10 comparables»). */
const REGRESSION_ROWS = 10;
/** The variables of the workbook's example: edad, kms, mm, hp, tracción; the appraiser renames or adds them. */
const REGRESSION_VARIABLES = ["Edad", "Kms", "MM", "HP", "Tracción"] as const;
const REGRESSION_COMPARABLES = "Comparables de la regresión";
const REGRESSION_COEFFICIENTS = "Coeficientes de la regresión";
const REGRESSION_APPLIED = "Aplicación de la fórmula";
/** Column letter of the n-th column (0 = A). */
const letter = (index: number) => String.fromCharCode(65 + index);

/**
 * «MÉTODO 1: REGRESIÓN - LINEAL» of the automobile workbook (video 9.9,
 * 19:10): the subject and the comparables with their variables, the
 * coefficients of the regression and the formula applied to the subject,
 * Y = b0 + b1·X1 + … + bn·Xn, rounded to tens of thousands (AH54). The
 * workbook takes the coefficients from Excel's «Análisis de datos →
 * Regresión» and pastes them; here too they are written (or pasted) in
 * their table, and the rest is calculated.
 */
function regressionBlock(newId: () => string): Block {
  const variables = REGRESSION_VARIABLES.map((name, index) => ({ name: `X${index + 1} · ${name}`, format: number(0) }));
  // The subject is the first row of the comparables (SUJ, B27 of the workbook); its X in the columns after Y.
  const subjectX = (index: number) => `[${REGRESSION_COMPARABLES}]!${letter(index + 2)}1`;
  const coefficient = (index: number) => `[${REGRESSION_COEFFICIENTS}]!B${index + 1}`;
  return methodBlock("MÉTODO DE REGRESIÓN LINEAL", [
    { title: "Fórmula a utilizar", formula: "regresion" },
    {
      title: "Metodología",
      text: "I. Buscar al menos 10 comparables en fuentes confiables y seleccionar las características más relevantes a utilizar en el cálculo.\nII. Organizar las características más relevantes por número de variables en la tabla de comparables.",
    },
    DESCRIPTION,
    {
      title: "Información de comparables",
      tables: [{
        title: REGRESSION_COMPARABLES,
        columns: [{ name: "REF.", width: 44, setting: true }, { name: "Y · Precio (oferta)", format: MONEY, align: "right" }, ...variables],
        rows: [
          ["SUJ", "", ...REGRESSION_VARIABLES.map(() => "")],
          ...Array.from({ length: REGRESSION_ROWS }, (_, index) => [`C${index + 1}`, "", ...REGRESSION_VARIABLES.map(() => "")]),
        ],
      }],
    },
    {
      title: "Resultados de la regresión",
      text: "Coeficientes del análisis de regresión (en Excel: Datos → Análisis de datos → Regresión), con Y el precio y X las variables de los comparables.",
      tables: [{
        title: REGRESSION_COEFFICIENTS,
        narrow: true,
        columns: [{ name: "Variable", align: "left", setting: true }, { name: "Coeficiente", format: number(4), align: "right" }],
        rows: [["Intercepción (b0)", ""], ...REGRESSION_VARIABLES.map((name, index) => [`Variable X${index + 1} · ${name} (b${index + 1})`, ""])],
      }],
    },
    {
      title: "Aplicando la fórmula",
      tables: [{
        title: REGRESSION_APPLIED,
        columns: [
          { name: "b0", format: MONEY, align: "right" },
          ...REGRESSION_VARIABLES.map((_, index) => ({ name: `b${index + 1}·X${index + 1}`, format: MONEY, align: "right" as const })),
          { name: "Y", format: MONEY, align: "right" },
        ],
        rows: [[
          `=${coefficient(0)}`,
          ...REGRESSION_VARIABLES.map((_, index) => `=${coefficient(index + 1)}*${subjectX(index)}`),
          `=SUMA(A1:${letter(REGRESSION_VARIABLES.length)}1)`,
        ]],
      }],
      result: { label: "VALOR DEL EQUIPO A VALOR NETO DE REPOSICIÓN (VNR)", formula: `=REDONDEAR([${REGRESSION_APPLIED}]!${letter(REGRESSION_VARIABLES.length + 1)}1,-4)` },
    },
  ], newId);
}

/** Comparables of the goal programming: the course works with six to fifteen (engine/goal-programming.ts). */
const GOAL_ROWS = 10;
const GOAL_COMPARABLES = "Comparables de la programación por metas";
const GOAL_COEFFICIENTS = "Coeficientes de la programación por metas";
const GOAL_DEVIATIONS = "Desviaciones de los comparables";
const GOAL_APPLIED = "Aplicación de los pesos al sujeto";

/**
 * «Programación por metas» (video 9.15, 06:08: «programación por metas, cómo
 * lo encuentro… debería de encontrarlo en esta sección»), as the alternative
 * methods of a property solve it in LINGO: the price of each comparable is the
 * goal, the weights b of its criteria make the sum of the deviations p and n
 * as small as possible, no constant, every b ≥ 0, and the subject is
 * Σ b·X. «Resolver como LINGO» over its table of weights solves it on the
 * server and writes them; they may be written by hand too (from LINGO). The
 * deviations and the value are formulas of its tables, rounded to tens of
 * thousands as the regression. `variables`: its criteria, the regression's
 * of the automobile workbook unless others are given.
 */
export function goalProgrammingBlock(newId: () => string, variables: readonly string[] = REGRESSION_VARIABLES): Block {
  const k = variables.length;
  // Y in B, the criteria from C on; the subject in the first row.
  const criterion = (j: number, row: number) => `[${GOAL_COMPARABLES}]!${letter(j + 2)}${row}`;
  const weight = (j: number) => `[${GOAL_COEFFICIENTS}]!$B$${j + 1}`;
  const fitted = (row: number) => variables.map((_, j) => `${weight(j)}*${criterion(j, row)}`).join("+");
  return methodBlock("MÉTODO DE PROGRAMACIÓN POR METAS", [
    { title: "Fórmula a utilizar", formula: "programacion-metas" },
    {
      title: "Metodología",
      text: "I. Buscar al menos 6 comparables (de 6 a 15) en fuentes confiables y calificar sus criterios con números.\nII. Escribir el precio de cada comparable (la meta) y sus criterios; en el primer renglón, los criterios del sujeto.\nIII. «Resolver como LINGO» calcula los pesos que hacen mínima la suma de las desviaciones; también se pueden escribir los que da LINGO.",
    },
    DESCRIPTION,
    {
      title: "Información de comparables",
      tables: [{
        title: GOAL_COMPARABLES,
        goalProgram: "comparables",
        columns: [{ name: "REF.", width: 44, setting: true }, { name: "Y · Precio (meta)", format: MONEY, align: "right" }, ...variables.map((name, j) => ({ name: `X${j + 1} · ${name}`, format: number(2) }))],
        rows: [
          ["SUJ", "", ...variables.map(() => "")],
          ...Array.from({ length: GOAL_ROWS }, (_, index) => [`C${index + 1}`, "", ...variables.map(() => "")]),
        ],
      }],
    },
    {
      title: "Resultados de la programación por metas",
      text: "Peso de cada criterio (b), el que hace mínima la suma de las desviaciones de los comparables, como lo resuelve LINGO: sin constante y ningún peso negativo.",
      tables: [{
        title: GOAL_COEFFICIENTS,
        goalProgram: "coefficients",
        narrow: true,
        columns: [{ name: "Criterio", align: "left", setting: true }, { name: "Peso (b)", format: number(4), align: "right" }],
        rows: variables.map((name, j) => [`X${j + 1} · ${name} (b${j + 1})`, ""]),
      }, {
        title: GOAL_DEVIATIONS,
        columns: [
          { name: "REF.", width: 44, setting: true },
          { name: "Precio (Y)", format: MONEY, align: "right" },
          { name: "Estimado (∑ b·X)", format: MONEY, align: "right" },
          { name: "p (por debajo)", format: MONEY, align: "right" },
          { name: "n (por encima)", format: MONEY, align: "right" },
        ],
        rows: [
          ...Array.from({ length: GOAL_ROWS }, (_, index) => {
            const row = index + 2;
            return [`C${index + 1}`, `=[${GOAL_COMPARABLES}]!B${row}`, `=${fitted(row)}`, `=MAX(0,B${index + 1}-C${index + 1})`, `=MAX(0,C${index + 1}-B${index + 1})`];
          }),
          ["∑ (p + n)", "", "", `=SUMA(D1:E${GOAL_ROWS})`, ""],
        ],
      }],
    },
    {
      title: "Aplicando la fórmula",
      tables: [{
        title: GOAL_APPLIED,
        columns: [
          ...variables.map((_, j) => ({ name: `b${j + 1}·X${j + 1}`, format: MONEY, align: "right" as const })),
          { name: "Y", format: MONEY, align: "right" },
        ],
        rows: [[
          ...variables.map((_, j) => `=${weight(j)}*${criterion(j, 1)}`),
          `=SUMA(A1:${letter(k - 1)}1)`,
        ]],
      }],
      result: { label: "VALOR DEL EQUIPO A VALOR NETO DE REPOSICIÓN (VNR)", formula: `=REDONDEAR([${GOAL_APPLIED}]!${letter(k)}1,-4)` },
    },
  ], newId);
}

export const METHOD_TEMPLATES: readonly MethodTemplate[] = [
  { key: "regresion-lineal", name: "Regresión lineal", build: regressionBlock },
  {
    key: "costo-capacidad",
    name: "Costo-capacidad",
    build: (newId) => methodBlock("MÉTODO DE COSTO-CAPACIDAD", [
      { title: "Fórmula a utilizar", formula: "costo-capacidad" },
      DESCRIPTION,
      {
        title: "Información de comparables y cálculo del costo equivalente del sujeto",
        tables: [{
          title: "Costo-capacidad",
          columns: [
            { name: "Ref.", width: 44, setting: true },
            { name: "Descripción", align: "left" },
            { name: "Marca" },
            { name: "Modelo" },
            { name: "Año" },
            { name: "Capacidad", format: number(2) },
            { name: "Valor de oferta", format: MONEY, align: "right" },
            { name: "n", format: number(2), setting: true },
            { name: "Costo-capacidad (V.R.N.)", format: MONEY, align: "right" },
            { name: "F. depreciación sujeto", format: number(4), setting: true },
            { name: "Ajustado del sujeto (V.N.R.)", format: MONEY, align: "right" },
          ],
          rows: [
            // The subject's capacity is in the last row; each cost, the workbook's =ROUND((J42/Jc)^n × offer, -2).
            ...Array.from({ length: CAPACITY_ROWS }, (_, index) => [
              `C${index + 1}`, "", "", "", "", "", "", "0.6",
              `=SI.ERROR(REDONDEAR((F$${CAPACITY_ROWS + 1}/F${index + 1})^H${index + 1}*G${index + 1},-2),0)`,
              "1",
              `=I${index + 1}*J${index + 1}`,
            ]),
            ["SUJ", "", "", "", "", "", "", "", "", "", ""],
          ],
        }],
        result: { label: "VALOR ESTIMADO POR COSTO-CAPACIDAD", formula: `=SI.ERROR(REDONDEAR(PROMEDIO.SI([Costo-capacidad]!K1:K${CAPACITY_ROWS},">0"),-3),0)` },
      },
    ], newId),
  },
  {
    key: "mexicano",
    name: "Método mexicano de valoración de maquinaria",
    build: (newId) => methodBlock("MÉTODO MEXICANO DE VALORACIÓN DE MAQUINARIA, EQUIPO Y HERRAMIENTA", [
      { title: "Fórmula a utilizar", formula: "mexicano" },
      {
        title: "Factores de depreciación",
        tablesPerRow: 2,
        tables: [
          {
            title: "Fc = Factor de conservación (apariencia física)",
            settings: true,
            printsTitle: true,
            columns: [{ name: "Condición del equipo" }, { name: "Ponderación Fc", format: number(2) }],
            rows: [["Nuevo", "0.05"], ["Muy bueno", "0.15"], ["Bueno", "0.35"], ["Regular", "0.55"], ["Malo", "0.90"]],
          },
          {
            title: "Fo = Factor de obsolescencia",
            settings: true,
            printsTitle: true,
            columns: [{ name: "Vida consumida" }, { name: "Ponderación Fo", format: number(2) }],
            rows: [["1 a 6 años", "0.15"], ["7 a 12 años", "0.30"], ["13 a 18 años", "0.45"], ["19 a 24 años", "0.60"], ["25 a 30 años", "0.75"]],
          },
        ],
      },
      DESCRIPTION,
      {
        title: "Cálculo del valor actual neto (VAN)",
        tables: [{
          title: "Valor actual neto",
          columns: [
            { name: "Cr", format: MONEY, align: "right" }, { name: "E (años)", format: number(0) }, { name: "T (años)", format: number(0) },
            { name: "Fc", format: number(2) }, { name: "Fo", format: number(2) },
            { name: "A", format: PERCENT, setting: true }, { name: "B", format: PERCENT, setting: true }, { name: "C", format: PERCENT, setting: true },
            { name: "VAN", format: MONEY, align: "right" },
          ],
          rows: [["", "", "", "", "", "40%", "40%", "20%", "=SI.ERROR(A1*(1-((B1/C1)*F1+D1*G1+E1*H1)),0)"]],
        }],
        result: { label: "VALOR DEL EQUIPO A VALOR ACTUAL NETO (VAN)", formula: "=REDONDEAR([Valor actual neto]!I1,-3)" },
      },
    ], newId),
  },
  {
    key: "ross-modificado",
    name: "Ross modificado",
    build: (newId) => methodBlock("MÉTODO ROSS MODIFICADO DE VALORACIÓN DE MAQUINARIA, EQUIPO Y HERRAMIENTA", [
      { title: "Fórmula a utilizar", formula: "ross-modificado" },
      {
        title: "Factores de depreciación",
        tablesPerRow: 2,
        tables: [
          {
            title: "Dman = Depreciación por mantenimiento",
            settings: true,
            printsTitle: true,
            columns: [{ name: "Estado aparente" }, { name: "Símbolo" }, { name: "Fact. ajuste", format: PERCENT }],
            rows: [["Excelente", "E", "100%"], ["Bueno", "B", "95%"], ["Regular", "R", "85%"], ["Malo", "M", "75%"], ["Deplorable", "D", "65%"]],
          },
          {
            title: "Dtec = Depreciación por tecnología (se aplica como 1 menos la ponderación)",
            settings: true,
            printsTitle: true,
            columns: [{ name: "Tecnología", align: "left" }, { name: "Ponderación", format: number(2) }],
            rows: [["Misma tecnología", "0.15"], ["Algunos cambios sensibles", "0.30"], ["Cambios importantes, vigente en producción", "0.45"], ["Cambios de tecnología, vigente en producción", "0.60"], ["Cambios de tecnología, no vigente en producción", "0.75"]],
          },
          {
            title: "Dmerc = Depreciación por mercado",
            settings: true,
            printsTitle: true,
            narrow: true,
            columns: [{ name: "Mercado" }, { name: "Factor", format: number(2) }],
            rows: [["Excelente", "1.00"], ["Bueno", "0.95"], ["Más que regular", "0.90"], ["Regular", "0.85"], ["Menos que regular", "0.80"], ["Malo", "0.75"], ["Muy malo", "0.70"], ["Pésimo", "0.65"]],
          },
        ],
      },
      DESCRIPTION,
      {
        title: "Cálculo del valor actual neto (VAN)",
        tables: [{
          title: "Valor actual neto de Ross",
          columns: [
            { name: "Cr", format: MONEY, align: "right" }, { name: "Vr (%)", format: PERCENT, setting: true }, { name: "n (años)", format: number(0) }, { name: "T (años)", format: number(0) },
            { name: "Dman", format: number(2) }, { name: "Dtec", format: number(2) }, { name: "Dmerc", format: number(2) },
            { name: "Dn", format: MONEY, align: "right" }, { name: "VAN", format: MONEY, align: "right" },
          ],
          rows: [["", "20%", "", "", "", "", "", "=SI.ERROR((A1-A1*B1)*C1/D1,0)", "=(A1-H1)*E1*F1*G1"]],
        }],
        result: { label: "VALOR DEL EQUIPO A VALOR ACTUAL NETO (VAN)", formula: "=REDONDEAR([Valor actual neto de Ross]!I1,-4)" },
      },
    ], newId),
  },
  {
    key: "marston-agg",
    name: "Marston y Agg",
    build: (newId) => methodBlock("MÉTODO DE MARSTON Y AGG", [
      { title: "Fórmula a utilizar", formula: "marston-agg" },
      DESCRIPTION,
      {
        title: "Cálculo del valor actual",
        tables: [{
          title: "Valor actual de Marston y Agg",
          columns: [
            { name: "VR", format: MONEY, align: "right" }, { name: "Vr (%)", format: PERCENT, setting: true }, { name: "Vu (años)", format: number(0) }, { name: "i", format: PERCENT, setting: true }, { name: "e (años)", format: number(0) },
            { name: "VA", format: MONEY, align: "right" },
          ],
          rows: [["", "10%", "", "8%", "", "=SI.ERROR(A1*((1-B1)*((1+D1)^C1-(1+D1)^E1)/((1+D1)^C1-1)+B1),0)"]],
        }],
        result: { label: "VALOR DEL EQUIPO A VALOR ACTUAL", formula: "=REDONDEAR([Valor actual de Marston y Agg]!F1,-4)" },
      },
    ], newId),
  },
  {
    key: "helio-de-caires",
    name: "Helio de Caires",
    build: (newId) => methodBlock("MÉTODO DE HELIO DE CAIRES", [
      { title: "Fórmula a utilizar", formula: "helio-de-caires" },
      {
        title: "Factor φ según el mantenimiento (μ) y el trabajo (τ)",
        tables: [{
          title: "Factor φ (μ, τ)",
            settings: true,
          columns: [{ name: "Mantenimiento (μ)" }, { name: "τ = 0" }, { name: "τ = 5" }, { name: "τ = 10" }, { name: "τ = 15" }, { name: "τ = 20" }],
          rows: [
            ["Nulo (0)", "0.8531", "1.1946", "1.6729", "2.3428", "3.2808"],
            ["Suave (5)", "0.6926", "0.9454", "1.2905", "1.7616", "2.4046"],
            ["Regular (10)", "0.5623", "0.7482", "0.9955", "1.3246", "1.7625"],
            ["Intenso (15)", "0.4565", "0.5921", "0.7680", "0.9960", "1.2918"],
            ["Rudo (20)", "0.3707", "0.4686", "0.5924", "0.7489", "0.9468"],
          ],
        }],
      },
      DESCRIPTION,
      {
        title: "Cálculo del valor actual",
        tables: [{
          title: "Valor actual de Helio de Caires",
          columns: [
            { name: "Cr", format: MONEY, align: "right" }, { name: "E (años)", format: number(0) }, { name: "φ", format: number(4) }, { name: "t = φ × E", format: number(3) },
            { name: "D (μ, τ)", format: number(5) }, { name: "r", format: PERCENT, setting: true }, { name: "VA", format: MONEY, align: "right" },
          ],
          rows: [["", "", "", "=C1*B1", "", "20%", "=((1-F1)*E1+F1)*A1"]],
        }],
        result: { label: "VALOR DEL EQUIPO A VALOR ACTUAL", formula: "=REDONDEAR([Valor actual de Helio de Caires]!G1,-4)" },
      },
    ], newId),
  },
  // Method 2 of the workbook's statistics (video 9.15, 06:08), after the ones of the machinery workbook.
  { key: "programacion-metas", name: "Programación por metas", build: (newId) => goalProgrammingBlock(newId) },
];
