/**
 * The history of «Buscar con IA» of a valuation (V8.8): every search with
 * what was asked and the listings it found, so they stay on screen and can be
 * turned into cards later without searching (and spending) again, and so the
 * listings found are counted against the 25 of the valuation whether they are
 * used or not («se contabilizan aunque no uses ninguno»).
 *
 * Without a migration: each search is a row of `BusquedaComparable` (the
 * table of the searches of comparables, migration 016, unused until now) of
 * the valuation, its version and its market, with `JFiltros.origen = "IA_WEB"`
 * and the request and listings in `JFiltros`; `ITotalResultados` is how many
 * listings it found. Deleting the valuation deletes them (retention).
 */
import type { Prisma } from "@prisma/client";

import { prisma } from "@/infrastructure/database/prisma-client";
import { asRecord, type Tx } from "../calculation/access";
import { comparableKindSchema, type ComparableKind } from "../calculation/comparable-kinds";
import { COMPARABLE_TYPES, type ComparableType } from "../calculation/market-types";
import type { WebListingCandidate, WebListingDiscards } from "./web-listings";

/** What marks a row of the searches of comparables as one of «Buscar con IA». */
export const WEB_SEARCH_ORIGIN = "IA_WEB";
/**
 * What marks a row as a listing read from its link with AI («Pegar anuncio»,
 * «Leer la liga», R6 of 6 dic 2026): one listing that counts against the 25 of
 * the valuation as a listing found does. It keeps the link only, never the page.
 */
export const LINK_READING_ORIGIN = "IA_LIGA";
/**
 * What marks a row as a listing pasted as text in «Pegar anuncio» and read
 * with AI: it counts against the 25 of the valuation too (AI annex 1.1, 9 Dec
 * 2026: «sumando "Pegar anuncio" y búsqueda»). It keeps the link, if any;
 * never the text.
 */
export const PASTED_LISTING_ORIGIN = "IA_ANUNCIO";
/** The kind of geographic search the table requires: the request names the town, not a radius or a polygon. */
const GEOGRAPHIC_KIND = "MUNICIPIO";

/** Where the search was made: a market of the valuation or the market approach of a machinery valuation. */
export type WebSearchTarget = "market" | "machinery";

/** One search of the history, as the dialog shows it. */
export type WebSearchRound = {
  id: string;
  type: ComparableType;
  target: WebSearchTarget;
  /** What the appraiser asked, as written. */
  request: string;
  kind: ComparableKind | null;
  /** ISO timestamp. */
  searchedAt: string;
  /** Listings asked for and found. */
  count: number;
  found: number;
  marketNote: string | null;
  candidates: WebListingCandidate[];
};

type Valuation = { IdAvaluo: number; IdVersionTrabajo: number | null; IdVersionFinal: number | null };

type StoredSearch = {
  origen: typeof WEB_SEARCH_ORIGIN;
  type: ComparableType;
  target: WebSearchTarget;
  request: string;
  previous: string[];
  kind: ComparableKind | null;
  count: number;
  marketNote: string | null;
  discards: WebListingDiscards;
  searches: number;
  elapsedSeconds: number;
  candidates: WebListingCandidate[];
};

/** Keeps a finished search with its listings. A valuation without a version yet (it never happens once it exists) keeps nothing. */
export async function recordWebSearch(input: {
  valuation: Valuation;
  organizationId: number;
  userId: number;
  search: Omit<StoredSearch, "origen">;
}): Promise<string | null> {
  const versionId = input.valuation.IdVersionTrabajo ?? input.valuation.IdVersionFinal;
  if (!versionId) return null;
  const [kind, type] = await Promise.all([
    prisma.tipoBusquedaGeografica.findFirst({ where: { SClave: GEOGRAPHIC_KIND }, select: { IdTipoBusquedaGeografica: true } }),
    prisma.tipoComparable.findUnique({ where: { SClave: input.search.type }, select: { IdTipoComparable: true } }),
  ]);
  const geographic = kind ?? await prisma.tipoBusquedaGeografica.findFirst({ orderBy: { IOrden: "asc" }, select: { IdTipoBusquedaGeografica: true } });
  if (!geographic) return null;
  const filters: StoredSearch = { origen: WEB_SEARCH_ORIGIN, ...input.search };
  const row = await prisma.busquedaComparable.create({
    data: {
      IdOrganizacion: input.organizationId,
      IdAvaluo: input.valuation.IdAvaluo,
      IdVersionAvaluo: versionId,
      IdUsuario: input.userId,
      IdTipoBusquedaGeografica: geographic.IdTipoBusquedaGeografica,
      IdTipoComparable: type?.IdTipoComparable ?? null,
      ILimiteResultados: Math.max(1, input.search.count),
      ITotalResultados: input.search.candidates.length,
      JFiltros: filters as unknown as Prisma.InputJsonObject,
    },
    select: { UIdentificadorPublico: true },
  });
  return row.UIdentificadorPublico;
}

