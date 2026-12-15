/**
 * The firm's own base: the comparables its appraisers already captured, one
 * per number of the base, as /comparables and the map show them. Only the
 * organization of the search is ever read.
 */
import { Prisma } from "@prisma/client";

import { prisma } from "@/infrastructure/database/prisma-client";
import { stableDownloadUrl } from "@/infrastructure/storage/stable-url";
import { asRecord, decimal, firmComparableMonths, inFirmBase } from "../../calculation/access";
import { addressFromRecord, todayInMexico, type ComparableAddress, type OperationType, type UrbanProximity } from "../../calculation/comparable-card";
import { comparableClassOfType, isComparableClass } from "../../calculation/comparable-classes";
import { kindOfComparable } from "../../calculation/comparable-kinds";
import { REVIEW_TONES, reviewStatusOf, type ReviewTone } from "../../calculation/comparable-review";
import { comparableValidity } from "../../calculation/comparable-validity";
import { COMPARABLE_TYPES, type ComparableType } from "../../calculation/market-types";
import { LATEST_FROM, comparableBaseConditions, latestCapturesCte } from "../../comparable-base/comparable-base.service";
import { parseComparableListParams, type ComparableListParams } from "../../comparable-base/comparable-list-params";
import { reusedEvidenceOf, type ReusedComparableEvidence } from "../../calculation/market.service";
import { searchTokens } from "../normalize";
import { AREA, rangeCondition, searchedNumberFirst } from "../own-base-sql";
import type { ComparableHitStatus, ComparableSearchContext, ComparableSearchQuery, ComparableSearchResult, ComparableSearchSource, FoundComparable } from "../types";

/** Rows read before ranking: the same offer repeats across valuations, and the most relevant may not be the newest. */
const CANDIDATES = 200;

type Row = {
  id: string;
  organizationId: number;
  folio: string | null;
  comparableFolio: number | null;
  propertyName: string | null;
  area: Prisma.Decimal | null;
  price: Prisma.Decimal | null;
  property: Prisma.JsonValue;
  publication: Prisma.JsonValue | null;
  address: Prisma.JsonValue;
  coordinates: Prisma.JsonValue;
  photos: Prisma.JsonValue | null;
  review: Prisma.JsonValue | null;
  type: string;
  capturedAt: Date;
  dataUpdatedAt: Date;
  inValuation: string[] | null;
};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);
const coordinate = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const day = (value: unknown) => {
  const typed = text(value);
  return typed && /^\d{4}-\d{2}-\d{2}$/.test(typed) ? typed : null;
};

const addressOf = (value: Prisma.JsonValue): ComparableAddress | null => addressFromRecord(asRecord(value));

function firstPhotoKey(photos: Prisma.JsonValue | null) {
  const first = Array.isArray(photos) ? asRecord(photos[0] as Prisma.JsonValue) : {};
  return typeof first.key === "string" && first.key ? first.key : null;
}

/** Its market, kind, validity and review, as its card shows them. */
function statusOf(row: Row, today: string, firmMonths: number): ComparableHitStatus {
  const property = asRecord(row.property);
  const publication = asRecord(row.publication);
  const review = asRecord(row.review);
  const type = row.type as ComparableType;
  const details = asRecord((property.details ?? null) as Prisma.JsonValue);
  const kind = kindOfComparable({
    type,
    constructionType: text(property.constructionType),
    propertyDetails: { kind: text(details.kind), kindLabel: text(details.kindLabel), assetClass: isComparableClass(details.assetClass) ? details.assetClass : null },
  });
  const validity = comparableValidity(row.dataUpdatedAt, today, (typeof publication.validityMonths === "number" ? publication.validityMonths : null) ?? firmMonths);
  const status = reviewStatusOf(text(review.status), null, {
    statusLabel: text(review.statusLabel),
    statusTone: (REVIEW_TONES as readonly string[]).includes(String(review.statusTone)) ? (review.statusTone as ReviewTone) : null,
  });
  return { type, kindLabel: kind?.label ?? null, validUntil: validity.validUntil, expired: validity.expired, review: status };
}

