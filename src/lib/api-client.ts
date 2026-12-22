import type {
  ComparableDto,
  ComparableReadOnlyKey,
  ComparableType,
  MarketCalculationDto,
  MarketSettingsDto,
} from "@/features/valuations/calculation/market-types";
import { EDIT_LOCKED_CODE, EDIT_TAB_HEADER, type EditLockHolder } from "@/features/edit-lock/edit-lock";
import { isEditPaused, notifyEditRefused } from "@/features/edit-lock/edit-lock-client";
import type { BlogPostDraft } from "@/features/blog/blog-admin.service";
import type { BlogDraftsJob } from "@/features/blog/ai-drafts/blog-drafts.service";
import type { BlogCategoryKey } from "@/features/blog/blog-categories";
import type { BlogPostAction, BlogPostInput } from "@/features/blog/blog-rules";
import { keepsAlive } from "./page-leaving";
import { trackMutation } from "./pending-mutations";
import { TAB_ID, askSaveConflict, inSaveOrder, saveMark, setSaveMark } from "./save-marks-client";
import {
  DOCUMENT_SAVE_KEY, SAVE_BASE_HEADER, SAVE_MARK_HEADER, STALE_SAVE_CODE, type SaveConflict,
} from "@/features/valuations/services/save-marks";
import type { ComparableImportPreview, ImportBaseCounts } from "@/features/valuations/calculation/comparable-import";
import type { ImportDestination } from "@/features/valuations/calculation/comparable-master";
import type { ComparableCardDto, DuplicateMatchDto, ReviewRowDto } from "@/features/valuations/calculation/comparable-card.service";
import type { BaseImportResult } from "@/features/valuations/calculation/market.service";
import type { DeleteBaseOutcome } from "@/features/valuations/comparable-base/comparable-base-write.service";
import type { ComparableSuggestions } from "@/features/valuations/comparable-base/comparable-suggestions";
import type { ComparableClass } from "@/features/valuations/calculation/comparable-classes";
import type { ComparableKind } from "@/features/valuations/calculation/comparable-kinds";
import type { WebSearchSubject } from "@/features/valuations/comparable-search/web-listings";
import type { DuplicateProbe } from "@/features/valuations/calculation/comparable-duplicates";
import type { CalculationPrecision } from "@/features/valuations/calculation/calculation-precision";
import type { CalculationPrecisionDto } from "@/features/valuations/calculation/calculation-precision.service";
import type { ComparableReviewDto, ReviewStatusItem } from "@/features/valuations/calculation/comparable-review";
import type { ImageFraming } from "@/features/valuations/services/image-framing";
import type { ComparableSearchHit, ComparableSearchResponse } from "@/features/valuations/comparable-search/types";
import type { WebListingCandidateInput } from "@/features/valuations/comparable-search/web-listings";
import type {
  AiComparableQuota, MachineryListingOutcome, WebListingOutcome, WebSearchRoundDto, WebSearchStatusDto,
} from "@/features/valuations/comparable-search/web-search.service";
import type { WebSearchTarget } from "@/features/valuations/comparable-search/web-search-history";
import type { ConstructionTypeDto, ConstructionTypesDto, CostCalculationDto, CostInputDto } from "@/features/valuations/calculation/cost-types";
import type { ConclusionCalculationDto, ConclusionSettingsDto } from "@/features/valuations/calculation/conclusion-types";
import type { IncomeCalculationDto, IncomeInputDto } from "@/features/valuations/calculation/income-types";
import type { MachineryCalculationDto, MachineryInputDto } from "@/features/valuations/calculation/machinery-types";
import type { MachineryOfferImport } from "@/features/valuations/calculation/machinery-offer-import";
import type { StatisticalCalculationDto } from "@/features/valuations/calculation/statistical-types";
import type { GoalProgramRequest } from "@/features/valuations/calculation/goal-program-request";
import type { GoalProgrammingOutcome } from "@/features/valuations/engine/goal-programming";
import type { TeamRole } from "@/features/team/team-rules";
import type { MyInvitationDto, SentInvitationDto, TeamDto } from "@/features/team/team.service";
import type { ComparableReviewSettingsInput, FirmSettingsInput } from "@/features/firm/firm-schemas";
import type { FirmSettingsDto } from "@/features/firm/firm.service";
import type { ValuationDisplayDto } from "@/features/firm/valuation-display.service";
import type { IdentityPart } from "@/features/firm/valuation-identity";
import type { StatusItemInput, StatusView } from "@/features/firm/valuation-statuses";
import type { FirmListItem, FirmLists } from "@/features/firm/firm-lists";
import type { ComparableReviewSettingsDto } from "@/features/firm/comparable-review-settings.service";
import type { TrashedComparable } from "@/features/valuations/comparable-base/comparable-trash.service";
import type { FirmDocumentTypographyDto } from "@/features/firm/document-typography.service";
import type { DocumentTypography } from "@/features/valuations/services/document-typography";
import type { FirmDocumentPaletteDto } from "@/features/firm/document-palette.service";
import type { DocumentPalette } from "@/features/valuations/services/document-palette";
import type { BillingOverviewDto } from "@/features/billing/billing.service";
import type { FiscalData } from "@/features/billing/invoice-rules";
import type { FiscalDataDto, MovementInvoiceDto } from "@/features/billing/invoicing.service";
import type { AccreditationView } from "@/features/accreditation/accreditation.service";
import type { PhoneVerificationView } from "@/features/account/phone/phone-verification.service";
import type { PhoneChannel } from "@/features/account/phone/phone-verification-gateway";
import type { AccountPreferences, UserPreferences } from "@/features/account/user-preferences";
import type { OptionalConsents } from "@/features/legal/consent-rules";
import type { NotificationListDto, NotificationPreferences } from "@/features/notifications/notification-types";
import type { FactorCatalog } from "@/features/valuations/calculation/factor-catalog";
import type { CustomFactor } from "@/features/firm/custom-factors";
import type { CriterionScope, SavedConservationCriterion } from "@/features/firm/conservation-criteria";
import type { ListingColumn, ListingProposal } from "@/features/ai/listing-extraction";
import type { ComparableBasePage } from "@/features/valuations/comparable-base/comparable-base.service";
import type { ValuationDetail, ValuationListItem } from "@/features/valuations/repositories/valuation.repository";
import type { ValuationSearchHit } from "@/features/valuations/repositories/valuation-list.repository";
import type { AppSection } from "@/features/valuations/model";
import type { ValuationHistory } from "@/features/valuations/services/valuation-history";
import type { CroquisKind, CroquisSettings } from "@/features/maps/croquis";
import type { CroquisLabelPlacement } from "@/features/maps/highlights";
import type { StreetsAroundDto } from "@/features/maps/streets-osm";
import type { SubjectLocationInput } from "@/features/maps/subject-location";
import type { SubjectLocationDto } from "@/features/maps/server/subject-location.service";
import type { GeocodingResult } from "@/features/maps/server/geocoding.service";
import type { ComparablePinsDto, RadiusHitDto, ValuationPinDto } from "@/features/maps/base-map/types";
import type { ComparableLocationDto } from "@/features/valuations/comparable-base/comparable-location.service";
import type { EditorImageDto } from "@/features/files/services/editor-image";
import type { ValuationTemplateDetail, ValuationTemplateSummary } from "@/features/valuations/services/valuation-template.service";

/** What the comparable form sends: the comparable without its id, reference, images and review. */
export type ComparableFormValues = Omit<ComparableDto, ComparableReadOnlyKey>;

const BASE = "/api";

type JsonRecord = Record<string, unknown>;
type ApiId = string;

