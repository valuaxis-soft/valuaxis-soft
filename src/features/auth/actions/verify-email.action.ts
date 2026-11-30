"use server";

import { after } from "next/server";
import { notifyMemberJoined } from "@/features/notifications/notification-events";
import { joinInvitedTeam } from "@/features/team/team.service";
import { findInvitedOrganization } from "../repositories/user.repository";
import type { ActionResult } from "../types/auth.types";
import { authErrorMessages, authErrorSeverity } from "../constants/auth-errors";
import { consumeEmailVerificationToken } from "../services/email-verification.service";

/** The firm the account entered on confirming, when it signed up from an invitation; `missed` when that invitation was no longer there. */
export type VerifiedEmail = { joined: { organizationName: string; roleLabel: string } | null; missed: boolean };
export type VerifyEmailActionState = ActionResult<VerifiedEmail> | null;

/**
 * Consumes the verification token only when the user submits the form. Opening
 * the link is a GET that changes nothing, so mail scanners that prefetch links
 * cannot spend the token.
 */
export async function verifyEmailAction(_state: VerifyEmailActionState, formData: FormData): Promise<ActionResult<VerifiedEmail>> {
  const token = formData.get("token");
  const verified = typeof token === "string" && token.length > 0 && token.length <= 200
    ? await consumeEmailVerificationToken(token)
    : null;
  if (!verified) {
    return {
      ok: false,
      code: "INVALID_OR_EXPIRED_TOKEN",
      message: authErrorMessages.INVALID_OR_EXPIRED_TOKEN,
      severity: authErrorSeverity.INVALID_OR_EXPIRED_TOKEN,
    };
  }

  const { userId } = verified;
  const invited = await findInvitedOrganization(userId);
  if (!invited) return { ok: true, data: { joined: null, missed: false } };
  // The email is verified by now: a failure here leaves the invitation on the dashboard, it does not undo that.
  const joined = await joinInvitedTeam(userId, invited).catch((error: unknown) => {
    console.error("[VERIFY_EMAIL] Could not join the invited team", error);
    return null;
  });
  if (joined) after(() => notifyMemberJoined(joined.organizationId, userId));
  return {
    ok: true,
    data: { joined: joined ? { organizationName: joined.organizationName, roleLabel: joined.roleLabel } : null, missed: !joined },
  };
}
