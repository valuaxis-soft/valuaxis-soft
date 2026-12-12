/**
 * The AI routes against the local database, with a fake in place of the
 * provider (tests/support/fake-ai-gateway.ts): permissions, tenant isolation,
 * concluded valuations, size caps, limits and what is recorded of each call.
 * No test here reaches the real service, whatever the .env holds.
 */
import assert from "node:assert/strict";
import { after, afterEach, test } from "node:test";
import { POST as postListing } from "../../src/app/api/avaluos/[id]/ia/anuncio/route";
import { GET as getQuota } from "../../src/app/api/avaluos/[id]/ia/cupo/route";
import { overrideAiGateway, overrideAiWebSearch } from "../../src/features/ai/ai-gateway-provider";
import { readListingFromLink } from "../../src/features/valuations/comparable-search/listing-link.service";
import { recordWebSearch } from "../../src/features/valuations/comparable-search/web-search-history";
import { AI_CAP_REACHED, reserveAiComparables, startWebSearch, valuationAiQuota } from "../../src/features/valuations/comparable-search/web-search.service";
import { LISTING_TEXT_MAX } from "../../src/features/ai/listing-extraction";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { findValuation } from "../../src/features/valuations/calculation/access";
import { getMarketCalculation } from "../../src/features/valuations/calculation/market.service";
import { concludeValuation, saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { rateLimits } from "../../src/security/rate-limit/rate-limiter";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { createFakeAiGateway } from "../support/fake-ai-gateway";
import { createValuationFixture, prisma, TestCookieJar, withCookies } from "./support";

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;
type Body = { error?: string; data?: Record<string, unknown> };

// Off unless a test puts a fake: the key of the .env is never used.
overrideAiGateway(null);
afterEach(() => {
  overrideAiGateway(null);
  overrideAiWebSearch(undefined);
});
after(async () => {
  overrideAiGateway(undefined);
  await prisma.$disconnect();
});

/** A member of the fixture's organization with `roleKey`, signed in. */
async function signIn(fixture: Fixture, roleKey: string) {
  const role = await prisma.rol.findUniqueOrThrow({ where: { SClave: roleKey } });
  await prisma.miembroOrganizacion.create({
    data: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id, IdRol: role.IdRol, DFechaModificacion: new Date() },
  });
  const token = createSecureToken();
  await prisma.sesion.create({
    data: {
      IdUsuario: fixture.user.id,
      IdOrganizacion: fixture.organizationId,
      STokenHash: hashToken(token),
      DFechaExpiracion: new Date(Date.now() + 60 * 60 * 1000),
      DFechaUltimaActividad: new Date(),
    },
  });
  const jar = new TestCookieJar();
  jar.set(AUTH_SESSION_COOKIE, token);
  return jar;
}

const ROUTES = { anuncio: postListing };

