import { conceptCalculationKey } from "../../calculation/conclusion-document";
import type { Apartado, AppSection, BlockFlowV2, Concept } from "../../model";
import { defineSection } from "../../section-builders";
import { EACH_SIGNATURE, signatureConcept } from "../../services/document-signers";

/** What the template writes in «Cómo se concluye», as the appraiser's Excel (XIV. CONSIDERACIONES PREVIAS A LA CONCLUSIÓN). */
export const CONCLUSION_REASONING_TEXT =
  "Se considera que el Valor que nos arroja es un indicador adecuado del valor comercial del inmueble valuado, de acuerdo a sus características, estado de conservación y su posible mercado.";

/**
 * The conclusion as the appraiser's Excel (videos 8.14, 51:16, and 8.15,
 * 27 Nov 2026): one block of subbloques in his order (resumen de valores,
 * gráfica de valores, cómo se concluye, the concluded value with its amount
 * in words, and the signature), each one moved, hidden and edited as any
 * subbloque. The concluded value is a subbloque without a printed title or
 * number: its box carries its own.
 */
const template = defineSection({
  id: "conclusiones",
  title: "CONCLUSIÓN",
  sourceFile: "CONCLUSIONES.pdf",
  blocks: [
    {
      title: "CONCLUSIÓN DEL VALOR",
      subBlocks: [
        { id: "conclusiones-resumen-de-valores", title: "RESUMEN DE VALORES", concepts: [["Valor por enfoque de costos"], ["Valor por enfoque de mercado"], ["Valor por enfoque de ingresos"]] },
        { id: "conclusiones-grafica-de-valores", title: "GRÁFICA DE VALORES" },
        { id: "conclusiones-como-se-concluye", title: "CÓMO SE CONCLUYE", concepts: [["Cómo se concluye", CONCLUSION_REASONING_TEXT, "paragraph"], ["Observaciones finales"]] },
        { id: "conclusiones-valor-concluido", title: "VALOR CONCLUIDO", concepts: [["Valor concluido"], ["Valor concluido con letra"]] },
        { id: "conclusiones-firma", title: "FIRMA", concepts: [["Registro"]] },
      ],
    },
    {
      title: "DECLARACIONES Y CERTIFICACIÓN",
      concepts: [["Declaración del valuador"], ["Alcance del avalúo"], ["Limitaciones"], ["Fecha de emisión"]],
    },
  ],
});

/** The subbloques that print without a title: the concluded value's box and the signature carry their own. */
const UNTITLED_SUBBLOCKS = new Set(["conclusiones-valor-concluido", "conclusiones-firma"]);

/**
 * The concepts the calculation fills carry their key from the start
 * (`calculationKey`): renamed, they keep receiving the concluded value and
 * the carátula's signatures. «Cómo se concluye» is the appraiser's text.
 */
const keyed = (concept: Concept): Concept => {
  const calculationKey = conceptCalculationKey(concept);
  return calculationKey ? { ...concept, calculationKey } : concept;
};

/** The chart at the left of the values, as the appraiser's Excel (video 8.16, 09:49); the rest one under the other. */
const CHART_ID = "conclusiones-grafica-de-valores";
const VALUES_ID = "conclusiones-resumen-de-valores";
const CHART_BESIDE_VALUES = (apartados: Apartado[]): BlockFlowV2 => ({
  version: 2,
  rows: apartados.filter((apartado) => apartado.id !== CHART_ID).map(({ id }) => ({
    id: `bf-a-${id}`,
    items: (id === VALUES_ID ? [CHART_ID, VALUES_ID] : [id]).map((apartadoId) => ({ type: "apartado", apartadoId })),
  })),
});

const subBlock = (apartado: Apartado): Apartado => ({
  ...apartado,
  // Who signs, in the carátula's format: one signature per signer of the carátula.
  concepts: [
    ...(apartado.id === "conclusiones-firma" ? [{ ...signatureConcept("conclusiones-firma-conjunta", EACH_SIGNATURE, []), layoutSpan: "full" as const }] : []),
    // His text runs from edge to edge, with nothing beside it.
    ...apartado.concepts.map((concept) => (concept.type === "paragraph" ? { ...keyed(concept), layoutSpan: "full" as const } : keyed(concept))),
  ],
  ...(UNTITLED_SUBBLOCKS.has(apartado.id) ? { titleHidden: true } : {}),
  ...(apartado.id === "conclusiones-grafica-de-valores" ? { valueChart: true } : {}),
});

export const conclusionesSection: AppSection = {
  ...template,
  blocks: template.blocks.map((block) => ({
    ...block,
    concepts: block.concepts.map(keyed),
    apartados: block.apartados.map(subBlock),
    ...(block.apartados.some((apartado) => apartado.id === CHART_ID) ? { blockFlow: CHART_BESIDE_VALUES(block.apartados) } : {}),
  })),
};
