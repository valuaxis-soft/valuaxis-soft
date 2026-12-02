import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { ownStatusSchema, setValuationStatus } from "@/features/valuations/services/valuation-labels.service";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";

/** Gives the valuation one of the firm's statuses of the stage it is in; the stages change with the review and the conclusion. */
export async function PUT(request: Request, { params }: RouteContext<"/api/avaluos/[id]/estado">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request, ownStatusSchema);
    if (!body.ok) return body.response;
    const { id } = await params;
    return NextResponse.json({ data: await setValuationStatus(id, auth.user, body.data.status, request) });
  } catch (error) {
    return valuationErrorResponse("VALUATION_STATUS", error, "No se pudo cambiar el estado del avalúo.");
  }
}
