/**
 * The portals (sources) of the listings and the ids listings have in them:
 * rows every firm shares, so two valuers may write the same one at the same
 * moment. A P2002 aborts the whole transaction in PostgreSQL, so it can be
 * neither caught nor retried inside it: what is shared is claimed first
 * (ON CONFLICT DO NOTHING, or a lock until the transaction ends), always in
 * the same order, so two imports of the same listings cannot deadlock.
 */
import type { Prisma } from "@prisma/client";

import type { ComparableInputPayload } from "./market-schemas";

type Tx = Prisma.TransactionClient;
type ListingPayload = Pick<ComparableInputPayload, "url" | "sourceName" | "listingDetails">;

/** First key of the advisory locks of listing ids; the second is the hash of source and id. */
const LISTING_LOCK_NAMESPACE = 7262;

export const sourceNameOf = (payload: ListingPayload) => (payload.sourceName ?? "Captura manual").slice(0, 180);
export const externalIdOf = (payload: ListingPayload) => payload.listingDetails?.publicationId?.slice(0, 220) || null;

const sorted = (values: string[]) => [...new Set(values)].sort();

/**
 * Claims what these captures share with other firms: their sources exist
 * from here on and no other transaction writes their listing ids until this
 * one ends. An import calls it once with every row, before any other write.
 */
export async function claimListings(tx: Tx, payloads: ListingPayload[]) {
  // A publication is kept only when there is a link (syncPublication).
  const listings = payloads.filter((payload) => payload.url);
  if (!listings.length) return;
  const names = sorted(listings.map(sourceNameOf));
  const existing = await tx.fuenteInmobiliaria.findMany({ where: { SNombre: { in: names } }, select: { SNombre: true } });
  const known = new Set(existing.map((source) => source.SNombre));
  const missing = names.filter((name) => !known.has(name));
  // ON CONFLICT DO NOTHING: it waits for whoever is creating the same one and goes on with theirs.
  if (missing.length) await tx.fuenteInmobiliaria.createMany({ data: missing.map((SNombre) => ({ SNombre })), skipDuplicates: true });
  const keys = sorted(listings.flatMap((payload) => {
    const externalId = externalIdOf(payload);
    return externalId ? [`${sourceNameOf(payload)}|${externalId}`] : [];
  }));
  for (const key of keys) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LISTING_LOCK_NAMESPACE}::int, hashtext(${key}))`;
  }
}