async function post(jar: TestCookieJar, publicId: string, route: keyof typeof ROUTES, body: unknown) {
  const request = new Request(`http://localhost/api/avaluos/${publicId}/ia/${route}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": "203.0.113.20", "user-agent": "Pruebas" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const context = { params: Promise.resolve({ id: publicId }) };
  const response = await withCookies(jar, () => ROUTES[route](request, context));
  return { status: response.status, headers: response.headers, body: (await response.json()) as Body };
}

const LISTING = `Terreno en venta en Arandas, Jalisco. Superficie de 300 m2 con 10 m de frente.
Precio: $1,260,000. Informes con Marta Ruiz al 348 765 4321, marta@inmobiliaria.example.`;
const LISTING_ANSWER = {
  operation: "venta" as const, operationEvidence: "Terreno en venta", price: "$1,260,000", landArea: "300 m2", frontage: "10 m de frente",
  municipality: "Arandas", state: "Jalisco",
};

async function conclude(fixture: Fixture) {
  // Concluding needs the document structure, created on the first save.
  await saveValuationSections({
    publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user,
    sections: [{ id: "terreno", label: "III", title: "INFO TERRENO", blocks: [] }],
  });
  await concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user });
}

const usageOf = (fixture: Fixture, action: string) =>
  prisma.auditoria.findMany({ where: { SIdentificadorEntidad: fixture.publicId, SAccion: action }, orderBy: { IdAuditoria: "asc" } });

test("without the AI key «Pegar anuncio» says the assistance is not enabled, and nothing else changes", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture, "VALUADOR");
  const response = await post(jar, fixture.publicId, "anuncio", { text: LISTING });
  assert.equal(response.status, 503);
  assert.equal(response.body.error, "La asistencia con IA no está habilitada en esta instalación.");
  assert.deepEqual(await usageOf(fixture, "AI_LISTING_EXTRACT"), []);
});

test("only who can edit the valuation may use the assistance", async () => {
  const fake = createFakeAiGateway({ extraction: LISTING_ANSWER });
  for (const roleKey of ["CONSULTA", "REVISOR"]) {
    overrideAiGateway(fake.gateway);
    const fixture = await createValuationFixture();
    const jar = await signIn(fixture, roleKey);
    const response = await post(jar, fixture.publicId, "anuncio", { text: LISTING });
    assert.equal(response.status, 403, roleKey);
    assert.equal(response.body.error, "Permiso insuficiente");
  }
  const anonymous = await post(new TestCookieJar(), (await createValuationFixture()).publicId, "anuncio", { text: LISTING });
  assert.equal(anonymous.status, 401);
  assert.equal(fake.prompts.length, 0, "the provider was never called");
});

test("another organization's valuation is not found, and a concluded one is not assisted", async () => {
  const fake = createFakeAiGateway({ extraction: LISTING_ANSWER });
  overrideAiGateway(fake.gateway);
  const victim = await createValuationFixture();
  const intruder = await createValuationFixture();
  const intruderJar = await signIn(intruder, "ADMINISTRADOR");
  const foreign = await post(intruderJar, victim.publicId, "anuncio", { text: LISTING });
  assert.equal(foreign.status, 404);
  assert.equal(foreign.body.error, "Avalúo no encontrado");

  const owner = await signIn(victim, "ADMINISTRADOR");
  await conclude(victim);
  const concluded = await post(owner, victim.publicId, "anuncio", { text: LISTING });
  assert.equal(concluded.status, 409);
  assert.equal(concluded.body.error, "El avalúo está concluido; reábrelo para editarlo.");
  assert.equal(fake.prompts.length, 0, "the provider was never called");
});

test("the size caps answer before the provider is called", async () => {
  const fake = createFakeAiGateway({ extraction: LISTING_ANSWER });
  overrideAiGateway(fake.gateway);
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture, "VALUADOR");

  const long = await post(jar, fixture.publicId, "anuncio", { text: "a".repeat(LISTING_TEXT_MAX + 1) });
  assert.equal(long.status, 400);
  assert.match(long.body.error ?? "", /El anuncio es demasiado largo: pega hasta 12,000 caracteres/);
  const huge = await post(jar, fixture.publicId, "anuncio", { text: "a".repeat(70_000) });
  assert.equal(huge.status, 413);
  const short = await post(jar, fixture.publicId, "anuncio", { text: "Terreno en venta" });
  assert.equal(short.status, 422);
  assert.match(short.body.error ?? "", /muy corto para ser un anuncio/);
  const badLink = await post(jar, fixture.publicId, "anuncio", { text: LISTING, url: "ftp://portal.example/1" });
  assert.equal(badLink.status, 400);

  assert.equal(fake.prompts.length, 0, "the provider was never called");
});

test("a pasted listing comes back as a proposal with its evidence, never its advertiser; nothing is saved but the usage and the count", async () => {
  // A model that answers the advertiser anyway (AI annex 2.2): the proposal has no place for him.
  const fake = createFakeAiGateway({ extraction: { ...LISTING_ANSWER, topography: "plana", ...({ contactName: "Marta Ruiz", contactPhone: "348 765 4321" } as object) } });
  overrideAiGateway(fake.gateway);
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture, "VALUADOR");

  const response = await post(jar, fixture.publicId, "anuncio", { text: LISTING, url: "https://portal.example/terreno/77", type: "TERRENO_VENTA", target: "market" });
  assert.equal(response.status, 200, response.body.error);
  const proposal = (response.body.data?.proposal ?? {}) as Record<string, unknown>;
  assert.deepEqual(proposal.price, { amount: 1_260_000, currency: null, per: null, evidence: "$1,260,000" });
  assert.deepEqual(proposal.landArea, { value: 300, unit: "m2", squareMeters: 300, evidence: "300 m2" });
  assert.deepEqual(proposal.frontage, { value: 10, evidence: "10 m de frente" });
  assert.deepEqual(proposal.url, { value: "https://portal.example/terreno/77", evidence: "https://portal.example/terreno/77" });
  assert.equal(proposal.topography, null, "not written in the listing");
  assert.deepEqual(proposal.discarded, ["topography"]);
  // Nothing of the advertiser: no name, phone or email (AI annex 2.2 and 3.3).
  for (const secret of ["Marta", "348 765", "marta@"]) assert.ok(!JSON.stringify(response.body).includes(secret), secret);
  // It counts as one of the 25 comparables with AI of the valuation (AI annex 1.1, point 3).
  assert.deepEqual(response.body.data?.quota, { used: 1, cap: 25, cards: 0 });

  // The valuation has no new comparable: the proposal is a draft.
  const market = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.deepEqual(market.comparables, []);

  const [usage, ...more] = await usageOf(fixture, "AI_LISTING_EXTRACT");
  assert.deepEqual(more, []);
  assert.equal(usage.IdUsuario, fixture.user.id);
  assert.equal(usage.IdOrganizacion, fixture.organizationId);
  assert.equal(usage.SDireccionIP, "203.0.113.20");
  assert.deepEqual(usage.JMetadatos, {
    model: "fake-extraction", calls: 1, inputTokens: 900, outputTokens: 150, cacheReadTokens: 0, cacheWriteTokens: 0,
    characters: LISTING.length, proposed: 6, discarded: 1, listing: 1,
  });
  // Neither the pasted text nor the answer is stored anywhere in the record.
  const stored = JSON.stringify([usage.JMetadatos, usage.SAccion, usage.SEntidad, usage.SResultado, usage.SAgenteUsuario]);
  for (const secret of ["Arandas", "1,260,000", "Marta", "348 765"]) assert.ok(!stored.includes(secret), secret);
});

test("provider failures are told in words, and the limit per user answers 429 with Retry-After", async (t) => {
  t.mock.method(console, "warn", () => {});
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture, "VALUADOR");

  for (const [failure, status, words] of [["no_credit", 503, /no tiene saldo/], ["rate_limit", 429, /demasiadas solicitudes/], ["overloaded", 503, /saturado/]] as const) {
    overrideAiGateway(createFakeAiGateway({ failure }).gateway);
    const response = await post(jar, fixture.publicId, "anuncio", { text: LISTING });
    assert.equal(response.status, status, failure);
    assert.match(response.body.error ?? "", words);
  }

  const fake = createFakeAiGateway({ extraction: LISTING_ANSWER });
  overrideAiGateway(fake.gateway);
  rateLimits.aiByUser.reset(`ai:user:${fixture.user.id}`);
  for (let call = 1; call <= 20; call += 1) {
    assert.equal((await post(jar, fixture.publicId, "anuncio", { text: LISTING })).status, 200, `call ${call}`);
  }
  const limited = await post(jar, fixture.publicId, "anuncio", { text: LISTING });
  assert.equal(limited.status, 429);
  assert.match(limited.body.error ?? "", /límite de solicitudes de IA/);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal(fake.prompts.length, 20, "the call over the limit never reached the provider");
});

test("AI annex 1.1: «Pegar anuncio» and the search count together; at 25 both are off and the 26th never reaches the provider", async () => {
  const fake = createFakeAiGateway({ extraction: LISTING_ANSWER, pageFetch: { text: LISTING } });
  overrideAiGateway(fake.gateway);
  overrideAiWebSearch(true);
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture, "VALUADOR");
  const quota = async () => {
    const response = await withCookies(jar, () => getQuota(new Request(`http://localhost/api/avaluos/${fixture.publicId}/ia/cupo`), { params: Promise.resolve({ id: fixture.publicId }) }));
    return { status: response.status, body: (await response.json()) as { data?: { used: number; cap: number }; error?: string } };
  };
  assert.deepEqual((await quota()).body.data, { used: 0, cap: 25, cards: 0 });

  // A text that is not a listing is read, but does not count.
  overrideAiGateway(createFakeAiGateway({ extraction: { otherFacts: ["Arandas, Jalisco"] } }).gateway);
  assert.equal((await post(jar, fixture.publicId, "anuncio", { text: LISTING, type: "TERRENO_VENTA" })).status, 200);
  assert.equal((await quota()).body.data?.used, 0);
  overrideAiGateway(fake.gateway);

  // 24 listings found by searches, plus one pasted: 25 of 25.
  const valuation = await prisma.avaluo.findFirstOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { IdAvaluo: true, IdVersionTrabajo: true, IdVersionFinal: true } });
  await recordWebSearch({
    valuation, organizationId: fixture.organizationId, userId: fixture.user.id,
    search: {
      type: "TERRENO_VENTA", target: "market", request: "terrenos inventados", previous: [], kind: null, count: 5, marketNote: null,
      discards: { listingPage: 0, unpublished: 0, extra: 0, other: 0 }, searches: 1, elapsedSeconds: 1,
      candidates: Array.from({ length: 24 }, (_, index) => ({ key: `portal.example/${index}`, url: `https://portal.example/${index}` }) as never),
    },
  });
  assert.equal((await quota()).body.data?.used, 24);
  const last = await post(jar, fixture.publicId, "anuncio", { text: LISTING, type: "TERRENO_VENTA" });
  assert.equal(last.status, 200, last.body.error);
  assert.equal((await quota()).body.data?.used, 25);
  const calls = fake.prompts.length;

  // The 26th: not by pasting, not by its link, not by searching. The provider is not called.
  const refused = await post(jar, fixture.publicId, "anuncio", { text: LISTING, type: "TERRENO_VENTA" });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error, AI_CAP_REACHED);
  assert.match(refused.body.error ?? "", /25 de 25 comparables obtenidos con IA/);
  assert.match(refused.body.error ?? "", /«Capturar a mano», sin costo/);
  const origin = { ip: null, userAgent: null };
  await assert.rejects(readListingFromLink(fixture.publicId, fixture.user, { url: "https://portal.example/otro", type: "TERRENO_VENTA", target: "market" }, origin),
    (error: unknown) => error instanceof Error && error.message === AI_CAP_REACHED);
  await assert.rejects(startWebSearch(fixture.publicId, fixture.user, { type: "TERRENO_VENTA", text: "terrenos", previous: [], knownUrls: [], count: 1 }, origin),
    (error: unknown) => error instanceof Error && error.message === AI_CAP_REACHED);
  assert.equal(fake.prompts.length, calls);
  assert.deepEqual(fake.fetched, []);

  // Another organization's count is not found.
  const intruder = await createValuationFixture();
  const intruderJar = await signIn(intruder, "ADMINISTRADOR");
  const foreign = await withCookies(intruderJar, () => getQuota(new Request(`http://localhost/api/avaluos/${fixture.publicId}/ia/cupo`), { params: Promise.resolve({ id: fixture.publicId }) }));
  assert.equal(foreign.status, 404);
});

