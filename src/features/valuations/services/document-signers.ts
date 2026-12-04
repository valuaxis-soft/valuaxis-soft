/**
 * The concepts of the document that follow who signs (video 8.16, 14:40, 30
 * Nov 2026): a signature («Agregar → Firma»: the line, the name, the cédula,
 * the specialty and the role, as the carátula prints them) and a datum of a
 * signer (name, cédula, especialidad, cargo), found in «Vincular con…» and in
 * «Buscar texto».
 *
 * Each is an ordinary concept whose `calculationKey` says what it follows
 * («signature:f1», «signer:f1:cedula»), so it moves, hides, is duplicated
 * and deleted as any concept, and nothing new is stored.
 *
 * Pure: no React, no side effects.
 */
import type { Apartado, AppSection, Block, Concept } from "../model";
import { resolveContentLayout } from "./content-layout";
import { cedulaLabelOf, withSignatureIds, type ValuationSignature } from "./valuation-signatures";

const SIGNATURE_PREFIX = "signature:";
const DATUM_PREFIX = "signer:";

/** A signature concept that prints every signature of the carátula, in its order. */
export const ALL_SIGNATURES = "all";

/** The same until two or more people sign: then each signer gets a concept of his own (`withSignerValues`). */
export const EACH_SIGNATURE = "each";

const printsEverySignature = (signer: string) => signer === ALL_SIGNATURES || signer === EACH_SIGNATURE;

export const SIGNATURE_LABEL = "Firma";
const PENDING_SIGNATURE = "Firma pendiente";

export const SIGNER_DATA = ["name", "cedula", "specialty", "role"] as const;
export type SignerDatum = (typeof SIGNER_DATA)[number];

export const SIGNER_DATUM_LABELS: Record<SignerDatum, string> = {
  name: "Nombre del valuador",
  cedula: "Cédula profesional",
  specialty: "Especialidad",
  role: "Cargo",
};

/** A datum's name for this signer: his cédula goes by the name he gave it («Cédula federal», video 9.7, 05:03). */
export const signerDatumLabel = (signature: ValuationSignature, datum: SignerDatum) =>
  datum === "cedula" ? cedulaLabelOf(signature) : SIGNER_DATUM_LABELS[datum];

/** What a search finds them by besides their label and their place. */
export const SIGNER_SEARCH_WORDS = "valuador perito firma firmante";

/** Where a search lists them. */
export const SIGNERS_PLACE = "Firmas de la carátula";

type Keyed = Pick<Concept, "calculationKey">;

export const signatureKey = (signer: string) => `${SIGNATURE_PREFIX}${signer}`;
const datumKey = (signer: string, datum: SignerDatum) => `${DATUM_PREFIX}${signer}:${datum}`;

/** Whose signature the concept prints (`ALL_SIGNATURES`, `EACH_SIGNATURE` or the id of a signer); null when it is not a signature. */
export function signatureSignerOf(concept: Keyed): string | null {
  return concept.calculationKey?.startsWith(SIGNATURE_PREFIX) ? concept.calculationKey.slice(SIGNATURE_PREFIX.length) : null;
}

/** The concept prints every signature of the carátula. */
export const isJointSignature = (concept: Keyed) => printsEverySignature(signatureSignerOf(concept) ?? "");

export const isSignatureConcept = (concept: Keyed) => signatureSignerOf(concept) !== null;

function signerDatumOf(concept: Keyed): { signer: string; datum: SignerDatum } | null {
  if (!concept.calculationKey?.startsWith(DATUM_PREFIX)) return null;
  const [signer, datum] = concept.calculationKey.slice(DATUM_PREFIX.length).split(":");
  return SIGNER_DATA.includes(datum as SignerDatum) ? { signer, datum: datum as SignerDatum } : null;
}

/** The concept follows who signs: a signature, or a datum of a signer. In any section. */
export const followsSigners = (concept: Keyed) => isSignatureConcept(concept) || signerDatumOf(concept) !== null;

/** The signatures a signature concept prints; none when its signer is no longer in the carátula. */
export function printedSignatures(concept: Keyed, signatures: readonly ValuationSignature[]): ValuationSignature[] {
  const signer = signatureSignerOf(concept);
  if (signer === null) return [];
  if (printsEverySignature(signer)) return [...signatures];
  return withSignatureIds(signatures).filter((signature) => signature.id === signer);
}

