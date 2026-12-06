/**
 * The firm's base of comparables as a list (/comparables): one row per
 * comparable of the base (its number "C-00123"), shown by its most recent
 * capture or update, with the valuations that used it. Only the version each
 * valuation shows today counts, as in the search of the market panel, and
 * only the organization of the user is ever read.
 */
import { Prisma } from "@prisma/client";

import { prisma } from "@/infrastructure/database/prisma-client";
import { stableDownloadUrl } from "@/infrastructure/storage/stable-url";
import { asRecord, decimal, firmComparableMonths } from "../calculation/access";
import { addressFromRecord, todayInMexico, type ComparableAddress, type OperationType } from "../calculation/comparable-card";
import { comparableClassOf, isComparableClass, type ComparableClass } from "../calculation/comparable-classes";
import { kindOfComparable, type ComparableKind } from "../calculation/comparable-kinds";
import { comparableValidity, type ComparableValidity } from "../calculation/comparable-validity";
import { isRentComparableType, type ComparableType } from "../calculation/market-types";
import { searchTokens } from "../comparable-search/normalize";
import {
  AREA, BUILT_AREA, COMPARABLE_POINT, CONSULTED, FIRM_BASE_FROM, LAND_AREA, classCondition, constructionTypeCondition, firmBaseCondition, jsonNumber, kindCondition,
  landUseCondition, likePattern, placeCondition, postalCodeCondition, rangeCondition, searchTextConditions, searchedNumberFirst, streetTypeCondition, wordsIn,
} from "../comparable-search/own-base-sql";
import { suggestionsFrom, type ComparableSuggestions } from "./comparable-suggestions";
import { COMPARABLE_LIST_PAGE_SIZE, type ComparableListParams, type ComparableSort, type CountMode } from "./comparable-list-params";

/** A valuation that used a comparable of the base. */
export type ComparableBaseUse = { valuationId: string; folio: string; title: string | null; client: string | null };

export type ComparableBaseItem = {
  /** Its most recent capture: the card is /comparables/<id>. */
  id: string;
  folio: number | null;
  type: ComparableType;
  operationType: OperationType;
  location: string;
  address: ComparableAddress | null;
  /** The area of its type (land, built or rentable), m². */
  area: number | null;
  landArea: number | null;
  builtArea: number | null;
  price: number | null;
  unitValue: number | null;
  landUse: string | null;
  constructionType: string | null;
  /** «Tipo de inmueble / de bien» and its class (comparable-kinds); null when nothing says it. */
  kind: ComparableKind | null;
  assetClass: ComparableClass;
  /** «Edad (años)» and, for machinery, «Año». */
  age: number | null;
  year: number | null;
  /** A machine's brand and model («Caterpillar 420F»), so a list of machines tells them apart; null for a property. */
  brandModel: string | null;
  /** «USD» for an offer in dollars (its price is the pesos at its rate); null in pesos. */
  currency: "USD" | null;
  priceInCurrency: number | null;
  exchangeRate: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  sourceName: string | null;
  validity: ComparableValidity;
  thumbnailUrl: string | null;
  uses: ComparableBaseUse[];
};

export type ComparableBasePage = { items: ComparableBaseItem[]; total: number };

type Row = {
  id: string;
  baseKey: string;
  organizationId: number;
  folio: number | null;
  type: string;
  propertyName: string | null;
  area: Prisma.Decimal | null;
  landArea: Prisma.Decimal | null;
  builtArea: Prisma.Decimal | null;
  price: Prisma.Decimal | null;
  property: Prisma.JsonValue;
  publication: Prisma.JsonValue | null;
  address: Prisma.JsonValue;
  photos: Prisma.JsonValue | null;
  dataUpdatedAt: Date;
  total: bigint;
};

type UseRow = { baseKey: string; organizationId: number; valuationId: string; folio: string; title: string | null; client: string | null };