const whereSearches = (valuationId: number) => ({
  IdAvaluo: valuationId,
  JFiltros: { path: ["origen"], equals: WEB_SEARCH_ORIGIN },
}) satisfies Prisma.BusquedaComparableWhereInput;

/**
 * What marks a row as places of the 25 held while a reading of «Pegar
 * anuncio» or a search runs (AI annex 1.1, point 3: the 26th never runs). The
 * places are taken under a lock of the valuation before the provider is
 * called, so two requests at once cannot both take the last one; a reading
 * that gives a listing turns its place into the reading, and anything else
 * gives it back. A place held longer than the longest search (a server that
 * stopped mid-way) is not counted.
 */
const AI_RESERVATION_ORIGIN = "IA_RESERVA";
/** Longer than the whole search (`WEB_SEARCH_TIMEOUT_MS`, 5 min) and a reading of a link. */
export const AI_RESERVATION_TTL_MS = 10 * 60_000;

const byOrigin = (origen: string) => ({ JFiltros: { path: ["origen"], equals: origen } }) satisfies Prisma.BusquedaComparableWhereInput;

/**
 * The listings found with AI in the valuation, across its markets and the
 * searches of every version, plus the listings read with «Pegar anuncio»
 * (from their text or their link) and the places held by readings and
 * searches still running.
 */
export async function webListingsFound(client: Tx | typeof prisma, valuationId: number): Promise<number> {
  const total = await client.busquedaComparable.aggregate({
    where: {
      IdAvaluo: valuationId,
      OR: [
        ...[WEB_SEARCH_ORIGIN, LINK_READING_ORIGIN, PASTED_LISTING_ORIGIN].map(byOrigin),
        { AND: [byOrigin(AI_RESERVATION_ORIGIN), { DFechaEjecucion: { gte: new Date(Date.now() - AI_RESERVATION_TTL_MS) } }] },
      ],
    },
    _sum: { ITotalResultados: true },
  });
  return total._sum.ITotalResultados ?? 0;
}

/**
 * Holds `places` of the 25 for a reading or a search about to run. Called by
 * `reserveAiComparables`, inside its transaction and under its lock. A
 * valuation without a version yet (it never happens once it exists) keeps
 * nothing, as its searches and readings are not kept either: null.
 */
export async function createAiReservation(tx: Tx, input: {
  valuation: Valuation;
  organizationId: number;
  userId: number;
  places: number;
  type: ComparableType | null;
  target: WebSearchTarget;
}): Promise<bigint | null> {
  const versionId = input.valuation.IdVersionTrabajo ?? input.valuation.IdVersionFinal;
  const [kind, type] = await Promise.all([
    tx.tipoBusquedaGeografica.findFirst({ where: { SClave: GEOGRAPHIC_KIND }, select: { IdTipoBusquedaGeografica: true } }),
    input.type ? tx.tipoComparable.findUnique({ where: { SClave: input.type }, select: { IdTipoComparable: true } }) : null,
  ]);
  const geographic = kind ?? await tx.tipoBusquedaGeografica.findFirst({ orderBy: { IOrden: "asc" }, select: { IdTipoBusquedaGeografica: true } });
  if (!versionId || !geographic) return null;
  const row = await tx.busquedaComparable.create({
    data: {
      IdOrganizacion: input.organizationId,
      IdAvaluo: input.valuation.IdAvaluo,
      IdVersionAvaluo: versionId,
      IdUsuario: input.userId,
      IdTipoBusquedaGeografica: geographic.IdTipoBusquedaGeografica,
      IdTipoComparable: type?.IdTipoComparable ?? null,
      ILimiteResultados: input.places,
      ITotalResultados: input.places,
      JFiltros: { origen: AI_RESERVATION_ORIGIN, type: input.type, target: input.target },
    },
    select: { IdBusquedaComparable: true },
  });
  return row.IdBusquedaComparable;
}

