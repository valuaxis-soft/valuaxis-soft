import { NextResponse } from "next/server";
import { z } from "zod";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { AiAssistError } from "./ai-assist.service";
import { AiGatewayError } from "./ai-gateway";
import { comparableTypeSchema } from "@/features/valuations/calculation/market-schemas";
import { LISTING_MAX_COLUMNS, LISTING_TEXT_MAX } from "./listing-extraction";

/** Bytes of a request body: the listing or the data, with room for accents and JSON. */
export const AI_BODY_MAX_BYTES = 64_000;

/** The appraiser's own columns of the card, which the listing may fill: their key and their name. */
const listingColumnsSchema = z.array(z.object({ key: z.string().trim().min(1).max(80), label: z.string().trim().min(1).max(120) }))
  .max(LISTING_MAX_COLUMNS).default([]);

export const listingRequestSchema = z.object({
  text: z.string().max(LISTING_TEXT_MAX, `El anuncio es demasiado largo: pega hasta ${LISTING_TEXT_MAX.toLocaleString("es-MX")} caracteres.`),
  url: z.string().trim().max(1000).nullable().optional()
    .refine((value) => !value || /^https?:\/\//i.test(value), "La liga debe empezar con http:// o https://.")
    .transform((value) => value || null),
  // The market (or the machinery panel) the listing is for: kept with its count against the 25 with AI.
  type: comparableTypeSchema.nullable().optional(),
  target: z.enum(["market", "machinery"]).default("market"),
  columns: listingColumnsSchema,
});

/** «Leer la liga»: the link of the listing, the market (or the machinery panel) it is for, and the card's own columns. */
export const listingLinkRequestSchema = z.object({
  url: z.url({ protocol: /^https?$/, error: "La liga debe empezar con http:// o https://." }).trim().max(1000, "La liga es demasiado larga."),
  type: comparableTypeSchema,
  target: z.enum(["market", "machinery"]).default("market"),
  columns: listingColumnsSchema,
});

/** Failures of the assistance return their message; anything else is logged and hidden from the client. */
export function aiErrorResponse(context: string, error: unknown, fallbackMessage: string) {
  if (error instanceof AiAssistError) {
    const headers = error.retryAfterSeconds ? { "Retry-After": String(error.retryAfterSeconds) } : undefined;
    return NextResponse.json({ error: error.message }, { status: error.status, headers });
  }
  if (error instanceof AiGatewayError) return NextResponse.json({ error: error.message }, { status: error.status });
  return valuationErrorResponse(context, error, fallbackMessage);
}
