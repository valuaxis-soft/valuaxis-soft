/**
 * «Pegar anuncio»: the text of a listing the appraiser pasted, or only its
 * link. Each reading that gives a listing counts against the 25 comparables
 * with AI of the valuation, summed with «Buscar con IA» (AI annex 1.1, point
 * 3, 9 Dec 2026); the 26th is not sent to the provider.
 *
 * With only its link (R6, 6 dic 2026: «sí me serviría pegar
 * la liga del anuncio y que la IA extraiga los datos»): the AI provider opens
 * the page with its reader (web fetch; the server downloads nothing, no
 * scraping of our own) and its text is read as a pasted listing is, each value
 * with its literal fragment. Nothing is saved but the count: a listing read
 * from its link counts against the 25 listings with AI of the valuation, as a
 * listing found with «Buscar con IA» does.
 */
import {
  AiAssistError,
  assertEditableValuation,
  extractListingOnce,
  gatewayFor,
  logFailure,
  recordUsage,
  type RequestOrigin,
} from "@/features/ai/ai-assist.service";
import { countProposed, LISTING_TEXT_MAX, LISTING_TEXT_MIN, readsAsListing, type ListingColumn, type ListingProposal } from "@/features/ai/listing-extraction";
import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import { findValuation } from "../calculation/access";
import type { ComparableType } from "../calculation/market-types";
import { aiComparableQuota, reserveAiComparables, type AiComparableQuota } from "./web-search.service";
import { confirmListingReading, releaseAiReservation, type WebSearchTarget } from "./web-search-history";

/** Opening one page: the provider's reader answers in seconds, or the page is not going to open. */
export const LINK_FETCH_TIMEOUT_MS = 45_000;

/** What the appraiser reads when the provider could not open the page, by its reason. */
export function linkFailureMessage(failure: string): string {
  const paste = "Ábrelo en tu navegador, copia el texto del anuncio y pégalo en «Texto del anuncio».";
  if (failure === "url_not_allowed" || failure === "url_not_accessible" || failure === "too_many_requests") {
    return `El portal no dejó que la IA abriera esta liga (varios portales grandes no lo permiten), o el anuncio ya no está publicado. ${paste}`;
  }
  if (failure === "unsupported_content_type") return `La liga no lleva a una página de texto que se pueda leer. ${paste}`;
  return `No se pudo abrir la liga del anuncio. ${paste}`;
}

/** A page that opened but holds no listing: no price and no datum of the good (N4, QA of 6 dic 2026). */
export const LINK_NOT_A_LISTING = "La IA abrió la liga, pero esa página no es un anuncio: no dice precio ni datos del bien. No se contó entre los 25 anuncios con IA de este avalúo. Revisa que la liga lleve al anuncio, o ábrelo en tu navegador, copia su texto y pégalo en «Texto del anuncio».";

/** What the page did not let be read: too little text to be a listing. */
export const LINK_PAGE_EMPTY = "La página de la liga casi no tiene texto (el portal la arma al abrirse en el navegador). Ábrela en tu navegador, copia el texto del anuncio y pégalo en «Texto del anuncio».";

export type ListingLinkReading = {
  proposal: ListingProposal;
  /** The text of the page that was read, kept with the card as its evidence. */
  listingText: string;
  quota: AiComparableQuota;
};

/**
 * Opens the link with the provider, reads its listing and counts it. A
 * valuation with its 25 listings with AI does not read more; a page that does
 * not open, or that opens and is not a listing, is not counted.
 */
