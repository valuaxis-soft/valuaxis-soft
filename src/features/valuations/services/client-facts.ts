/**
 * What identifies the client and the property of a valuation, and whether a
 * text tells it: what does not travel to a template by itself (its texts, and
 * the name of its document).
 *
 * Pure: no React, no side effects.
 */
import type { AppSection } from "../model";
import { isPersonalNameTitle, mentions, withoutContactData } from "./personal-data";
import { stripTextMarks } from "./text-marks";

/** What identifies the client and the property of a valuation, to find them in its texts. */
export type ClientFacts = {
  /** The applicant, the owner, the client and other people of the document. */
  names: readonly string[];
  /** The address, whole and by its parts. */
  places: readonly string[];
  folios: readonly string[];
};

const ADDRESS_TITLE = /^(calle|domicilio|direccion|ubicacion|colonia|fraccionamiento|condominio|predio|desarrollo|coto)( |$)/;
const normalized = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const STREET_WORDS = /^(calle|avenida|av|ave|blvd|boulevard|calzada|calz|carretera|privada|priv|circuito|paseo|andador|cerrada|prolongacion|prol|colonia|col|fraccionamiento|fracc|numero|num|no|lote|mz|manzana|int|interior|ext|exterior) +/;

/** The parts of an address that tell it: each segment with a number or a street or neighbourhood, and its name without «Calle» or the number. */
function addressParts(address: string): string[] {
  return address.split(/[,;\n]/).flatMap((segment, index) => {
    const words = normalized(segment);
    const isStreet = index === 0 || /\d/.test(words) || STREET_WORDS.test(`${words} `);
    if (!words || !isStreet) return [];
    let name = words;
    while (STREET_WORDS.test(name)) name = name.replace(STREET_WORDS, "");
    name = name.replace(/ ?\b(no|num|numero|int|interior|ext|exterior)?\b ?\d+[a-z]?$/, "").replace(/ ?\d+[a-z]?$/, "").trim();
    return [words, name];
  }).filter((part) => /[a-z]/.test(part) && part.length >= 5);
}

/** The client's facts of a valuation, from what it knows and from its document's own titles («Propietario», «Calle»). */
export function clientFactsOf(
  valuation: { names?: ReadonlyArray<string | null | undefined>; locations?: ReadonlyArray<string | null | undefined>; folios?: ReadonlyArray<string | null | undefined> },
  sections: ReadonlyArray<Pick<AppSection, "blocks">>,
): ClientFacts {
  const concepts = sections.flatMap((section) => section.blocks.flatMap((block) => [block, ...block.apartados].flatMap((container) => container.concepts)));
  const written = (values: ReadonlyArray<string | null | undefined>) => [...new Set(values.map((value) => value?.trim() ?? "").filter(Boolean))];
  return {
    names: written([...(valuation.names ?? []), ...concepts.filter((concept) => isPersonalNameTitle(concept.label)).map((concept) => concept.value)]),
    places: [...new Set([
      ...written(valuation.locations ?? []),
      ...concepts.filter((concept) => ADDRESS_TITLE.test(normalized(concept.label)) && concept.type !== "longText" && concept.type !== "paragraph").map((concept) => concept.value),
    ].flatMap(addressParts))],
    folios: written(valuation.folios ?? []).filter((folio) => folio.length >= 4),
  };
}

/** «$ 2,200,000.00», «2,200,000», «850,000 pesos», «360 m²». */
const AMOUNT = /\$\s*\d|\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?\s*(?:pesos|m\.\s?n\.|m²|m2|mts2|hect[aá]reas)|\d{2}\/100/i;

/** Why a text seems the client's, or null. */
export function clientReason(text: string, facts: ClientFacts): string | null {
  const plain = stripTextMarks(text);
  if (facts.names.some((name) => mentions(plain, name))) return "menciona a una persona o al cliente";
  if (facts.places.some((place) => mentions(plain, place))) return "menciona la dirección";
  if (facts.folios.some((folio) => mentions(plain, folio))) return "menciona el folio";
  if (withoutContactData(plain) !== plain) return "trae un teléfono o correo";
  if (AMOUNT.test(plain)) return "trae un importe o una superficie";
  return null;
}

/** Words the name of any document may have, though a client or a property has them too («Banco Comercial», «Casa habitación»). */
const GENERIC_WORDS = new Set([
  "avaluo", "avaluos", "dictamen", "valuatorio", "valuacion", "opinion", "valor", "estudio", "informe", "reporte", "comercial", "fiscal", "catastral",
  "inmobiliario", "inmobiliaria", "inmueble", "inmuebles", "maquinaria", "equipo", "casa", "habitacion", "departamento", "terreno", "local", "oficina",
  "bodega", "nave", "industrial", "edificio", "predio", "urbano", "rustico", "rural", "agropecuario", "mercado", "renta", "venta", "bien", "bienes", "banco",
  "grupo", "constructora", "servicios", "desarrollo", "desarrollos", "para", "sociedad", "capital", "variable",
]);

const tellingWords = (text: string) => normalized(text).split(" ").filter((word) => word.length >= 4 && !GENERIC_WORDS.has(word));

/**
 * The name of a document as a template takes it: the appraiser's when it is
 * generic («AVALÚO COMERCIAL»); none when it tells the client, the property,
 * the folio or an amount, so the valuations made with it keep the automatic.
 * A name is one line: one surname of a person in it is enough («AVALÚO
 * FAMILIA RUIZ»), and losing a name in doubt costs writing it again.
 */
export function travellingDocumentTitle(title: string | undefined, facts: ClientFacts): string | undefined {
  if (!title || clientReason(title, facts) !== null) return undefined;
  const words = new Set(normalized(title).split(" "));
  return facts.names.flatMap(tellingWords).some((word) => words.has(word)) ? undefined : title;
}

/** The document says it: the title of the property, when it is more than a kind of property («Casa Los Pinos»). */
export function tellsProperty(title: string, propertyTitle: string): boolean {
  const words = new Set(normalized(title).split(" "));
  return tellingWords(propertyTitle).some((word) => words.has(word));
}
