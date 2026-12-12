/**
 * Where the optional legend of software and AI tools prints (video 8.16,
 * 17:35, 30 Nov 2026): as one more item of «Declaraciones, supuestos y
 * condiciones limitantes», never on the carátula. It is added to the document
 * as it prints: nothing is written in the valuation.
 *
 * Pure: no React, no side effects.
 */
import { AI_TOOLS_LEGEND } from "../legal-notices";
import type { Apartado, AppSection, Block, Concept } from "../model";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { contentLayoutWithOwnRowFor } from "./content-layout";
import { conceptPrints } from "./hidden-content";
import { printsWith } from "./print-version";

const LEGEND_CONCEPT_ID = "ai-tools-legend";

/** The legend as dictámenes concluded before print rule 8 print it, before the AI annex of 9 Dec 2026. */
export const ISSUED_AI_TOOLS_LEGEND =
  "En la elaboración de este avalúo se usaron herramientas de software, incluida inteligencia artificial, bajo la revisión y responsabilidad del valuador que lo firma.";

/** The words of the legend in a document with the print rules of `version`. */
export const aiToolsLegendText = (version: number) => (printsWith(version, 8) ? AI_TOOLS_LEGEND : ISSUED_AI_TOOLS_LEGEND);

const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Which titles hold declarations and limiting conditions, the closest first. */
const TITLES: ReadonlyArray<(title: string) => boolean> = [
  (title) => title.includes("declaraciones") && (title.includes("supuestos") || title.includes("condiciones limitantes")),
  (title) => title.includes("supuestos") || title.includes("condiciones limitantes"),
  (title) => title.includes("declaraciones"),
];

/** Where the legend prints, and its words (those of the document's print rules; the current ones by default). */
type Target = { sectionId: string; blockId: string; apartadoId?: string; legend?: string };

const SECTIONS: readonly string[] = ["CONCLUSIONES", "CONSIDERACIONES"];

/** Whether the carátula's choice is on. */
export function printsAiToolsLegend(sections: readonly AppSection[]): boolean {
  return sections.some((section) => getCanonicalSectionKey(section.id) === "CARATULA" && section.aiToolsLegend === true);
}

/**
 * The subbloque (or block) the legend prints in: the declarations and
 * limiting conditions of the conclusion, else those of the considerations;
 * without any, the last block of the conclusion. Null when neither section prints.
 */
export function aiToolsLegendTarget(sections: readonly AppSection[]): Target | null {
  const printed = SECTIONS.flatMap((key) => sections.filter((section) => section.enabled !== false && !section.removed && getCanonicalSectionKey(section.id) === key));
  const containers = printed.flatMap((section) => section.blocks.filter((block) => block.enabled !== false).flatMap((block) => [
    ...block.apartados.filter((apartado) => apartado.enabled !== false).map((apartado) => ({ title: normalize(apartado.title), target: { sectionId: section.id, blockId: block.id, apartadoId: apartado.id } })),
    { title: normalize(block.title), target: { sectionId: section.id, blockId: block.id } },
  ]));
  for (const matches of TITLES) {
    const found = containers.find((container) => matches(container.title));
    if (found) return found.target;
  }
  const conclusion = printed.find((section) => getCanonicalSectionKey(section.id) === "CONCLUSIONES");
  const last = conclusion?.blocks.filter((block) => block.enabled !== false).at(-1);
  return conclusion && last ? { sectionId: conclusion.id, blockId: last.id } : null;
}

/** The legend as one more item of the list: with the next number where the items are numbered («13:»), a paragraph otherwise. */
function legendConcept(concepts: readonly Concept[], legend: string): Concept {
  const numbers = concepts.filter(conceptPrints).map((concept) => /^(\d+)\s*[.:)-]?$/.exec(concept.label.trim())?.[1]);
  const numbered = numbers.length > 0 && numbers.every(Boolean);
  return numbered
    ? { id: LEGEND_CONCEPT_ID, label: String(Math.max(...numbers.map(Number)) + 1), value: legend, type: "longText", enabled: true, layoutSpan: "full" }
    : { id: LEGEND_CONCEPT_ID, label: "", value: legend, type: "paragraph", enabled: true };
}

function withLegend<T extends Block | Apartado>(container: T, legend: string): T {
  const concept = legendConcept(container.concepts, legend);
  const next = { ...container, concepts: [...container.concepts, concept] };
  return { ...next, contentLayout: contentLayoutWithOwnRowFor(next, { type: "concept", id: concept.id }) };
}

/** The section as it prints, with the legend when it goes in it; the same section otherwise. */
export function sectionWithAiToolsLegend(section: AppSection, target: Target | null): AppSection {
  if (!target || section.id !== target.sectionId) return section;
  const legend = target.legend ?? AI_TOOLS_LEGEND;
  return {
    ...section,
    blocks: section.blocks.map((block) => {
      if (block.id !== target.blockId) return block;
      if (!target.apartadoId) return withLegend(block, legend);
      return { ...block, apartados: block.apartados.map((apartado) => (apartado.id === target.apartadoId ? withLegend(apartado, legend) : apartado)) };
    }),
  };
}

/** Where the legend goes in a document that prints with the rules of `version`: those concluded before print it on their carátula. */
export function aiToolsLegendPlace(sections: readonly AppSection[], version: number): Target | null {
  const target = printsWith(version, 2) && printsAiToolsLegend(sections) ? aiToolsLegendTarget(sections) : null;
  return target ? { ...target, legend: aiToolsLegendText(version) } : null;
}
