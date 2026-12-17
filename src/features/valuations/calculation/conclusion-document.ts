/**
 * The concluded value in the dictamen: the conclusion section's values and the
 * carátula's value and amount in words. Fills the template concepts by their
 * key (`calculationKey`; the template label for those saved before it) and
 * leaves the appraiser's own text (observations, declarations) alone.
 *
 * Each of those concepts is linked to the calculation until the appraiser
 * writes its value by hand or unlinks it ("Desvincular"): from then on the
 * calculation leaves it as he wrote it (`calculationUnlinked`) until he links
 * it again (auditoría, nov 2026: a "Valor concluido" written by hand came back
 * as the calculation's on every sync).
 */
import { amountInWords } from "../engine/amount-in-words";
import { APPROACH_LABELS, type ConclusionResult, type WeightKey } from "../engine/conclusion";
import { roundIfSet } from "../engine/rounding";
import type { AppSection, Block, Concept, ConceptValueFormat } from "../model";
import { appraisedGoodWording, isProposedMachineryConcludedLabel } from "../services/appraised-good-wording";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { followsSigners, withSignerValues } from "../services/document-signers";
import type { ValuationSignature } from "../services/valuation-signatures";
import { conclusionEngineConfig, isMethodSource, summaryRowValues, summarySourceLabel, type ConclusionCalculationDto } from "./conclusion-types";
import { MACHINERY_PROPERTY_TYPE } from "./machinery-types";

const NOT_APPLICABLE = "NO APLICA";

/**
 * What the calculation writes in each concept, by a key the concept keeps in
 * its configuration (`calculationKey`), so the appraiser may rename "Valor
 * concluido" (V7.3-28: «el nombre que ellos decidan») and it still receives the
 * value. Concepts saved before the key existed are recognized once by their
 * template label and take the key (`conceptCalculationKey`).
 */
export const CONCLUSION_KEYS = {
  costos: "conclusion:approach:costos",
  mercado: "conclusion:approach:mercado",
  ingresos: "conclusion:approach:ingresos",
  value: "conclusion:value",
  words: "conclusion:words",
  /** Who signs, from the carátula's signatures (V7.1-24). */
  signerName: "conclusion:signer-name",
  signerCedula: "conclusion:signer-cedula",
  caratulaValue: "caratula:value",
  caratulaWords: "caratula:words",
} as const;
type ConclusionKey = (typeof CONCLUSION_KEYS)[keyof typeof CONCLUSION_KEYS];

/**
 * What the calculation writes in a concept: a text as it is, or a number with
 * the format it prints with ("$2,200,000.00 M.N."). The number is stored as
 * such, so "Formato del valor" of the concept can change how it prints; the
 * format is set only when the concept has none yet, so the appraiser's choice
 * stays.
 */
export type ConclusionConceptValue = string | { amount: number; valueFormat: ConceptValueFormat };

const amount = (value: number, valueFormat: ConceptValueFormat): ConclusionConceptValue => ({ amount: value, valueFormat });

const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, "").trim();

const CONCLUDED_VALUE_LABELS = [null, MACHINERY_PROPERTY_TYPE].map((kind) => appraisedGoodWording(kind).concludedValueLabel);

/** The template labels of the concepts saved before they carried their key. */
const LEGACY_LABEL_KEYS = new Map<string, ConclusionKey>([
  ["valor por enfoque de costos", CONCLUSION_KEYS.costos],
  ["valor por enfoque de mercado", CONCLUSION_KEYS.mercado],
  ["valor por enfoque de ingresos", CONCLUSION_KEYS.ingresos],
  ...CONCLUDED_VALUE_LABELS.map((label): [string, ConclusionKey] => [normalize(label), CONCLUSION_KEYS.value]),
  ["valor concluido con letra", CONCLUSION_KEYS.words],
  ["valuador", CONCLUSION_KEYS.signerName],
  ["cedula profesional", CONCLUSION_KEYS.signerCedula],
  ["valor comercial del bien", CONCLUSION_KEYS.caratulaValue],
  ["cifra en letras", CONCLUSION_KEYS.caratulaWords],
]);