const isComparableType = (value: string): value is ComparableType => (COMPARABLE_TYPES as readonly string[]).includes(value);

async function toResult(row: Row, today: string, firmMonths: number): Promise<ComparableSearchResult> {
  const property = asRecord(row.property);
  const publication = asRecord(row.publication);
  const coordinates = asRecord(row.coordinates);
  const thumbnail = firstPhotoKey(row.photos);
  const operationType = text(property.operationType);
  const urbanProximity = text(property.urbanProximity);
  return {
    id: row.id,
    origin: row.folio ? `avalúo ${row.folio}` : "base general",
    capturedOn: row.capturedAt.toISOString().slice(0, 10),
    photoCount: Array.isArray(row.photos) ? row.photos.length : 0,
    folio: row.comparableFolio,
    thumbnailUrl: thumbnail ? await stableDownloadUrl(thumbnail).catch(() => null) : null,
    status: statusOf(row, today, firmMonths),
    inValuation: (row.inValuation ?? []).filter(isComparableType),
    comparable: {
      location: text(asRecord(row.address).location) ?? row.propertyName ?? "",
      area: decimal(row.area),
      price: decimal(row.price),
      landUse: text(property.landUse),
      landUseKey: text(property.landUseKey),
      shape: text(property.shape),
      zone: text(property.zone),
      frontCount: number(property.frontCount),
      frontage: number(property.frontage),
      depth: number(property.depth),
      topography: text(property.topography),
      services: text(property.services),
      conservation: text(property.conservation),
      quality: text(property.quality),
      notes: text(property.notes),
      sourceName: text(publication.sourceName),
      contactName: text(publication.contactName),
      contactPhone: text(publication.contactPhone),
      url: text(publication.url),
      offerDate: day(publication.offerDate),
      consultedOn: day(publication.consultedOn),
      validUntil: day(publication.validUntil),
      listingText: text(publication.listingText),
      address: addressOf(row.address),
      // Invalid stored values are left for the schema of the orchestrator to reject.
      ...(operationType ? { operationType: operationType as OperationType } : {}),
      ...(urbanProximity ? { urbanProximity: urbanProximity as UrbanProximity } : {}),
      latitude: coordinate(coordinates.latitude),
      longitude: coordinate(coordinates.longitude),
      landArea: number(property.landArea),
      bedrooms: coordinate(property.bedrooms),
      bathrooms: coordinate(property.bathrooms),
      constructionType: text(property.constructionType),
      // Its kind, age, currency and exchange rate travel with it into the valuation.
      ...(isRecord(property.details) ? { propertyDetails: property.details as FoundComparable["propertyDetails"] } : {}),
      ...(isRecord(publication.details) ? { listingDetails: publication.details as FoundComparable["listingDetails"] } : {}),
    },
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

async function search(query: ComparableSearchQuery, context: ComparableSearchContext): Promise<ComparableSearchResult[]> {
  const filters = query.filters ?? {};
  if (!searchTokens(query.text).length && !query.filters && [query.areaMin, query.areaMax, query.priceMin, query.priceMax].every((item) => item === null)) {
    return [];
  }
  const today = todayInMexico();
  const firmMonths = await firmComparableMonths(prisma, context.organizationId);
  // The list and the map of «Buscar comparables» read the base alike (video 9.5, 12:01: «que todos los que salgan en el
  // mapa salgan acá, y viceversa»): one row per comparable of the base, its most recent capture, with the filters of /comparables.
  const params: ComparableListParams = {
    ...parseComparableListParams({}),
    q: query.text,
    types: filters.types?.length ? filters.types : [query.type],
    // The markets of a valuation are of real estate: machinery never shows in them, and vice versa.
    assetClass: comparableClassOfType(query.type),
    kind: filters.kind ?? "",
    state: filters.state ?? "",
    municipality: filters.municipality ?? "",
    neighborhood: filters.neighborhood ?? "",
    postalCode: filters.postalCode ?? "",
    streetType: filters.streetType ?? null,
    consultedFrom: filters.consultedFrom ?? null,
    consultedTo: filters.consultedTo ?? null,
    priceMin: query.priceMin,
    priceMax: query.priceMax,
    // V7.3-12: the land and the built area apart, and the other filters of /comparables.
    landAreaMin: filters.landAreaMin ?? null,
    landAreaMax: filters.landAreaMax ?? null,
    builtAreaMin: filters.builtAreaMin ?? null,
    builtAreaMax: filters.builtAreaMax ?? null,
    bedrooms: filters.bedrooms ?? null,
    bathrooms: filters.bathrooms ?? null,
    landUse: filters.landUse ?? "",
    constructionType: filters.constructionType ?? "",
    validity: filters.validity ?? null,
    review: filters.review ?? null,
  };
  const conditions = [
    ...comparableBaseConditions(params, today, firmMonths),
    // The area of the comparable's own type, of clients of before.
    ...rangeCondition(AREA, query.areaMin, query.areaMax),
  ];
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    ${latestCapturesCte(context.organizationId)}
    SELECT
      c."UIdentificadorPublico"::text AS "id",
      c."organizationId",
      c."valuationFolio" AS "folio",
      p."IFolioComparable" AS "comparableFolio",
      t."SClave" AS "type",
      p."SNombre" AS "propertyName",
      ${AREA} AS "area",
      c."NPrecioCapturado" AS "price",
      c."JPropiedadSnapshot" AS "property",
      c."JPublicacionSnapshot" AS "publication",
      c."JDireccionSnapshot" AS "address",
      c."JUbicacionSnapshot" AS "coordinates",
      c."JImagenesSnapshot" AS "photos",
      c."JRevision" AS "review",
      c."DFechaSeleccion" AS "capturedAt",
      c."DFechaActualizacionDatos" AS "dataUpdatedAt",
      ARRAY(
        SELECT DISTINCT ut."SClave" FROM "captures" u
          JOIN "devpware_tipos_comparables" ut ON ut."IdTipoComparable" = u."IdTipoComparable"
        WHERE u."baseKey" = c."baseKey" AND u."IdAvaluo" = ${context.valuationId}
      ) AS "inValuation"
    ${LATEST_FROM}
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY ${searchedNumberFirst(query.text)} c."DFechaSeleccion" DESC, c."IdComparableAvaluo" DESC
    LIMIT ${CANDIDATES}
  `);
  // The query already filters by organization; a row of another one here is a bug, and nothing is returned.
  if (rows.some((row) => row.organizationId !== context.organizationId)) {
    throw new Error("Comparable search read a row of another organization.");
  }
  return Promise.all(rows.map((row) => toResult(row, today, firmMonths)));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The photos, screenshot, number and market of a comparable of the firm, read only within the organization of the search. */
async function evidence(comparableId: string, context: Pick<ComparableSearchContext, "organizationId">): Promise<ReusedComparableEvidence> {
  if (!UUID.test(comparableId)) return {};
  const row = await prisma.comparableAvaluo.findFirst({
    where: { UIdentificadorPublico: comparableId, ...inFirmBase(context.organizationId) },
    select: {
      JImagenesSnapshot: true, JPublicacionSnapshot: true, DFechaActualizacionDatos: true,
      propiedad: { select: { IFolioComparable: true } }, tipoComparable: { select: { SClave: true } },
    },
  });
  return row ? reusedEvidenceOf(row) : {};
}

export const ownBaseSource: ComparableSearchSource = {
  id: "despacho",
  label: "Comparables del despacho",
  isAvailable: () => true,
  search,
  evidence,
};