/** Gives the held places back: the reading gave no listing, the call failed, or the search kept its own row. */
export async function releaseAiReservation(id: bigint | null): Promise<void> {
  if (id === null) return;
  await prisma.busquedaComparable.deleteMany({ where: { IdBusquedaComparable: id, ...byOrigin(AI_RESERVATION_ORIGIN) } });
}

/**
 * The held place becomes the listing read with AI in «Pegar anuncio», from
 * its link or its text: it counts as one listing found. It keeps the link
 * only, never the page nor the text.
 */
export async function confirmListingReading(id: bigint | null, input: { from: "link" | "text"; type: ComparableType | null; target: WebSearchTarget; url: string | null }): Promise<void> {
  if (id === null) return;
  await prisma.busquedaComparable.updateMany({
    where: { IdBusquedaComparable: id, ...byOrigin(AI_RESERVATION_ORIGIN) },
    data: {
      ILimiteResultados: 1,
      ITotalResultados: 1,
      DFechaEjecucion: new Date(),
      JFiltros: {
        origen: input.from === "link" ? LINK_READING_ORIGIN : PASTED_LISTING_ORIGIN,
        type: input.type, target: input.target, url: input.url?.slice(0, 1000) ?? null,
      },
    },
  });
}

const isType = (value: unknown): value is ComparableType => typeof value === "string" && (COMPARABLE_TYPES as readonly string[]).includes(value);

/**
 * A listing kept before 12 Dec 2026 may carry the advertiser's name, agency
 * and phone the search took then: they are never shown nor used again (AI
 * annex 3.1 and 3.3).
 */
function withoutAdvertiser(candidate: WebListingCandidate): WebListingCandidate {
  const { contactName: _name, agency: _agency, contactPhone: _phone, ...rest } = candidate as WebListingCandidate & Record<"contactName" | "agency" | "contactPhone", unknown>;
  return rest;
}

/** A stored search as the dialog reads it; one that cannot be read is left out. */
function roundOf(row: { UIdentificadorPublico: string; DFechaEjecucion: Date; JFiltros: Prisma.JsonValue | null; ITotalResultados: number }): WebSearchRound | null {
  const stored = asRecord(row.JFiltros);
  if (stored.origen !== WEB_SEARCH_ORIGIN || !isType(stored.type) || typeof stored.request !== "string") return null;
  const kind = comparableKindSchema.nullable().safeParse(stored.kind ?? null);
  const candidates = Array.isArray(stored.candidates)
    ? (stored.candidates as WebListingCandidate[]).filter((item) => item && typeof item.url === "string" && typeof item.key === "string").map(withoutAdvertiser)
    : [];
  return {
    id: row.UIdentificadorPublico,
    type: stored.type,
    target: stored.target === "machinery" ? "machinery" : "market",
    request: stored.request,
    kind: kind.success ? kind.data : null,
    searchedAt: row.DFechaEjecucion.toISOString(),
    count: typeof stored.count === "number" ? stored.count : row.ITotalResultados,
    found: row.ITotalResultados,
    marketNote: typeof stored.marketNote === "string" ? stored.marketNote : null,
    candidates,
  };
}

/** Every search of the valuation, oldest first; with `type`, those of that market (and target). */
export async function webSearchHistory(valuationId: number, filter: { type?: ComparableType; target?: WebSearchTarget } = {}, db: Tx | typeof prisma = prisma): Promise<WebSearchRound[]> {
  const rows = await db.busquedaComparable.findMany({
    where: whereSearches(valuationId),
    orderBy: [{ DFechaEjecucion: "asc" }, { IdBusquedaComparable: "asc" }],
    select: { UIdentificadorPublico: true, DFechaEjecucion: true, JFiltros: true, ITotalResultados: true },
    take: 200,
  });
  return rows.flatMap((row) => roundOf(row) ?? [])
    .filter((round) => (!filter.type || round.type === filter.type) && (!filter.target || round.target === filter.target));
}

/**
 * The addresses of every listing found with AI in the valuation: a new search
 * does not propose them again. Inside a transaction pass its client: a query
 * on the pool while holding the quota lock can wait forever for a connection.
 */
export async function webSearchKnownUrls(valuationId: number, db: Tx | typeof prisma = prisma): Promise<string[]> {
  return (await webSearchHistory(valuationId, {}, db)).flatMap((round) => round.candidates.map((candidate) => candidate.url));
}