const SECTION_KEYS: Record<string, ReadonlySet<string>> = {
  CONCLUSIONES: new Set<string>([
    CONCLUSION_KEYS.costos, CONCLUSION_KEYS.mercado, CONCLUSION_KEYS.ingresos, CONCLUSION_KEYS.value, CONCLUSION_KEYS.words,
    CONCLUSION_KEYS.signerName, CONCLUSION_KEYS.signerCedula,
  ]),
  CARATULA: new Set<string>([CONCLUSION_KEYS.caratulaValue, CONCLUSION_KEYS.caratulaWords]),
};

/** The id of the concept that prints a row of the resumen de valores, by its place. */
const SUMMARY_CONCEPT_PREFIX = "conclusion-resumen-";
const summaryConceptId = (index: number) => `${SUMMARY_CONCEPT_PREFIX}${index + 1}`;

/** What the calculation writes in the concept: its key, or the one its template label had. */
export function conceptCalculationKey(concept: Pick<Concept, "label" | "calculationKey">): string | undefined {
  return concept.calculationKey ?? LEGACY_LABEL_KEYS.get(normalize(concept.label));
}

const WORDS_KEYS = new Set<string>([CONCLUSION_KEYS.words, CONCLUSION_KEYS.caratulaWords]);

/**
 * A value that reads in words, «(OCHO MILLONES … 00/100 M.N.)»: the concluded
 * value and the carátula's figure in letters, or any amount whose format is
 * «En letra». The editor shows it whole, on the lines it takes.
 */
export function readsInWords(concept: Pick<Concept, "label" | "calculationKey" | "valueFormat">) {
  return concept.valueFormat === "words" || WORDS_KEYS.has(conceptCalculationKey(concept) ?? "");
}

const APPROACH_KEYS = new Set<string>([CONCLUSION_KEYS.costos, CONCLUSION_KEYS.mercado, CONCLUSION_KEYS.ingresos]);

/** A row of the resumen de valores: one of the three approaches, or a row the appraiser chose. */
export function isSummaryConcept(concept: Pick<Concept, "id" | "label" | "calculationKey">) {
  return concept.id.startsWith(SUMMARY_CONCEPT_PREFIX) || APPROACH_KEYS.has(conceptCalculationKey(concept) ?? "");
}
const isConcludedConcept = (concept: Pick<Concept, "label" | "calculationKey">) => conceptCalculationKey(concept) === CONCLUSION_KEYS.value;

/** Whether the conclusion writes this concept of the section (by canonical key), linked or not. */
export function isConclusionCalculatedConcept(sectionKey: string, concept: Pick<Concept, "id" | "label" | "calculationKey">): boolean {
  if (sectionKey === "CONCLUSIONES" && concept.id.startsWith(SUMMARY_CONCEPT_PREFIX)) return true;
  // A signature or a datum of a signer follows the carátula's signatures wherever it is.
  if (followsSigners(concept)) return true;
  return SECTION_KEYS[sectionKey]?.has(conceptCalculationKey(concept) ?? "") ?? false;
}

/**
 * A change the appraiser makes to a concept: writing by hand the value of one
 * the calculation fills unlinks it, so the next sync leaves what he wrote.
 * Renaming it keeps it linked: the key goes with the new name.
 */
export function withManualConclusionEdit(sectionKey: string, concept: Concept, patch: Partial<Concept>): Partial<Concept> {
  if (!isConclusionCalculatedConcept(sectionKey, concept)) return patch;
  const key = conceptCalculationKey(concept);
  const renamed = patch.label !== undefined && patch.label !== concept.label;
  // Renamed while it takes its row's name, the name he writes is his own: the one it takes back.
  const own = renamed && concept.ownLabel !== undefined ? { ownLabel: patch.label } : {};
  const keyed = { ...(renamed && key && !concept.calculationKey && !concept.id.startsWith(SUMMARY_CONCEPT_PREFIX) ? { ...patch, calculationKey: key } : patch), ...own };
  if (keyed.value === undefined || keyed.value === concept.value) return keyed;
  if (concept.calculationUnlinked || "calculationUnlinked" in keyed) return keyed;
  return { ...keyed, calculationUnlinked: true };
}

/**
 * The figure a row of the resumen prints: an approach's, as the approach
 * printed it; the others with the rounding of the conclusion. The panel lists
 * it too, so both read the same amount.
 */