/** The day of its data in Mexico, and that day plus the months of validity. */
const DATA_DAY = Prisma.sql`(c."DFechaActualizacionDatos" AT TIME ZONE 'America/Mexico_City')::date`;
/** Its own months when it was captured with them (1 to 12), otherwise the firm's. */
const VALIDITY_MONTHS = (firmMonths: number) => Prisma.sql`COALESCE(CASE WHEN jsonb_typeof(c."JPublicacionSnapshot"->'validityMonths') = 'number'
  THEN (c."JPublicacionSnapshot"->>'validityMonths')::int END, ${firmMonths}::int)`;
const VALID_UNTIL = (firmMonths: number) => Prisma.sql`(${DATA_DAY} + make_interval(months => ${VALIDITY_MONTHS(firmMonths)}))::date`;
const OPERATION = Prisma.sql`COALESCE(c."JPropiedadSnapshot"->>'operationType', CASE WHEN t."SClave" LIKE '%RENTA' THEN 'RENTA' ELSE 'VENTA' END)`;

/** The location as the list prints it, without accents or case, to sort it as a spreadsheet would. */
const LOCATION = Prisma.sql`unaccent(lower(COALESCE(NULLIF(c."JDireccionSnapshot"->>'location', ''), p."SNombre", '')))`;

/** The order of a header click. "Vigencia" needs the firm's months, so it is resolved per query. */
const ORDER: Record<ComparableSort, Prisma.Sql> = {
  reciente: Prisma.sql`c."DFechaActualizacionDatos" DESC`,
  antiguo: Prisma.sql`c."DFechaActualizacionDatos" ASC`,
  precio_asc: Prisma.sql`c."NPrecioCapturado" ASC NULLS LAST`,
  precio_desc: Prisma.sql`c."NPrecioCapturado" DESC NULLS LAST`,
  superficie_asc: Prisma.sql`${AREA} ASC NULLS LAST`,
  superficie_desc: Prisma.sql`${AREA} DESC NULLS LAST`,
  numero: Prisma.sql`p."IFolioComparable" ASC NULLS LAST`,
  numero_desc: Prisma.sql`p."IFolioComparable" DESC NULLS LAST`,
  ubicacion_asc: Prisma.sql`${LOCATION} ASC`,
  ubicacion_desc: Prisma.sql`${LOCATION} DESC`,
  // The types in the order of the catalog: land, buildings, buildings for rent, land for rent.
  tipo_asc: Prisma.sql`t."IOrden" ASC, t."SClave" ASC`,
  tipo_desc: Prisma.sql`t."IOrden" DESC, t."SClave" DESC`,
  // Replaced by the day of validity once the firm's months are known.
  vigencia_asc: Prisma.sql`c."DFechaActualizacionDatos" ASC`,
  vigencia_desc: Prisma.sql`c."DFechaActualizacionDatos" DESC`,
};

const orderOf = (sort: ComparableSort, firmMonths: number) =>
  sort === "vigencia_asc" ? Prisma.sql`${VALID_UNTIL(firmMonths)} ASC`
    : sort === "vigencia_desc" ? Prisma.sql`${VALID_UNTIL(firmMonths)} DESC`
      : ORDER[sort];

/**
 * The comparables of the organization's valuations, in the version each one
 * shows today, and those kept in its base without a valuation;
 * `baseKey` groups the captures of one comparable of the base.
 */
const capturesOf = (organizationId: number) => Prisma.sql`
  SELECT c.*, COALESCE(a."IdOrganizacion", c."IdOrganizacion") AS "organizationId", a."SNombreCliente" AS "client",
    a."SFolio" AS "valuationFolio",
    COALESCE('f' || p."IFolioComparable"::text, 'c' || c."IdComparableAvaluo"::text) AS "baseKey"
  ${FIRM_BASE_FROM}
  WHERE ${firmBaseCondition(organizationId)}`;

/**
 * `WITH "captures", "latest"`: every capture of the base, and the most
 * recent one of each comparable (the row the list and the map show), to
 * read as `c` joined with its property `p` and its type `t`.
 */
export const latestCapturesCte = (organizationId: number) => Prisma.sql`
  WITH "captures" AS (${capturesOf(organizationId)}),
  "latest" AS (
    SELECT DISTINCT ON ("baseKey") * FROM "captures"
    ORDER BY "baseKey", "DFechaActualizacionDatos" DESC, "DFechaSeleccion" DESC, "IdComparableAvaluo" DESC
  )`;