const signerName = (signature: ValuationSignature) => signature.name.trim() || PENDING_SIGNATURE;

/** The text a concept that follows the signers holds; null when it follows none. */
function followedText(concept: Keyed, signatures: readonly ValuationSignature[]): string | null {
  const signer = signatureSignerOf(concept);
  if (signer !== null) {
    const printed = printedSignatures(concept, signatures);
    if (printsEverySignature(signer) && !printed.length) return PENDING_SIGNATURE;
    return printed.map(signerName).join(", ");
  }
  const followed = signerDatumOf(concept);
  if (!followed) return null;
  const signature = withSignatureIds(signatures).find((item) => item.id === followed.signer);
  return (signature?.[followed.datum] ?? "").trim();
}

/** The text of a datum of a signer (`signer:f1:name`) or of a signature; null when the key names neither. */
export const signerKeyText = (key: string, signatures: readonly ValuationSignature[]) => followedText({ calculationKey: key }, signatures);

/** What a concept that follows the signers is linked to, in words: «Firma de Ing. …»; null when it follows none. */
export function followedSignerLabel(concept: Keyed, signatures: readonly ValuationSignature[]): string | null {
  const signer = signatureSignerOf(concept) ?? signerDatumOf(concept)?.signer;
  if (signer === undefined || signer === null) return null;
  if (printsEverySignature(signer)) return `${SIGNERS_PLACE} (todas)`;
  const signature = withSignatureIds(signatures).find((item) => item.id === signer);
  if (!signature) return `${SIGNERS_PLACE}: un valuador que ya no está en la lista`;
  const datum = signerDatumOf(concept)?.datum;
  return `${SIGNERS_PLACE}: ${datum ? `${signerDatumLabel(signature, datum).toLowerCase()} de ` : ""}${signerName(signature)}`;
}

function mapConcepts<T extends Block | Apartado>(container: T, change: (concept: Concept) => Concept): T {
  const concepts = container.concepts.map(change);
  return concepts.every((concept, index) => concept === container.concepts[index]) ? container : { ...container, concepts };
}

function mapSection(section: AppSection, change: (concept: Concept) => Concept): AppSection {
  const blocks = section.blocks.map((block) => {
    const own = mapConcepts(block, change);
    const apartados = block.apartados.map((apartado) => mapConcepts(apartado, change));
    return apartados.every((apartado, index) => apartado === block.apartados[index]) ? own : { ...own, apartados };
  });
  return blocks.every((block, index) => block === section.blocks[index]) ? section : { ...section, blocks };
}

function mapContainers(section: AppSection, change: <T extends Block | Apartado>(container: T) => T): AppSection {
  const blocks = section.blocks.map((block) => {
    const own = change(block);
    const apartados = block.apartados.map(change);
    return apartados.every((apartado, index) => apartado === block.apartados[index]) ? own : { ...own, apartados };
  });
  return blocks.every((block, index) => block === section.blocks[index]) ? section : { ...section, blocks };
}

/**
 * The section with its concepts that follow the signers written again, those
 * still linked, and one signature per signer where the document keeps one
 * for each; the same section when nothing changed.
 */
export function withSignerValues(given: AppSection, signatures: readonly ValuationSignature[]): AppSection {
  const section = mapContainers(given, (container) => {
    const each = container.concepts.find((concept) => signatureSignerOf(concept) === EACH_SIGNATURE && !concept.calculationUnlinked);
    return each ? withSignaturesSeparated(container, each, signatures) : container;
  });
  return mapSection(section, (concept) => {
    if (concept.calculationUnlinked) return concept;
    const text = followedText(concept, signatures);
    return text === null || text === concept.value ? concept : { ...concept, value: text };
  });
}

/** A datum of a signer, as a search lists it. */
export type SignerEntry = { key: string; label: string; value: string; signer: string };

/** The written data of the signers, to find them in «Vincular con…» and «Buscar texto». */
export function signerEntries(signatures: readonly ValuationSignature[]): SignerEntry[] {
  const list = withSignatureIds(signatures);
  return list.flatMap((signature, index) => SIGNER_DATA.flatMap((datum) => {
    const value = (signature[datum] ?? "").trim();
    return value ? [{
      key: datumKey(signature.id, datum),
      label: list.length > 1 ? `${signerDatumLabel(signature, datum)} (firma ${index + 1})` : signerDatumLabel(signature, datum),
      value,
      signer: signerName(signature),
    }] : [];
  }));
}