export function summaryRowFigure(calculation: Pick<ConclusionCalculationDto, "rounding" | "issuedIncomeRounding">, source: string, value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const config = conclusionEngineConfig(calculation).rounding;
  // One figure per value (FAL-14, FAL-45): a row of an approach lists its value as the approach printed it, like the approach concepts.
  const asItsApproach = config.summaryRoundsApproaches === false && (source === "costos" || (source === "ingresos" && !config.summaryRoundsIncome) || source.startsWith("mercado"));
  return roundIfSet(value, asItsApproach ? null : config.conclusion);
}

/**
 * Key → value of the conclusion section concepts (the rows of the resumen go
 * by their id). The value of an approach reads the same in its section, in
 * the resumen and, when it concludes, in the conclusion: its rounding is the
 * one chosen on the value (FAL-45: income printed $3,148,754.45 in its
 * section and $3,150,000.00 in the resumen).
 */
export function conclusionValues(calculation: ConclusionCalculationDto, result: ConclusionResult): Record<string, ConclusionConceptValue> {
  const approach = (value: number | null | undefined) => (value === null || value === undefined ? NOT_APPLICABLE : amount(value, "mxn"));
  const rows = summaryRowValues(calculation);
  return {
    ...(rows.length
      ? Object.fromEntries(rows.map((row, index) => [summaryConceptId(index), approach(summaryRowFigure(calculation, row.source, row.value))]))
      : {
          [CONCLUSION_KEYS.costos]: approach(result.summary.costos ?? calculation.values.costos),
          [CONCLUSION_KEYS.mercado]: approach(result.summary.mercado ?? calculation.values.mercado),
          [CONCLUSION_KEYS.ingresos]: approach(result.summary.ingresos ?? calculation.values.ingresos),
        }),
    // The concluded amount prints with the legal tender mark: "$2,200,000.00 M.N." (2 Nov 2026).
    [CONCLUSION_KEYS.value]: amount(result.value, "mxn-mn"),
    [CONCLUSION_KEYS.words]: result.valueInWords,
  };
}

/**
 * Who signs the conclusion: the carátula's signatures (V7.1-24: «y las
 * firmas»), linked as the values are. Several signers read one after another.
 */
export function signatureConceptValues(signatures: ReadonlyArray<Pick<ValuationSignature, "name" | "cedula">>): Record<string, ConclusionConceptValue> {
  const join = (values: string[]) => values.map((value) => value.trim()).filter(Boolean).join(", ");
  return {
    [CONCLUSION_KEYS.signerName]: join(signatures.map((signature) => signature.name)),
    [CONCLUSION_KEYS.signerCedula]: join(signatures.map((signature) => signature.cedula)),
  };
}

/** A section with the data of who signs, as the editor keeps it in step with the carátula's signatures. */
export function withSectionSigners(section: AppSection, signatures: readonly ValuationSignature[]): AppSection {
  const conclusion = getCanonicalSectionKey(section.id) === "CONCLUSIONES";
  return withSignerValues(conclusion ? withConceptValues(section, signatureConceptValues(signatures)) : section, signatures);
}

/**
 * The document as it opens, with each signer's signature in its place: a new
 * valuation of a firm with signers opened with «Cambios pendientes» (the
 * template's signature stands for all of them) though nobody touched it. So
 * did one without signers made from a template, whose signature came blank
 * and the editor then wrote «Firma pendiente» in it (QA of videos 9.2 and 9.3):
 * the same as the editor keeps it, with or without signers.
 */
export function withOpeningSigners(sections: AppSection[], signatures: readonly ValuationSignature[]): AppSection[] {
  const next = sections.map((section) => withSectionSigners(section, signatures));
  return next.every((section, index) => section === sections[index]) ? sections : next;
}

/** The concepts of a block or of one of its subbloques, by the container's id. */
type ConceptContainer = { id: string; concepts: Concept[] };

const containersOf = (section: AppSection): ConceptContainer[] =>
  section.blocks.flatMap((block) => [block, ...block.apartados]);

/**
 * Where the resumen de valores lives: the block or subbloque that holds its
 * rows (since 27 Nov 2026 its own subbloque, «RESUMEN DE VALORES», video
 * 8.15), else the one of the concluded value, as the conclusion was before.
 */
function summaryContainerId(section: AppSection): string | null {
  const containers = containersOf(section);
  return (containers.find((container) => container.concepts.some(isSummaryConcept))
    ?? containers.find((container) => container.concepts.some(isConcludedConcept)))?.id ?? null;
}