/** `FROM "latest" c` with its property and its type, as the conditions expect them. */
export const LATEST_FROM = Prisma.sql`FROM "latest" c
    JOIN "devpware_propiedades" p ON p."IdPropiedad" = c."IdPropiedad"
    JOIN "devpware_tipos_comparables" t ON t."IdTipoComparable" = c."IdTipoComparable"`;

/** Bedrooms or bathrooms: exactly, at least or at most that many (halves of a bathroom count). */
function countCondition(expression: Prisma.Sql, value: number | null, mode: CountMode): Prisma.Sql[] {
  if (value === null) return [];
  if (mode === "exacto") return [Prisma.sql`${expression} = ${value}`];
  return [mode === "hasta" ? Prisma.sql`${expression} <= ${value}` : Prisma.sql`${expression} >= ${value}`];
}

/** The characteristics added to a comparable (`attributes` of its snapshot), one row each. */
const ATTRIBUTES = Prisma.sql`jsonb_array_elements(CASE WHEN jsonb_typeof(c."JPropiedadSnapshot"->'attributes') = 'array'
  THEN c."JPropiedadSnapshot"->'attributes' ELSE '[]'::jsonb END) AS attribute(item)`;

/**
 * A comparable with an added characteristic of that name (its words, without
 * accents or case) and, when given, a value with those words; a value alone
 * matches any of its characteristics.
 */
function attributeCondition(name: string, value: string): Prisma.Sql[] {
  const matches = [
    ...wordsIn(Prisma.sql`unaccent(lower(COALESCE(attribute.item->>'name', '')))`, name || undefined),
    ...wordsIn(Prisma.sql`unaccent(lower(COALESCE(attribute.item->>'value', '')))`, value || undefined),
  ];
  return matches.length ? [Prisma.sql`EXISTS (SELECT 1 FROM ${ATTRIBUTES} WHERE ${Prisma.join(matches, " AND ")})`] : [];
}

/** The sources or portals of the firm's comparables ("Inmuebles24"), for the filter to offer; at most 200. */
export async function comparableSourceNames(organizationId: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ name: string }>>(Prisma.sql`
    SELECT DISTINCT ON (lower(c."JPublicacionSnapshot"->>'sourceName')) c."JPublicacionSnapshot"->>'sourceName' AS "name"
    ${FIRM_BASE_FROM}
    WHERE ${firmBaseCondition(organizationId)} AND COALESCE(c."JPublicacionSnapshot"->>'sourceName', '') <> ''
    ORDER BY lower(c."JPublicacionSnapshot"->>'sourceName')
    LIMIT 200
  `);
  return rows.map((row) => row.name);
}

/** The names of the characteristics added to the firm's comparables, for the filter and the capture to offer; at most 200. */
export async function comparableAttributeNames(organizationId: number): Promise<string[]> {
  const rows = await prisma.$queryRaw<Array<{ name: string }>>(Prisma.sql`
    SELECT DISTINCT ON (lower(attribute.item->>'name')) attribute.item->>'name' AS "name"
    ${FIRM_BASE_FROM}
    CROSS JOIN LATERAL ${ATTRIBUTES}
    WHERE ${firmBaseCondition(organizationId)} AND COALESCE(attribute.item->>'name', '') <> ''
    ORDER BY lower(attribute.item->>'name')
    LIMIT 200
  `);
  return rows.map((row) => row.name);
}

/** The comparables the suggestions of the form read: the firm's most recent ones. */
const SUGGESTION_ROWS = 2000;

/**
 * Places and characteristics of the firm's comparables, offered while a
 * comparable is captured (comparable-suggestions.ts). Characteristics only
 * of comparables of `type`. Only the organization's base is read.
 */
