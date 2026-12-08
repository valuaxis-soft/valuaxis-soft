import type { Concept, ConceptType } from "@/features/valuations/model";
import { normalizeConceptTitle } from "@/features/valuations/services/concept-title";

export type ConceptLinkIndicator = "full" | "partial" | "none";
export type ConceptLinkMode = "copy" | "full" | "value";
export type ExistingConceptRelationMode = "copyConcept" | "copyValue" | "full" | "unlink" | "value";

let localKeyCounter = 0;

function nextIdentityKey(prefix: string) {
  localKeyCounter += 1;
  return `${prefix}-${localKeyCounter}`;
}

function keyPrefix(id: string, part: "label" | "value") {
  return `${id}-${part}`;
}

export function createIndependentConcept(input: {
  id: string;
  label: string;
  value: string;
  type?: ConceptType;
  valueFormat?: Concept["valueFormat"];
  sourceUnit?: Concept["sourceUnit"];
  customUnit?: string;
  formulaDisplay?: Concept["formulaDisplay"];
}): Concept {
  return {
    id: input.id,
    label: normalizeConceptTitle(input.label),
    value: input.value,
    type: input.type ?? "text",
    valueFormat: input.valueFormat,
    sourceUnit: input.sourceUnit,
    customUnit: input.customUnit,
    labelKey: nextIdentityKey(keyPrefix(input.id, "label")),
    valueKey: nextIdentityKey(keyPrefix(input.id, "value")),
    enabled: true,
    ...(input.formulaDisplay ? { formulaDisplay: input.formulaDisplay } : {}),
  };
}

export function copyConceptAsIndependent(source: Concept, id: string): Concept {
  return createIndependentConcept({
    id,
    label: source.label,
    value: source.value,
    type: source.type ?? "text",
    valueFormat: source.valueFormat,
    sourceUnit: source.sourceUnit,
    customUnit: source.customUnit,
    formulaDisplay: source.formulaDisplay,
  });
}

/**
 * What belongs to a concept's place and not to its datum: its spacing, its
 * width, its row, its «Formato de celda» and «Alineación». A link shares the
 * title and the value, never these (video 9.8, 00:00: the VIN came with the
 * spacing of the concept it was linked to, «no jalarlo ni con sangría ni con
 * espacios, sino simplemente el dato y su concepto»).
 */
const PLACE_FIELDS = ["spacingBefore", "spacingAfter", "layoutSpan", "rowId", "cellStyle", "cellFit", "align"] as const;

/** The concept with the place of `own` (absent: none), whatever the place of the one it was made from. */
function withOwnPlace(concept: Concept, own?: Concept): Concept {
  const next: Concept = { ...concept };
  for (const field of PLACE_FIELDS) {
    if (own && own[field] !== undefined) (next as Record<string, unknown>)[field] = own[field];
    else delete next[field];
  }
  return next;
}

function ensureLabelKey(concept: Concept) {
  return concept.labelKey ?? keyPrefix(concept.id, "label");
}

function ensureValueKey(concept: Concept) {
  return concept.valueKey ?? keyPrefix(concept.id, "value");
}

export function linkConceptFully(source: Concept, id: string, own?: Concept): Concept {
  return {
    ...withOwnPlace(source, own),
    id,
    label: normalizeConceptTitle(source.label),
    type: source.type ?? "text",
    labelKey: ensureLabelKey(source),
    valueKey: ensureValueKey(source),
    enabled: true,
  };
}

export function linkConceptValueOnly(source: Concept, id: string, own?: Concept): Concept {
  return {
    ...withOwnPlace(source, own),
    id,
    label: normalizeConceptTitle(source.label),
    type: source.type ?? "text",
    labelKey: nextIdentityKey(keyPrefix(id, "label")),
    valueKey: ensureValueKey(source),
    enabled: true,
  };
}

function ensureSourceKeysForLink(source: Concept, mode: Exclude<ConceptLinkMode, "copy">): Concept {
  if (mode === "full") {
    return {
      ...source,
      label: normalizeConceptTitle(source.label),
      labelKey: ensureLabelKey(source),
      valueKey: ensureValueKey(source),
    };
  }

  return {
    ...source,
    valueKey: ensureValueKey(source),
  };
}

