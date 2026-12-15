/**
 * The search as the API uses it: it finds the valuation in the user's
 * organization, asks the sources, and turns the chosen results into
 * comparables through the same path as the Excel import.
 */
import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import { findValuation } from "../calculation/access";
import { getMarketCalculation, importComparables, withoutPriceOfOtherOperation, type ReusedComparableEvidence } from "../calculation/market.service";
import type { ComparableType } from "../calculation/market-types";
import { ValuationWorkflowError } from "../services/valuation-workflow/errors";
import { identityKeys, withProvenance } from "./normalize";
import { runComparableSearch } from "./orchestrator";
import { comparableSearchSources } from "./registry";
import type { AddFoundComparablesPayload } from "./schemas";
import type { ComparableSearchQuery, ComparableSearchResponse, FoundComparable } from "./types";

export async function searchComparables(
  publicId: string,
  user: Pick<AuthUser, "organizationId">,
  query: ComparableSearchQuery,
): Promise<ComparableSearchResponse> {
  // Not found unless the valuation is of the user's organization: the search never starts for another tenant.
  const avaluo = await findValuation(prisma, publicId, user.organizationId);
  const current = await getMarketCalculation(publicId, user.organizationId, query.type);
  return runComparableSearch(
    comparableSearchSources,
    query,
    { organizationId: user.organizationId, valuationId: avaluo.IdAvaluo },
    { existing: current.comparables },
  );
}

/**
 * Adds the chosen results as comparables of the market, each with the note
 * of where it was found and the photos its source keeps. Offers this market
 * already has are skipped; one another market of the valuation has is added
 * here too (audio of 15 Dec 2026).
 */
export async function addFoundComparables(
  publicId: string,
  user: AuthUser,
  type: ComparableType,
  payload: AddFoundComparablesPayload,
) {
  const current = await getMarketCalculation(publicId, user.organizationId, type);
  if (current.locked) throw new ValuationWorkflowError("El avalúo está concluido; reábrelo para editarlo.", 409);
  const seen = new Set(current.comparables.flatMap(identityKeys));
  // By its number too: one brought from a market of the other operation comes without its price, so its data alone would not tell it is here.
  const numbers = new Set(current.comparables.flatMap((comparable) => comparable.folio ?? []));
  const comparables: Array<FoundComparable & { factors: []; reused: ReusedComparableEvidence }> = [];
  for (const result of payload.results) {
    const source = comparableSearchSources.find((item) => item.id === result.sourceId);
    if (!source) throw new ValuationWorkflowError("La fuente del comparable no existe.", 400);
    const keys = identityKeys(result.comparable);
    if (keys.some((key) => seen.has(key))) continue;
    const reused: ReusedComparableEvidence = result.id && source.evidence ? await source.evidence(result.id, { organizationId: user.organizationId }) : {};
    if (typeof reused.folio === "number" && numbers.has(reused.folio)) continue;
    for (const key of keys) seen.add(key);
    if (typeof reused.folio === "number") numbers.add(reused.folio);
    // One of a market of the other operation (a sale, chosen for the rents) comes without that price.
    comparables.push({ ...withoutPriceOfOtherOperation(withProvenance(result.comparable, source.label, result.origin), reused.type, type), factors: [], reused });
  }
  if (comparables.length) await importComparables(publicId, user, type, comparables);
  return { added: comparables.length, skipped: payload.results.length - comparables.length };
}