test("AI annex 1.1, point 3: with 24 used, two readings at once take the last place once; a failed or empty reading spends none", async () => {
  const fake = createFakeAiGateway({ extraction: LISTING_ANSWER });
  // A provider that takes its time, so both requests are counted before either answers.
  const slow: typeof fake.gateway = {
    ...fake.gateway,
    extract: async (prompt, schema) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return fake.gateway.extract(prompt, schema);
    },
  };
  overrideAiGateway(slow);
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture, "VALUADOR");
  const used = async () => (await valuationAiQuota(fixture.publicId, fixture.user)).used;
  const valuation = await prisma.avaluo.findFirstOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { IdAvaluo: true, IdVersionTrabajo: true, IdVersionFinal: true } });
  await recordWebSearch({
    valuation, organizationId: fixture.organizationId, userId: fixture.user.id,
    search: {
      type: "TERRENO_VENTA", target: "market", request: "terrenos inventados", previous: [], kind: null, count: 5, marketNote: null,
      discards: { listingPage: 0, unpublished: 0, extra: 0, other: 0 }, searches: 1, elapsedSeconds: 1,
      candidates: Array.from({ length: 24 }, (_, index) => ({ key: `portal.example/${index}`, url: `https://portal.example/${index}` }) as never),
    },
  });

  // A failed call and a text that is not a listing give their place back.
  overrideAiGateway(createFakeAiGateway({ failure: "overloaded" }).gateway);
  assert.equal((await post(jar, fixture.publicId, "anuncio", { text: LISTING, type: "TERRENO_VENTA" })).status, 503);
  assert.equal(await used(), 24, "a failed call spends no place");
  overrideAiGateway(createFakeAiGateway({ extraction: { otherFacts: ["Arandas, Jalisco"] } }).gateway);
  assert.equal((await post(jar, fixture.publicId, "anuncio", { text: LISTING, type: "TERRENO_VENTA" })).status, 200);
  assert.equal(await used(), 24, "a text that is not a listing spends no place");

  overrideAiGateway(slow);
  const calls = fake.prompts.length;
  const answers = await Promise.all([
    post(jar, fixture.publicId, "anuncio", { text: LISTING, type: "TERRENO_VENTA" }),
    post(jar, fixture.publicId, "anuncio", { text: `${LISTING} Otra copia.`, type: "TERRENO_VENTA" }),
  ]);
  assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 409], answers.map((answer) => answer.body.error ?? "").join(" | "));
  assert.equal(answers.find((answer) => answer.status === 409)?.body.error, AI_CAP_REACHED);
  assert.equal(fake.prompts.length, calls + 1, "the 26th never reached the provider");
  assert.equal(await used(), 25);

  // Many at once with one place left: exactly one takes it (the lock of the valuation, not luck).
  const last = await prisma.busquedaComparable.findFirstOrThrow({ where: { IdAvaluo: valuation.IdAvaluo, JFiltros: { path: ["origen"], equals: "IA_ANUNCIO" } } });
  await prisma.busquedaComparable.delete({ where: { IdBusquedaComparable: last.IdBusquedaComparable } });
  const full = await findValuation(prisma, fixture.publicId, fixture.organizationId);
  const takes = await Promise.allSettled(Array.from({ length: 8 }, () => reserveAiComparables(full, fixture.user, { places: 1, type: "TERRENO_VENTA", target: "market" })));
  assert.equal(takes.filter((take) => take.status === "fulfilled").length, 1);
  assert.ok(takes.every((take) => take.status === "fulfilled" || (take.reason instanceof Error && take.reason.message === AI_CAP_REACHED)));
  assert.equal(await used(), 25);
});