export function linkConceptToCollection(
  concepts: Concept[],
  sourceId: string,
  id: string,
  mode: ConceptLinkMode,
): Concept[] {
  const source = concepts.find((concept) => concept.id === sourceId);
  if (!source) return concepts;

  if (mode === "copy") {
    return [...concepts, copyConceptAsIndependent(source, id)];
  }

  const sourceWithKeys = ensureSourceKeysForLink(source, mode);
  const linked = mode === "full"
    ? linkConceptFully(sourceWithKeys, id)
    : linkConceptValueOnly(sourceWithKeys, id);

  return [
    ...concepts.map((concept) => (concept.id === sourceId ? sourceWithKeys : concept)),
    linked,
  ];
}

function conceptsSharingLabelAndValue(concepts: Concept[], target: Concept) {
  return concepts.filter((concept) =>
    concept.labelKey
    && concept.valueKey
    && concept.labelKey === target.labelKey
    && concept.valueKey === target.valueKey,
  );
}

function firstConceptSharingLabel(concepts: Concept[], target: Concept) {
  return concepts.find((concept) =>
    concept.labelKey
    && concept.labelKey === target.labelKey,
  );
}

function firstConceptSharingValue(concepts: Concept[], target: Concept) {
  return concepts.find((concept) =>
    concept.valueKey
    && concept.valueKey === target.valueKey,
  );
}

export function getFullLinkSource(concept: Concept, concepts: Concept[]): Concept | null {
  if (!concept.labelKey || !concept.valueKey) return null;
  const linkedConcepts = conceptsSharingLabelAndValue(concepts, concept);
  const hasLinkedPeer = linkedConcepts.some((item) => item.id !== concept.id);
  if (!hasLinkedPeer) return null;

  return linkedConcepts[0] ?? null;
}

function getFullLinkResolvedSource(concept: Concept, concepts: Concept[]): Concept | null {
  const source = getFullLinkSource(concept, concepts);
  if (!source || source.id !== concept.id) return source;

  return conceptsSharingLabelAndValue(concepts, concept).find((item) =>
    item.id !== concept.id
    && (
      (concept.valueFormat === undefined && item.valueFormat !== undefined)
      || (concept.customUnit === undefined && item.customUnit !== undefined)
      || ((concept.type === undefined || concept.type === "text") && item.type !== undefined && item.type !== "text")
    ),
  ) ?? null;
}

export function isFullLinkedSourceOwned(concept: Concept, concepts: Concept[]) {
  const source = getFullLinkSource(concept, concepts);
  return Boolean(source && source.id !== concept.id);
}

export function resolveEffectiveConcept(concept: Concept, concepts: Concept[]): Concept {
  const fullSource = getFullLinkResolvedSource(concept, concepts);
  if (fullSource) {
    return {
      ...concept,
      label: normalizeConceptTitle(fullSource.label),
      value: fullSource.value,
      type: fullSource.type ?? concept.type ?? "text",
      valueFormat: fullSource.valueFormat,
      sourceUnit: fullSource.sourceUnit,
      customUnit: fullSource.customUnit,
    };
  }

  const labelSource = firstConceptSharingLabel(concepts, concept);
  const valueSource = firstConceptSharingValue(concepts, concept);

  return {
    ...concept,
    label: labelSource ? normalizeConceptTitle(labelSource.label) : normalizeConceptTitle(concept.label),
    value: valueSource?.value ?? concept.value,
    type: concept.type ?? "text",
  };
}

/**
 * A full link reads its title, value and format from the first of the linked
 * concepts in document order, so moving one of them to another place could
 * change what the others show.
 *
 * Returns the concepts fully linked with `conceptId` (itself included) with
 * what the link resolves to today written on each of them; after that the
 * link reads the same whichever of them comes first. Only the concepts that
 * needed writing are returned: none when the concept is not fully linked.
 */
