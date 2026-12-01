import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { getValuationDisplay, saveValuationIdentity } from "@/features/firm/valuation-display.service";
import { identitySchema } from "@/features/firm/valuation-identity";
import { internalError, readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";

/** How the firm's valuations are named and its statuses, for everyone who works on them. */
export async function GET() {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.viewValuations);
    if (!auth.ok) return auth.response;
    return NextResponse.json({ data: await getValuationDisplay(auth.user.organizationId) });
  } catch (error) {
    return internalError("VALUATION_DISPLAY_GET", error, "No se pudo cargar cómo se ven los avalúos.");
  }
}

/** Which data name a valuation, in order; only the administrator (Despacho). */
export async function PUT(request: Request) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.manageUsers);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request, identitySchema);
    if (!body.ok) return body.response;
    return NextResponse.json({ data: await saveValuationIdentity(auth.user, body.data.parts) });
  } catch (error) {
    return internalError("VALUATION_IDENTITY_SAVE", error, "No se pudo guardar cómo se identifican los avalúos.");
  }
}
