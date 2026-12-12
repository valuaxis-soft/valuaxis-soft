import { after, NextResponse } from "next/server";
import { valuationEditRefusal } from "@/features/edit-lock/edit-lock.service";
import { notifyLowCredits, notifyValuationEvent } from "@/features/notifications/notification-events";
import { notifyResponsible } from "@/features/notifications/valuation-notices";
import { auditValuation } from "@/features/valuations/services/valuation-audit";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { phoneRequiredToConcludeResponse } from "@/features/account/phone/phone-http";
import { accountSuspendedResponse } from "@/features/account/standing/account-standing-http";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { concludeValuation, ValuationWorkflowError } from "@/features/valuations/services/valuation-workflow.service";
import { payNowTerms } from "@/features/billing/pay-now.service";
import { PAY_NOW_CODES } from "@/features/billing/pay-now-rules";
import { z } from "zod";

/** The body is optional: `confirmCharge` once the user saw the price of concluding an expired trial valuation (policies v2, 2.3). */
const concludeBodySchema = z.object({ confirmCharge: z.boolean().optional() }).strict();

async function readConcludeBody(request: Request) {
  const text = await request.text().catch(() => "");
  if (!text.trim()) return { confirmCharge: false };
  try {
    const parsed = concludeBodySchema.safeParse(JSON.parse(text));
    return parsed.success ? { confirmCharge: parsed.data.confirmCharge === true } : null;
  } catch {
    return null;
  }
}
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

    const body = await readConcludeBody(request);
    if (!body) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });

    const { id } = await params;
    // A conclusion refused for a value outside the ±30 % is recorded there as a blocked attempt.
    let result: Awaited<ReturnType<typeof concludeValuation>>;
    try {
      result = await concludeValuation({ publicId: id, organizationId: auth.user.organizationId, user: auth.user, request, confirmExpiredTrialCharge: body.confirmCharge });
    } catch (error) {
      // The price to confirm (and whether this user can pay here) goes with the question.
      if (error instanceof ValuationWorkflowError && error.code === PAY_NOW_CODES.expiredTrial) {
        return NextResponse.json({ error: error.message, code: error.code, link: error.link, ...error.details, ...(await payNowTerms(auth.user)) }, { status: 409 });
      }
      throw error;
    }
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
