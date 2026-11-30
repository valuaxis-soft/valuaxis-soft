import { NextResponse } from "next/server";

import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { parseSearch } from "@/features/dashboard/valuation-list-params";
import { searchValuations } from "@/features/valuations/repositories/valuation-list.repository";
import { internalError, tooManyRequests } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";
import { rateLimits } from "@/security/rate-limit/rate-limiter";

/**
 * `?q=`: the valuations «Buscar o ir a…» offers while a folio, a title, a
 * client or an address is typed, the one with that exact folio first. Only
 * reads, only the user's firm, never the trash.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.viewValuations);
    if (!auth.ok) return auth.response;
    const limit = rateLimits.valuationSearch.consume(`valuation-search:${auth.user.id}`);
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);
    const query = parseSearch(new URL(request.url).searchParams.get("q") ?? undefined);
    return NextResponse.json({ data: query.length < 2 ? [] : await searchValuations(auth.user.organizationId, query) });
  } catch (error) {
    return internalError("VALUATIONS_SEARCH", error, "No se pudieron buscar los avalúos.");
  }
}
