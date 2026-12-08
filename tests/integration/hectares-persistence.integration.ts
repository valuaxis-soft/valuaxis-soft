/**
 * Hectares saved and loaded (video 10.3): the surface stays in m², the
 * formats «ha (00-00-00.00)», «$/ha» and «$/m²» are kept, and the formulas
 * give the firm's figures after the trip to the database (3,857.50 m² is
 * 00-38-57.50 ha; $7,000,000/ha is $700/m²; the land is worth $2,700,250.00;
 * 4,780 m² offered at $3,120,000 is $6,527,196.65/ha). A dictamen concluded
 * before print rule 7 still computes bare numbers.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import { initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { applyConceptFormulaEverywhere } from "../../src/features/valuations/concept-links";
import type { AppSection, Block, Concept, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { formatConceptValueForDocument } from "../../src/features/valuations/services/concept-value-format";
import { buildFormulaIndex, compileFormula } from "../../src/features/valuations/services/formula-references";
import { ensureTableV2, setCellFormula, type TableV2 } from "../../src/features/valuations/services/table";
import { evaluateTableFormulas, getCellDisplayValue } from "../../src/features/valuations/services/table-formula-engine";
import { applyValuationFormulas } from "../../src/features/valuations/services/valuation-formulas";
import { saveValuationSections, type SectionPayload } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

function editorSections(): AppSection[] {
  const comparables: TableV2 = {
    id: "tbl-comparables",
    title: "Comparables rurales",
    version: 2,
    columns: [
      { id: "col-oferta", name: "Oferta $", format: { type: "currency", precision: 2 } },
      { id: "col-m2", name: "Sup. terreno (m²)", format: { type: "measurement", unit: "m2", precision: 2 } },
      { id: "col-ha", name: "Sup. terreno (ha)", format: { type: "measurement", unit: "ha-a-ca" } },
      { id: "col-vu", name: "Valor unitario $/ha", format: { type: "currency", unit: "mxn-ha", precision: 2 } },
    ],
    rows: [{ id: "row-1", cells: { "col-oferta": { kind: "value", value: "3120000" }, "col-m2": { kind: "value", value: "4780" }, "col-ha": { kind: "value", value: "" }, "col-vu": { kind: "value", value: "" } } }],
  };
  const concepts: Concept[] = [
    { id: "concepto-superficie", label: "Superficie de sujeto (m²):", value: "3857.5", type: "number", valueFormat: "m2", sourceUnit: "m2" },
    { id: "concepto-superficie-ha", label: "Superficie de sujeto (ha):", value: "", type: "number", valueFormat: "ha-a-ca", sourceUnit: "ha-a-ca" },
    { id: "concepto-valor-ha", label: "Valor homologado a utilizar ($/ha):", value: "7000000", type: "number", valueFormat: "mxn-ha", sourceUnit: "mxn-ha" },
    { id: "concepto-valor-m2", label: "Valor homologado a utilizar ($/m²):", value: "", type: "number", valueFormat: "mxn-m2", sourceUnit: "mxn-m2" },
    { id: "concepto-subtotal", label: "Subtotal:", value: "", type: "currency", valueFormat: "mxn" },
  ];
  const block: Block = { id: "bloque-mercado", title: "Enfoque de mercado", sectionLabel: "", enabled: true, required: false, concepts, apartados: [], tables: [comparables as unknown as TableContent], images: [] };
  return [{ id: "costos", label: "ENF. COSTOS", title: "ENF. COSTOS", sourceFile: "", enabled: true, required: false, blocks: [block] }];
}

function write(sections: AppSection[], target: { concept: string } | { table: string; row: number; column: number }, text: string): AppSection[] {
  const index = buildFormulaIndex(sections);
  return applyValuationFormulas(sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => {
      if ("concept" in target) {
        const compiled = compileFormula(text, { index });
        assert.ok(compiled.ok, text);
        return { ...block, concepts: applyConceptFormulaEverywhere(block.concepts, target.concept, compiled.formula) };
      }
      return {
        ...block,
        tables: block.tables.map((current) => {
          const v2 = ensureTableV2(current);
          if (v2.id !== target.table) return current;
          const compiled = compileFormula(text, { index, table: v2 });
          assert.ok(compiled.ok, text);
          return setCellFormula(v2, v2.rows[target.row - 1].id, v2.columns[target.column - 1].id, compiled.formula) as unknown as TableContent;
        }),
      };
    }),
  })));
}

function withFormulas() {
  let sections = editorSections();
  sections = write(sections, { concept: "concepto-superficie-ha" }, "=[Superficie de sujeto (m²)]");
  sections = write(sections, { concept: "concepto-valor-m2" }, "=[Valor homologado a utilizar ($/ha)]");
  sections = write(sections, { concept: "concepto-subtotal" }, "=[Superficie de sujeto (m²)]*[Valor homologado a utilizar ($/ha)]");
  sections = write(sections, { table: "tbl-comparables", row: 1, column: 3 }, "=B1");
  sections = write(sections, { table: "tbl-comparables", row: 1, column: 4 }, "=A1/B1");
  return sections;
}

async function save(fixture: Fixture, sections: AppSection[]) {
  await saveValuationSections({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user: fixture.user,
    sections: JSON.parse(JSON.stringify(buildSectionsPayload(sections))) as SectionPayload[],
  });
}

async function load(fixture: Fixture, printVersion?: number) {
  const valuation = await getValuationByPublicId(fixture.publicId, fixture.organizationId);
  assert.ok(valuation, "valuation loads");
  const sections = initialSectionsFor(printVersion === undefined ? valuation : { ...valuation, printVersion });
  const block = sections.flatMap((section) => section.blocks).find((item) => item.id === "bloque-mercado");
  assert.ok(block, "the saved block loads");
  const conceptBy = (label: string) => block.concepts.find((item) => item.label === label)!;
  const table = ensureTableV2(block.tables[0]);
  return {
    concept: conceptBy,
    printed: (label: string) => formatConceptValueForDocument(conceptBy(label)),
    cell: (column: number) => getCellDisplayValue(table, table.rows[0].id, table.columns[column - 1].id, evaluateTableFormulas(table)),
  };
}

test("hectares and unit values per hectare are saved and computed again as the firm's Excel", async () => {
  const fixture = await createValuationFixture();
  await save(fixture, withFormulas());
  const document = await load(fixture);

  // The surface is kept in m²; the hectares are what it shows.
  assert.equal(document.concept("Superficie de sujeto (m²):").value, "3857.5");
  assert.equal(document.concept("Superficie de sujeto (ha):").valueFormat, "ha-a-ca");
  assert.equal(document.printed("Superficie de sujeto (ha):"), "00-38-57.50 ha");
  assert.equal(document.printed("Valor homologado a utilizar ($/ha):"), "$7,000,000.00/ha");
  assert.equal(document.printed("Valor homologado a utilizar ($/m²):"), "$700.00/m²");
  assert.equal(document.concept("Subtotal:").value, "2700250.00");
  assert.equal(document.cell(3), "00-47-80.00 ha");
  assert.equal(document.cell(4), "$6,527,196.65/ha");

  // A dictamen concluded with the rules before hectares: the bare numbers it printed.
  const issued = await load(fixture, 6);
  assert.equal(issued.cell(4), "652.7197");
});