/** The section with the concepts of one container changed; the same section when nothing changed. */
function withContainerConcepts(section: AppSection, id: string, change: (concepts: Concept[]) => Concept[]): AppSection {
  let changed = false;
  const blocks = section.blocks.map((block): Block => {
    if (block.id === id) {
      const concepts = change(block.concepts);
      if (concepts === block.concepts) return block;
      changed = true;
      return { ...block, concepts };
    }
    const apartados = block.apartados.map((apartado) => {
      if (apartado.id !== id) return apartado;
      const concepts = change(apartado.concepts);
      if (concepts === apartado.concepts) return apartado;
      changed = true;
      return { ...apartado, concepts };
    });
    return apartados.every((apartado, index) => apartado === block.apartados[index]) ? block : { ...block, apartados };
  });
  return changed ? { ...section, blocks } : section;
}

/** Where new rows of the resumen go: where its first row was, else before the concluded value, else at the end. */
function summaryInsertionPoint(concepts: Concept[], kept: Concept[]) {
  const first = concepts.findIndex(isSummaryConcept);
  if (first !== -1) return concepts.slice(0, first).filter((concept) => !isSummaryConcept(concept)).length;
  const concluded = kept.findIndex(isConcludedConcept);
  return concluded === -1 ? kept.length : concluded;
}

/**
 * The concepts of the resumen de valores: the rows the appraiser chose, under
 * the names he wrote, in place of the three approaches, in the block or
 * subbloque of the resumen. Without rows it keeps its approach concepts. With
 * "the concluded value takes its name" (V7.3-28), the concluded value prints
 * under the name of the row it concludes with, wherever it is; turned off, it
 * prints under its own name again (`ownName`: the template's, for one renamed
 * so before its own name was kept).
 */
export function withSummaryRowConcepts(
  section: AppSection,
  calculation: Pick<ConclusionCalculationDto, "summaryRows" | "available" | "concludedNameFromRow" | "methods" | "concludeWith">,
  ownName: string = CONCLUDED_VALUE_LABELS[0],
): AppSection {
  const rows = summaryRowValues(calculation);
  if (!rows.length) return withConcludedName(withApproachConcepts(section), { name: null });
  const target = summaryContainerId(section);
  if (!target) return section;
  const next = withContainerConcepts(section, target, (concepts) => {
    const current = concepts.filter(isSummaryConcept);
    const wanted = rows.map((row, index): Concept => {
      const existing = current[index];
      if (existing?.id !== summaryConceptId(index)) return { id: summaryConceptId(index), label: row.label, value: "", enabled: true };
      return existing.label === row.label ? existing : { ...existing, label: row.label };
    });
    if (current.length === wanted.length && current.every((concept, index) => concept === wanted[index])) return concepts;
    const kept = concepts.filter((concept) => !isSummaryConcept(concept));
    const at = summaryInsertionPoint(concepts, kept);
    return [...kept.slice(0, at), ...wanted, ...kept.slice(at)];
  });
  const row = concludedRowOf(calculation);
  return withConcludedName(next, { name: concludedNameOf(calculation), rowName: row?.label, ownName });
}

/** The row of the resumen the conclusion concludes with: the one chosen, or the only one. */
function concludedRowOf(calculation: Pick<ConclusionCalculationDto, "summaryRows" | "available" | "methods" | "concludeWith">) {
  const rows = summaryRowValues(calculation);
  return calculation.concludeWith ? rows.find((row) => row.source === calculation.concludeWith) : rows.length === 1 ? rows[0] : undefined;
}

/** The name the concluded value takes from its row of the resumen («lleva el nombre de la fila»); null when it keeps its own. */
function concludedNameOf(calculation: Pick<ConclusionCalculationDto, "summaryRows" | "available" | "methods" | "concludeWith" | "concludedNameFromRow">): string | null {
  const row = concludedRowOf(calculation);
  return row && calculation.concludedNameFromRow ? row.label : null;
}

/**
 * The concluded value under the row's name (`name`), its own name kept aside
 * (`ownLabel`); with the option off, or no row to name it, it takes its own
 * name back (7 Dec 2026: «no veo ningún cambio»: turned off, it kept the
 * row's name). One that took the row's name before its own was kept
 * (`rowName`, no `ownLabel`) goes back to the template's (`ownName`).
 */
