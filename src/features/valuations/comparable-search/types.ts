/**
 * Search of comparables for the market approach. The appraiser asks for a
 * zone; every available source answers with offers, and the ones chosen become
 * comparables of the valuation. Sources are independent: the firm's own base
 * today, listing portals later (see registry.ts).
 */
import type { ComparableInputPayload } from "../calculation/market-schemas";
import type { ComparableType } from "../calculation/market-types";
import type { StreetType } from "../calculation/comparable-card";
import type { ReviewTone } from "../calculation/comparable-review";
import type { ValidityStatus } from "../calculation/comparable-validity";
import type { BuiltInReviewStatus } from "../calculation/comparable-review";
import type { ReusedComparableEvidence } from "../calculation/market.service";

/** Filters of the search form beside the text; each one left out does not filter. */
export type ComparableSearchFilters = {
  /** Comparable types searched ("tipo de inmueble" and "operación"); missing, the type of the market. */
  types?: ComparableType[];
  state?: string;
  municipality?: string;
  neighborhood?: string;
  postalCode?: string;
  /** "Fecha de consulta" from and to, YYYY-MM-DD, both inclusive. */
  consultedFrom?: string;
  consultedTo?: string;
  /** «Tipo de vialidad»: a comparable captured before it existed counts as «Calle». */
  streetType?: StreetType;
  /**
   * V7.3-12: the land area and the built (or rentable) area apart, as in
   * /comparables; `areaMin`/`areaMax` of the query is the area of the
   * comparable's own type, for clients of before.
   */
  landAreaMin?: number;
  landAreaMax?: number;
  builtAreaMin?: number;
  builtAreaMax?: number;
  /** At least this many, as the default of /comparables. */
  bedrooms?: number;
  bathrooms?: number;
  landUse?: string;
  constructionType?: string;
  /** «Tipo de inmueble» (comparable-kinds): a key of Valuaxis or of the firm. */
  kind?: string;
  /** «Estatus» (video 9.5, 10:40): only the valid comparables, or only the expired ones. */
  validity?: ValidityStatus;
  /** «Revisión» (video 9.5, 10:40: «no revisado»): one state of the review; «Sin revisar» counts the ones never reviewed. */
  review?: BuiltInReviewStatus;
};

export type ComparableSearchQuery = {
  /** Zone, colonia, municipio or street as the appraiser types it, or a comparable's number ("C-00123"); empty with filters. */
  text: string;
  type: ComparableType;
  /** Area in m² and price (monthly rent for rent comparables); null leaves that side open. */
  areaMin: number | null;
  areaMax: number | null;
  priceMin: number | null;
  priceMax: number | null;
  limit: number;
  filters?: ComparableSearchFilters;
};

/** What a source may know when it searches. It never receives more than its own tenant. */
export type ComparableSearchContext = {
  organizationId: number;
  /** The valuation the search is for: its own comparables are answers too, marked with the markets that have them (video 9.5, 12:01). */
  valuationId: number;
  /** Aborted when the source runs out of time; pass it to fetch. */
  signal: AbortSignal;
};

/** A comparable as a source found it: what the capture form takes, without factors (those depend on the subject). */
export type FoundComparable = Omit<ComparableInputPayload, "factors">;

export type ComparableSearchResult = {
  /** Identifies the result inside its source. */
  id: string;
  /** Where the source took it from, in words: "avalúo AV-2026-0012", a listing number. */
  origin: string | null;
  /** Day the offer was captured or published, YYYY-MM-DD. */
  capturedOn: string | null;
  photoCount: number;
  /** The comparable's number in the firm's base, when it comes from it. */
  folio?: number | null;
  /** A small image to recognize it: its first photo. */
  thumbnailUrl?: string | null;
  /**
   * What the list says of it without opening its card (video 9.4, 07:40:
   * «debería decir terreno en venta, su estatus… vigente, no vigente, no
   * revisado»): its market, its kind, its validity and its review.
   */
  status?: ComparableHitStatus;
  /** The markets of the valuation searched from that already have it: shown marked, not hidden (video 9.5, 12:01). */
  inValuation?: ComparableType[];
  comparable: FoundComparable;
};

export type ComparableHitStatus = {
  type: ComparableType;
  /** «Casa habitación», «Terreno / Lote»; null when nothing says it. */
  kindLabel: string | null;
  validUntil: string;
  expired: boolean;
  /** The state of its review, with the firm's name and colour for it. */
  review: { key: string; label: string; tone: ReviewTone };
};

export interface ComparableSearchSource {
  /** Stable key: it travels to the browser and back when a result is added. */
  id: string;
  /** Name the appraiser sees on each result. */
  label: string;
  /** False while the source cannot answer (no account, no key): it is then left out, without an error. */
  isAvailable(context: ComparableSearchContext): boolean | Promise<boolean>;
  /** Results of the query's type, within its ranges, at most `query.limit`. */
  search(query: ComparableSearchQuery, context: ComparableSearchContext): Promise<ComparableSearchResult[]>;
  /**
   * The stored photos, screenshot and number of a result, so a comparable
   * brought from it keeps them; only within the context's organization.
   * Sources without stored evidence of their own leave it out.
   */
  evidence?(resultId: string, context: Pick<ComparableSearchContext, "organizationId">): Promise<ReusedComparableEvidence>;
}

/** A result with the source it came from. */
export type ComparableSearchHit = ComparableSearchResult & {
  /** Unique across sources. */
  key: string;
  sourceId: string;
  sourceLabel: string;
};

/** How each source that ran answered; a failed one does not hide the others. */
export type ComparableSourceStatus = { id: string; label: string; count: number; error: string | null };

export type ComparableSearchResponse = { results: ComparableSearchHit[]; sources: ComparableSourceStatus[] };
