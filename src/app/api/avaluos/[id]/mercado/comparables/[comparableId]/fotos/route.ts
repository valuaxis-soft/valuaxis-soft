import { NextResponse } from "next/server";
import { z } from "zod";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { valuationEditRefusal } from "@/features/edit-lock/edit-lock.service";
import { UploadError } from "@/features/files/services/upload";
import { comparableMainPhotoSchema, comparablePhotoFramingSchema, comparableTypeSchema } from "@/features/valuations/calculation/market-schemas";
import { addComparablePhoto, getMarketCalculation, removeComparablePhoto, setComparableMainPhoto, setComparablePhotoFraming } from "@/features/valuations/calculation/market.service";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";
import { uploadRateLimitResponse } from "@/security/rate-limit/upload-limit";

type Context = RouteContext<"/api/avaluos/[id]/mercado/comparables/[comparableId]/fotos">;

export async function POST(request: Request, { params }: Context) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const held = await valuationEditRefusal(request, params, auth.user);
    if (held) return held;
    const limited = uploadRateLimitResponse(auth.user.id);
    if (limited) return limited;
    const url = new URL(request.url);
    const type = comparableTypeSchema.safeParse(url.searchParams.get("tipo"));
    if (!type.success) return NextResponse.json({ error: "Tipo de comparable inválido" }, { status: 400 });
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "No se envió ninguna fotografía." }, { status: 400 });
    const { id, comparableId } = await params;
    await addComparablePhoto(id, auth.user, comparableId, file);
    return NextResponse.json({ data: await getMarketCalculation(id, auth.user.organizationId, type.data) }, { status: 201 });
  } catch (error) {
    if (error instanceof UploadError) return NextResponse.json({ error: error.message, code: error.code }, { status: 400 });
    return valuationErrorResponse("COMPARABLE_PHOTO", error, "No se pudo subir la fotografía.");
  }
}

/** «Encuadre» and «Zoom» of one photo, as it prints in the dictamen's annex; or (video 8.14) which photo is the main one. */
export async function PATCH(request: Request, { params }: Context) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const held = await valuationEditRefusal(request, params, auth.user);
    if (held) return held;
    const type = comparableTypeSchema.safeParse(new URL(request.url).searchParams.get("tipo"));
    if (!type.success) return NextResponse.json({ error: "Tipo de comparable inválido" }, { status: 400 });
    const body = await readJsonBody(request, z.union([comparableMainPhotoSchema, comparablePhotoFramingSchema]));
    if (!body.ok) return body.response;
    const { id, comparableId } = await params;
    if ("main" in body.data) await setComparableMainPhoto(id, auth.user, comparableId, body.data.photoId);
    else await setComparablePhotoFraming(id, auth.user, comparableId, body.data.photoId, body.data.framing);
    return NextResponse.json({ data: await getMarketCalculation(id, auth.user.organizationId, type.data) });
  } catch (error) {
    return valuationErrorResponse("COMPARABLE_PHOTO_FRAMING", error, "No se pudo guardar el encuadre de la fotografía.");
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const held = await valuationEditRefusal(request, params, auth.user);
    if (held) return held;
    const url = new URL(request.url);
    const type = comparableTypeSchema.safeParse(url.searchParams.get("tipo"));
    const photoId = url.searchParams.get("fotoId");
    if (!type.success || !photoId) return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
    const { id, comparableId } = await params;
    await removeComparablePhoto(id, auth.user, comparableId, photoId);
    return NextResponse.json({ data: await getMarketCalculation(id, auth.user.organizationId, type.data) });
  } catch (error) {
    return valuationErrorResponse("COMPARABLE_PHOTO_DELETE", error, "No se pudo quitar la fotografía.");
  }
}