/** What "Generar croquis de localización" sends for one croquis (POST /api/avaluos/[id]/croquis). */
export type CroquisRequest = {
  kind: CroquisKind;
  center: [number, number];
  zoom: number;
  clean: boolean;
  northArrow: CroquisSettings["northArrow"];
  includeComparables: boolean;
  /** Etapa 2: the streets to highlight; the server fetches their geometry itself. */
  streets: CroquisSettings["streets"];
  /** Street map or satellite photo. */
  mapType: CroquisSettings["mapType"];
  /** The street names placed by hand in the generator. */
  labels?: CroquisLabelPlacement[];
  /** «Trazo libre»: the lines drawn by hand. */
  lines?: CroquisSettings["lines"];
  /** Video 8.14: the markets of comparables this croquis shows; absent, all of them. */
  markets?: CroquisSettings["markets"]["macro"];
  /** Video 8.14: the subject's name in the legend. */
  subjectLegend?: string;
};

/** What "Generar croquis de localización" returns: the stored image, the streets that did not fit the croquis and the comparables its frame left out («C-3»). */
export type CroquisResponse = { image: EditorImageDto; omittedStreets: string[]; omittedPins: string[] };

export type PrincipalCoverImageResponse = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  url: string | null;
  warning?: string;
};

export type DocumentHeaderImageResponse = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  url: string | null;
  warning?: string;
};

export type DatosImageResponse = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  url: string | null;
  blockId: string;
  subBlockId: string | null;
  warning?: string;
};

export type UploadResponse = {
  id: string;
  url: string;
  filename: string;
  mimeType: string;
  size: number;
};

export type TerrainSketchResponse = {
  id: string;
  slot: "macro" | "micro";
  filename: string;
  mimeType: string;
  size: number;
  url: string | null;
  warning?: string;
};

/** What the comparable search form sends; null leaves that side of a range open. */
/** The quick filters of «Buscar comparables» of machinery (machinery-base-search.ts): words, operation, kind, brand and year from and to, as typed. */
export type MachineryBaseFilters = { q: string; operation: "" | "VENTA" | "RENTA"; kind: string; brand: string; yearMin: string; yearMax: string };

export type ComparableSearchFilters = {
  text: string;
  areaMin: number | null;
  areaMax: number | null;
  priceMin: number | null;
  priceMax: number | null;
  /** The filters of the form; empty ones are not sent. */
  state?: string;
  municipality?: string;
  neighborhood?: string;
  postalCode?: string;
  /** "TERRENO", "CONSTRUIDO" or "TODOS"; empty, the market's. */
  kind?: string;
  /** "VENTA", "RENTA" or "TODAS"; empty, the market's. */
  operation?: string;
  consultedFrom?: string;
  consultedTo?: string;
  /** «Tipo de vialidad» (STREET_TYPES); empty, any. */
  streetType?: string;
  /** V7.3-12: the land and the built area apart, as in /comparables. */
  landAreaMin?: number | null;
  landAreaMax?: number | null;
  builtAreaMin?: number | null;
  builtAreaMax?: number | null;
  /** At least this many. */
  bedrooms?: number | null;
  bathrooms?: number | null;
  landUse?: string;
  constructionType?: string;
  /** «Tipo de inmueble» of the card (comparable-kinds); empty, any. */
  propertyKind?: string;
  /** «Estatus»: "VIGENTE" or "VENCIDO"; empty, both. */
  validity?: string;
  /** «Revisión»: a state of the review ("POR_REVISAR" is «Sin revisar»); empty, any. */
  review?: string;
};

const SEARCH_FILTER_PARAMS = {
  state: "estado", municipality: "municipio", neighborhood: "colonia", postalCode: "cp", kind: "inmueble", operation: "operacion",
  consultedFrom: "consultaDesde", consultedTo: "consultaHasta", streetType: "vialidad", landUse: "uso", constructionType: "construccion",
  propertyKind: "tipoBien", validity: "vigencia", review: "revision",
} as const;

/** The server answered 401: the session expired or was revoked. */
export class SessionExpiredError extends Error {
  constructor() {
    super("Tu sesión expiró. Inicia sesión de nuevo para continuar.");
    this.name = "SessionExpiredError";
  }
}

/** A rejected request with its message, its status and, when the server offers one, a page where the user can fix it. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly link: string | null = null,
    readonly status: number | null = null,
    /** The whole answer, for a refusal that carries more than its message (e.g. the price to confirm). */
    readonly body: Record<string, unknown> | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * What the user reads when the answer is not ours (no JSON with `error`):
 * the reverse proxy timing out or the server unreachable. Before 12 nov
 * 2026 this was the English "Request failed".
 */
export function failedRequestMessage(status: number) {
  if (status === 502 || status === 503 || status === 504) return "El servidor tardó demasiado en responder o no está disponible; revisa tu conexión e inténtalo de nuevo.";
  if (status === 413) return "El archivo o los datos son demasiado grandes.";
  if (status === 429) return "Demasiadas solicitudes seguidas; espera un momento e inténtalo de nuevo.";
  return `No se pudo completar la solicitud (error ${status}); inténtalo de nuevo.`;
}

/**
 * What the user reads when no answer arrived at all: the browser's own
 * "Failed to fetch" (no internet, the connection dropped, or the server was
 * restarting during an update). Before 7 dic 2026 that English text reached
 * the screen as is.
 */
export const NETWORK_FAILURE_MESSAGE =
  "No hubo respuesta del servidor: puede ser tu conexión a internet o que Valuaxis se esté actualizando. Lo que capturaste se conserva; revisa tu conexión, espera un minuto e inténtalo de nuevo.";

/** The request sent, with a failure to reach the server told in Spanish; a request the page cancelled is left as it is. */
async function reach(send: () => Promise<Response>): Promise<Response> {
  try {
    return await send();
  } catch (error) {
    if (error instanceof TypeError) throw new ApiError(NETWORK_FAILURE_MESSAGE);
    throw error;
  }
}

/** Not saved: another tab or person saved it since, and the appraiser did not choose to write over it. */
export class SaveConflictError extends ApiError {
  constructor(message: string, readonly conflict: SaveConflict) {
    super(message, null, 409);
    this.name = "SaveConflictError";
  }
}

/** Not sent, or refused: somebody else is inside, or the same person went on elsewhere (features/edit-lock). */
export class EditLockedError extends ApiError {
  constructor(message = "Este avalúo está en pausa aquí; lo que escribiste se conserva en esta página.") {
    super(message, null, 409);
    this.name = "EditLockedError";
  }
}

const writes = (method: string | undefined) => Boolean(method) && !["GET", "HEAD"].includes(method!.toUpperCase());

/** Which page writes, on every write to a valuation or a template: only the one inside may. */
function tabHeaders(url: string, method: string | undefined): Record<string, string> {
  if (!writes(method) || !/^\/(avaluos|plantillas)\/[^/]/.test(url)) return {};
  if (isEditPaused(url)) throw new EditLockedError();
  return { [EDIT_TAB_HEADER]: TAB_ID };
}

/** The refusal of the edit lock: the editor pauses, and the write fails with its reason. */
function refusedByLock(url: string, error: { code?: unknown; error?: unknown; lock?: unknown }): EditLockedError | null {
  if (error.code !== EDIT_LOCKED_CODE) return null;
  if (error.lock) notifyEditRefused(url, error.lock as EditLockHolder);
  return new EditLockedError(typeof error.error === "string" ? error.error : undefined);
}

/** A part of a valuation saved whole, with the mark of what this tab read (services/save-marks.ts). */
type MarkedPart = { id: ApiId; part: string; read?: "panel" | "first" };