export async function comparableSuggestions(organizationId: number, type: ComparableType): Promise<ComparableSuggestions> {
  const rows = await prisma.$queryRaw<Array<{ address: Prisma.JsonValue; property: Prisma.JsonValue; type: string }>>(Prisma.sql`
    SELECT c."JDireccionSnapshot" AS "address", c."JPropiedadSnapshot" AS "property", t."SClave" AS "type"
    ${FIRM_BASE_FROM}
    WHERE ${firmBaseCondition(organizationId)}
    ORDER BY c."DFechaSeleccion" DESC, c."IdComparableAvaluo" DESC
    LIMIT ${SUGGESTION_ROWS}
  `);
  return suggestionsFrom(rows.map((row) => ({ address: asRecord(row.address), property: asRecord(row.property), sameType: row.type === type })));
}

/** A machine's or vehicle's brand, without accents or case (comparable-machinery). */
const MACHINE_BRAND = Prisma.sql`unaccent(lower(COALESCE(c."JPropiedadSnapshot"->'machinery'->>'brand', '')))`;
/** Its model year: the one of its machinery data, else the property's own (as the list shows it). */
const MACHINE_YEAR = Prisma.sql`COALESCE(
  CASE WHEN jsonb_typeof(c."JPropiedadSnapshot"->'machinery'->'year') = 'number' THEN (c."JPropiedadSnapshot"->'machinery'->>'year')::numeric END,
  CASE WHEN jsonb_typeof(c."JPropiedadSnapshot"->'details'->'year') = 'number' THEN (c."JPropiedadSnapshot"->'details'->>'year')::numeric END)`;

/** The filters of the list (and of the map) as conditions over `c`, `p` and `t`; the text is matched word by word. */
export function comparableBaseConditions(params: ComparableListParams, today: string, firmMonths: number): Prisma.Sql[] {
  const range = rangeCondition;
  const clientWords = searchTokens(params.client);
  return [
    ...searchTextConditions(params.q),
    // Used in a valuation of that client: any capture of the comparable, not only the latest.
    ...(clientWords.length ? [Prisma.sql`EXISTS (
      SELECT 1 FROM "captures" u
      WHERE u."baseKey" = c."baseKey"
        AND ${Prisma.join(clientWords.map((word) => Prisma.sql`unaccent(lower(COALESCE(u."client", ''))) LIKE ${likePattern(word)}`), " AND ")}
    )`] : []),
    ...placeCondition("state", params.state || undefined),
    ...placeCondition("municipality", params.municipality || undefined),
    ...placeCondition("neighborhood", params.neighborhood || undefined),
    ...placeCondition("subdivision", params.subdivision || undefined),
    ...postalCodeCondition(params.postalCode || undefined),
    ...(params.types.length ? [Prisma.sql`t."SClave" IN (${Prisma.join(params.types)})`] : []),
    ...(params.operation ? [Prisma.sql`${OPERATION} = ${params.operation}`] : []),
    ...classCondition(params.assetClass),
    ...kindCondition(params.kind),
    ...wordsIn(MACHINE_BRAND, params.brand || undefined),
    ...range(MACHINE_YEAR, params.yearMin, params.yearMax),
    ...constructionTypeCondition(params.constructionType),
    ...landUseCondition(params.landUse),
    ...wordsIn(Prisma.sql`unaccent(lower(COALESCE(c."JPublicacionSnapshot"->>'sourceName', '')))`, params.source || undefined),
    ...attributeCondition(params.attribute, params.attributeValue),
    ...range(LAND_AREA, params.landAreaMin, params.landAreaMax),
    ...range(BUILT_AREA, params.builtAreaMin, params.builtAreaMax),
    ...countCondition(jsonNumber("bedrooms"), params.bedrooms, params.bedroomsMode),
    ...countCondition(jsonNumber("bathrooms"), params.bathrooms, params.bathroomsMode),
    ...range(Prisma.sql`c."NPrecioCapturado"`, params.priceMin, params.priceMax),
    ...(params.from ? [Prisma.sql`${DATA_DAY} >= ${params.from}::date`] : []),
    ...(params.to ? [Prisma.sql`${DATA_DAY} <= ${params.to}::date`] : []),
    // The search of the market panel shows its results on this map with these (V7.3-10).
    ...(params.consultedFrom ? [Prisma.sql`${CONSULTED} >= ${params.consultedFrom}`] : []),
    ...(params.consultedTo ? [Prisma.sql`${CONSULTED} <= ${params.consultedTo}`] : []),
    ...streetTypeCondition(params.streetType ?? undefined),
    ...(params.validity === "VIGENTE" ? [Prisma.sql`${VALID_UNTIL(firmMonths)} >= ${today}::date`] : []),
    ...(params.validity === "VENCIDO" ? [Prisma.sql`${VALID_UNTIL(firmMonths)} < ${today}::date`] : []),
    // A comparable never reviewed has no state: it is «Sin revisar».
    ...(params.review ? [Prisma.sql`COALESCE(NULLIF(c."JRevision"->>'status', ''), 'POR_REVISAR') = ${params.review}`] : []),
    ...(params.located === "con" ? [Prisma.sql`${COMPARABLE_POINT} IS NOT NULL`] : []),
    ...(params.located === "sin" ? [Prisma.sql`${COMPARABLE_POINT} IS NULL`] : []),
  ];
}

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const finite = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

