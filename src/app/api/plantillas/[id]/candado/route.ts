import { handleEditLock } from "@/features/edit-lock/edit-lock-route";

/** One person editing a template at a time (src/features/edit-lock). */
export async function POST(request: Request, { params }: RouteContext<"/api/plantillas/[id]/candado">) {
  return handleEditLock("PLANTILLA", request, params);
}