async function request<T>(url: string, options?: RequestInit, marked?: MarkedPart): Promise<T> {
  const saves = Boolean(marked) && options?.method === "PUT";
  const send = async (): Promise<T> => {
    const tab = tabHeaders(url, options?.method);
    const base = marked && saves ? saveMark(marked.id, marked.part) : null;
    const res = await trackMutation(options?.method, () => reach(() => fetch(`${BASE}${url}`, {
      ...(keepsAlive(options?.body) ? { keepalive: true } : {}),
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...options?.headers,
        ...tab,
        ...(saves && base !== null ? { [SAVE_BASE_HEADER]: String(base) } : {}),
      },
    })), url);

    if (res.status === 401) throw new SessionExpiredError();
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      const refused = refusedByLock(url, error);
      if (refused) throw refused;
      if (marked && saves && error.code === STALE_SAVE_CODE) {
        const conflict = error.conflict as SaveConflict;
        if (await askSaveConflict(conflict) !== "mine") throw new SaveConflictError(String(error.error), conflict);
        // Over what he was told about; saved again meanwhile, he is asked again.
        setSaveMark(marked.id, marked.part, conflict.mark);
        return send();
      }
      throw new ApiError(typeof error.error === "string" && error.error ? error.error : failedRequestMessage(res.status), typeof error.link === "string" ? error.link : null, res.status, error && typeof error === "object" ? error : null);
    }
    const mark = marked ? res.headers.get(SAVE_MARK_HEADER) : null;
    if (marked && mark !== null) setSaveMark(marked.id, marked.part, Number.parseInt(mark, 10), { onlyFirst: !saves && marked.read !== "panel" });
    if (res.status === 204) return undefined as T;

    const json = await res.json();
    return json.data as T;
  };
  return marked && saves ? inSaveOrder(marked.id, marked.part, send) : send();
}

async function uploadForm<T>(url: string, fields: Record<string, string | Blob | undefined>): Promise<T> {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) formData.append(key, value);
  }
  const headers = tabHeaders(url, "POST");
  const res = await trackMutation("POST", () => reach(() => fetch(`${BASE}${url}`, { method: "POST", headers, body: formData })), url);
  if (res.status === 401) throw new SessionExpiredError();
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    const refused = refusedByLock(url, error);
    if (refused) throw refused;
    throw new Error(typeof error.error === "string" && error.error ? error.error : failedRequestMessage(res.status));
  }
  const json = await res.json();
  return json.data as T;
}