function withConcludedName(section: AppSection, naming: { name: string | null; rowName?: string; ownName?: string }): AppSection {
  const { name, rowName, ownName } = naming;
  const named = (concept: Concept): Concept => {
    if (!isConcludedConcept(concept)) return concept;
    if (name !== null) {
      if (concept.label === name) return concept;
      return { ...concept, label: name, ownLabel: concept.ownLabel ?? concept.label, calculationKey: CONCLUSION_KEYS.value };
    }
    if (concept.ownLabel === undefined) {
      return ownName !== undefined && rowName !== undefined && concept.label === rowName && rowName !== ownName ? { ...concept, label: ownName } : concept;
    }
    const { ownLabel, ...rest } = concept;
    return { ...rest, label: ownLabel };
  };
  let next = section;
  for (const container of containersOf(section)) {
    if (!container.concepts.some((concept) => named(concept) !== concept)) continue;
    next = withContainerConcepts(next, container.id, (concepts) => concepts.map(named));
  }
  return next;
}

/** The three approaches as the template lists them, for a block that lost them to the rows of the resumen. */
const APPROACH_CONCEPTS: ReadonlyArray<{ key: ConclusionKey; label: string }> = [
  { key: CONCLUSION_KEYS.costos, label: "Valor por enfoque de costos" },
  { key: CONCLUSION_KEYS.mercado, label: "Valor por enfoque de mercado" },
  { key: CONCLUSION_KEYS.ingresos, label: "Valor por enfoque de ingresos" },
];

/**
 * Without rows in the resumen, the resumen lists the three approaches as
 * always: the rows the appraiser removed go, and the approaches they had
 * replaced come back in their place (FAL-03: removing the last row left the
 * block without them). An approach still there stays as it is, under the
 * name he gave it.
 */
function withApproachConcepts(section: AppSection): AppSection {
  const target = containersOf(section).find((container) => container.concepts.some((concept) => concept.id.startsWith(SUMMARY_CONCEPT_PREFIX)));
  if (!target) return section;
  return withContainerConcepts(section, target.id, (concepts) => {
    const kept = concepts.filter((concept) => !concept.id.startsWith(SUMMARY_CONCEPT_PREFIX));
    const present = new Set(kept.map((concept) => conceptCalculationKey(concept)));
    const restored = APPROACH_CONCEPTS.filter((approach) => !present.has(approach.key)).map((approach): Concept => ({
      id: `${target.id}-${approach.key.replace(/[^a-z]+/g, "-")}`,
      label: approach.label,
      value: "",
      enabled: true,
      calculationKey: approach.key,
    }));
    const first = concepts.findIndex((concept) => concept.id.startsWith(SUMMARY_CONCEPT_PREFIX));
    const at = concepts.slice(0, first).filter((concept) => !concept.id.startsWith(SUMMARY_CONCEPT_PREFIX)).length;
    return [...kept.slice(0, at), ...restored, ...kept.slice(at)];
  });
}

/**
 * What each concept the conclusion fills is linked to, in words, for its
 * badge in the editor (video 8.14, 49:02: «está vinculado… pero no sé a cuál»):
 * by key (the rows of the resumen by their id).
 */
export function conclusionSourceLabels(calculation: ConclusionCalculationDto): Record<string, string> {
  const rows = summaryRowValues(calculation);
  const method = calculation.method;
  // The row it concludes with goes by the name the appraiser wrote in the resumen (7 Dec 2026), not the calculation's.
  const concludedRow = concludedRowOf(calculation);
  const concluded = concludedRow
    ? concludedRow.label
    : calculation.concludeWith
    ? summarySourceLabel(calculation.concludeWith, calculation.methods)
    : method.kind === "weighted"
      ? `Ponderación de enfoques (${(Object.entries(method.weights) as Array<[WeightKey, number | undefined]>)
          .filter(([, weight]) => (weight ?? 0) > 0)
          // A block of «Métodos alternativos» goes by the name of its block (7 Dec 2026).
          .map(([key, weight]) => `${isMethodSource(key) ? summarySourceLabel(key, calculation.methods) : APPROACH_LABELS[key].toLowerCase()} ${Math.round((weight ?? 0) * 100)} %`).join(", ")})`
      : APPROACH_LABELS[method.approach];
  return {
    ...Object.fromEntries(rows.map((row, index) => [summaryConceptId(index), summarySourceLabel(row.source, calculation.methods)])),
    [CONCLUSION_KEYS.costos]: APPROACH_LABELS.costos,
    [CONCLUSION_KEYS.mercado]: APPROACH_LABELS.mercado,
    [CONCLUSION_KEYS.ingresos]: APPROACH_LABELS.ingresos,
    [CONCLUSION_KEYS.value]: concluded,
    [CONCLUSION_KEYS.words]: `${concluded}, en letra`,
    [CONCLUSION_KEYS.caratulaValue]: concluded,
    [CONCLUSION_KEYS.caratulaWords]: `${concluded}, en letra`,
    [CONCLUSION_KEYS.signerName]: "Firmas de la carátula",
    [CONCLUSION_KEYS.signerCedula]: "Firmas de la carátula",
  };
}

