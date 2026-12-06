/**
 * What the assisted features need from the AI provider, in plain objects. The
 * Anthropic implementation lives in src/infrastructure/ai/anthropic-gateway.ts,
 * the only module that imports the SDK; tests use a fake.
 */
import type { z } from "zod";

/** Tokens of one call, as the provider bills them. Never the text sent or received. */
export type AiUsage = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Web searches the provider ran and bills apart from the tokens; absent on calls without them. */
  webSearches?: number;
};

export type AiErrorKind = "rate_limit" | "no_credit" | "overloaded" | "timeout" | "refused" | "invalid_output" | "configuration" | "unavailable";

/** What the user reads for each failure, and the HTTP status the route answers with. */
const AI_ERRORS: Record<AiErrorKind, { message: string; status: number }> = {
  rate_limit: { message: "El servicio de IA recibió demasiadas solicitudes. Espera un minuto y vuelve a intentarlo.", status: 429 },
  no_credit: { message: "El servicio de IA no tiene saldo disponible. Avisa al administrador de tu despacho.", status: 503 },
  overloaded: { message: "El servicio de IA está saturado en este momento. Intenta de nuevo en unos minutos.", status: 503 },
  timeout: { message: "El servicio de IA tardó demasiado en responder. Intenta de nuevo.", status: 504 },
  refused: { message: "El servicio de IA no pudo procesar este texto. Captura los datos a mano.", status: 422 },
  invalid_output: { message: "El servicio de IA devolvió una respuesta que no se pudo leer. Intenta de nuevo.", status: 502 },
  configuration: { message: "El servicio de IA no está bien configurado. Avisa al administrador de tu despacho.", status: 503 },
  unavailable: { message: "No se pudo contactar al servicio de IA. Intenta de nuevo en unos minutos.", status: 503 },
};

export class AiGatewayError extends Error {
  readonly status: number;
  constructor(readonly kind: AiErrorKind) {
    super(AI_ERRORS[kind].message);
    this.name = "AiGatewayError";
    this.status = AI_ERRORS[kind].status;
  }
}

export type AiPrompt = {
  /** Fixed instructions; the same bytes on every call of a feature. */
  system: string;
  /** The data of this call. */
  user: string;
};

/**
 * How far a web search has gone: the searches run so far, what the last one
 * asked, the pages opened, and what the model is doing now: searching,
 * opening pages or writing its answer.
 */
export type AiWebSearchProgress = { searches: number; query: string | null; fetches?: number; phase?: "searching" | "fetching" | "reporting" };

/**
 * A page the provider opened during a search, as text: the server never
 * downloads it itself. `requestedUrl` is the address it was asked to open,
 * when the page answered from another one (a listing that ends up in a list
 * of results, video 9.10).
 */
export type AiFetchedPage = { url: string; text: string; requestedUrl?: string };

/**
 * A page the provider could not open, with its reason as the provider says it:
 * `url_not_allowed` (the site does not let it read), `url_not_accessible` (the
 * site answered with an error: a page that no longer exists, or a site that
 * refuses every reader), and others.
 */
export type AiFetchFailure = { url: string; error: string };

/** Where the time of a web search went, in milliseconds from its start: for the usage record, never shown. */
export type AiWebSearchTimings = {
  /** The first search the model asked for: what it thought before searching. */
  firstSearchMs: number | null;
  /** The last search or page opened. */
  lastToolMs: number | null;
  /** The model started writing its answer. */
  reportStartMs: number | null;
  totalMs: number;
  /** Requests sent: more than one when the provider paused the turn. */
  turns: number;
};

export type AiWebSearchOptions = {
  /** Searches the provider may run for this call. */
  maxSearches: number;
  /** Pages the provider may open for this call; without it, it only searches. */
  maxFetches?: number;
  /** The whole call, searches included. */
  timeoutMs: number;
  onProgress?: (progress: AiWebSearchProgress) => void;
  /** Each page the provider opened, as soon as it arrives, so it can be read while the search goes on. */
  onPage?: (page: AiFetchedPage) => void;
  /** The most of the answer the model may write, thinking included. */
  maxTokens?: number;
};

/** One page opened by the provider at the appraiser's request: its text, or why it could not be opened. */
export type AiPageFetch = { page: AiFetchedPage | null; failure: string | null; usage: AiUsage };

export interface AiGateway {
  /**
   * Opens one address with the provider's reader (its web fetch; the server
   * downloads nothing) and returns the page as text: «Leer la liga» of
   * «Pegar anuncio» (R6, 6 dic 2026). `failure` is the provider's reason
   * when the page could not be opened (`url_not_accessible`, `url_not_allowed`…).
   */
  fetchPage(url: string, options: { timeoutMs: number }): Promise<AiPageFetch>;
  /** A small, fast extraction whose answer must match the schema. */
  extract<T>(prompt: AiPrompt, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }>;
  /** A short text. */
  write(prompt: AiPrompt): Promise<{ text: string; usage: AiUsage }>;
  /**
   * A long piece written by the drafting model, answered in the shape of the
   * schema: the blog's drafts (docs/BLOG.md). Slower and longer than `write`.
   */
  compose<T>(prompt: AiPrompt, schema: z.ZodType<T>): Promise<{ data: T; usage: AiUsage }>;
  /**
   * A search of the web run by the provider, answered in the shape of the
   * schema. `resultUrls` are the addresses the provider's search returned,
   * so the caller can tell a page that was found from one that was written.
   */
  searchWeb<T>(prompt: AiPrompt, schema: z.ZodType<T>, options: AiWebSearchOptions): Promise<{
    data: T;
    usage: AiUsage;
    resultUrls: string[];
    /**
     * How old the search engine says each result is («April 30, 2025», «3 days
     * ago»), by address, as it came; null when it does not say. A listing seen
     * last a year ago is likely no longer published.
     */
    resultAges?: Record<string, string | null>;
    /** The pages the provider opened and returned as text. */
    pages: AiFetchedPage[];
    /** The pages it tried to open and could not. */
    fetchFailures?: AiFetchFailure[];
    timings?: AiWebSearchTimings;
  }>;
}