export function pinFullLinkResolution(conceptId: string, concepts: Concept[]): Concept[] {
  const target = concepts.find((concept) => concept.id === conceptId);
  if (!target || !getFullLinkSource(target, concepts)) return [];

  const pinned: Concept[] = [];
  for (const peer of conceptsSharingLabelAndValue(concepts, target)) {
    const { label, value, type, valueFormat, sourceUnit, customUnit } = resolveEffectiveConcept(peer, concepts);
    if (
      peer.label === label
      && peer.value === value
      && (peer.type ?? "text") === type
      && peer.valueFormat === valueFormat
      && peer.sourceUnit === sourceUnit
      && peer.customUnit === customUnit
    ) continue;
    pinned.push({ ...peer, label, value, type, valueFormat, sourceUnit, customUnit });
  }
  return pinned;
}

export function unlinkConcept(concept: Concept, concepts: Concept[] = [concept]): Concept {
  const effective = resolveEffectiveConcept(concept, concepts);
  return {
    ...concept,
    label: normalizeConceptTitle(effective.label),
    value: effective.value,
    type: effective.type ?? "text",
    valueFormat: effective.valueFormat,
    sourceUnit: effective.sourceUnit,
    customUnit: effective.customUnit,
    labelKey: nextIdentityKey(keyPrefix(concept.id, "label")),
    valueKey: nextIdentityKey(keyPrefix(concept.id, "value")),
  };
}

function findCurrentConceptSource(concepts: Concept[], target: Concept, mode: ExistingConceptRelationMode) {
  if (mode === "full") {
    return concepts.find((concept) =>
      concept.id !== target.id
      && (
        (target.labelKey && concept.labelKey === target.labelKey)
        || (target.valueKey && concept.valueKey === target.valueKey)
      ),
    );
  }

  if (mode === "value" || mode === "copyValue") {
    return concepts.find((concept) =>
      concept.id !== target.id
      && target.valueKey
      && concept.valueKey === target.valueKey,
    );
  }

  return concepts.find((concept) =>
    concept.id !== target.id
    && (
      (target.labelKey && concept.labelKey === target.labelKey)
      || (target.valueKey && concept.valueKey === target.valueKey)
    ),
  );
}

/**
 * Links the value of a concept to the one of another concept of the
 * valuation ("Vincular dato" offered after writing =[Superficie total de
 * terreno]): it takes the source's value, and its formula if it has one, and
 * from then on both show the same value. Its title stays its own.
 */
export function linkConceptValueTo(concepts: Concept[], targetId: string, sourceId: string): Concept[] {
  const target = concepts.find((concept) => concept.id === targetId);
  const found = concepts.find((concept) => concept.id === sourceId);
  if (!target || !found || targetId === sourceId) return concepts;
  const source = ensureSourceKeysForLink(found, "value");
  // Its own formula and its link to the header's date give way to the datum it takes.
  const { formula: _own, headerDate: _date, ...rest } = target;
  const linked: Concept = {
    ...rest,
    value: source.value,
    // A concept without a type is a text (the template's «Solicitante»): the datum comes as one, never read as
    // the date or the number the new concept was made as, where it showed nothing (Álvaro, 7 Dec 2026).
    type: source.type ?? "text",
    valueFormat: source.valueFormat,
    sourceUnit: source.sourceUnit,
    customUnit: source.customUnit,
    valueKey: source.valueKey,
    ...(source.formula ? { formula: source.formula } : {}),
  };
  return concepts.map((concept) => (concept.id === targetId ? linked : concept.id === sourceId ? source : concept));
}

