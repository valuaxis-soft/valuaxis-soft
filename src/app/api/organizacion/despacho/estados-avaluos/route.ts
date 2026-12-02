import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { saveValuationStatuses } from "@/features/firm/valuation-display.service";
import { statusesSchema } from "@/features/firm/valuation-statuses";
import { internalError, readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";

/** The firm's statuses: names, colors, order, hidden ones and its own inside each stage; only the administrator (Despacho). */
export async function PUT(request: Request) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.manageUsers);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request, statusesSchema);
    if (!body.ok) return body.response;
    return NextResponse.json({ data: await saveValuationStatuses(auth.user, body.data.statuses) });
  } catch (error) {
    return internalError("VALUATION_STATUSES_SAVE", error, "No se pudieron guardar los estados.");
  }
}
