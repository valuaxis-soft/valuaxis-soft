/**
 * The cookie notice of the integral privacy notice, 9.1 (matrix 1.10): Meta's
 * pixel and Google's tags send nothing before «Aceptar», the two buttons weigh
 * the same, and without ids there is no banner and no new CSP source.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";

import {
  META_PIXEL_SCRIPT,
  googleTagScript,
  loadCampaignTags,
  resetCampaignTagsForTests,
  trackCampaignConversion,
  trackCampaignPageView,
  type TagHost,
} from "../src/features/legal/campaign-tags";
import { CookieBanner, CookieConsent } from "../src/features/legal/components/cookie-consent";
import {
  COOKIE_CONSENT_COOKIE,
  addressIsPrivate,
  campaignSourcesAllowed,
  campaignTagIdsFrom,
  cookieChoiceAssignment,
  cookieChoiceFromCookieString,
  parseCookieChoice,
  withRegistrationCompleted,
} from "../src/features/legal/cookie-consent";
import { CAMPAIGN_COOKIE_INVENTORY, COOKIE_INVENTORY } from "../src/features/legal/privacy-facts";
import { proxy } from "../src/proxy";
import { contentSecurityPolicy, printedDocumentPage } from "../src/security/headers/security-headers";

const IDS = { metaPixelId: "123456789012345", googleTagIds: ["G-TEST1234", "AW-1234567890"] };
const OUTSIDE = /facebook|google-analytics|googletagmanager|doubleclick|googleadservices|www\.google\.com/;

afterEach(() => resetCampaignTagsForTests());

/** A page without a DOM: records every script written and every call to fbq and gtag. */
function fakePage(cookie: string) {
  const scripts: Array<{ src: string; nonce?: string; async?: boolean }> = [];
  const host = {
    window: { location: { href: "https://valuaxissoft.com/precios?utm_source=x", pathname: "/precios" } },
    document: {
      cookie,
      title: "Valuaxis Soft",
      createElement: () => ({}) as HTMLScriptElement,
      head: { appendChild: (node: { src: string; nonce?: string; async?: boolean }) => scripts.push(node) },
    },
  } as unknown as TagHost;
  const calls = () => {
    const win = host.window as unknown as { fbq?: { queue: IArguments[] }; dataLayer?: IArguments[] };
    return { meta: (win.fbq?.queue ?? []).map((args) => [...args]), google: (win.dataLayer ?? []).map((args) => [...args]) };
  };
  return { host, scripts, calls };
}

test("the choice is a first-party cookie of half a year, read back as written", () => {
  assert.equal(parseCookieChoice("aceptadas"), "aceptadas");
  assert.equal(parseCookieChoice("rechazadas"), "rechazadas");
  assert.equal(parseCookieChoice("si"), null);
  assert.equal(cookieChoiceAssignment("aceptadas", { secure: true }), "valuaxis_cookies=aceptadas; Path=/; Max-Age=15552000; SameSite=Lax; Secure");
  assert.equal(cookieChoiceFromCookieString("a=1; valuaxis_cookies=rechazadas; b=2"), "rechazadas");
  assert.equal(cookieChoiceFromCookieString("a=1"), null);
});

test("the tag ids come from the environment; without a valid one there is nothing to accept", () => {
  assert.equal(campaignTagIdsFrom({}), null);
  assert.equal(campaignTagIdsFrom({ META_PIXEL_ID: "", GOOGLE_TAG_ID: "" }), null);
  assert.equal(campaignTagIdsFrom({ META_PIXEL_ID: "no", GOOGLE_TAG_ID: "UA-1" }), null);
  assert.deepEqual(campaignTagIdsFrom({ META_PIXEL_ID: " 123456789012345 ", GOOGLE_TAG_ID: "G-TEST1234, AW-1234567890" }), IDS);
  assert.deepEqual(campaignTagIdsFrom({ GOOGLE_TAG_ID: "G-TEST1234" }), { metaPixelId: null, googleTagIds: ["G-TEST1234"] });
});

test("without «Aceptar» no script is written and no call is made to Meta or Google", () => {
  for (const cookie of ["", "valuaxis_cookies=rechazadas", "valuaxis_cookies=quizas"]) {
    const page = fakePage(cookie);
    assert.equal(loadCampaignTags(IDS, { host: page.host }), false);
    trackCampaignPageView(page.host);
    trackCampaignConversion("CompleteRegistration", {}, page.host);
    trackCampaignConversion("Purchase", { currency: "MXN" }, page.host);
    assert.deepEqual(page.scripts, [], cookie);
    const win = page.host.window as unknown as Record<string, unknown>;
    assert.equal(win.fbq, undefined, cookie);
    assert.equal(win.gtag, undefined, cookie);
    assert.equal(win.dataLayer, undefined, cookie);
  }
});

