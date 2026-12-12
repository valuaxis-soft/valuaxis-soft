/**
 * Meta's pixel and Google's tags (integral privacy notice, 9.1). The only
 * place that writes their scripts into the page or calls them: nothing here
 * runs until the cookie banner says «Aceptar» (CookieConsent). They measure
 * the page visits and three standard events, nothing else: Meta's automatic
 * events are off, and a page whose address carries a secret loads nothing.
 */
import { cookieChoiceFromCookieString, type CampaignTagIds } from "./cookie-consent";

export const META_PIXEL_SCRIPT = "https://connect.facebook.net/en_US/fbevents.js";
export const googleTagScript = (id: string) => `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;

/** The standard events of the notice: sign-up completed, payment started, payment completed. */
export type CampaignConversion = "CompleteRegistration" | "InitiateCheckout" | "Purchase";

/** Google's names of the same events (Google Analytics 4 recommended events). */
const GOOGLE_EVENT: Record<CampaignConversion, string> = {
  CompleteRegistration: "sign_up",
  InitiateCheckout: "begin_checkout",
  Purchase: "purchase",
};

type Queue = { (...args: unknown[]): void; queue?: unknown[]; callMethod?: (...args: unknown[]) => void; push?: unknown; loaded?: boolean; version?: string; disablePushState?: boolean };
type TagWindow = { fbq?: Queue; _fbq?: Queue; dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; location: { href: string; pathname: string }; isSecureContext?: boolean };
type TagDocument = Pick<Document, "createElement" | "title" | "cookie"> & { head: Pick<HTMLHeadElement, "appendChild"> };
export type TagHost = { window: TagWindow; document: TagDocument };

const browserHost = (): TagHost => ({ window: window as unknown as TagWindow, document });

let active: CampaignTagIds | null = null;
let pending: Array<{ event: CampaignConversion; params: ConversionParams }> = [];

type ConversionParams = { value?: number; currency?: string };

/**
 * Writes the tags into the page once. The caller checked the choice; this
 * checks it again, so no path loads them without «Aceptar».
 */
export function loadCampaignTags(ids: CampaignTagIds, options: { nonce?: string; host?: TagHost } = {}): boolean {
  const host = options.host ?? browserHost();
  if (active) return false;
  if (cookieChoiceFromCookieString(host.document.cookie) !== "aceptadas") return false;
  const { window: win, document: doc } = host;

  if (ids.metaPixelId) {
    // Meta's standard base code, without its inline script: calls queue until fbevents.js runs them.
    const fbq = function () {
      // Meta's fbevents.js reads `arguments` objects from the queue, as its snippet pushes them.
      // eslint-disable-next-line prefer-rest-params
      const args = arguments;
      if (fbq.callMethod) fbq.callMethod(...Array.from(args));
      else fbq.queue!.push(args);
    } as Queue;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    // The app reports its own page views; the pixel must not add one per history change.
    fbq.disablePushState = true;
    win.fbq = fbq;
    if (!win._fbq) win._fbq = fbq;
    // No automatic events (button clicks, page metadata): only what the notice lists.
    fbq("set", "autoConfig", false, ids.metaPixelId);
    fbq("init", ids.metaPixelId);
    appendScript(doc, META_PIXEL_SCRIPT, options.nonce);
  }

  if (ids.googleTagIds.length) {
    win.dataLayer = win.dataLayer ?? [];
    // gtag.js reads `arguments` objects from the data layer, as Google's snippet pushes them.
    win.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      win.dataLayer!.push(arguments);
    };
    win.gtag("js", new Date());
    for (const id of ids.googleTagIds) win.gtag("config", id, { send_page_view: false });
    appendScript(doc, googleTagScript(ids.googleTagIds[0]), options.nonce);
  }

  active = ids;
  const queued = pending;
  pending = [];
  for (const item of queued) send(win, item.event, item.params);
  return true;
}

function appendScript(doc: TagDocument, src: string, nonce: string | undefined) {
  const script = doc.createElement("script");
  script.async = true;
  script.src = src;
  if (nonce) script.nonce = nonce;
  doc.head.appendChild(script);
}

/** A page view, after the tags were loaded; the address goes without its query. */
export function trackCampaignPageView(host: TagHost = browserHost()) {
  if (!active) return;
  const { window: win, document: doc } = host;
  win.fbq?.("track", "PageView");
  const location = new URL(win.location.href);
  win.gtag?.("event", "page_view", { page_location: `${location.origin}${location.pathname}`, page_title: doc.title });
}

/**
 * One of the standard events. Without «Aceptar» it is dropped; accepted but
 * not loaded yet (the event fires before the banner's effect), it waits for
 * the tags.
 */
export function trackCampaignConversion(event: CampaignConversion, params: ConversionParams = {}, host: TagHost = browserHost()) {
  if (cookieChoiceFromCookieString(host.document.cookie) !== "aceptadas") return;
  if (!active) {
    pending.push({ event, params });
    return;
  }
  send(host.window, event, params);
}

function send(win: TagWindow, event: CampaignConversion, params: ConversionParams) {
  const data = params.value !== undefined ? { value: params.value, currency: params.currency ?? "MXN" } : params.currency ? { currency: params.currency } : {};
  win.fbq?.("track", event, data);
  win.gtag?.("event", GOOGLE_EVENT[event], data);
}

/** Whether the tags run in this page (a «Rechazar» after it reloads the page). */
export const campaignTagsActive = () => active !== null;

/**
 * The cookies Meta and Google set in this site (_fbp, _fbc, _ga, _ga_<id>,
 * _gcl_*): erased on «Rechazar». gtag writes them on the registrable domain,
 * so the parent domains are tried too.
 */
export function eraseCampaignCookies(host: TagHost = browserHost()) {
  const { document: doc } = host;
  const hostname = new URL(host.window.location.href).hostname;
  const labels = hostname.split(".");
  const domains = [""];
  for (let start = 0; start < labels.length - 1; start += 1) domains.push(`; Domain=.${labels.slice(start).join(".")}`);
  for (const part of doc.cookie.split(";")) {
    const name = part.trim().split("=")[0];
    if (!/^(?:_fbp|_fbc|_ga|_ga_[A-Z0-9]+|_gid|_gcl_[a-z]+)$/.test(name)) continue;
    for (const domain of domains) doc.cookie = `${name}=; Path=/; Max-Age=0${domain}`;
  }
}

/** Tests only: forget the loaded tags and the waiting events. */
export function resetCampaignTagsForTests() {
  active = null;
  pending = [];
}
