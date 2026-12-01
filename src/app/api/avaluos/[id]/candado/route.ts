import { handleEditLock } from "@/features/edit-lock/edit-lock-route";

/** One person editing a valuation at a time (src/features/edit-lock). */
export async function POST(request: Request, { params }: RouteContext<"/api/avaluos/[id]/candado">) {
  return handleEditLock("AVALUO", request, params);
}
