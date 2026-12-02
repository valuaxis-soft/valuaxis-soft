import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { ownNameSchema } from "@/features/firm/valuation-identity";
import { setValuationOwnName } from "@/features/valuations/services/valuation-labels.service";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";

/** «Nombre para ubicarlo» of a valuation: how the firm finds it in its lists. Not printed, so it also changes on a concluded one. */
export async function PUT(request: Request, { params }: RouteContext<"/api/avaluos/[id]/nombre">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request, ownNameSchema);
    if (!body.ok) return body.response;
    const { id } = await params;
    return NextResponse.json({ data: await setValuationOwnName(id, auth.user, body.data.name, request) });
  } catch (error) {
    return valuationErrorResponse("VALUATION_OWN_NAME", error, "No se pudo guardar el nombre del avalúo.");
  }
}
