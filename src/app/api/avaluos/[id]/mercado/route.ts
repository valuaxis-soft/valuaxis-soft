import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { valuationEditRefusal } from "@/features/edit-lock/edit-lock.service";
import { comparableTypeSchema, marketSettingsSchema } from "@/features/valuations/calculation/market-schemas";
import { deleteMarket, getMarketCalculation, saveMarketSettings } from "@/features/valuations/calculation/market.service";
import { markedResponse, withSaveMark } from "@/features/valuations/services/save-marks.service";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";

/** Comparables and market approach settings of one comparable type (?tipo=TERRENO_VENTA). */
export async function GET(request: Request, { params }: RouteContext<"/api/avaluos/[id]/mercado">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.viewValuations);
    if (!auth.ok) return auth.response;
    const type = comparableTypeSchema.safeParse(new URL(request.url).searchParams.get("tipo"));
    if (!type.success) return NextResponse.json({ error: "Tipo de comparable inválido" }, { status: 400 });
    const { id } = await params;
    return await markedResponse(() => getMarketCalculation(id, auth.user.organizationId, type.data), { publicId: id, organizationId: auth.user.organizationId, key: `MERCADO:${type.data}` });
  } catch (error) {
    return valuationErrorResponse("MARKET_GET", error, "No se pudo cargar el enfoque de mercado.");
  }
}

export async function PUT(request: Request, { params }: RouteContext<"/api/avaluos/[id]/mercado">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const held = await valuationEditRefusal(request, params, auth.user);
    if (held) return held;
    const body = await readJsonBody(request, marketSettingsSchema);
    if (!body.ok) return body.response;
    const { id } = await params;
    return await withSaveMark({ request, publicId: id, user: auth.user, key: `MERCADO:${body.data.comparableType}` }, async () => {
      await saveMarketSettings(id, auth.user, body.data);
      return NextResponse.json({ data: await getMarketCalculation(id, auth.user.organizationId, body.data.comparableType) });
    });
  } catch (error) {
    return valuationErrorResponse("MARKET_SETTINGS", error, "No se pudo guardar el enfoque de mercado.");
  }
}

/** Takes a market out of the valuation with its settings; its comparables wait aside for an undo (`mercado/restaurar`). */
export async function DELETE(request: Request, { params }: RouteContext<"/api/avaluos/[id]/mercado">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const held = await valuationEditRefusal(request, params, auth.user);
    if (held) return held;
    const type = comparableTypeSchema.safeParse(new URL(request.url).searchParams.get("tipo"));
    if (!type.success) return NextResponse.json({ error: "Tipo de comparable inválido" }, { status: 400 });
    const { id } = await params;
    const { comparableIds } = await deleteMarket(id, auth.user, type.data);
    return NextResponse.json({ data: { deleted: true, comparableIds } });
  } catch (error) {
    return valuationErrorResponse("MARKET_DELETE", error, "No se pudo quitar el mercado.");
  }
}