/** What a concept of the conclusion is linked to, from `conclusionSourceLabels`. */
export function conclusionSourceOf(concept: Pick<Concept, "id" | "label" | "calculationKey">, sources: Record<string, string>): string | null {
  return sources[concept.id] ?? sources[conceptCalculationKey(concept) ?? ""] ?? null;
}


/** What the calculation gives a concept it fills now, from the values by key (or by id, the rows of the resumen); null when it gives none. */
export function conclusionExpectedOf(concept: Pick<Concept, "id" | "label" | "calculationKey">, values: Record<string, ConclusionConceptValue>): ConclusionConceptValue | null {
  return values[concept.id] ?? values[conceptCalculationKey(concept) ?? ""] ?? null;
}

/** Key → value of the carátula conclusion concepts. */
export function caratulaConclusionValues(result: ConclusionResult): Record<string, ConclusionConceptValue> {
  return {
    [CONCLUSION_KEYS.caratulaValue]: amount(result.value, "mxn-mn"),
    [CONCLUSION_KEYS.caratulaWords]: result.valueInWords,
  };
}

/** The number as the concept stores it: two decimals, no separators ("2200000.00"). */
const storedAmount = (value: number) => value.toFixed(2);

function fillConcept(concept: Concept, value: ConclusionConceptValue): Concept {
  // Written by hand or unlinked: the appraiser's value stays until he links it again.
  if (concept.calculationUnlinked) return concept;
  if (typeof value === "string") return concept.value === value ? concept : { ...concept, value };
  const stored = storedAmount(value.amount);
  const type = concept.type === "currency" || concept.type === "number" ? concept.type : "currency";
  const valueFormat = concept.valueFormat ?? value.valueFormat;
  if (concept.value === stored && concept.type === type && concept.valueFormat === valueFormat) return concept;
  return { ...concept, value: stored, type, valueFormat };
}

/** The concept with its key written: saved before the key existed, it is recognized by its label once. */
function withKey(concept: Concept, key: string | undefined): Concept {
  return key && !concept.id.startsWith(SUMMARY_CONCEPT_PREFIX) && concept.calculationKey !== key ? { ...concept, calculationKey: key } : concept;
}

function fillConcepts(concepts: Concept[], values: Record<string, ConclusionConceptValue>) {
  let changed = false;
  const next = concepts.map((concept) => {
    // The rows of the resumen de valores go by their id, the rest by their key: their labels are the appraiser's.
    const key = conceptCalculationKey(concept);
    const value = values[concept.id] ?? (key === undefined ? undefined : values[key]);
    if (value === undefined) return concept;
    const filled = fillConcept(withKey(concept, key), value);
    if (filled !== concept) changed = true;
    return filled;
  });
  return changed ? next : concepts;
}

/** A figure as the concept holds it ("8530000.00", or "$8,530,000.00 M.N." written by hand); null for a text such as "NO APLICA". */
export function conceptAmount(value: string): number | null {
  const compact = value.replace(/[$,\s]|M\.?N\.?/gi, "");
  if (!/^-?\d+(\.\d+)?$/.test(compact)) return null;
  const number = Number(compact);
  return Number.isFinite(number) ? number : null;
}

const sectionConcepts = (section: AppSection) => containersOf(section).flatMap((container) => container.concepts);

/**
 * The values with the words of the figure the conclusion prints (video 8.16,
 * 09:25: the value said one amount and its words another): where the
 * concluded value was written by hand, the words still linked read it, not
 * the calculation's.
 */
