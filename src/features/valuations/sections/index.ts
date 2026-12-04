import { cloneSections, defineSection } from "../section-builders";
import { appraisedGoodWording } from "../services/appraised-good-wording";
import { isMachineryPropertyKind } from "../calculation/machinery-types";
import { isVehicleEssence } from "../services/appraisal-subject";
import { caratulaSection, machineryCaratulaSection, vehicleCaratulaSection } from "./caratula";
import { CONCLUSION_REASONING_TEXT, conclusionesSection } from "./conclusiones";
import { consideracionesSection } from "./consideraciones";
import { construccionSection } from "./construccion";
import { costosSection } from "./costos";
import { croquisComparablesSection } from "./croquis-comparables";
import { datosSection } from "./datos";
import { fotosSujetoSection } from "./fotos-sujeto";
import { homologacionSection } from "./homologacion";
import { indirectosSection } from "./indirectos";
import { ingresosSection } from "./ingresos";
import { mercadoRentasSection } from "./mercado-rentas";
import { mercadoVentaSection } from "./mercado-venta";
import { metodosAlternativosSection } from "./metodos-alternativos";
import { terrenoSection } from "./terreno";
import {
  getCanonicalSectionKey,
  getOrderedValuationSections,
  sectionKeyToWorkspaceId,
} from "./section-registry";

const handcraftedSectionTemplates = [
  caratulaSection,
  datosSection,
  terrenoSection,
  construccionSection,
  consideracionesSection,
  costosSection,
  mercadoVentaSection,
  mercadoRentasSection,
  ingresosSection,
  metodosAlternativosSection,
  conclusionesSection,
  fotosSujetoSection,
  croquisComparablesSection,
  homologacionSection,
  indirectosSection,
];

const sectionTemplates = getOrderedValuationSections().map((definition) => {
  const existing = handcraftedSectionTemplates.find(
    (section) => getCanonicalSectionKey(section.id) === definition.key,
  );
  if (existing) {
    return { ...existing, enabled: true, required: definition.required };
  }

  return defineSection({
    id: sectionKeyToWorkspaceId(definition.key),
    title: definition.label.toUpperCase(),
    sourceFile: `${definition.label}.pdf`,
    enabled: true,
    required: definition.required,
    blocks: [{ title: definition.label.toUpperCase(), concepts: [["Descripción"]] }],
  });
});

export const createInitialSections = () => cloneSections(sectionTemplates);

/**
 * The template of a section. The conclusion's names the concluded value as the
 * book of the valuation's property type does (with what is valued, `essence`,
 * in a machinery valuation); a machinery carátula asks for the machine's data
 * instead of the property's, a vehicle's (an automobile, a truck…) for those
 * of the automobile book; the rest are the same for all.
 */
export function getInitialSectionTemplate(sectionKey: string, propertyKind?: string | null, essence?: string | null) {
  const canonical = getCanonicalSectionKey(sectionKey);
  const machineryCaratula = canonical === "CARATULA" && isMachineryPropertyKind(propertyKind);
  const template = machineryCaratula
    ? { ...sectionTemplates.find((section) => getCanonicalSectionKey(section.id) === canonical), ...(isVehicleEssence(essence) ? vehicleCaratulaSection : machineryCaratulaSection) }
    : sectionTemplates.find((section) => getCanonicalSectionKey(section.id) === canonical);
  if (!template) return null;
  const clone = structuredClone(template);
  const { concludedValueLabel } = appraisedGoodWording(propertyKind, essence);
  if (canonical !== "CONCLUSIONES" || concludedValueLabel === CONCLUDED_VALUE_LABEL) return clone;
  // A machine is a «bien», not an «inmueble», in «Cómo se concluye» too (QA of 4 Dec 2026).
  const reasoning = CONCLUSION_REASONING_TEXT.replace("del inmueble valuado", "del bien valuado");
  const named = <T extends { concepts: Array<{ label: string; value: string }> }>(container: T): T => ({
    ...container,
    concepts: container.concepts.map((concept) => (concept.label === CONCLUDED_VALUE_LABEL
      ? { ...concept, label: concludedValueLabel }
      : concept.value === CONCLUSION_REASONING_TEXT ? { ...concept, value: reasoning } : concept)),
  });
  // The concluded value is in its own subbloque since 27 Nov 2026.
  return { ...clone, blocks: clone.blocks.map((block) => ({ ...named(block), apartados: block.apartados.map(named) })) };
}

/** The concluded value's concept in the conclusion template of the real estate books. */
const CONCLUDED_VALUE_LABEL = appraisedGoodWording(null).concludedValueLabel;
