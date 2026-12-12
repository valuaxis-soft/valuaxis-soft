/**
 * What the assisted features of «Pegar anuncio» share: they run only for a
 * valuation of the user's organization that is not concluded, and they return
 * a proposal: nothing here writes to the valuation. What is recorded of each call is who
 * made it and what it cost, never the text sent or received.
 */
import type { AuthUser } from "@/features/auth/model";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { findValuation } from "@/features/valuations/calculation/access";
import { ValuationWorkflowError } from "@/features/valuations/services/valuation-workflow/errors";
import { prisma } from "@/infrastructure/database/prisma-client";
import { consumeAiRateLimit } from "@/security/rate-limit/ai-limit";
import { AiGatewayError, type AiGateway, type AiUsage } from "./ai-gateway";
import { getAiGateway } from "./ai-gateway-provider";
import { extractListing, type ListingColumn } from "./listing-extraction";

export const AI_NOT_ENABLED = "La asistencia con IA no está habilitada en esta instalación.";

/** Twice an answer that could not be read: what the appraiser can do, in words. */
export const LISTING_UNREADABLE = "No se pudieron leer los datos de este anuncio en este intento. Vuelve a intentarlo en un momento; "
  + "si sigue sin leerse, pega solo la parte del anuncio con sus datos (precio, superficies, ubicación) o captúralos a mano.";

/** A failure of the assisted features the user can read, with its HTTP status. */
export class AiAssistError extends Error {
  constructor(message: string, readonly status: 422 | 429 | 503, readonly retryAfterSeconds?: number) {
    super(message);
    this.name = "AiAssistError";
  }
}

export type AiFeature = "LISTING_EXTRACT" | "LISTING_LINK";
export type RequestOrigin = { ip: string | null; userAgent: string | null };

/** Not found for another organization's valuation; a concluded one is not assisted. */
export async function assertEditableValuation(publicId: string, user: Pick<AuthUser, "organizationId">) {
  const avaluo = await findValuation(prisma, publicId, user.organizationId);
  if (avaluo.BBloqueado) throw new ValuationWorkflowError("El avalúo está concluido; reábrelo para editarlo.", 409);
}

/** The provider, once the call is allowed: enabled, and within the limits of the user and the firm. */
export async function gatewayFor(user: Pick<AuthUser, "id" | "organizationId">): Promise<AiGateway> {
  const gateway = await getAiGateway();
  if (!gateway) throw new AiAssistError(AI_NOT_ENABLED, 503);
  const limit = consumeAiRateLimit(user);
  if (!limit.allowed) {
    throw new AiAssistError("Llegaste al límite de solicitudes de IA por ahora. Espera un momento antes de volver a intentarlo.", 429, limit.retryAfterSeconds);
  }
  return gateway;
}

const total = (usage: AiUsage[], key: "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens") =>
  usage.reduce((sum, item) => sum + item[key], 0);

/** Who used which feature and what it cost. Sizes and counts only: no pasted text, no data, no answer. */
export function recordUsage(input: {
  feature: AiFeature;
  publicId: string;
  user: Pick<AuthUser, "id" | "organizationId">;
  origin: RequestOrigin;
  usage: AiUsage[];
  result: "EXITOSO" | "RECHAZADO";
  detail: Record<string, number>;
}) {
  if (!input.usage.length) return Promise.resolve(null);
  return recordAuditEvent({
    typeKey: "EXPORTACION",
    organizationId: input.user.organizationId,
    userId: input.user.id,
    entity: "Avaluo",
    entityId: input.publicId,
    action: `AI_${input.feature}`,
    result: input.result,
    ip: input.origin.ip,
    userAgent: input.origin.userAgent,
    metadata: {
      model: input.usage[0].model,
      calls: input.usage.length,
      inputTokens: total(input.usage, "inputTokens"),
      outputTokens: total(input.usage, "outputTokens"),
      cacheReadTokens: total(input.usage, "cacheReadTokens"),
      cacheWriteTokens: total(input.usage, "cacheWriteTokens"),
      ...input.detail,
    },
  });
}

export function logFailure(feature: AiFeature, error: unknown) {
  if (error instanceof AiGatewayError) console.warn(`[AI] ${feature} failed: ${error.kind}`);
}

/**
 * The facts of a listing as text, read and verified: an answer that came cut
 * or unreadable is asked once more (pasting the same listing again failed now
 * and then, V8.12); twice is an error the appraiser can act on.
 */
export async function extractListingOnce(gateway: AiGateway, input: { text: string; url: string | null; columns?: readonly ListingColumn[] }) {
  return extractListing(gateway, input).catch((error: unknown) => {
    if (!(error instanceof AiGatewayError && error.kind === "invalid_output")) throw error;
    return extractListing(gateway, input).catch((again: unknown) => {
      if (again instanceof AiGatewayError && again.kind === "invalid_output") throw new AiAssistError(LISTING_UNREADABLE, 422);
      throw again;
    });
  });
}