export function withWordsOfPrintedValue(section: AppSection, values: Record<string, ConclusionConceptValue>): Record<string, ConclusionConceptValue> {
  if (values[CONCLUSION_KEYS.words] === undefined) return values;
  const written = sectionConcepts(section).find((concept) => isConcludedConcept(concept) && concept.calculationUnlinked && concept.enabled !== false);
  const figure = written ? conceptAmount(written.value) : null;
  return figure === null || figure < 0 ? values : { ...values, [CONCLUSION_KEYS.words]: amountInWords(figure) };
}

/**
 * Concepts that share their datum («Vincular con…») with one the calculation
 * fills, settled after it wrote: they take its value, and two the calculation
 * fills with different values stop sharing it (a concluded value linked to
 * the market approach printed the market's when it concluded with costs).
 */
export function withSharedValuesSettled(sections: AppSection[], isFilled: (section: AppSection, concept: Concept) => boolean): AppSection[] {
  const source = new Map<string, Concept>();
  const apart = new Set<string>();
  for (const section of sections) {
    for (const concept of sectionConcepts(section)) {
      if (!concept.valueKey || concept.calculationUnlinked || !isFilled(section, concept)) continue;
      const first = source.get(concept.valueKey);
      if (!first) source.set(concept.valueKey, concept);
      else if (first.value !== concept.value) apart.add(concept.id);
    }
  }
  if (!source.size) return sections;
  let changed = false;
  const settle = (concept: Concept): Concept => {
    const owner = concept.valueKey ? source.get(concept.valueKey) : undefined;
    if (!owner || owner.id === concept.id) return concept;
    if (apart.has(concept.id)) {
      changed = true;
      const { valueKey: _shared, ...own } = concept;
      return own;
    }
    if (concept.value === owner.value) return concept;
    changed = true;
    return { ...concept, value: owner.value };
  };
  const next = sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block): Block => ({
      ...block,
      concepts: block.concepts.map(settle),
      apartados: block.apartados.map((apartado) => ({ ...apartado, concepts: apartado.concepts.map(settle) })),
    })),
  }));
  return changed ? next : sections;
}

/** Sets the values of the concepts whose keys match, in every block and apartado of the section. */
export function withConceptValues(section: AppSection, given: Record<string, ConclusionConceptValue>): AppSection {
  const values = withWordsOfPrintedValue(section, given);
  let changed = false;
  const blocks = section.blocks.map((block): Block => {
    const concepts = fillConcepts(block.concepts, values);
    const apartados = block.apartados.map((apartado) => {
      const apartadoConcepts = fillConcepts(apartado.concepts, values);
      return apartadoConcepts === apartado.concepts ? apartado : { ...apartado, concepts: apartadoConcepts };
    });
    if (concepts === block.concepts && apartados.every((apartado, index) => apartado === block.apartados[index])) return block;
    changed = true;
    return { ...block, concepts, apartados };
  });
  return changed ? { ...section, blocks } : section;
}

/** The block of the concluded value: the one holding the concept the concluded value is written in. */
export function isConcludedValueBlock(block: Pick<Block, "concepts">) {
  return block.concepts.some(isConcludedConcept);
}

/**
 * "Gráfica de los valores" chosen in the panel (V7.1-26): the block of the
 * concluded value prints it. A conclusion with the chart as a subbloque of its
 * own (since 27 Nov 2026) shows or hides that subbloque instead, as any other.
 */
export function withValueChart(section: AppSection, on: boolean): AppSection {
  if (section.blocks.some((block) => block.apartados.some((apartado) => apartado.valueChart))) return section;
  let changed = false;
  const blocks = section.blocks.map((block): Block => {
    if (!isConcludedValueBlock(block) || Boolean(block.valueChart) === on) return block;
    changed = true;
    if (on) return { ...block, valueChart: true };
    const { valueChart: _chart, ...rest } = block;
    return rest;
  });
  return changed ? { ...section, blocks } : section;
}

/**
 * The concluded value of a machinery valuation named after what is valued,
 * «Valor comercial del automóvil» (16 Dec 2026), while it keeps a name the
 * system gave it (`isProposedMachineryConcludedLabel`): the one the appraiser
 * wrote stays. While it takes its row's name, its own name follows instead.
 */
export function withMachineryConcludedLabel<C extends Pick<Concept, "label" | "calculationKey" | "ownLabel">>(
  concept: C,
  essence: string | null | undefined,
  previous: readonly (string | null | undefined)[] = [],
): C {
  if (!essence?.trim() || !isConcludedConcept(concept)) return concept;
  const label = appraisedGoodWording(MACHINERY_PROPERTY_TYPE, essence).concludedValueLabel;
  const proposed = (name: string) => name !== label && isProposedMachineryConcludedLabel(name, previous);
  if (concept.ownLabel !== undefined) return proposed(concept.ownLabel) ? { ...concept, ownLabel: label } : concept;
  return proposed(concept.label) ? { ...concept, label, calculationKey: CONCLUSION_KEYS.value } : concept;
}

