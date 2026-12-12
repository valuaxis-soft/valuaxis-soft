import { after, NextResponse } from "next/server";
import { valuationEditRefusal } from "@/features/edit-lock/edit-lock.service";
import { notifyLowCredits, notifyValuationEvent } from "@/features/notifications/notification-events";
import { notifyResponsible } from "@/features/notifications/valuation-notices";
import { auditValuation } from "@/features/valuations/services/valuation-audit";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { phoneRequiredToConcludeResponse } from "@/features/account/phone/phone-http";
import { accountSuspendedResponse } from "@/features/account/standing/account-standing-http";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { concludeValuation } from "@/features/valuations/services/valuation-workflow.service";
import { requireApiUser } from "@/security/guards/api-guard";

export async function POST(request: Request, { params }: RouteContext<"/api/avaluos/[id]/conclude">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.concludeValuations);
    if (!auth.ok) return auth.response;
    const held = await valuationEditRefusal(request, params, auth.user);
    if (held) return held;
    const suspended = await accountSuspendedResponse(auth.user.id);
    if (suspended) return suspended;
    const phoneRequired = await phoneRequiredToConcludeResponse(auth.user.id);
    if (phoneRequired) return phoneRequired;

    const { id } = await params;
    // A conclusion refused for a value outside the ±30 % is recorded there as a blocked attempt.
    const result = await concludeValuation({ publicId: id, organizationId: auth.user.organizationId, user: auth.user, request });
    await auditValuation({ action: "CONCLUDE", user: auth.user, valuationPublicId: id, request });
    // Tell the responsible appraiser when someone else concluded their valuation.
    after(() => notifyResponsible("concluido", id, auth.user));
    // In the app: the responsible and the creator, and whoever sees the billing when few credits are left.
    if (!("alreadyConcluded" in result)) {
      after(async () => {
        await notifyValuationEvent("concluido", id, auth.user);
        await notifyLowCredits(auth.user.organizationId);
      });
    }
    return NextResponse.json({ data: result });
  } catch (error) {
    return valuationErrorResponse("VALUATION_CONCLUDE", error, "No se pudo concluir el avalúo.");
  }
}
