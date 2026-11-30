import { after, NextResponse, type NextRequest } from "next/server";
import { completeGoogleOAuth, OAuthFlowError } from "@/features/auth/services/google-oauth.service";
import { notifyMemberJoined } from "@/features/notifications/notification-events";
import { buildPublicAppUrl } from "@/lib/public-url";
import { safeRedirectPath } from "@/security/validation/redirect-safety";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const result = await completeGoogleOAuth({
      request,
      code: request.nextUrl.searchParams.get("code"),
      state: request.nextUrl.searchParams.get("state"),
      providerError: request.nextUrl.searchParams.get("error"),
    });

    const { joined } = result;
    // The team's administrators see in the app that someone joined.
    if (joined) after(() => notifyMemberJoined(joined.organizationId, joined.userId));
    return NextResponse.redirect(buildPublicAppUrl(safeRedirectPath(result.redirectTo)));
  } catch (error) {
    const code = error instanceof OAuthFlowError ? error.code : "oauth_unknown_error";
    return NextResponse.redirect(buildPublicAppUrl(`/oauth/resultado?error=${encodeURIComponent(code)}`));
  }
}
