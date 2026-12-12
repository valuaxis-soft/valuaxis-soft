/**
 * The cookie notice of the integral privacy notice, 9.1: the campaign
 * measurement tags (Meta's pixel and Google's tags) only run after the user
 * accepts them in the banner, and «Preferencias de cookies» changes the choice
 * at any time. Pure: the proxy, the root layout and the browser share it.
 *
 * The tag ids are runtime variables (META_PIXEL_ID, GOOGLE_TAG_ID), like the
 * Maps browser key: the image is built without production.env. Without any id
 * there is nothing to accept, so no banner and no tag.
 */

/** First-party, technical: remembers the choice so the banner is not asked again. */
export const COOKIE_CONSENT_COOKIE = "valuaxis_cookies";
export const COOKIE_CONSENT_MAX_AGE_DAYS = 180;

export type CookieChoice = "aceptadas" | "rechazadas";

export function parseCookieChoice(value: string | null | undefined): CookieChoice | null {
  return value === "aceptadas" || value === "rechazadas" ? value : null;
}

/** The value for `document.cookie`: the whole site, half a year, never sent to anyone else. */
export function cookieChoiceAssignment(choice: CookieChoice, options: { secure: boolean }) {
  const maxAge = COOKIE_CONSENT_MAX_AGE_DAYS * 24 * 60 * 60;
  return `${COOKIE_CONSENT_COOKIE}=${choice}; Path=/; Max-Age=${maxAge}; SameSite=Lax${options.secure ? "; Secure" : ""}`;
}

/** The choice stored in a `document.cookie` string. */
export function cookieChoiceFromCookieString(cookies: string): CookieChoice | null {
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === COOKIE_CONSENT_COOKIE) return parseCookieChoice(rest.join("="));
  }
  return null;
}

export type CampaignTagIds = { metaPixelId: string | null; googleTagIds: string[] };

const META_PIXEL_ID = /^\d{6,20}$/;
const GOOGLE_TAG_ID = /^(?:G|AW|GT|DC)-[A-Z0-9]{4,20}$/;

export const isMetaPixelId = (value: string) => META_PIXEL_ID.test(value);
export const isGoogleTagId = (value: string) => GOOGLE_TAG_ID.test(value);

/**
 * The configured tags, or null when there is none. GOOGLE_TAG_ID may list
 * several ids (a Google Analytics stream and a Google Ads account), comma-separated.
 */
export function campaignTagIdsFrom(env: { META_PIXEL_ID?: string; GOOGLE_TAG_ID?: string }): CampaignTagIds | null {
  const meta = env.META_PIXEL_ID?.trim() ?? "";
  const metaPixelId = isMetaPixelId(meta) ? meta : null;
  const googleTagIds = (env.GOOGLE_TAG_ID ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(isGoogleTagId);
  return metaPixelId || googleTagIds.length ? { metaPixelId, googleTagIds } : null;
}

/**
 * Whether a page's CSP lets Meta and Google in. Only with tags configured and
 * not after a «Rechazar»: before any choice the page may still be accepted
 * without a reload. Nothing is loaded by this alone; the banner decides.
 */
export function campaignSourcesAllowed(ids: CampaignTagIds | null, choice: CookieChoice | null) {
  return ids !== null && choice !== "rechazadas";
}

/**
 * Query parameters that carry a secret or a payment reference: a page whose
 * address has one loads no tag and reports no visit, because Meta's pixel
 * sends the whole address (a password reset link, an invitation, a Stripe session).
 */
const PRIVATE_PARAMETERS = ["token", "invitacion", "session_id", "code", "state"];

export function addressIsPrivate(search: string) {
  const params = new URLSearchParams(search);
  return PRIVATE_PARAMETERS.some((name) => params.has(name));
}

/** Added to an address after a sign-up completes, so the next page reports it once. */
export const REGISTRATION_COMPLETED_PARAMETER = "registro";
export const REGISTRATION_COMPLETED_VALUE = "completo";

export function withRegistrationCompleted(path: string) {
  const [pathname, search = ""] = path.split("?");
  const params = new URLSearchParams(search);
  params.set(REGISTRATION_COMPLETED_PARAMETER, REGISTRATION_COMPLETED_VALUE);
  return `${pathname}?${params.toString()}`;
}