export const api = {
  valuations: {
    /** The valuations of the firm that match a folio, a title, a client or an address (command palette). */
    search: (text: string) => request<ValuationSearchHit[]>(`/buscar/avaluos?q=${encodeURIComponent(text)}`),
    update: (id: ApiId, data: JsonRecord) =>
      request<JsonRecord>(`/avaluos/${id}`, {
        method: "PUT",
        body: JSON.stringify(data),
      }),
    /** `confirmCharge`: the user saw the price of concluding a trial valuation whose trial expired (409 EXPIRED_TRIAL_CHARGE). */
    conclude: (id: ApiId, options: { confirmCharge?: boolean } = {}) =>
      request<JsonRecord>(`/avaluos/${id}/conclude`, { method: "POST", ...(options.confirmCharge ? { body: JSON.stringify({ confirmCharge: true }) } : {}) }),
    /** A new valuation of the firm that starts as a copy of this one. */
    duplicate: (id: ApiId) => request<{ id: string; folio: string }>(`/avaluos/${id}/duplicar`, { method: "POST" }),
    /** Out of the main list (or back, with false). */
    archive: (id: ApiId, archived: boolean) =>
      request<{ id: string; archived: boolean }>(`/avaluos/${id}/archivar`, { method: "POST", body: JSON.stringify({ archived }) }),
    /** To the trash: restorable for 30 days. */
    remove: (id: ApiId) => request<{ id: string; folio: string }>(`/avaluos/${id}`, { method: "DELETE" }),
    /** Back from the trash, as it was. */
    restore: (id: ApiId) => request<{ id: string; folio: string }>(`/avaluos/${id}/restaurar`, { method: "POST" }),
    /** Out of the trash for good; `folio` is the confirmation typed by the person. */
    purge: (id: ApiId, folio: string) =>
      request<{ id: string; folio: string }>(`/avaluos/${id}/definitivo`, { method: "DELETE", body: JSON.stringify({ folio }) }),
    /** «Enviar a revisión», «Aprobar» or «Regresar a edición». */
    review: (id: ApiId, action: "enviar" | "aprobar" | "regresar", note?: string) =>
      request<{ id: string; status: string; approvedAt: string | null }>(`/avaluos/${id}/revision`, { method: "POST", body: JSON.stringify({ action, note: note ?? null }) }),
    /** «Nombre para ubicarlo»; null goes back to the firm's combination. */
    setName: (id: ApiId, name: string | null) => request<{ ownName: string | null }>(`/avaluos/${id}/nombre`, { method: "PUT", body: JSON.stringify({ name }) }),
    /** One of the firm's statuses of the stage it is in, or the stage. */
    setStatus: (id: ApiId, status: string) => request<{ ownStatus: string | null; view: StatusView }>(`/avaluos/${id}/estado`, { method: "PUT", body: JSON.stringify({ status }) }),
    history: (id: ApiId) => request<ValuationHistory>(`/avaluos/${id}/historial`),
    saveFull: (id: ApiId, data: JsonRecord) =>
      request<JsonRecord>(`/avaluos/${id}/full`, {
        method: "PUT",
        body: JSON.stringify(data),
      }, { id, part: DOCUMENT_SAVE_KEY }),
    coverImage: {
      get: (id: ApiId) =>
        request<PrincipalCoverImageResponse | null>(`/avaluos/${id}/caratula/imagen-principal`),
      upload: (id: ApiId, file: File) =>
        uploadForm<PrincipalCoverImageResponse>(`/avaluos/${id}/caratula/imagen-principal`, { file }),
    },
    documentHeaderImage: {
      get: (id: ApiId) =>
        request<DocumentHeaderImageResponse | null>(`/avaluos/${id}/caratula/imagen-encabezado`),
      upload: (id: ApiId, file: File) =>
        uploadForm<DocumentHeaderImageResponse>(`/avaluos/${id}/caratula/imagen-encabezado`, { file }),
      delete: (id: ApiId) =>
        request<JsonRecord>(`/avaluos/${id}/caratula/imagen-encabezado`, { method: "DELETE" }),
    },
    datosImages: {
      list: (id: ApiId) =>
        request<DatosImageResponse[]>(`/avaluos/${id}/datos/imagenes`),
      upload: (id: ApiId, file: File, blockId: string, apartadoId?: string) =>
        uploadForm<DatosImageResponse>(`/avaluos/${id}/datos/imagenes`, {
          file,
          blockId,
          subBlockId: apartadoId,
        }),
      delete: (id: ApiId, imageId: string) =>
        request<{ deleted: boolean }>(
          `/avaluos/${id}/datos/imagenes?imageId=${encodeURIComponent(imageId)}`,
          { method: "DELETE" },
        ),
    },
    terrainSketches: {
      list: (id: ApiId) =>
        request<TerrainSketchResponse[]>(`/avaluos/${id}/info-terreno/croquis`),
      upload: (id: ApiId, file: File, slot: "macro" | "micro") =>
        uploadForm<TerrainSketchResponse>(`/avaluos/${id}/info-terreno/croquis`, { file, slot }),
    },
    /** "Ubicar el inmueble sujeto": the pin, the croquis settings and the comparables with coordinates. */
    location: {
      get: (id: ApiId) => request<SubjectLocationDto>(`/avaluos/${id}/ubicacion`),
      save: (id: ApiId, input: SubjectLocationInput) =>
        request<SubjectLocationDto>(`/avaluos/${id}/ubicacion`, { method: "PUT", body: JSON.stringify(input) }),
    },
    /** "Generar croquis de localización": one croquis rendered and stored as an image of the valuation. */
    croquis: (id: ApiId, input: CroquisRequest) =>
      request<CroquisResponse>(`/avaluos/${id}/croquis`, { method: "POST", body: JSON.stringify(input) }),
  },
  maps: {
    /** Address search through the server (Geocoding API); 503 when maps are not configured. */
    geocode: (query: string) => request<GeocodingResult[]>(`/mapas/geocodificar?q=${encodeURIComponent(query)}`),
    /** The streets around a point, from OpenStreetMap through the server (etapa 2). */
    streets: (point: readonly [number, number]) => request<StreetsAroundDto>(`/mapas/calles?lat=${point[0]}&lon=${point[1]}`),
    /** The named streets of what the generator's map shows, the classes that read at its zoom. */
    streetsInView: (bounds: readonly [readonly [number, number], readonly [number, number]], zoom: number, highlighted: readonly string[] = []) => {
      const search = new URLSearchParams({ sur: String(bounds[0][0]), oeste: String(bounds[0][1]), norte: String(bounds[1][0]), este: String(bounds[1][1]), zoom: String(Math.round(zoom)) });
      for (const name of highlighted) search.append("resaltada", name);
      return request<StreetsAroundDto>(`/mapas/calles?${search}`);
    },
    /** The pins of the map of comparables; `query` is the query string of /comparables (its filters). */
    comparables: (query: string) => request<ComparablePinsDto>(`/mapas/comparables${query ? `?${query}` : ""}`),
    /** "Buscar alrededor de": the comparables of the filters within the radius, closest first. */
    comparablesAround: (query: string, center: [number, number], radius: number) => {
      const search = new URLSearchParams(query);
      search.set("lat", String(center[0]));
      search.set("lon", String(center[1]));
      search.set("radio", String(radius));
      return request<RadiusHitDto[]>(`/mapas/comparables/alrededor?${search.toString()}`);
    },
    /** V8.13: the comparables of the filters without a pin, located by another capture's pin or roughly by their address. */
    locateComparables: (query: string) =>
      request<{ pinned: number; approximated: number }>(`/mapas/comparables/aproximar${query ? `?${query}` : ""}`, { method: "POST", body: "{}" }),
    /** V8.13: one comparable without a pin (its card), located the same way; its location, or null. */
    locateComparable: (comparableId: string) =>
      request<{ location: ComparableLocationDto | null }>("/mapas/comparables/aproximar", { method: "POST", body: JSON.stringify({ comparableId }) }),
    /** "Mis avalúos": the subject of each located valuation of the firm. */
    valuations: () => request<ValuationPinDto[]>("/mapas/avaluos"),
  },
  market: {
    /** `read`: «panel» when the one that reads it will save it, with what it read. */
    get: (id: ApiId, type: ComparableType, read: MarkedPart["read"] = "first") =>
      request<MarketCalculationDto>(`/avaluos/${id}/mercado?tipo=${type}`, undefined, { id, part: `MERCADO:${type}`, read }),
    saveSettings: (id: ApiId, settings: MarketSettingsDto) =>
      request<MarketCalculationDto>(`/avaluos/${id}/mercado`, { method: "PUT", body: JSON.stringify(settings) }, { id, part: `MERCADO:${settings.comparableType}` }),
    /** Takes an empty market out of the valuation, with its settings. */
    /** "Quitar este mercado": its comparables wait aside; `restoreMarket` brings them back. */
    deleteMarket: (id: ApiId, type: ComparableType) =>
      request<{ deleted: boolean; comparableIds: string[] }>(`/avaluos/${id}/mercado?tipo=${type}`, { method: "DELETE" }),
    restoreMarket: (id: ApiId, type: ComparableType, comparableIds: string[]) =>
      request<MarketCalculationDto>(`/avaluos/${id}/mercado/restaurar`, { method: "POST", body: JSON.stringify({ comparableType: type, comparableIds }) }),
    /** The comparables in a new order: references 1..n follow it (V7.2-14). */
    reorderComparables: (id: ApiId, type: ComparableType, comparableIds: string[]) =>
      request<MarketCalculationDto>(`/avaluos/${id}/mercado/comparables/orden`, { method: "PUT", body: JSON.stringify({ comparableType: type, comparableIds }) }),
    /** `mergeInto`: "es el mismo" that comparable of the firm's base; the new one keeps its number. */
    createComparable: (id: ApiId, type: ComparableType, comparable: ComparableFormValues, mergeInto?: string) =>
      request<MarketCalculationDto>(
        `/avaluos/${id}/mercado/comparables?tipo=${type}${mergeInto ? `&unificar=${encodeURIComponent(mergeInto)}` : ""}`,
        { method: "POST", body: JSON.stringify(comparable) },
      ),
    updateComparable: (id: ApiId, type: ComparableType, comparableId: string, comparable: ComparableFormValues) =>
      request<MarketCalculationDto>(`/avaluos/${id}/mercado/comparables/${comparableId}?tipo=${type}`, { method: "PUT", body: JSON.stringify(comparable) }),
    deleteComparable: (id: ApiId, type: ComparableType, comparableId: string) =>
      request<MarketCalculationDto>(`/avaluos/${id}/mercado/comparables/${comparableId}?tipo=${type}`, { method: "DELETE" }),
    uploadPhoto: (id: ApiId, type: ComparableType, comparableId: string, file: File) =>
      uploadForm<MarketCalculationDto>(`/avaluos/${id}/mercado/comparables/${comparableId}/fotos?tipo=${type}`, { file }),
    previewImport: (id: ApiId, type: ComparableType, file: File, destination?: ImportDestination) =>
      uploadForm<{ preview: ComparableImportPreview }>(`/avaluos/${id}/mercado/comparables/importar?tipo=${type}`, { file, destino: destination }),
    /**
     * `reuse` maps a row to the comparable of the firm's base used instead of it ("Usar el existente");
     * `merge`, to the one it is the same as ("Es el mismo": the most recent data stays, with that one's number).
     */
    importComparables: (
      id: ApiId, type: ComparableType, file: File, reuse: Record<number, string> = {}, merge: Record<number, string> = {}, destination?: ImportDestination,
    ) =>
      uploadForm<{ preview: ComparableImportPreview; imported: number; base: ImportBaseCounts; calculation: MarketCalculationDto }>(
        `/avaluos/${id}/mercado/comparables/importar?tipo=${type}&confirmar=1`,
        { file, reusar: JSON.stringify(reuse), unificar: JSON.stringify(merge), destino: destination },
      ),
    searchComparables: (id: ApiId, type: ComparableType, filters: ComparableSearchFilters) => {
      const params = new URLSearchParams({ tipo: type, q: filters.text });
      const ranges = {
        supMin: filters.areaMin, supMax: filters.areaMax, precioMin: filters.priceMin, precioMax: filters.priceMax,
        terrenoMin: filters.landAreaMin, terrenoMax: filters.landAreaMax, construidaMin: filters.builtAreaMin, construidaMax: filters.builtAreaMax,
        recamaras: filters.bedrooms, banos: filters.bathrooms,
      };
      for (const [key, value] of Object.entries(ranges)) if (value !== null && value !== undefined) params.set(key, String(value));
      for (const [field, param] of Object.entries(SEARCH_FILTER_PARAMS)) {
        const value = filters[field as keyof typeof SEARCH_FILTER_PARAMS]?.trim();
        if (value) params.set(param, value);
      }
      return request<ComparableSearchResponse>(`/avaluos/${id}/mercado/comparables/buscar?${params}`);
    },
    /** Comparables of the firm's base that look like the same property; only reads. */
    duplicates: (id: ApiId, probe: DuplicateProbe) =>
      request<DuplicateMatchDto[]>(`/avaluos/${id}/mercado/comparables/duplicados`, { method: "POST", body: JSON.stringify(probe) }),
    /** "Usar el existente": brings a comparable of the firm's base with its photos and number. */
    reuseComparable: (id: ApiId, type: ComparableType, comparableId: string) =>
      request<MarketCalculationDto>(`/avaluos/${id}/mercado/comparables/reusar?tipo=${type}`, { method: "POST", body: JSON.stringify({ comparableId }) }),
    uploadScreenshot: (id: ApiId, type: ComparableType, comparableId: string, file: File) =>
      uploadForm<MarketCalculationDto>(`/avaluos/${id}/mercado/comparables/${comparableId}/pantalla?tipo=${type}`, { file }),
    deleteScreenshot: (id: ApiId, type: ComparableType, comparableId: string) =>
      request<MarketCalculationDto>(`/avaluos/${id}/mercado/comparables/${comparableId}/pantalla?tipo=${type}`, { method: "DELETE" }),
    review: (id: ApiId) => request<ReviewRowDto[]>(`/avaluos/${id}/mercado/revision`),
    saveReview: (id: ApiId, comparableId: string, review: Pick<ComparableReviewDto, "status" | "checks" | "notes">) =>
      request<ComparableReviewDto>(`/avaluos/${id}/mercado/comparables/${comparableId}/revision`, { method: "PUT", body: JSON.stringify(review) }),
    /** V8.13: one state (and every check, with `markAll`) for several comparables, saved at once. */
    saveReviews: (id: ApiId, input: { comparableIds: string[]; status: string; markAll: boolean; notes?: string | null }) =>
      request<Array<{ comparableId: string; review: ComparableReviewDto }>>(`/avaluos/${id}/mercado/revision`, { method: "PUT", body: JSON.stringify(input) }),
    /** "Ficha del comparable": any comparable of the firm's base, by the id of one of its captures. */
    card: (comparableId: string) => request<ComparableCardDto>(`/comparables/${comparableId}`),
    addFoundComparables: (id: ApiId, type: ComparableType, results: ComparableSearchHit[]) =>
      request<{ added: number; skipped: number; calculation: MarketCalculationDto }>(`/avaluos/${id}/mercado/comparables/buscar?tipo=${type}`, {
        method: "POST",
        // The id lets the source hand over the photos of the comparable too.
        body: JSON.stringify({ results: results.map(({ id, sourceId, origin, comparable }) => ({ id, sourceId, origin, comparable })) }),
      }),
    deletePhoto: (id: ApiId, type: ComparableType, comparableId: string, photoId: string) =>
      request<MarketCalculationDto>(
        `/avaluos/${id}/mercado/comparables/${comparableId}/fotos?tipo=${type}&fotoId=${encodeURIComponent(photoId)}`,
        { method: "DELETE" },
      ),
    /** «Encuadre» and «Zoom» of a photo; null gives back the default. */
    framePhoto: (id: ApiId, type: ComparableType, comparableId: string, photoId: string, framing: ImageFraming | null) =>
      request<MarketCalculationDto>(
        `/avaluos/${id}/mercado/comparables/${comparableId}/fotos?tipo=${type}`,
        { method: "PATCH", body: JSON.stringify({ photoId, framing }) },
      ),
    /** Video 8.14: the photo the comparable's ficha prints. */
    setMainPhoto: (id: ApiId, type: ComparableType, comparableId: string, photoId: string) =>
      request<MarketCalculationDto>(
        `/avaluos/${id}/mercado/comparables/${comparableId}/fotos?tipo=${type}`,
        { method: "PATCH", body: JSON.stringify({ photoId, main: true }) },
      ),
  },
  /** The firm's base of comparables (/comparables): import without a valuation, or to the valuations of each row's folio. */
  comparableBase: {
    /** «Borrar comparables viejos» (V8.8): how many older than 6, 12 or 24 months would go to the trash. */
    trashPreview: (months: number) =>
      request<{ months: number; cutoff: string; count: number; sample: string[] }>(`/comparables/papelera?meses=${months}`),
    trashOld: (months: number) => request<{ folios: number[] }>("/comparables/papelera", { method: "POST", body: JSON.stringify({ months }) }),
    trash: () => request<{ items: TrashedComparable[] }>("/comparables/papelera"),
    restoreTrash: (folios: number[] | "all") => request<{ restored: number }>("/comparables/papelera", { method: "PUT", body: JSON.stringify({ folios }) }),
    previewImport: (file: File, destination?: ImportDestination, type?: ComparableType) =>
      uploadForm<{ preview: ComparableImportPreview }>("/comparables/importar", { file, destino: destination, tipo: type }),
    importComparables: (
      file: File, reuse: Record<number, string>, merge: Record<number, string>, destination?: ImportDestination, type?: ComparableType,
    ) =>
      uploadForm<{ preview: ComparableImportPreview; imported: number; base: ImportBaseCounts }>(
        "/comparables/importar?confirmar=1",
        { file, reusar: JSON.stringify(reuse), unificar: JSON.stringify(merge), destino: destination, tipo: type },
      ),
    /** "Nuevo comparable" kept in the base without a valuation; `mergeInto` answers "es el mismo" to one of the base. */
    create: (type: ComparableType, comparable: ComparableFormValues, mergeInto?: string) =>
      request<BaseImportResult>(`/comparables?tipo=${type}${mergeInto ? `&unificar=${encodeURIComponent(mergeInto)}` : ""}`, {
        method: "POST", body: JSON.stringify(comparable),
      }),
    /** "Editar ficha": the id of the capture that shows the data now (a new one when the comparable was captured in a valuation). */
    update: (comparableId: string, type: ComparableType, comparable: ComparableFormValues) =>
      request<{ id: string; created: boolean }>(`/comparables/${comparableId}?tipo=${type}`, { method: "PUT", body: JSON.stringify(comparable) }),
    remove: (comparableId: string) => request<DeleteBaseOutcome>(`/comparables/${comparableId}`, { method: "DELETE" }),
    removeMany: (ids: string[]) => request<DeleteBaseOutcome>("/comparables/eliminar", { method: "POST", body: JSON.stringify({ ids }) }),
    duplicate: (comparableId: string) => request<{ id: string; folio: number | null }>(`/comparables/${comparableId}/duplicar`, { method: "POST" }),
    locate: (comparableId: string, coordinates: { latitude: number; longitude: number }) =>
      request<{ latitude: number; longitude: number }>(`/comparables/${comparableId}/ubicacion`, { method: "PUT", body: JSON.stringify(coordinates) }),
    duplicates: (probe: DuplicateProbe) => request<DuplicateMatchDto[]>("/comparables/duplicados", { method: "POST", body: JSON.stringify(probe) }),
    /** What the comparable form offers while typing: places and characteristics of the firm's comparables (of `type`). */
    suggestions: (type: ComparableType) => request<ComparableSuggestions>(`/comparables/sugerencias?tipo=${type}`),
    uploadPhoto: (comparableId: string, file: File) => uploadForm<ComparableCardDto>(`/comparables/${comparableId}/fotos`, { file }),
    deletePhoto: (comparableId: string, photoId: string) =>
      request<ComparableCardDto>(`/comparables/${comparableId}/fotos?fotoId=${encodeURIComponent(photoId)}`, { method: "DELETE" }),
    uploadScreenshot: (comparableId: string, file: File) => uploadForm<ComparableCardDto>(`/comparables/${comparableId}/pantalla`, { file }),
    deleteScreenshot: (comparableId: string) => request<ComparableCardDto>(`/comparables/${comparableId}/pantalla`, { method: "DELETE" }),
  },
  /** «Pegar anuncio»: each answers a proposal to review and saves nothing but the count of the 25 with AI. */
  ai: {
    /** The text of a pasted listing; it counts against the 25 with AI when it reads as one. */
    extractListing: (id: ApiId, input: { text: string; url: string | null; type: ComparableType; target: WebSearchTarget; columns?: ListingColumn[] }) =>
      request<{ proposal: ListingProposal; quota: AiComparableQuota }>(`/avaluos/${id}/ia/anuncio`, { method: "POST", body: JSON.stringify(input) }),
    /** The comparables obtained with AI in the valuation, of its 25 («n de 25»). */
    quota: (id: ApiId) => request<AiComparableQuota>(`/avaluos/${id}/ia/cupo`, { cache: "no-store" }),
    /** «Leer la liga» (R6): the provider opens the listing's page and it is read as a pasted one; it counts against the 25 with AI. */
    readListingLink: (id: ApiId, input: { url: string; type: ComparableType; target: WebSearchTarget; columns?: ListingColumn[] }) =>
      request<{ proposal: ListingProposal; listingText: string; quota: AiComparableQuota }>(`/avaluos/${id}/ia/anuncio/liga`, { method: "POST", body: JSON.stringify(input) }),
    /** «Buscar con IA»: whether it can run, the request its box starts with and the searches already made (V8.8). */
    webSearchSetup: (id: ApiId, type: ComparableType, target: WebSearchTarget = "market") =>
      request<{
        enabled: boolean; disabledReason: string | null; suggestion: string; maxSearches: number; batch: number; quota: AiComparableQuota;
        subject: WebSearchSubject; kind: ComparableKind | null; history: WebSearchRoundDto[];
      }>(
        `/avaluos/${id}/mercado/comparables/buscar-ia?tipo=${type}${target === "machinery" ? "&destino=maquinaria" : ""}`,
      ),
    /** Starts a search; its progress and results are asked for with `webSearchStatus`. */
    startWebSearch: (
      id: ApiId, type: ComparableType,
      input: { text: string; previous: string[]; knownUrls: string[]; count: number; kind?: ComparableKind | null; target?: WebSearchTarget },
    ) =>
      request<{ jobId: string; count: number }>(`/avaluos/${id}/mercado/comparables/buscar-ia?tipo=${type}`, { method: "POST", body: JSON.stringify(input) }),
    webSearchStatus: (id: ApiId, jobId: string) =>
      request<WebSearchStatusDto>(`/avaluos/${id}/mercado/comparables/buscar-ia/${jobId}`, { cache: "no-store" }),
    /** «Crear fichas» of the listings chosen. */
    addWebListings: (id: ApiId, type: ComparableType, candidates: WebListingCandidateInput[], kind: ComparableKind | null = null) =>
      request<{ created: number; reused: number; skipped: number; items: WebListingOutcome[]; calculation: MarketCalculationDto; quota: AiComparableQuota }>(
        `/avaluos/${id}/mercado/comparables/buscar-ia/fichas?tipo=${type}`,
        { method: "POST", body: JSON.stringify({ candidates, kind }) },
      ),
    /** «Crear ofertas» of the machinery panel: cards of the firm's base, which the panel adds as offers. */
    addMachineryListings: (id: ApiId, type: ComparableType, candidates: WebListingCandidateInput[], kind: ComparableKind | null = null) =>
      request<{ items: MachineryListingOutcome[]; quota: AiComparableQuota }>(
        `/avaluos/${id}/mercado/comparables/buscar-ia/fichas?tipo=${type}`,
        { method: "POST", body: JSON.stringify({ candidates, kind, target: "machinery" }) },
      ),
  },
  /** Decimals shown and "calcular con la precisión mostrada" of the valuation; saving recomputes every approach. */
  precision: {
    get: (id: ApiId) => request<CalculationPrecisionDto>(`/avaluos/${id}/calculo/precision`),
    save: (id: ApiId, input: CalculationPrecision) =>
      request<CalculationPrecisionDto>(`/avaluos/${id}/calculo/precision`, { method: "PUT", body: JSON.stringify(input) }),
  },
  /** Construction types of the construction section; the cost approach picks from them. */
  constructionTypes: {
    get: (id: ApiId) => request<ConstructionTypesDto>(`/avaluos/${id}/construcciones`),
    save: (id: ApiId, input: { types: ConstructionTypeDto[]; formulas?: Record<string, string> }) =>
      request<ConstructionTypesDto>(`/avaluos/${id}/construcciones`, { method: "PUT", body: JSON.stringify(input) }),
  },
  costs: {
    get: (id: ApiId, read: MarkedPart["read"] = "first") => request<CostCalculationDto>(`/avaluos/${id}/costos`, undefined, { id, part: "COSTOS", read }),
    save: (id: ApiId, input: CostInputDto) =>
      request<CostCalculationDto>(`/avaluos/${id}/costos`, { method: "PUT", body: JSON.stringify(input) }, { id, part: "COSTOS" }),
  },
  income: {
    get: (id: ApiId, read: MarkedPart["read"] = "first") => request<IncomeCalculationDto>(`/avaluos/${id}/ingresos`, undefined, { id, part: "INGRESOS", read }),
    save: (id: ApiId, input: IncomeInputDto) =>
      request<IncomeCalculationDto>(`/avaluos/${id}/ingresos`, { method: "PUT", body: JSON.stringify(input) }, { id, part: "INGRESOS" }),
  },
  machinery: {
    get: (id: ApiId, read: MarkedPart["read"] = "first") => request<MachineryCalculationDto>(`/avaluos/${id}/maquinaria`, undefined, { id, part: "MAQUINARIA", read }),
    /** Saves the capture sent (costs or market); the other one stays as stored. */
    save: (id: ApiId, input: MachineryInputDto) =>
      request<MachineryCalculationDto>(`/avaluos/${id}/maquinaria`, { method: "PUT", body: JSON.stringify(input) }, { id, part: "MAQUINARIA" }),
    /** «Importar Excel» of the machinery market: the offers of the file with the errors of each row; nothing is saved. */
    previewImport: (id: ApiId, file: File) =>
      uploadForm<{ preview: MachineryOfferImport }>(`/avaluos/${id}/maquinaria/importar`, { file }),
    /** «En la base del despacho» of the machinery panel: the machinery and vehicle cards of the firm's base. */
    searchBase: (id: ApiId, query: MachineryBaseFilters & { page: number }) =>
      request<ComparableBasePage & { page: number; pageSize: number }>(
        `/avaluos/${id}/maquinaria/base?${new URLSearchParams({
          q: query.q, operacion: query.operation, tipoBien: query.kind, marca: query.brand, anioDesde: query.yearMin, anioHasta: query.yearMax, page: String(query.page),
        })}`,
      ),
  },
  /** «Resolver como LINGO» of the goal programming block of «Método» (video 9.15). */
  goalProgram: {
    solve: (id: ApiId, input: GoalProgramRequest) =>
      request<GoalProgrammingOutcome>(`/avaluos/${id}/programacion-metas`, { method: "POST", body: JSON.stringify(input) }),
  },
  statistical: {
    get: (id: ApiId, type: ComparableType, read: MarkedPart["read"] = "first") => request<StatisticalCalculationDto>(`/avaluos/${id}/estadistico?tipo=${type}`, undefined, { id, part: `ESTADISTICO:${type}`, read }),
    /** Saves the apartado as a whole: comparables, criteria, scales and methods. */
    save: (id: ApiId, input: Pick<StatisticalCalculationDto, "settings" | "comparables">) =>
      request<StatisticalCalculationDto>(`/avaluos/${id}/estadistico`, { method: "PUT", body: JSON.stringify(input) }, { id, part: `ESTADISTICO:${input.settings.comparableType}` }),
  },
  conclusion: {
    /** `excluded`: the approaches the editor leaves out now, saved or not; absent, the saved document's. */
    get: (id: ApiId, read: MarkedPart["read"] = "first", excluded?: readonly string[]) =>
      request<ConclusionCalculationDto>(`/avaluos/${id}/conclusion${excluded ? `?excluidos=${encodeURIComponent(excluded.join(","))}` : ""}`, undefined, { id, part: "CONCLUSION", read }),
    /** `concludeWith: null` goes back to concluding by the method. */
    save: (id: ApiId, settings: Omit<ConclusionSettingsDto, "concludeWith"> & { concludeWith?: ConclusionSettingsDto["concludeWith"] | null; excluded?: readonly string[] }) =>
      request<ConclusionCalculationDto>(`/avaluos/${id}/conclusion`, { method: "PUT", body: JSON.stringify(settings) }, { id, part: "CONCLUSION" }),
  },
  session: {
    /** Renews an active session; throws SessionExpiredError when it is gone. */
    heartbeat: () => request<{ expiresAt: string }>(`/auth/session`),
  },
  uploads: {
    create: (file: File) => uploadForm<UploadResponse>(`/uploads`, { file }),
  },
  team: {
    get: () => request<TeamDto>(`/organizacion/equipo`),
    save: (name: string) => request<TeamDto>(`/organizacion/equipo`, { method: "PATCH", body: JSON.stringify({ name }) }),
    invite: (input: { email: string; role: TeamRole }) =>
      request<SentInvitationDto>(`/organizacion/equipo/invitaciones`, { method: "POST", body: JSON.stringify(input) }),
    resend: (id: string) => request<SentInvitationDto>(`/organizacion/equipo/invitaciones/${id}`, { method: "POST" }),
    revoke: (id: string) => request<void>(`/organizacion/equipo/invitaciones/${id}`, { method: "DELETE" }),
    changeRole: (memberId: number, role: TeamRole) =>
      request<void>(`/organizacion/equipo/miembros/${memberId}`, { method: "PATCH", body: JSON.stringify({ role }) }),
    remove: (memberId: number) => request<void>(`/organizacion/equipo/miembros/${memberId}`, { method: "DELETE" }),
  },
  firm: {
    get: () => request<FirmSettingsDto>(`/organizacion/despacho`),
    save: (input: FirmSettingsInput) =>
      request<FirmSettingsDto>(`/organizacion/despacho`, { method: "PUT", body: JSON.stringify(input) }),
    /** How the firm's valuations are named and its statuses. */
    valuationDisplay: () => request<ValuationDisplayDto>("/organizacion/despacho/identificacion-avaluos"),
    saveValuationIdentity: (parts: IdentityPart[]) =>
      request<ValuationDisplayDto>("/organizacion/despacho/identificacion-avaluos", { method: "PUT", body: JSON.stringify({ parts }) }),
    saveValuationStatuses: (statuses: StatusItemInput[]) =>
      request<ValuationDisplayDto>("/organizacion/despacho/estados-avaluos", { method: "PUT", body: JSON.stringify({ statuses }) }),
    uploadLogo: (file: File) => uploadForm<{ logoUrl: string | null }>(`/organizacion/despacho/logo`, { file }),
    deleteLogo: () => request<void>(`/organizacion/despacho/logo`, { method: "DELETE" }),
    factors: () => request<{ catalog: FactorCatalog; customized: boolean }>(`/organizacion/despacho/factores`),
    /** Despacho → Revisión de comparables: the checklist and thresholds of the review. */
    reviewChecklist: () => request<ComparableReviewSettingsDto>(`/organizacion/despacho/revision-comparables`),
    /** «Estados de revisión» of the comparables (V8.12): the firm's list, from the review itself. */
    saveReviewStatuses: (statuses: ReviewStatusItem[]) =>
      request<ComparableReviewSettingsDto>(`/organizacion/despacho/estados-revision`, { method: "PUT", body: JSON.stringify({ statuses }) }),
    saveReviewChecklist: (input: ComparableReviewSettingsInput) =>
      request<ComparableReviewSettingsDto>(`/organizacion/despacho/revision-comparables`, { method: "PUT", body: JSON.stringify(input) }),
    /** Despacho → Colores del dictamen: the palette new valuations and templates start with. */
    documentPalette: () => request<FirmDocumentPaletteDto>(`/organizacion/despacho/paleta`),
    saveDocumentPalette: (palette: DocumentPalette | null) =>
      request<FirmDocumentPaletteDto>(`/organizacion/despacho/paleta`, { method: "PUT", body: JSON.stringify({ palette }) }),
    /** Despacho → Letra del dictamen: the typeface and size new valuations and templates start with. */
    documentTypography: () => request<FirmDocumentTypographyDto>(`/organizacion/despacho/letra`),
    saveDocumentTypography: (typography: DocumentTypography | null) =>
      request<FirmDocumentTypographyDto>(`/organizacion/despacho/letra`, { method: "PUT", body: JSON.stringify({ typography }) }),
    comparableKinds: () => request<{ kinds: ComparableKind[] }>(`/organizacion/despacho/tipos-comparable`),
    addComparableKind: (label: string, kindClass: ComparableClass) =>
      request<{ kinds: ComparableKind[]; kind: ComparableKind | null }>(`/organizacion/despacho/tipos-comparable`, {
        method: "POST", body: JSON.stringify({ label, class: kindClass }),
      }),
    removeComparableKind: (key: string) =>
      request<{ kinds: ComparableKind[] }>(`/organizacion/despacho/tipos-comparable`, { method: "DELETE", body: JSON.stringify({ key }) }),
    customUnits: () => request<{ units: string[] }>(`/organizacion/despacho/unidades`),
    addCustomUnit: (unit: string) =>
      request<{ units: string[] }>(`/organizacion/despacho/unidades`, { method: "POST", body: JSON.stringify({ unit }) }),
    renameCustomUnit: (unit: string, nextUnit: string) =>
      request<{ units: string[] }>(`/organizacion/despacho/unidades`, { method: "PATCH", body: JSON.stringify({ unit, nextUnit }) }),
    removeCustomUnit: (unit: string) =>
      request<{ units: string[] }>(`/organizacion/despacho/unidades`, { method: "DELETE", body: JSON.stringify({ unit }) }),
    /** «¿Qué se está valuando?» and «Tipo de avalúo» of the firm's own: a name typed and ticked joins its list. */
    addFirmListItem: (item: FirmListItem) =>
      request<{ lists: FirmLists }>(`/organizacion/despacho/listas`, { method: "POST", body: JSON.stringify(item) }),
    customFactors: () => request<{ factors: CustomFactor[] }>(`/organizacion/despacho/factores/personalizados`),
    /** «Criterio propio» of conservation kept for the firm or for the user (conservation-criteria.ts). */
    conservationCriteria: () => request<{ criteria: SavedConservationCriterion[] }>(`/organizacion/despacho/criterios-conservacion`),
    saveConservationCriterion: (criterion: SavedConservationCriterion) =>
      request<{ criteria: SavedConservationCriterion[] }>(`/organizacion/despacho/criterios-conservacion`, { method: "POST", body: JSON.stringify(criterion) }),
    removeConservationCriterion: (input: { name: string; scope: CriterionScope }) =>
      request<{ criteria: SavedConservationCriterion[] }>(`/organizacion/despacho/criterios-conservacion`, { method: "DELETE", body: JSON.stringify(input) }),
    addCustomFactor: (label: string) =>
      request<{ factors: CustomFactor[]; factor: CustomFactor | null }>(`/organizacion/despacho/factores/personalizados`, {
        method: "POST",
        body: JSON.stringify({ label }),
      }),
  },
  /** The signed-in user's professional accreditation (docs/ACREDITACION.md). */
  accreditation: {
    upload: (file: File) => uploadForm<AccreditationView>(`/cuenta/acreditacion`, { file }),
  },
  /** «Reportar una falla» and the operator's response (docs/OPERACION.md, «Soporte y reportes de fallas»). */
  support: {
    reportFailure: (input: { valuationId: string | null; happenedOn: string; description: string; screenshot: File | null }) =>
      uploadForm<{ id: string }>(`/soporte/fallas`, {
        valuationId: input.valuationId ?? undefined,
        happenedOn: input.happenedOn,
        description: input.description,
        screenshot: input.screenshot ?? undefined,
      }),
    respond: (reportId: string, input: { status: string; response: string }) =>
      request<{ id: string }>(`/operador/fallas/${reportId}/respuesta`, { method: "POST", body: JSON.stringify(input) }),
  },
  /** The signed-in user's phone, verified with a code (Twilio Verify). */
  phone: {
    get: () => request<PhoneVerificationView>(`/cuenta/telefono`),
    sendCode: (input: { phone: string; channel: PhoneChannel }) =>
      request<{ phone: string }>(`/cuenta/telefono/codigo`, { method: "POST", body: JSON.stringify(input) }),
    verify: (input: { phone: string; code: string }) =>
      request<PhoneVerificationView>(`/cuenta/telefono/verificar`, { method: "POST", body: JSON.stringify(input) }),
  },
  /** «Dar de baja mi cuenta» (docs/CUENTAS.md): records the request and ends the session. */
  accountClosure: {
    request: () => request<{ requestedAt: string }>(`/cuenta/baja`, { method: "POST", body: JSON.stringify({ confirm: true }) }),
  },
  /** The operator's closures and suspensions (/operador/cuentas). */
  operatorAccounts: {
    act: (input: JsonRecord) => request<JsonRecord>(`/operador/cuentas`, { method: "POST", body: JSON.stringify(input) }),
  },
  /** Gifts and discounts of the operator for one user (docs/COBRO.md). */
  operatorBenefits: {
    act: (userId: string, input: JsonRecord) =>
      request<JsonRecord>(`/operador/usuarios/${encodeURIComponent(userId)}/beneficios`, { method: "POST", body: JSON.stringify(input) }),
  },
  /** The operator's review of a person's accreditation (docs/ACREDITACION.md). */
  operatorAccreditation: {
    act: (userId: string, input: JsonRecord) =>
      request<JsonRecord>(`/operador/usuarios/${encodeURIComponent(userId)}/acreditacion`, { method: "POST", body: JSON.stringify(input) }),
  },
  /** Writing the blog of the site (/publicaciones, docs/BLOG.md). */
  blogAdmin: {
    create: (input: { title: string; category: BlogCategoryKey }) => request<{ id: string }>(`/publicaciones`, { method: "POST", body: JSON.stringify(input) }),
    save: (id: string, input: BlogPostInput) => request<BlogPostDraft>(`/publicaciones/${id}`, { method: "PUT", body: JSON.stringify(input) }),
    setState: (id: string, input: BlogPostAction) => request<BlogPostDraft>(`/publicaciones/${id}/estado`, { method: "POST", body: JSON.stringify(input) }),
    remove: (id: string) => request<void>(`/publicaciones/${id}`, { method: "DELETE" }),
    uploadCover: (id: string, file: File) => uploadForm<BlogPostDraft>(`/publicaciones/${id}/portada`, { file }),
    removeCover: (id: string) => request<BlogPostDraft>(`/publicaciones/${id}/portada`, { method: "DELETE" }),
    /** «Generar borradores»: a batch of AI drafts, run in the server (docs/BLOG.md). */
    startAiDrafts: () => request<BlogDraftsJob>(`/publicaciones/borradores-ia`, { method: "POST" }),
    aiDraftsStatus: () => request<BlogDraftsJob | null>(`/publicaciones/borradores-ia`),
  },
  /** The signed-in user's own preferences, such as the editor's autosave interval. */
  preferences: {
    update: (patch: {
      autosaveSeconds?: UserPreferences["autosaveSeconds"];
      valuationListColumns?: { columns: UserPreferences["valuationListColumns"] };
      notifications?: Partial<NotificationPreferences>;
    }) => request<AccountPreferences>(`/cuenta/preferencias`, { method: "PATCH", body: JSON.stringify(patch) }),
  },
  /** The person's legal acceptances (docs/LEGAL.md): accepting the versions in force and casillas 2 to 4. */
  consents: {
    accept: (body: { privacidad: true; terminos: true; mayorDeEdad?: boolean; versionIds: number[] }) =>
      request<{ accepted: true }>(`/cuenta/consentimientos/aceptar`, { method: "POST", body: JSON.stringify(body) }),
    update: (patch: Partial<OptionalConsents>) =>
      request<OptionalConsents>(`/cuenta/consentimientos`, { method: "PATCH", body: JSON.stringify(patch) }),
  },
  /** The bell: the person's latest notices in the open firm, and marking them read. */
  notifications: {
    list: () => request<NotificationListDto>(`/notificaciones`),
    markRead: (selector: { ids: string[] } | { all: true }) =>
      request<{ unreadCount: number }>(`/notificaciones/leidas`, { method: "POST", body: JSON.stringify(selector) }),
  },
  billing: {
    get: () => request<BillingOverviewDto>(`/organizacion/facturacion`),
    /** Both answer a Stripe page to send the browser to. */
    checkout: (priceId: string) =>
      request<{ url: string; destination: "checkout" | "portal" }>(`/organizacion/facturacion/checkout`, { method: "POST", body: JSON.stringify({ priceId }) }),
    portal: () => request<{ url: string }>(`/organizacion/facturacion/portal`, { method: "POST" }),
    /** Buys a credit package: answers the Stripe page to send the browser to. */
    /** Pays `quantity` Avalúos Disponibles by card at the unit price. */
    /** `returnTo`: the page that pays now («Generar nuevo avalúo», or concluding an expired trial valuation); Stripe's answer comes back to it. */
    buyCredits: (quantity: number, returnTo?: string) =>
      request<{ url: string }>(`/organizacion/facturacion/creditos/checkout`, { method: "POST", body: JSON.stringify({ quantity, ...(returnTo ? { returnTo } : {}) }) }),
    /** The organization's fiscal data for its CFDI. */
    saveFiscalData: (data: FiscalData) => request<FiscalDataDto>(`/organizacion/facturacion/datos-fiscales`, { method: "PUT", body: JSON.stringify(data) }),
    /** «Reintentar factura» of a purchase. */
    retryInvoice: (invoiceId: string) => request<MovementInvoiceDto>(`/organizacion/facturacion/facturas/${invoiceId}/reintentar`, { method: "POST" }),
  },
  /** The firm's templates, and its other valuations to import Blocks from. */
  templates: {
    list: () => request<ValuationTemplateSummary[]>(`/plantillas`),
    get: (id: ApiId) => request<ValuationTemplateDetail>(`/plantillas/${id}`),
    /** Answers 409 (ApiError.status) under a name already in use, unless `replace`. */
    create: (input: { name: string; description?: string | null; valuationId: ApiId; includeData: boolean; includeImages: boolean; texts?: string[]; replace?: boolean }) =>
      request<ValuationTemplateSummary>(`/plantillas`, { method: "POST", body: JSON.stringify(input) }),
    /** «Nueva plantilla»: answers the template, to open it in the editor. */
    createBlank: (input: { name: string; description?: string | null; appraisalTypeId: number; propertyTypeId: number | null }) =>
      request<ValuationTemplateSummary>(`/plantillas`, { method: "POST", body: JSON.stringify(input) }),
    update: (id: ApiId, input: { name: string; description?: string | null; appraisalTypeId?: number; propertyTypeId?: number | null }) =>
      request<ValuationTemplateSummary>(`/plantillas/${id}`, { method: "PATCH", body: JSON.stringify(input) }),
    duplicate: (id: ApiId, name: string) =>
      request<ValuationTemplateSummary>(`/plantillas/${id}/duplicar`, { method: "POST", body: JSON.stringify({ name }) }),
    /** «Editar plantilla»: answers 409 when someone else saved another version meanwhile. */
    saveDocument: (id: ApiId, input: { sections: AppSection[]; version: number; sameSession: boolean; texts?: string[] }) =>
      request<ValuationTemplateSummary>(`/plantillas/${id}/documento`, { method: "PUT", body: JSON.stringify(input) }),
    remove: (id: ApiId) => request<void>(`/plantillas/${id}`, { method: "DELETE" }),
    valuations: () => request<ValuationListItem[]>(`/avaluos`),
    valuation: (id: ApiId) => request<ValuationDetail>(`/avaluos/${id}`),
  },
  invitations: {
    mine: () => request<MyInvitationDto[]>(`/organizacion/invitaciones`),
    accept: (selector: { token: string } | { id: string }) =>
      request<{ organizationName: string }>(`/organizacion/invitaciones`, { method: "POST", body: JSON.stringify(selector) }),
  },
};
