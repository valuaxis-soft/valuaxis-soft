/**
 * «Construye tu propia tasa» (video 10.2, 23:03): the income approach with a
 * rate the appraiser builds himself. The calculation writes nothing: it puts
 * in the income section, once, a starting set of ordinary blocks (the rents,
 * the deductions, the construction of the rate and the value), with formulas
 * between their tables, and from then on they are his to edit, move or delete
 * as any block of the editor.
 */
import type { Block, TableContent } from "../model";
import type { TableCellV2, TableV2 } from "../services/table";
import { type FormulaGrid, type GeneratedCell, figureColumn, generatedApartado, generatedBlock, generatedColumnId, generatedRowIds, generatedTable, textColumn } from "./generated-content";

/** The ids of the starting blocks: not the calculation's («motor-»), so the editor treats them as his. */
export const OWN_RATE_BLOCK_PREFIX = "ingresos-tasa-propia";

const id = (part: string) => `${OWN_RATE_BLOCK_PREFIX}-${part}`;
const grid = (table: string, columns: number, rows: number): FormulaGrid => ({
  id: id(table),
  columnIds: Array.from({ length: columns }, (_, index) => generatedColumnId(index)),
  rowIds: generatedRowIds(id(table), rows),
});
const formula = (text: string): GeneratedCell => ({ text: "", value: null, formula: text });

const DEDUCTIONS = ["Vacíos", "Impuesto predial", "Mantenimiento", "Administración", "Seguros"];
const RATE_PARTS = ["Tasa libre de riesgo", "Prima por riesgo del inmueble", "Prima por liquidez", "Prima por administración de la inversión"];

const GRIDS = {
  rentas: grid("rentas", 2, 2),
  deducciones: grid("deducciones", 3, DEDUCTIONS.length + 1),
  tasa: grid("tasa", 2, RATE_PARTS.length + 1),
};

/** A table of the editor's own: the figures the calculation would compute become formulas he can edit. */
function ownTable(table: TableContent): TableContent {
  const written = table as unknown as TableV2;
  const cell = (item: TableCellV2): TableCellV2 => (item.kind === "value" && item.calc?.formula ? { kind: "formula", formula: item.calc.formula } : item.kind === "value" ? { kind: "value", value: item.value } : item);
  return {
    ...written,
    schema: { ...written.schema, hideCaption: true },
    rows: written.rows.map((row) => ({ ...row, cells: Object.fromEntries(Object.entries(row.cells).map(([column, item]) => [column, cell(item)])) })),
  } as unknown as TableContent;
}

/** The starting blocks of «Construye tu propia tasa». Percentages are typed as figures: 10 for 10 %. */
export function ownRateStarterBlocks(): Block[] {
  const tables = GRIDS as unknown as Record<string, FormulaGrid>;
  const last = DEDUCTIONS.length + 1;
  const rents = generatedTable(id("rentas"), "Rentas", [textColumn("Concepto"), figureColumn("Importe ($)", { align: "right" })],
    [["Renta bruta mensual", ""], ["Renta bruta anual", formula("=B1*12")]], { formulaTables: tables });
  const deductions = generatedTable(id("deducciones"), "Deducciones",
    [textColumn("Concepto"), figureColumn("%"), figureColumn("Importe anual ($)", { align: "right" })],
    [
      ...DEDUCTIONS.map((concept) => [concept, "", formula("=rentas!B2*B#/100")]),
      ["Total de deducciones", formula(`=SUM(B1:B${last - 1})`), formula(`=SUM(C1:C${last - 1})`)],
    ],
    { formulaTables: tables });
  const rate = generatedTable(id("tasa"), "Construcción de la tasa", [textColumn("Componente"), figureColumn("Tasa (%)")],
    [...RATE_PARTS.map((part) => [part, ""]), ["Tasa de capitalización", formula(`=SUM(B1:B${RATE_PARTS.length})`)]], { formulaTables: tables });
  const value = generatedTable(id("valor"), "Valor por capitalización", [textColumn("Concepto"), figureColumn("Importe", { align: "right" })],
    [
      ["Renta neta anual ($)", formula(`=rentas!B2-deducciones!C${last}`)],
      ["Tasa de capitalización (%)", formula(`=tasa!B${RATE_PARTS.length + 1}`)],
      ["Valor por capitalización ($)", formula("=B1/(B2/100)")],
    ],
    { formulaTables: tables });
  return [
    generatedBlock(id("enfoque"), "ENFOQUE DE INGRESOS", {
      apartados: [
        generatedApartado(id("rentas"), "Rentas", { tables: [ownTable(rents)] }),
        generatedApartado(id("deducciones"), "Deducciones", { tables: [ownTable(deductions)] }),
        generatedApartado(id("tasa"), "Construcción de la tasa de capitalización", { tables: [ownTable(rate)] }),
        generatedApartado(id("valor"), "Valor por capitalización", { tables: [ownTable(value)] }),
      ],
    }),
  ];
}

const isStarter = (block: Pick<Block, "id">) => block.id.toLowerCase().startsWith(OWN_RATE_BLOCK_PREFIX);

/** The section with the starting blocks at its end, unless they are there already. */
export function withOwnRateStarter<T extends { blocks: Block[] }>(section: T): T {
  if (section.blocks.some(isStarter)) return section;
  return { ...section, blocks: [...section.blocks, ...ownRateStarterBlocks()] };
}

/** The section without the starting blocks he never touched: leaving the method takes them back. */
export function withoutUntouchedOwnRateStarter<T extends { blocks: Block[] }>(section: T): T {
  const starter = new Map(ownRateStarterBlocks().map((block) => [block.id, JSON.stringify(block)]));
  const blocks = section.blocks.filter((block) => starter.get(block.id) !== JSON.stringify(block));
  return blocks.length === section.blocks.length ? section : { ...section, blocks };
}
