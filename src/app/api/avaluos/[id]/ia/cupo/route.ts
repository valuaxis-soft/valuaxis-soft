import { NextResponse } from "next/server";
import { aiErrorResponse } from "@/features/ai/ai-http";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { valuationAiQuota } from "@/features/valuations/comparable-search/web-search.service";
import { requireApiUser } from "@/security/guards/api-guard";

/**
 * The comparables obtained with AI in the valuation, of the 25 it may have
 * («Pegar anuncio» and «Buscar con IA» summed): the count the screen of the
 * comparables shows. Reads only; another organization's is not found.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/avaluos/[id]/ia/cupo">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.viewValuations);
    if (!auth.ok) return auth.response;
    const { id } = await params;
    return NextResponse.json({ data: await valuationAiQuota(id, auth.user) });
  } catch (error) {
    return aiErrorResponse("AI_QUOTA", error, "No se pudo leer cuántos comparables con IA lleva el avalúo.");
  }
}
