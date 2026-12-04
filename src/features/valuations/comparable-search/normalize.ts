/**
 * Pure parts of the comparable search: text matching without accents, the
 * identity of a comparable across sources and versions, relevance and the
 * note that says where an added comparable came from.
 */
import { parseComparableId } from "../calculation/comparable-card";
import type { ComparableSearchHit, ComparableSearchQuery, FoundComparable } from "./types";

/** Letters or digits a search needs, at least. */
export const SEARCH_TEXT_MIN = 3;
const MAX_TOKENS = 8;
const NOTES_MAX = 1000;
/** Starts the line of the notes that says where a comparable was found. */
const PROVENANCE_PREFIX = "Encontrado en ";

/** "Av. Juárez #12, Arandas" → "av juarez 12 arandas". */
export function searchText(value: string) {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** The words every result must contain, without repeats. */
export function searchTokens(value: string) {
  return [...new Set(searchText(value).split(" ").filter(Boolean))].slice(0, MAX_TOKENS);
}

/**
 * The ways a word of a place is written (V8.13, 06:14: «unas veces lo
 * registras de una manera, otras veces de otra»): «2a», «2da» and «segunda»
 * are the same section, «fracc.» is «fraccionamiento», «cd» is «ciudad».
 * Each group lists its spellings; a word of one is matched by any of them.
 */
const SPELLINGS: readonly (readonly string[])[] = [
  ["1a", "1ra", "1era", "1er", "primera", "primer"],
  ["2a", "2da", "segunda"],
  ["3a", "3ra", "3era", "tercera"],
  ["4a", "4ta", "cuarta"],
  ["5a", "5ta", "quinta"],
  ["secc", "sec", "seccion"],
  ["fracc", "frac", "fraccionamiento"],
  ["col", "colonia"],
  ["cd", "ciudad"],
  ["av", "avda", "avenida"],
  ["blvd", "blv", "boulevard", "bulevar"],
  ["priv", "privada"],
  ["cda", "cerrada"],
  ["prol", "prolongacion"],
  ["pte", "poniente"],
  ["ote", "oriente"],
  ["nte", "norte"],
  ["res", "residencial"],
];

/** Every spelling of a word of the search, itself first: «2a» → «2a», «2da», «segunda». */
export function tokenSpellings(token: string): string[] {
  const group = SPELLINGS.find((spellings) => spellings.includes(token));
  return group ? [token, ...group.filter((spelling) => spelling !== token)] : [token];
}

/**
 * From this many letters a word also matches when written a little
 * differently («Bugambilas», «Buganbilias»); shorter ones only as written,
 * or «sur» would find «san».
 */
export const FUZZY_TOKEN_MIN = 5;
/** pg_trgm's word_similarity a misspelled word needs (0 to 1): «buganbilias» against «bugambilias» is 0.6, «centro» against «centinela» 0.57. */
export const FUZZY_SIMILARITY = 0.6;

/** Text a query is matched against, besides the location. */
function secondaryText(comparable: FoundComparable) {
  return searchText([
    comparable.landUse, comparable.landUseKey, comparable.zone, comparable.services, comparable.notes,
    comparable.sourceName, comparable.contactName,
  ].filter(Boolean).join(" "));
}

/** Higher is closer to what was asked: the location weighs more than the rest, the whole phrase more than loose words. */
export function relevance(text: string, comparable: FoundComparable) {
  const location = searchText(comparable.location);
  const rest = secondaryText(comparable);
  const phrase = searchText(text);
  let score = phrase && location.includes(phrase) ? 3 : 0;
  for (const token of searchTokens(text)) {
    if (location.includes(token)) score += 2;
    else if (rest.includes(token)) score += 1;
  }
  return score;
}

/** What a search for a listing looks for: its page or its number in the portal. */
export type ListingSearch =
  /** `page`: the address without its parameters; `params`: those that say which listing it is. */
  | { kind: "url"; page: string; params: string[] }
  | { kind: "id"; id: string };

/** Parameters portals add to share or measure a link; they do not say which listing it is. */
const TRACKING_PARAM = /^(utm_\w+|fbclid|gclid|msclkid|igshid|mc_\w+|ref|referrer|source|from|share\w*|tracking\w*|n_src|n_pg|n_pills|navigationhistory\w*|searchid|position|polycard_client)=/;
const MAX_PARAMS = 5;

/**
 * A search written as the address of a listing or its number in a portal
 * (FAL-38: «3906277», «MLM-2093847561»); null when it is words. A number is
 * looked for as it is written, with its letters.
 */
export function listingSearch(text: string): ListingSearch | null {
  const typed = text.trim();
  if (!typed || /\s/.test(typed)) return null;
  if (/^https?:\/\//i.test(typed) || /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\/./i.test(typed)) {
    const [page, query = ""] = (urlKey(typed) ?? "").split("?");
    // The site alone is not a listing.
    if (!page.replace(/\/+$/, "").includes("/") && !query) return null;
    return { kind: "url", page: page.replace(/\/+$/, ""), params: query.split("&").filter((param) => param && !TRACKING_PARAM.test(param)).slice(0, MAX_PARAMS) };
  }
  // A short number alone is a street number or a lot; with letters («EB-KX207») it is the portal's.
  const id = /^\d+$/.test(typed) ? /^\d{5,20}$/.test(typed) : /^[a-z0-9][a-z0-9._-]{3,119}$/i.test(typed) && /\d{3}/.test(typed);
  return id ? { kind: "id", id: typed.toLowerCase() } : null;
}

type Identity = Pick<FoundComparable, "location" | "area" | "price" | "url">;

export const urlKey = (url: string | null) =>
  url ? url.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/#.*$/, "").replace(/\/+$/, "") : null;
const amount = (value: number | null) => (value === null ? "" : String(Math.round(value * 100) / 100));

/**
 * What makes two results the same offer: the same listing URL, or the same
 * location, area and price. A comparable copied to another version or added
 * from a search keeps these, whatever else was edited.
 */
export function identityKeys(comparable: Identity) {
  const url = urlKey(comparable.url);
  return [
    `c:${searchText(comparable.location)}|${amount(comparable.area)}|${amount(comparable.price)}`,
    ...(url ? [`u:${url}`] : []),
  ];
}

export function withinRanges(query: Pick<ComparableSearchQuery, "areaMin" | "areaMax" | "priceMin" | "priceMax">, comparable: Pick<FoundComparable, "area" | "price">) {
  const inside = (value: number | null, min: number | null, max: number | null) =>
    (min === null && max === null) || (value !== null && (min === null || value >= min) && (max === null || value <= max));
  return inside(comparable.area, query.areaMin, query.areaMax) && inside(comparable.price, query.priceMin, query.priceMax);
}

/**
 * Most relevant first, then most recent; of the results that are the same
 * offer only the first stays, and offers the valuation already has are left out.
 */
export function rankAndDeduplicate(text: string, hits: ComparableSearchHit[], existing: Identity[] = []) {
  const seen = new Set(existing.flatMap(identityKeys));
  const wantedFolio = parseComparableId(text);
  // The comparable whose number was searched goes before the ones that only mention it.
  const scored = hits.map((hit, index) => ({
    hit, index, score: wantedFolio !== null && hit.folio === wantedFolio ? Number.MAX_SAFE_INTEGER : relevance(text, hit.comparable),
  }));
  scored.sort((a, b) =>
    b.score - a.score
    || (b.hit.capturedOn ?? "").localeCompare(a.hit.capturedOn ?? "")
    || a.index - b.index);
  return scored.flatMap(({ hit }) => {
    const keys = identityKeys(hit.comparable);
    if (keys.some((key) => seen.has(key))) return [];
    for (const key of keys) seen.add(key);
    return [hit];
  });
}

/** "Encontrado en Comparables del despacho (avalúo AV-2026-0012)." */
export function provenanceNote(sourceLabel: string, origin: string | null) {
  return `${PROVENANCE_PREFIX}${sourceLabel}${origin ? ` (${origin})` : ""}.`;
}

/**
 * The observations of a comparable as the dictamen prints them: without the
 * line that says where it was found (video 9.5, 03:44: «esto no debe de
 * aparecer… es un dato únicamente de referencia»). The comparable's ficha
 * keeps it. Null when nothing else is left.
 */
export function printedNotes(notes: string | null | undefined): string | null {
  const own = (notes ?? "").split("\n").filter((line) => !line.trim().startsWith(PROVENANCE_PREFIX)).join("\n").trim();
  return own || null;
}

/**
 * The comparable with the note of where it was found at the end of its notes.
 * A note left by an earlier search is replaced, not stacked.
 */
export function withProvenance(comparable: FoundComparable, sourceLabel: string, origin: string | null): FoundComparable {
  const note = provenanceNote(sourceLabel, origin).slice(0, NOTES_MAX);
  const own = (comparable.notes ?? "").split("\n").filter((line) => !line.startsWith(PROVENANCE_PREFIX)).join("\n").trim();
  const kept = own.slice(0, NOTES_MAX - note.length - 1).trim();
  return { ...comparable, notes: kept ? `${kept}\n${note}` : note };
}
