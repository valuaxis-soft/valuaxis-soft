import assert from "node:assert/strict";
import test from "node:test";

import { CONCLUSION_KEYS, withMachineryConcludedLabel, withMachineryConcludedSection } from "../src/features/valuations/calculation/conclusion-document";
import type { AppSection, Concept } from "../src/features/valuations/model";
import { withMachineryConcludedLabels, type ValuationSectionDto } from "../src/features/valuations/repositories/valuation.repository";
import { isProposedMachineryConcludedLabel } from "../src/features/valuations/services/appraised-good-wording";
import { CURRENT_PRINT_VERSION, printsWith } from "../src/features/valuations/services/print-version";
import machineryTemplate from "../src/features/valuations/services/base-template-data/equipo-maquinaria.json";

const concluded = (label: string, extra: Partial<Concept> = {}): Concept => ({
  id: "conclusiones-valor-concluido-concept-1",
  label,
  value: "",
  enabled: true,
  calculationKey: CONCLUSION_KEYS.value,
  ...extra,
});

test("the machinery conclusion is named after what is valued while its name is the system's", () => {
  assert.equal(withMachineryConcludedLabel(concluded("Valor comercial de la maquinaria"), "Automóvil").label, "Valor comercial del automóvil");
  assert.equal(withMachineryConcludedLabel(concluded("Valor comercial de la maquinaria"), "Retroexcavadora").label, "Valor comercial de la retroexcavadora");
  // A name of the firm's own takes its article from its first word.
  assert.equal(withMachineryConcludedLabel(concluded("Valor comercial de la maquinaria"), "Grúa telescópica").label, "Valor comercial de la grúa telescópica");
  // A legacy concept, without its key, is recognized by the template's label and gets the key.
  const legacy: Concept = withMachineryConcludedLabel<Concept>({ id: "x", label: "Valor comercial de la maquinaria", value: "", enabled: true }, "Camión");
  assert.deepEqual([legacy.label, legacy.calculationKey], ["Valor comercial del camión", CONCLUSION_KEYS.value]);
});

test("nothing known about the good keeps «de la maquinaria»", () => {
  const concept = concluded("Valor comercial de la maquinaria");
  assert.equal(withMachineryConcludedLabel(concept, ""), concept);
  assert.equal(withMachineryConcludedLabel(concept, null), concept);
});

test("a name the appraiser wrote is never overwritten", () => {
  for (const label of ["Valor de reposición del tractor", "VALOR COMERCIAL DE LA FLOTILLA", "Valor concluido"]) {
    const concept = concluded(label);
    assert.equal(withMachineryConcludedLabel(concept, "Automóvil"), concept, label);
  }
  // A concept that is not the concluded value is not touched.
  const other: Concept = { id: "y", label: "Valor comercial de la maquinaria", value: "", enabled: true, calculationKey: CONCLUSION_KEYS.words };
  assert.equal(withMachineryConcludedLabel(other, "Automóvil"), other);
});

test("another essence renames a name the system gave, a proposal's or the previous one's", () => {
  assert.equal(withMachineryConcludedLabel(concluded("Valor comercial del automóvil"), "Camioneta").label, "Valor comercial de la camioneta");
  assert.equal(withMachineryConcludedLabel(concluded("Valor comercial de la grúa"), "Montacargas", ["Grúa"]).label, "Valor comercial del montacargas");
  // Without the previous essence, a name of the firm's own is the appraiser's.
  assert.equal(withMachineryConcludedLabel(concluded("Valor comercial de la grúa"), "Montacargas").label, "Valor comercial de la grúa");
  assert.equal(isProposedMachineryConcludedLabel("valor comercial del AUTOMOVIL"), true, "without case or accents");
  assert.equal(isProposedMachineryConcludedLabel("Valor comercial del automóvil 2019"), false);
});

test("while it takes its row's name, its own name follows", () => {
  const named = withMachineryConcludedLabel(concluded("Valor por enfoque de mercado", { ownLabel: "Valor comercial de la maquinaria" }), "Motocicleta");
  assert.deepEqual([named.label, named.ownLabel], ["Valor por enfoque de mercado", "Valor comercial de la motocicleta"]);
});

test("the base template's conclusion is renamed in place, the rest of the section untouched", () => {
  const template = machineryTemplate as unknown as { plantilla: { sections: AppSection[] } };
  const section = template.plantilla.sections.find((candidate) => candidate.id.toUpperCase().includes("CONCLUSION"));
  assert.ok(section, "the machinery template has a conclusion");
  const renamed = withMachineryConcludedSection(section, "Automóvil");
  const labels = (target: AppSection) => target.blocks.flatMap((block) => [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]).map((concept) => concept.label);
  assert.ok(labels(section).includes("Valor comercial de la maquinaria"));
  assert.deepEqual(labels(renamed), labels(section).map((label) => (label === "Valor comercial de la maquinaria" ? "Valor comercial del automóvil" : label)));
  assert.equal(withMachineryConcludedSection(section, ""), section);
  // Another section is never touched.
  const other = { ...section, id: "caratula" };
  assert.equal(withMachineryConcludedSection(other, "Automóvil"), other);
});

test("the dictamen read names it, gated by print rule 17", () => {
  assert.equal(CURRENT_PRINT_VERSION >= 17, true);
  assert.equal(printsWith(16, 17), false, "a dictamen concluded before keeps «de la maquinaria»");
  const concept = { id: "c1", label: "Valor comercial de la maquinaria", value: "", enabled: true, calculationKey: CONCLUSION_KEYS.value };
  const sections = [{
    id: "conclusiones",
    blocks: [{ id: "b1", concepts: [], subBlocks: [{ id: "a1", concepts: [concept] }] }],
  }] as unknown as ValuationSectionDto[];
  const read = withMachineryConcludedLabels(sections, "Automóvil");
  assert.equal(read[0].blocks[0].subBlocks[0].concepts[0].label, "Valor comercial del automóvil");
  assert.equal(withMachineryConcludedLabels(sections, ""), sections);
  assert.equal(sections[0].blocks[0].subBlocks[0].concepts[0].label, "Valor comercial de la maquinaria", "the stored sections are not mutated");
});