/** The conclusion section with its concluded value named after what is valued (`withMachineryConcludedLabel`). */
export function withMachineryConcludedSection(
  section: AppSection,
  essence: string | null | undefined,
  previous: readonly (string | null | undefined)[] = [],
): AppSection {
  if (getCanonicalSectionKey(section.id) !== "CONCLUSIONES") return section;
  let next = section;
  for (const container of containersOf(section)) {
    next = withContainerConcepts(next, container.id, (concepts) => {
      const named = concepts.map((concept) => withMachineryConcludedLabel(concept, essence, previous));
      return named.every((concept, index) => concept === concepts[index]) ? concepts : named;
    });
  }
  return next;
}

/** Whether the section still has the concept the concluded value is written in. */
export function hasConcludedValueConcept(section: Pick<AppSection, "blocks">): boolean {
  return section.blocks.some((block) => isConcludedValueBlock(block) || block.apartados.some((apartado) => apartado.concepts.some(isConcludedConcept)));
}

/** The concluded value's name in the block: the one it prints with and, while it takes its row's, the one of its own. */
export function concludedValueNames(section: Pick<AppSection, "blocks">): { label: string; ownLabel?: string } | null {
  const concept = section.blocks.flatMap((block) => [block, ...block.apartados]).flatMap((container) => container.concepts).find(isConcludedConcept);
  return concept ? { label: concept.label, ...(concept.ownLabel !== undefined ? { ownLabel: concept.ownLabel } : {}) } : null;
}

/**
 * The concluded value and its amount in words put back after they were
 * deleted (video 9.17, 17:40: «si lo elimino, ¿cómo es que lo vuelvo a
 * agregar?»): in the subbloque «VALOR CONCLUIDO» when it is still there, else
 * in the subbloque of the words left alone, else at the end of the block of
 * the resumen (or the first one). The sync writes their values.
 */
export function withConcludedValueRestored(section: AppSection, label: string): AppSection {
  if (hasConcludedValueConcept(section) || !section.blocks.length) return section;
  const restored = (taken: readonly Concept[]): Concept[] => [
    { id: `conclusion-valor-concluido-${taken.length + 1}`, label, value: "", enabled: true, calculationKey: CONCLUSION_KEYS.value },
    ...(taken.some((concept) => conceptCalculationKey(concept) === CONCLUSION_KEYS.words)
      ? []
      : [{ id: `conclusion-valor-con-letra-${taken.length + 1}`, label: "Valor concluido con letra", value: "", enabled: true, calculationKey: CONCLUSION_KEYS.words }]),
  ];
  const holdsWords = (concepts: readonly Concept[]) => concepts.some((concept) => conceptCalculationKey(concept) === CONCLUSION_KEYS.words);
  const place = section.blocks.flatMap((block) => block.apartados.map((apartado) => ({ block, apartado })))
    .find(({ apartado }) => /valor[-\s]concluido/i.test(`${apartado.id} ${apartado.title}`) || holdsWords(apartado.concepts));
  if (place) {
    return {
      ...section,
      blocks: section.blocks.map((block) => (block.id !== place.block.id ? block : {
        ...block,
        apartados: block.apartados.map((apartado) => (apartado.id !== place.apartado.id ? apartado : {
          ...apartado,
          enabled: true,
          concepts: [...restored(apartado.concepts).filter((concept) => conceptCalculationKey(concept) === CONCLUSION_KEYS.value), ...apartado.concepts, ...restored(apartado.concepts).filter((concept) => conceptCalculationKey(concept) !== CONCLUSION_KEYS.value)],
        })),
      })),
    };
  }
  const target = section.blocks.find((block) => block.concepts.some(isSummaryConcept) || block.apartados.some((apartado) => apartado.concepts.some(isSummaryConcept))) ?? section.blocks[0];
  return {
    ...section,
    blocks: section.blocks.map((block) => (block.id !== target.id ? block : { ...block, concepts: [...block.concepts, ...restored(block.concepts)] })),
  };
}
