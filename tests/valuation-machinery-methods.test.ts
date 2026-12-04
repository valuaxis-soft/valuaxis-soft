/**
 * Video 9.9 (19:10) and 9.12 (03:43): the alternative methods of the
 * automobile workbook («METODOS ALTERNATIVOS») ready in «Método». The
 * regression gives the workbook's value with its example's coefficients and
 * subject (docs/fase0/dump/AUTO/06_METODOS_ALTERNATIVOS.txt, D52 and AH54).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { createIndependentConcept } from "../src/features/valuations/concept-links";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { METHOD_TEMPLATES } from "../src/features/valuations/services/method-templates";
import { buildFormulaIndex, compileFormula } from "../src/features/valuations/services/formula-references";
import { ensureTableV2, type TableV2 } from "../src/features/valuations/services/table";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";

const section = (blocks: Block[]): AppSection => ({ id: "metodosAlternativos", label: "", title: "MÉTODOS ALTERNATIVOS", sourceFile: "", enabled: true, required: false, blocks });

/** Writes `values` («row,column» → text) in the table titled `title` of the block. */
function write(block: Block, title: string, values: Record<string, string>) {
  for (const apartado of block.apartados) {
    apartado.tables = apartado.tables.map((content) => {
      const table = structuredClone(ensureTableV2(content)) as TableV2;
      if (table.title !== title) return content;
      for (const [place, value] of Object.entries(values)) {
        const [row, column] = place.split(",").map(Number);
        table.rows[row].cells[table.columns[column].id] = { kind: "value", value };
      }
      return table as unknown as TableContent;
    });
  }
}

test("«Método» offers the automobile workbook's methods, the regression first, as in the workbook", () => {
  assert.deepEqual(METHOD_TEMPLATES.map((method) => method.name).slice(0, 1), ["Regresión lineal"]);
  for (const name of ["Ross modificado", "Helio de Caires"]) assert.ok(METHOD_TEMPLATES.some((method) => method.name === name), name);
});

test("the regression applies the coefficients to the subject: the workbook's Y (D52) and its value rounded (AH54)", () => {
  const block = METHOD_TEMPLATES.find((method) => method.key === "regresion-lineal")!.build(randomUUID);
  // The subject's variables (I27:Y27) and the coefficients pasted from Excel's regression (AR52:AR57).
  write(block, "Comparables de la regresión", { "0,2": "17", "0,3": "11250", "0,4": "2950", "0,5": "111", "0,6": "4" });
  write(block, "Coeficientes de la regresión", {
    "0,1": "1891554.711404454", "1,1": "-7601.022180667466", "2,1": "-25.102612089432483",
    "3,1": "-62.03730278384071", "4,1": "-32.956780871977635", "5,1": "25446.275809059396",
  });
  const [done] = applyValuationFormulas([section([block])]);
  const applied = done.blocks[0].apartados.at(-1)!;
  const table = ensureTableV2(applied.tables[0]);
  const result = table.formulaResults?.[`${table.rows[0].id}:${table.columns.at(-1)!.id}`];
  const y = result?.ok ? result.value : NaN;
  assert.ok(Math.abs(y - 1395049.8056741094) < 1e-6, `Y = ${y}`);
  assert.equal(applied.concepts.find((concept) => concept.label.startsWith("VALOR DEL EQUIPO"))?.value, "1400000");
});

test("the conclusion reads a method's value by its name, as the «?» of «Método» says", () => {
  const block = METHOD_TEMPLATES.find((method) => method.key === "regresion-lineal")!.build(randomUUID);
  write(block, "Comparables de la regresión", { "0,2": "1" });
  write(block, "Coeficientes de la regresión", { "0,1": "1000000", "1,1": "-50000" });
  const methods = section([block]);
  const conclusion: AppSection = {
    ...section([]), id: "conclusiones", title: "CONCLUSIÓN",
    blocks: [{ ...structuredClone(block), id: "conclusion-block", title: "CONCLUSIÓN", apartados: [], tables: [], concepts: [] }],
  };
  const index = buildFormulaIndex([methods, conclusion]);
  const compiled = compileFormula("=[VALOR DEL EQUIPO A VALOR NETO DE REPOSICIÓN (VNR)]", { index });
  assert.ok(compiled.ok, compiled.ok ? "" : compiled.message);
  conclusion.blocks[0].concepts = [{ ...createIndependentConcept({ id: "valor-metodo", label: "Valor por métodos alternativos", value: "", type: "currency" }), formula: compiled.formula }];
  const [, done] = applyValuationFormulas([methods, conclusion]);
  assert.equal(Number(done.blocks[0].concepts[0].value), 950000);
});