test("with «Aceptar» the pixel and the Google tag load once, without Meta's automatic events, and report the events", () => {
  const page = fakePage("valuaxis_cookies=aceptadas");
  // An event before the tags load (the page's effect ran first) waits for them.
  trackCampaignConversion("CompleteRegistration", {}, page.host);
  assert.equal(loadCampaignTags(IDS, { host: page.host, nonce: "n0nce" }), true);
  assert.equal(loadCampaignTags(IDS, { host: page.host, nonce: "n0nce" }), false);
  assert.deepEqual(page.scripts, [
    { async: true, src: META_PIXEL_SCRIPT, nonce: "n0nce" },
    { async: true, src: googleTagScript("G-TEST1234"), nonce: "n0nce" },
  ]);
  trackCampaignPageView(page.host);
  trackCampaignConversion("InitiateCheckout", { currency: "MXN" }, page.host);
  trackCampaignConversion("Purchase", { currency: "MXN" }, page.host);

  const { meta, google } = page.calls();
  assert.deepEqual(meta, [
    ["set", "autoConfig", false, "123456789012345"],
    ["init", "123456789012345"],
    ["track", "CompleteRegistration", {}],
    ["track", "PageView"],
    ["track", "InitiateCheckout", { currency: "MXN" }],
    ["track", "Purchase", { currency: "MXN" }],
  ]);
  assert.equal((page.host.window as unknown as { fbq: { disablePushState: boolean } }).fbq.disablePushState, true);
  assert.deepEqual(google.slice(1), [
    ["config", "G-TEST1234", { send_page_view: false }],
    ["config", "AW-1234567890", { send_page_view: false }],
    ["event", "sign_up", {}],
    // The address goes without its query.
    ["event", "page_view", { page_location: "https://valuaxissoft.com/precios", page_title: "Valuaxis Soft" }],
    ["event", "begin_checkout", { currency: "MXN" }],
    ["event", "purchase", { currency: "MXN" }],
  ]);
});

test("an address with a secret or a payment reference loads no tag", () => {
  assert.equal(addressIsPrivate("?token=abc"), true);
  assert.equal(addressIsPrivate("?invitacion=abc"), true);
  assert.equal(addressIsPrivate("?compra=exito&session_id=cs_test"), true);
  assert.equal(addressIsPrivate("?sent=1&registro=completo"), false);
  assert.equal(addressIsPrivate(""), false);
  assert.equal(withRegistrationCompleted("/verificar-correo?sent=1"), "/verificar-correo?sent=1&registro=completo");
  assert.equal(withRegistrationCompleted("/dashboard"), "/dashboard?registro=completo");
});

test("the CSP lets Meta and Google in only with tags configured, outside the printed documents and not after «Rechazar»", () => {
  const strict = contentSecurityPolicy({ development: false, nonce: "n" });
  assert.doesNotMatch(strict, OUTSIDE);
  const open = contentSecurityPolicy({ development: false, nonce: "n", campaignTags: true });
  assert.match(open, /connect-src [^;]*https:\/\/www\.facebook\.com/);
  assert.match(open, /connect-src [^;]*https:\/\/\*\.google-analytics\.com/);
  assert.match(open, /img-src [^;]*https:\/\/www\.facebook\.com/);
  assert.match(open, /frame-src 'self' https:\/\/td\.doubleclick\.net/);
  // Maps and tags together: each source once.
  const both = contentSecurityPolicy({ development: false, nonce: "n", googleMaps: true, campaignTags: true });
  for (const directive of both.split("; ")) {
    const values = directive.split(" ").slice(1);
    assert.equal(new Set(values).size, values.length, directive);
  }

  assert.equal(campaignSourcesAllowed(null, null), false);
  assert.equal(campaignSourcesAllowed(IDS, null), true);
  assert.equal(campaignSourcesAllowed(IDS, "aceptadas"), true);
  assert.equal(campaignSourcesAllowed(IDS, "rechazadas"), false);
  assert.equal(printedDocumentPage("/avaluos/abc/dictamen"), true);
  assert.equal(printedDocumentPage("/workspace/preview-window"), true);
  assert.equal(printedDocumentPage("/"), false);
});

