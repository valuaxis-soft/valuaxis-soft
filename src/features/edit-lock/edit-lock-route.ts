import { NextResponse } from "next/server";

import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { internalError, readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";
import { editLockRequestSchema, type EditLockObject } from "./edit-lock";
import { canReleaseEditLock, editLockAction } from "./edit-lock.service";

/** POST …/candado: enters, goes on here, beats, leaves, or lets go of somebody else's (who administers the firm). */
export async function handleEditLock(object: EditLockObject, request: Request, params: Promise<{ id: string }>) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request, editLockRequestSchema);
    if (!body.ok) return body.response;
    if (body.data.action === "liberar" && !canReleaseEditLock(auth.user)) {
      return NextResponse.json({ error: "Solo un administrador del despacho puede liberarlo." }, { status: 403 });
    }
    const { id } = await params;
    return NextResponse.json({ data: await editLockAction({ object, id }, auth.user, body.data, request) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return internalError("EDIT_LOCK", error, "No se pudo revisar quién está dentro.");
  }
}
