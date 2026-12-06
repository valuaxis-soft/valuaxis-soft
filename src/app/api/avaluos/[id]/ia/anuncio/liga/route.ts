import { NextResponse } from "next/server";
import { AI_BODY_MAX_BYTES, aiErrorResponse, listingLinkRequestSchema } from "@/features/ai/ai-http";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { readListingFromLink } from "@/features/valuations/comparable-search/listing-link.service";
import { readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";
import { clientIp } from "@/security/rate-limit/rate-limiter";

/**
 * «Pegar anuncio» with its link only (R6): the AI provider opens the page and
 * its listing is read as a pasted one, each value with its fragment. Nothing
 * is saved but the count against the 25 listings with AI of the valuation.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/avaluos/[id]/ia/anuncio/liga">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request, listingLinkRequestSchema, { maxBytes: AI_BODY_MAX_BYTES });
    if (!body.ok) return body.response;
    const { id } = await params;
    const reading = await readListingFromLink(id, auth.user, body.data, {
      ip: clientIp(request.headers),
      userAgent: request.headers.get("user-agent"),
    });
    return NextResponse.json({ data: reading });
  } catch (error) {
    return aiErrorResponse("AI_LISTING_LINK", error, "No se pudo leer la liga del anuncio por una falla del sistema. Vuelve a intentarlo; si se repite, envíanos este código.");
  }
}