test("the proxy builds that CSP from the environment and the visitor's choice", async () => {
  const saved = { meta: process.env.META_PIXEL_ID, google: process.env.GOOGLE_TAG_ID };
  const csp = async (path: string, cookie?: string) =>
    (await proxy(new NextRequest(`https://valuaxissoft.com${path}`, { headers: cookie ? { cookie } : {} }))).headers.get("content-security-policy") ?? "";
  try {
    delete process.env.META_PIXEL_ID;
    delete process.env.GOOGLE_TAG_ID;
    assert.doesNotMatch(await csp("/"), OUTSIDE);

    process.env.META_PIXEL_ID = IDS.metaPixelId;
    process.env.GOOGLE_TAG_ID = "G-TEST1234";
    assert.match(await csp("/"), /connect\.facebook\.net/);
    assert.match(await csp("/", `${COOKIE_CONSENT_COOKIE}=aceptadas`), /connect\.facebook\.net/);
    assert.doesNotMatch(await csp("/", `${COOKIE_CONSENT_COOKIE}=rechazadas`), OUTSIDE);
    assert.doesNotMatch(await csp("/avaluos/00000000-0000-4000-8000-000000000000/dictamen", `valuaxis_session=abc; ${COOKIE_CONSENT_COOKIE}=aceptadas`), /facebook|googletagmanager/);
  } finally {
    if (saved.meta === undefined) delete process.env.META_PIXEL_ID;
    else process.env.META_PIXEL_ID = saved.meta;
    if (saved.google === undefined) delete process.env.GOOGLE_TAG_ID;
    else process.env.GOOGLE_TAG_ID = saved.google;
  }
});

test("the banner: a title, a sentence that sends to the integral notice, and «Rechazar» and «Aceptar» alike", () => {
  const html = renderToStaticMarkup(<CookieBanner current={null} onDecide={() => {}} />);
  assert.match(html, /Cookies y píxeles de medición/);
  assert.match(html, /href="\/legal\/privacidad-integral"/);
  assert.match(html, /sección 9\.1/);
  const buttons = [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map((match) => ({ attrs: match[1], label: match[2] }));
  assert.deepEqual(buttons.map((button) => button.label), ["Rechazar", "Aceptar"]);
  const classOf = (attrs: string) => /class="([^"]*)"/.exec(attrs)![1];
  assert.equal(classOf(buttons[0].attrs), classOf(buttons[1].attrs));
  // Its entrance only moves without reduced motion, and it never prints.
  assert.match(html, /motion-safe:animate-in/);
  assert.match(html, /print:hidden/);
  assert.doesNotMatch(html, /Cerrar sin cambiar/);

  const reopened = renderToStaticMarkup(<CookieBanner current="aceptadas" onDecide={() => {}} onClose={() => {}} />);
  assert.match(reopened, /Tu elección actual: los aceptaste/);
  assert.match(reopened, /Cerrar sin cambiar/);
});

test("the banner shows on a first visit only when there is something to accept", () => {
  const render = (ids: typeof IDS | null, choice: "aceptadas" | "rechazadas" | null) =>
    renderToStaticMarkup(
      <CookieConsent ids={ids} initialChoice={choice} documentAllowsTags>
        <main>página</main>
      </CookieConsent>,
    );
  assert.doesNotMatch(render(null, null), /data-cookie-banner/);
  assert.match(render(IDS, null), /data-cookie-banner/);
  assert.doesNotMatch(render(IDS, "aceptadas"), /data-cookie-banner/);
  assert.doesNotMatch(render(IDS, "rechazadas"), /data-cookie-banner/);
  // Server rendering never writes a script.
  assert.doesNotMatch(render(IDS, "aceptadas"), /<script/);
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

test("only campaign-tags.ts writes or calls Meta's and Google's tags", () => {
  const offenders = sourceFiles("src").filter((path) => {
    if (path.endsWith(join("legal", "campaign-tags.ts")) || path.endsWith(join("headers", "security-headers.ts"))) return false;
    return /connect\.facebook\.net|googletagmanager|\bfbq\b|\bgtag\b|\bdataLayer\b/.test(readFileSync(path, "utf8"));
  });
  assert.deepEqual(offenders, []);
});

test("the inventory lists the choice cookie and the campaign cookies, as the notice says", () => {
  assert.ok(COOKIE_INVENTORY.some((cookie) => cookie.name === COOKIE_CONSENT_COOKIE));
  const names = CAMPAIGN_COOKIE_INVENTORY.map((cookie) => cookie.name).join(", ");
  for (const name of ["_fbp", "_ga", "_gcl_au"]) assert.ok(names.includes(name), name);
  for (const cookie of CAMPAIGN_COOKIE_INVENTORY) assert.match(cookie.purpose, /Solo si los aceptas\.$/);
});
