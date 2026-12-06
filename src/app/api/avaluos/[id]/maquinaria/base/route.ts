import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { machineryBaseQuerySchema, searchMachineryBase } from "@/features/valuations/comparable-search/machinery-base-search";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { requireApiUser } from "@/security/guards/api-guard";

/**
 * «Buscar comparables» › «En la base del despacho» of the machinery panel
 * (video 9.17, 04:23: «¿cómo encuentro los de mi despacho?»): the cards of
 * machinery and vehicles of the firm's base, by words (brand, model, kind, ID
 * «C-00123»), operation, kind of good, brand, year from and to, and page. Real estate never shows here. Reading the
 * valuation is enough, as with the search of the markets.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/avaluos/[id]/maquinaria/base">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.viewValuations);
    if (!auth.ok) return auth.response;
    const { id } = await params;
    const query = machineryBaseQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return NextResponse.json({ error: query.error.issues[0]?.message ?? "Filtros inválidos." }, { status: 400 });
    const page = await searchMachineryBase(id, auth.user, query.data);
    return NextResponse.json({ data: page });
  } catch (error) {
    return valuationErrorResponse("MACHINERY_BASE_SEARCH", error, "No se pudo buscar en la base del despacho.");
  }
}
