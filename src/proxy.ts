import { NextResponse, type NextRequest } from "next/server";
import { AUTH_PUBLIC_PATHS } from "@/features/auth/constants/auth.constants";
import { COOKIE_CONSENT_COOKIE, campaignSourcesAllowed, campaignTagIdsFrom, parseCookieChoice } from "@/features/legal/cookie-consent";
import { tutorialsEmbedEnabled } from "@/features/tutorials/tutorial-catalog";
import { sessionTokenOf } from "@/lib/auth/session-cookie";
import { buildPublicAppUrl, getPublicAppUrl } from "@/lib/public-url";
import { NONCE_HEADER, contentSecurityPolicy, createNonce, googleMapsPage, printedDocumentPage, tutorialsPage } from "@/security/headers/security-headers";
import { isSameOriginRequest } from "@/security/validation/origin";
import { safeRedirectPath } from "@/security/validation/redirect-safety";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Stripe's webhook is a cross-origin POST without cookies. Only this exact
 * path skips the origin check; its handler authenticates by signature.
 */
const STRIPE_WEBHOOK_PATH = "/api/stripe/webhook";

// The generated social images (app/opengraph-image.tsx, app/twitter-image.tsx)
// have no file extension, so the matcher does not skip them: crawlers fetch them
// without a session.
const publicPaths = [...AUTH_PUBLIC_PATHS, "/favicon.ico", "/api", "/opengraph-image", "/twitter-image"];

function isPublicPath(pathname: string) {
  return publicPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function allowedOrigins(request: NextRequest) {
  const origins = [request.nextUrl.origin];
  try {
    origins.push(getPublicAppUrl());
  } catch {
    // APP_URL missing in local tooling: the request's own origin still applies.
  }
  return origins;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // CSRF: API calls that change data must come from our own pages.
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    if (pathname === STRIPE_WEBHOOK_PATH && request.method === "POST") return NextResponse.next();
    const sameOrigin = isSameOriginRequest({
      method: request.method,
      origin: request.headers.get("origin"),
      secFetchSite: request.headers.get("sec-fetch-site"),
      allowedOrigins: allowedOrigins(request),
    });
    if (!sameOrigin) {
      return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
    }
    // Valuation ids are UUIDs: anything else is not found, instead of a database error.
    const valuationId = /^\/api\/avaluos\/([^/]+)/.exec(pathname)?.[1];
    if (valuationId !== undefined && !UUID.test(valuationId)) {
      return NextResponse.json({ error: "Avalúo no encontrado" }, { status: 404 });
    }
    return NextResponse.next();
  }

  const isProtected = !isPublicPath(pathname) && !pathname.startsWith("/_next");
  if (isProtected && !sessionTokenOf(request.cookies)) {
    const loginUrl = buildPublicAppUrl("/iniciar-sesion");
    loginUrl.searchParams.set("reason", "required");
    loginUrl.searchParams.set("redirectTo", safeRedirectPath(pathname));
    return NextResponse.redirect(loginUrl);
  }

  // Only the pages that render Google Maps get Google's sources in the CSP.
  // Meta's and Google's campaign tags, only where they may run: configured, not printed, not rejected.
  const campaignTags =
    !printedDocumentPage(pathname) &&
    campaignSourcesAllowed(
      campaignTagIdsFrom({ META_PIXEL_ID: process.env.META_PIXEL_ID, GOOGLE_TAG_ID: process.env.GOOGLE_TAG_ID }),
      parseCookieChoice(request.cookies.get(COOKIE_CONSENT_COOKIE)?.value),
    );
  // YouTube's frame, only on «Tutoriales» and only while its player is on.
  const tutorialVideos = tutorialsPage(pathname) && tutorialsEmbedEnabled(process.env.TUTORIALS_EMBED_ENABLED);
  return withContentSecurityPolicy(request, googleMapsPage(pathname), campaignTags, tutorialVideos);
}

/**
 * Pages get a per-request nonce. Next.js reads the CSP from the request headers
 * and applies the nonce to the scripts it renders.
 */
function withContentSecurityPolicy(request: NextRequest, googleMaps: boolean, campaignTags: boolean, tutorialVideos: boolean) {
  const nonce = createNonce();
  const policy = contentSecurityPolicy({
    development: process.env.NODE_ENV !== "production",
    nonce,
    googleMaps,
    campaignTags,
    tutorialVideos,
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  // For inline scripts the app renders itself (the theme script).
  requestHeaders.set(NONCE_HEADER, nonce);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)"],
};