/** The concept following a datum of a signer from now on: its title stays, and it shares its datum with no other concept. */
export function linkedToSigner(concept: Concept, key: string, signatures: readonly ValuationSignature[]): Concept {
  const { formula: _formula, valueKey: _shared, calculationUnlinked: _unlinked, ...rest } = concept;
  const value = followedText({ calculationKey: key }, signatures) ?? concept.value;
  return { ...rest, calculationKey: key, value, type: "text", valueFormat: undefined };
}

/** The document with one concept changed, wherever it is. */
export function withConceptChanged(sections: AppSection[], conceptId: string, change: (concept: Concept) => Concept): AppSection[] {
  const next = sections.map((section) => mapSection(section, (concept) => (concept.id === conceptId ? change(concept) : concept)));
  return next.every((section, index) => section === sections[index]) ? sections : next;
}

/** A signature concept, in the format of the carátula. */
export function signatureConcept(id: string, signer: string, signatures: readonly ValuationSignature[]): Concept {
  const calculationKey = signatureKey(signer);
  return { id, label: SIGNATURE_LABEL, value: followedText({ calculationKey }, signatures) ?? "", type: "text", enabled: true, calculationKey };
}

type Container = Pick<Block | Apartado, "concepts" | "tables" | "images" | "contentLayout">;

/** The container with the signatures side by side in a row of their own, at the end, as the carátula prints them. */
export function withSignatureRow<T extends Container>(container: T, added: Concept[]): T {
  if (!added.length) return container;
  const layout = resolveContentLayout(container);
  const rowId = `firmas-${added[0].id}`;
  return {
    ...container,
    concepts: [...container.concepts, ...added],
    contentLayout: {
      version: 2 as const,
      rows: [...layout.rows, { id: rowId, columns: added.map((concept) => ({ id: `col-${concept.id}`, items: [{ type: "concept" as const, id: concept.id }] })) }],
    },
  };
}

/** The container with one concept replaced by others side by side in its place; null when it does not hold it. */
export function withConceptReplaced<T extends Container>(container: T, conceptId: string, replacements: Concept[]): T | null {
  const at = container.concepts.findIndex((concept) => concept.id === conceptId);
  if (at === -1) return null;
  const rows = resolveContentLayout(container).rows.flatMap((row) => {
    if (!row.columns.some((column) => column.items.some((item) => item.type === "concept" && item.id === conceptId))) return [row];
    const others = row.columns.filter((column) => !column.items.some((item) => item.type === "concept" && item.id === conceptId));
    const own = { id: `firmas-${replacements[0].id}`, columns: replacements.map((concept) => ({ id: `col-${concept.id}`, items: [{ type: "concept" as const, id: concept.id }] })) };
    if (!others.length) return [own];
    const first = row.columns[0].items.some((item) => item.type === "concept" && item.id === conceptId);
    return first ? [own, { ...row, columns: others }] : [{ ...row, columns: others }, own];
  });
  return {
    ...container,
    concepts: [...container.concepts.slice(0, at), ...replacements, ...container.concepts.slice(at + 1)],
    contentLayout: { version: 2 as const, rows },
  };
}

/**
 * A signature concept of every signer as one concept per signer, side by
 * side, so each is moved, reordered or deleted on its own. The same
 * container when fewer than two people sign.
 */
export function withSignaturesSeparated<T extends Container>(container: T, joint: Concept, signatures: readonly ValuationSignature[]): T {
  const list = withSignatureIds(signatures);
  if (list.length < 2) return container;
  return withConceptReplaced(container, joint.id, list.map((signature) => signatureConcept(`${joint.id}-${signature.id}`, signature.id, signatures))) ?? container;
}

/** The document with a joint signature concept separated, wherever it is. */
export function withSignatureSeparated(sections: AppSection[], conceptId: string, signatures: readonly ValuationSignature[]): AppSection[] {
  const next = sections.map((section) => mapContainers(section, (container) => {
    const joint = container.concepts.find((concept) => concept.id === conceptId);
    return joint ? withSignaturesSeparated(container, joint, signatures) : container;
  }));
  return next.every((section, index) => section === sections[index]) ? sections : next;
}