export async function readListingFromLink(
  publicId: string,
  user: AuthUser,
  input: { url: string; type: ComparableType; target: WebSearchTarget; columns?: readonly ListingColumn[] },
  origin: RequestOrigin,
): Promise<ListingLinkReading> {
  await assertEditableValuation(publicId, user);
  const valuation = await findValuation(prisma, publicId, user.organizationId);
  const gateway = await gatewayFor(user);
  // The place is taken before the provider opens the page (the 26th never runs) and given back if no listing is read.
  const reservation = await reserveAiComparables(valuation, user, { places: 1, type: input.type, target: input.target });
  let counted = false;
  try {
    const opened = await gateway.fetchPage(input.url, { timeoutMs: LINK_FETCH_TIMEOUT_MS });
    const text = opened.page?.text.replace(/\n{3,}/g, "\n\n").trim().slice(0, LISTING_TEXT_MAX) ?? "";
    if (!opened.page || text.length < LISTING_TEXT_MIN) {
      await recordUsage({
        feature: "LISTING_LINK", publicId, user, origin, usage: [opened.usage], result: "RECHAZADO",
        detail: { opened: opened.page ? 1 : 0, characters: text.length },
      });
      throw new AiAssistError(opened.page ? LINK_PAGE_EMPTY : linkFailureMessage(opened.failure ?? ""), 422);
    }
    const { proposal, usage } = await extractListingOnce(gateway, { text, url: input.url, columns: input.columns });
    if (!readsAsListing(proposal)) {
      await recordUsage({
        feature: "LISTING_LINK", publicId, user, origin, usage: [opened.usage, usage], result: "RECHAZADO",
        detail: { opened: 1, characters: text.length, proposed: countProposed(proposal), listing: 0 },
      });
      throw new AiAssistError(LINK_NOT_A_LISTING, 422);
    }
    await confirmListingReading(reservation.id, { from: "link", type: input.type, target: input.target, url: input.url });
    counted = true;
    await recordUsage({
      feature: "LISTING_LINK", publicId, user, origin, usage: [opened.usage, usage], result: "EXITOSO",
      detail: { opened: 1, characters: text.length, proposed: countProposed(proposal), discarded: proposal.discarded.length },
    });
    return { proposal, listingText: text, quota: await aiComparableQuota(prisma, valuation) };
  } catch (error) {
    logFailure("LISTING_LINK", error);
    throw error;
  } finally {
    if (!counted) await releaseAiReservation(reservation.id);
  }
}

/** What reading a pasted listing answers: the proposal and the count of the valuation after it. */
export type PastedListingReading = { proposal: ListingProposal; quota: AiComparableQuota };

/**
 * The facts of a pasted listing, proposed for the comparable's card (and its
 * own columns, when the card has them). Nothing of the listing is saved: the
 * appraiser reviews the card and saves it. A text that reads as a listing
 * counts as one of the 25 with AI; a valuation that has them is not read.
 */
export async function readPastedListing(
  publicId: string,
  user: AuthUser,
  input: { text: string; url: string | null; type?: ComparableType | null; target?: WebSearchTarget; columns?: readonly ListingColumn[] },
  origin: RequestOrigin,
): Promise<PastedListingReading> {
  await assertEditableValuation(publicId, user);
  if (input.text.trim().length < LISTING_TEXT_MIN) {
    throw new AiAssistError(`El texto es muy corto para ser un anuncio: pega al menos ${LISTING_TEXT_MIN} caracteres.`, 422);
  }
  const valuation = await findValuation(prisma, publicId, user.organizationId);
  const gateway = await gatewayFor(user);
  // The place is taken before the text goes to the provider (the 26th never runs) and given back if it is not a listing.
  const target = input.target ?? "market";
  const reservation = await reserveAiComparables(valuation, user, { places: 1, type: input.type ?? null, target });
  let counted = false;
  try {
    const { proposal, usage } = await extractListingOnce(gateway, input);
    const listing = readsAsListing(proposal);
    if (listing) {
      await confirmListingReading(reservation.id, { from: "text", type: input.type ?? null, target, url: input.url });
      counted = true;
    } else {
      await releaseAiReservation(reservation.id);
    }
    await recordUsage({
      feature: "LISTING_EXTRACT", publicId, user, origin, usage: [usage], result: "EXITOSO",
      detail: { characters: input.text.length, proposed: countProposed(proposal), discarded: proposal.discarded.length, listing: listing ? 1 : 0 },
    });
    return { proposal, quota: await aiComparableQuota(prisma, valuation) };
  } catch (error) {
    logFailure("LISTING_EXTRACT", error);
    throw error;
  } finally {
    if (!counted) await releaseAiReservation(reservation.id);
  }
}