export function changeExistingConceptRelation(
  concepts: Concept[],
  conceptId: string,
  mode: ExistingConceptRelationMode,
  /** With "value": the concept whose value this one takes, instead of the one it is already linked to. */
  sourceConceptId?: string,
): Concept[] {
  const target = concepts.find((concept) => concept.id === conceptId);
  if (!target) return concepts;
  if (mode === "value" && sourceConceptId) return linkConceptValueTo(concepts, conceptId, sourceConceptId);

  if (mode === "unlink") {
    return concepts.map((concept) => (concept.id === conceptId ? unlinkConcept(concept, concepts) : concept));
  }

  const source = findCurrentConceptSource(concepts, target, mode) ?? target;
  const sourceWithKeys = mode === "full" || mode === "value"
    ? ensureSourceKeysForLink(source, mode)
    : source;
  const nextConcept = mode === "full"
    ? linkConceptFully(sourceWithKeys, target.id, target)
    : mode === "value"
      ? linkConceptValueOnly(sourceWithKeys, target.id, target)
        : mode === "copyConcept"
        ? unlinkConcept({
            ...target,
            label: normalizeConceptTitle(sourceWithKeys.label),
            value: sourceWithKeys.value,
            type: sourceWithKeys.type ?? "text",
            valueFormat: sourceWithKeys.valueFormat,
            sourceUnit: sourceWithKeys.sourceUnit,
            customUnit: sourceWithKeys.customUnit,
          })
        : unlinkConcept({
            ...target,
            value: sourceWithKeys.value,
            type: sourceWithKeys.type ?? "text",
            valueFormat: sourceWithKeys.valueFormat,
            sourceUnit: sourceWithKeys.sourceUnit,
            customUnit: sourceWithKeys.customUnit,
          });

  return concepts.map((concept) => {
    if (concept.id === conceptId) return nextConcept;
    if (concept.id === source.id && source.id !== target.id) return sourceWithKeys;
    return concept;
  });
}

export function conceptLinkIndicator(concept: Concept, concepts: Concept[]): ConceptLinkIndicator {
  const labelKey = concept.labelKey;
  const valueKey = concept.valueKey;
  if (!labelKey && !valueKey) return "none";

  const sharesLabel = Boolean(labelKey && concepts.some((item) => item.id !== concept.id && item.labelKey === labelKey));
  const sharesValue = Boolean(valueKey && concepts.some((item) => item.id !== concept.id && item.valueKey === valueKey));

  if (sharesLabel && sharesValue) return "full";
  if (sharesLabel || sharesValue) return "partial";
  return "none";
}

export function applyConceptUpdateEverywhere(
  concepts: Concept[],
  conceptId: string,
  patch: Partial<Pick<Concept, "label" | "value">>,
): Concept[] {
  const target = concepts.find((concept) => concept.id === conceptId);
  if (!target) return concepts;

  return concepts.map((concept) => {
    const next: Concept = { ...concept };
    const sharesLabel = target.labelKey
      ? concept.labelKey === target.labelKey
      : concept.id === target.id;
    const sharesValue = target.valueKey
      ? concept.valueKey === target.valueKey
      : concept.id === target.id;

    if (patch.label !== undefined && sharesLabel) {
      next.label = patch.label;
    }
    if (patch.value !== undefined && sharesValue) {
      next.value = patch.value;
    }
    return next;
  });
}

/**
 * Sets or removes the formula of a concept. Concepts that share its value
 * share the formula too: the value they show is the one it computes. `value`
 * is what they keep when the formula is removed.
 */
export function applyConceptFormulaEverywhere(
  concepts: Concept[],
  conceptId: string,
  formula: Concept["formula"],
  value?: string,
): Concept[] {
  const target = concepts.find((concept) => concept.id === conceptId);
  if (!target) return concepts;

  return concepts.map((concept) => {
    const sharesValue = target.valueKey ? concept.valueKey === target.valueKey : concept.id === target.id;
    if (!sharesValue) return concept;
    const { formula: _previous, ...rest } = concept;
    return { ...rest, ...(formula ? { formula } : {}), ...(value !== undefined ? { value } : {}) };
  });
}

export function applyConceptEditOnlyHere(
  concepts: Concept[],
  conceptId: string,
  patch: Partial<Pick<Concept, "label" | "value">>,
): Concept[] {
  return concepts.map((concept) => {
    if (concept.id !== conceptId) return concept;
    return {
      ...concept,
      ...patch,
      ...(patch.label !== undefined ? { labelKey: nextIdentityKey(keyPrefix(concept.id, "label")) } : {}),
      ...(patch.value !== undefined ? { valueKey: nextIdentityKey(keyPrefix(concept.id, "value")) } : {}),
    };
  });
}
