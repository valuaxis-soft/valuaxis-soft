import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { valuationEditRefusal } from "@/features/edit-lock/edit-lock.service";
import { conclusionSettingsSchema, conclusionViewQuerySchema } from "@/features/valuations/calculation/conclusion-schemas";
import { getConclusionCalculation, saveConclusionSettings } from "@/features/valuations/calculation/conclusion.service";
import { markedResponse, withSaveMark } from "@/features/valuations/services/save-marks.service";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";

/** Summary of the three approaches and the concluded value; `?excluidos=` reads it with the approaches the editor leaves out now. */
export async function GET(request: Request, { params }: RouteContext<"/api/avaluos/[id]/conclusion">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.viewValuations);
    if (!auth.ok) return auth.response;
    const excluded = conclusionViewQuerySchema.safeParse(new URL(request.url).searchParams.get("excluidos"));
    if (!excluded.success) return NextResponse.json({ error: "Enfoques excluidos inválidos." }, { status: 400 });
    const { id } = await params;
    return await markedResponse(() => getConclusionCalculation(id, auth.user.organizationId, { excluded: excluded.data }), { publicId: id, organizationId: auth.user.organizationId, key: "CONCLUSION" });
  } catch (error) {
    return valuationErrorResponse("CONCLUSION_GET", error, "No se pudo cargar la conclusión.");
  }
}

export async function PUT(request: Request, { params }: RouteContext<"/api/avaluos/[id]/conclusion">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const held = await valuationEditRefusal(request, params, auth.user);
    if (held) return held;
    const body = await readJsonBody(request, conclusionSettingsSchema);
    if (!body.ok) return body.response;
    const { id } = await params;
    return await withSaveMark({ request, publicId: id, user: auth.user, key: "CONCLUSION" }, async () => {
      await saveConclusionSettings(id, auth.user, body.data);
      return NextResponse.json({ data: await getConclusionCalculation(id, auth.user.organizationId, { excluded: body.data.excluded }) });
    });
  } catch (error) {
    return valuationErrorResponse("CONCLUSION_SAVE", error, "No se pudo guardar la conclusión.");
  }
}
