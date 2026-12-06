/**
 * A stand-in for the AI provider. It answers what the test scripted, keeps
 * every prompt it was sent, and bills fixed tokens, so the features can be
 * tested without the network and without spending.
 */
import type { z } from "zod";
import { AiGatewayError, type AiErrorKind, type AiFetchedPage, type AiGateway, type AiPrompt, type AiUsage, type AiWebSearchOptions } from "../../src/features/ai/ai-gateway";
import type { ListingExtraction } from "../../src/features/ai/listing-extraction";

export const EMPTY_EXTRACTION: ListingExtraction = {
  operation: "no_indicado", operationEvidence: "", price: "", landArea: "", builtArea: "", frontage: "", depth: "",
  street: "", streetNumber: "", neighborhood: "", subdivision: "", municipality: "", state: "", postalCode: "", propertyType: "",
  bedrooms: "", bathrooms: "", halfBaths: "", parking: "", levels: "", age: "", conservation: "", frontCount: "", shape: "", zone: "",
  landUse: "", topography: "", services: "", portal: "", publicationId: "", listingDate: "", contactName: "", contactPhone: "",
  contactEmail: "", financing: "", brand: "", model: "", year: "", serial: "", capacity: "", meter: "", color: "", engine: "", transmission: "", doors: "",
  amenities: [], otherFacts: [], columns: [],
};

const usage = (model: string): AiUsage => ({ model, inputTokens: 900, outputTokens: 150, cacheReadTokens: 0, cacheWriteTokens: 0 });

export function createFakeAiGateway(script: {
  /** The model's answer to an extraction: fixed, or decided from the prompt (a model that obeys the listing). */
  extraction?: Partial<ListingExtraction> | ((prompt: AiPrompt) => Partial<ListingExtraction>);
  /** The texts the model writes, one per call, in order. */
  drafts?: string[];
  /**
   * What a web search answers (fixed, or decided from the prompt), the
   * addresses the provider's search returned and the pages it opened, as
   * text; its queries are reported as progress.
   */
  webSearch?: {
    answer: unknown | ((prompt: AiPrompt) => unknown); resultUrls?: string[]; resultAges?: Record<string, string | null>; queries?: string[]; pages?: AiFetchedPage[]; delayMs?: number;
  };
  /** What each long composition answers (the blog's drafts), one per call in order, or decided from the prompt. */
  compositions?: unknown[] | ((prompt: AiPrompt, index: number) => unknown);
  /** What opening a link gives: the page's text, or the provider's reason it could not be opened. */
  pageFetch?: { text: string; url?: string } | { failure: string };
  /** Every call fails this way. */
  failure?: AiErrorKind;
} = {}) {
  const prompts: Array<{ kind: "extract" | "write" | "search" | "compose"; prompt: AiPrompt }> = [];
  /** The addresses opened with `fetchPage`. */
  const fetched: string[] = [];
  let composed = 0;
  /** The options of each web search, to see the limits it was given. */
  const searchOptions: AiWebSearchOptions[] = [];
  const drafts = [...(script.drafts ?? [])];

  const gateway: AiGateway = {
    async fetchPage(url: string) {
      fetched.push(url);
      if (script.failure) throw new AiGatewayError(script.failure);
      const answer = script.pageFetch;
      if (!answer) throw new Error("The fake AI gateway has no page to open.");
      const billed = { ...usage("fake-fetch"), inputTokens: 4_000, outputTokens: 40 };
      if ("failure" in answer) return { page: null, failure: answer.failure, usage: billed };
      return { page: { url: answer.url ?? url, text: answer.text }, failure: null, usage: billed };
    },
    async searchWeb<T>(prompt: AiPrompt, schema: z.ZodType<T>, options: AiWebSearchOptions) {
      prompts.push({ kind: "search", prompt });
      searchOptions.push(options);
      if (script.failure) throw new AiGatewayError(script.failure);
      if (!script.webSearch) throw new Error("The fake AI gateway has no web search to answer.");
      const queries = script.webSearch.queries ?? [];
      queries.forEach((query, index) => options.onProgress?.({ searches: index + 1, query, phase: "searching" }));
      const pages = script.webSearch.pages ?? [];
      for (const page of pages) options.onPage?.(page);
      if (script.webSearch.delayMs) await new Promise((resolve) => setTimeout(resolve, script.webSearch?.delayMs));
      const { answer } = script.webSearch;
      return {
        data: schema.parse(typeof answer === "function" ? answer(prompt) : answer),
        usage: { ...usage("fake-search"), inputTokens: 42_000, outputTokens: 3_000, webSearches: queries.length },
        resultUrls: script.webSearch.resultUrls ?? [],
        resultAges: script.webSearch.resultAges,
        pages,
      };
    },
    async extract<T>(prompt: AiPrompt, schema: z.ZodType<T>) {
      prompts.push({ kind: "extract", prompt });
      if (script.failure) throw new AiGatewayError(script.failure);
      const answer = typeof script.extraction === "function" ? script.extraction(prompt) : script.extraction ?? {};
      return { data: schema.parse({ ...EMPTY_EXTRACTION, ...answer }), usage: usage("fake-extraction") };
    },
    async compose<T>(prompt: AiPrompt, schema: z.ZodType<T>) {
      prompts.push({ kind: "compose", prompt });
      if (script.failure) throw new AiGatewayError(script.failure);
      const index = composed++;
      const answer = typeof script.compositions === "function" ? script.compositions(prompt, index) : script.compositions?.[index];
      if (answer === undefined) throw new Error("The fake AI gateway has no composition left to answer.");
      return { data: schema.parse(answer), usage: { ...usage("fake-composing"), inputTokens: 6_000, outputTokens: 2_500 } };
    },
    async write(prompt: AiPrompt) {
      prompts.push({ kind: "write", prompt });
      if (script.failure) throw new AiGatewayError(script.failure);
      const text = drafts.shift();
      if (text === undefined) throw new Error("The fake AI gateway has no draft left to write.");
      return { text, usage: usage("fake-drafting") };
    },
  };

  return { gateway, prompts, searchOptions, fetched };
}