const addressOf = (value: Prisma.JsonValue): ComparableAddress | null => addressFromRecord(asRecord(value));

function firstPhotoKey(photos: Prisma.JsonValue | null) {
  const photo = Array.isArray(photos) ? asRecord(photos[0] as Prisma.JsonValue) : {};
  return typeof photo.key === "string" && photo.key ? photo.key : null;
}

/** The months a comparable of the firm's base stays valid unless captured with its own. */
export const firmValidityMonths = (organizationId: number) => firmComparableMonths(prisma, organizationId);

/** One page of the firm's base with the filters and order of `params`. */
export async function listComparableBase(
  organizationId: number,
  params: ComparableListParams,
  options: { today?: string; pageSize?: number; withThumbnails?: boolean } = {},
): Promise<ComparableBasePage> {
  const today = options.today ?? todayInMexico();
  const pageSize = options.pageSize ?? COMPARABLE_LIST_PAGE_SIZE;
  const firmMonths = await firmComparableMonths(prisma, organizationId);
  const where = comparableBaseConditions(params, today, firmMonths);
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    ${latestCapturesCte(organizationId)}
    SELECT
      c."UIdentificadorPublico"::text AS "id",
      c."baseKey",
      c."organizationId",
      p."IFolioComparable" AS "folio",
      t."SClave" AS "type",
      p."SNombre" AS "propertyName",
      ${AREA} AS "area",
      ${LAND_AREA} AS "landArea",
      ${BUILT_AREA} AS "builtArea",
      c."NPrecioCapturado" AS "price",
      c."JPropiedadSnapshot" AS "property",
      c."JPublicacionSnapshot" AS "publication",
      c."JDireccionSnapshot" AS "address",
      c."JImagenesSnapshot" AS "photos",
      c."DFechaActualizacionDatos" AS "dataUpdatedAt",
      count(*) OVER () AS "total"
    ${LATEST_FROM}
    ${where.length ? Prisma.sql`WHERE ${Prisma.join(where, " AND ")}` : Prisma.empty}
    ORDER BY ${searchedNumberFirst(params.q)} ${orderOf(params.sort, firmMonths)}, c."IdComparableAvaluo" DESC
    LIMIT ${pageSize} OFFSET ${(params.page - 1) * pageSize}
  `);
  // The query already filters by organization; a row of another one here is a bug, and nothing is returned.
  if (rows.some((row) => row.organizationId !== organizationId)) throw new Error("The comparable base read a row of another organization.");
  const total = rows.length ? Number(rows[0].total) : await countComparableBase(organizationId, where);
  const uses = await usesOf(organizationId, rows.map((row) => row.baseKey));
  const items = await Promise.all(rows.map(async (row): Promise<ComparableBaseItem> => {
    const property = asRecord(row.property);
    const publication = asRecord(row.publication);
    const type = row.type as ComparableType;
    const area = decimal(row.area);
    const price = decimal(row.price);
    const photo = firstPhotoKey(row.photos);
    const operation = text(property.operationType);
    const details = asRecord((property.details ?? null) as Prisma.JsonValue);
    const listing = asRecord((publication.details ?? null) as Prisma.JsonValue);
    const machinery = asRecord((property.machinery ?? null) as Prisma.JsonValue);
    const kindDetails = { kind: text(details.kind), kindLabel: text(details.kindLabel), assetClass: isComparableClass(details.assetClass) ? details.assetClass : null };
    const usd = listing.currency === "USD";
    return {
      id: row.id,
      folio: row.folio,
      type,
      operationType: operation === "VENTA" || operation === "RENTA" ? operation : isRentComparableType(type) ? "RENTA" : "VENTA",
      location: text(asRecord(row.address).location) ?? row.propertyName ?? "",
      address: addressOf(row.address),
      area,
      landArea: decimal(row.landArea),
      builtArea: decimal(row.builtArea),
      price,
      unitValue: area && price ? price / area : null,
      landUse: text(property.landUse) ?? text(property.landUseKey),
      constructionType: text(property.constructionType),
      kind: kindOfComparable({ type, constructionType: text(property.constructionType), propertyDetails: kindDetails }),
      assetClass: comparableClassOf({ assetClass: kindDetails.assetClass, constructionType: text(property.constructionType) }),
      age: finite(details.age),
      // A machine's «Año» is the one of its data (comparable-machinery); a property's, its own.
      year: finite(machinery.year) ?? finite(details.year),
      brandModel: [text(machinery.brand), text(machinery.model)].filter(Boolean).join(" ") || null,
      currency: usd ? "USD" : null,
      priceInCurrency: usd ? finite(listing.priceInCurrency) : null,
      exchangeRate: usd ? finite(listing.exchangeRate) : null,
      bedrooms: finite(property.bedrooms),
      bathrooms: finite(property.bathrooms),
      sourceName: text(publication.sourceName),
      validity: comparableValidity(row.dataUpdatedAt, today, finite(publication.validityMonths) ?? firmMonths),
      thumbnailUrl: photo && options.withThumbnails !== false ? await stableDownloadUrl(photo).catch(() => null) : null,
      uses: uses.get(row.baseKey) ?? [],
    };
  }));
  return { items, total };
}

/** The total when the page asked for is past the last one (no row brings the count). */
async function countComparableBase(organizationId: number, where: Prisma.Sql[]) {
  const [row] = await prisma.$queryRaw<Array<{ total: bigint }>>(Prisma.sql`
    ${latestCapturesCte(organizationId)}
    SELECT count(*) AS "total"
    ${LATEST_FROM}
    ${where.length ? Prisma.sql`WHERE ${Prisma.join(where, " AND ")}` : Prisma.empty}
  `);
  return Number(row?.total ?? 0);
}

/** The valuations each comparable of the page was used in, most recent first. */
async function usesOf(organizationId: number, baseKeys: string[]) {
  const byKey = new Map<string, ComparableBaseUse[]>();
  if (!baseKeys.length) return byKey;
  const rows = await prisma.$queryRaw<UseRow[]>(Prisma.sql`
    WITH "captures" AS (${capturesOf(organizationId)})
    SELECT u."baseKey", u."organizationId", a."UIdentificadorPublico"::text AS "valuationId", a."SFolio" AS "folio",
      a."STitulo" AS "title", a."SNombreCliente" AS "client"
    FROM "captures" u
    JOIN "devpware_avaluos" a ON a."IdAvaluo" = u."IdAvaluo"
    WHERE u."baseKey" IN (${Prisma.join(baseKeys)})
    GROUP BY u."baseKey", u."organizationId", a."IdAvaluo"
    ORDER BY max(u."DFechaSeleccion") DESC
  `);
  if (rows.some((row) => row.organizationId !== organizationId)) throw new Error("The comparable base read a use of another organization.");
  for (const row of rows) {
    const list = byKey.get(row.baseKey) ?? [];
    list.push({ valuationId: row.valuationId, folio: row.folio, title: row.title, client: row.client });
    byKey.set(row.baseKey, list);
  }
  return byKey;
}
