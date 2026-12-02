import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { getFirmDocumentTypography, saveFirmDocumentTypography } from "@/features/firm/document-typography.service";
import { firmDocumentTypographySchema } from "@/features/firm/firm-schemas";
import { internalError, readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";

/** The firm's letter of the dictamen, for everyone who opens a valuation («Usar la del despacho»). */
export async function GET() {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.viewValuations);
    if (!auth.ok) return auth.response;
    return NextResponse.json({ data: await getFirmDocumentTypography(auth.user.organizationId) });
  } catch (error) {
    return internalError("FIRM_DOCUMENT_TYPOGRAPHY_GET", error, "No se pudo cargar la letra del dictamen.");
  }
}

/** Only the administrator changes it (Despacho). */
export async function PUT(request: Request) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.manageUsers);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request, firmDocumentTypographySchema);
    if (!body.ok) return body.response;
    return NextResponse.json({ data: await saveFirmDocumentTypography(auth.user, body.data.typography) });
  } catch (error) {
    return internalError("FIRM_DOCUMENT_TYPOGRAPHY_SAVE", error, "No se pudo guardar la letra del dictamen.");
  }
}
