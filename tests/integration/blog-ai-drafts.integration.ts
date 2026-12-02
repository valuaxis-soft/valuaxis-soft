/**
 * Blog drafts written by AI (docs/BLOG.md, «Borradores con IA»), end to end
 * over the database: the official series stored, the topics of a batch, the
 * drafts kept as BORRADOR with their sources, the email to who publishes, the
 * topics never drafted twice, the cap of drafts waiting, the button's route,
 * the reader's notice and the drawn cover. The provider, Banxico, INEGI and
 * the DOF are local fakes; every figure, title and address is invented.
 */
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { after, afterEach, before, beforeEach, test, type TestContext } from "node:test";
import { GET as coverRoute } from "../../src/app/blog/[slug]/portada/route";
import { GET as statusRoute, POST as startRoute } from "../../src/app/api/publicaciones/borradores-ia/route";
import { PUT as saveRoute } from "../../src/app/api/publicaciones/[id]/route";
import { POST as stateRoute } from "../../src/app/api/publicaciones/[id]/estado/route";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { overrideAiGateway } from "../../src/features/ai/ai-gateway-provider";
import type { AiPrompt } from "../../src/features/ai/ai-gateway";
import { blogAiMetaOf } from "../../src/features/blog/ai-drafts/blog-ai-meta";
import type { DraftAnswer } from "../../src/features/blog/ai-drafts/blog-draft-rules";
import { BLOG_AI_MAX_PENDING, runBlogDraftBatch, type BlogDraftsJob } from "../../src/features/blog/ai-drafts/blog-drafts.service";
import { findPublicPost } from "../../src/features/blog/blog.repository";
import { readIndicatorSnapshots } from "../../src/features/blog/indicators/indicators.service";
import { getEmailService, type BlogDraftsNoticeInput } from "../../src/infrastructure/email/email.service";
import { rateLimits } from "../../src/security/rate-limit/rate-limiter";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { createFakeAiGateway } from "../support/fake-ai-gateway";
import { FAKE_BANXICO_TOKEN, FAKE_INEGI_TOKEN, startFakeOpenDataServer } from "../support/fake-open-data-server";
import { createValuationFixture, prisma, TestCookieJar, withCookies } from "./support";

type Fixture = Awaited<ResolvedFixture>;
type ResolvedFixture = ReturnType<typeof createValuationFixture>;

const NOW = new Date();
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const ENV_KEYS = ["BANXICO_TOKEN", "INEGI_TOKEN", "BANXICO_API_BASE_URL", "INEGI_API_BASE_URL", "DOF_FEED_URL", "BLOG_PUBLISHER_EMAILS"] as const;
const previous = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

let openData: Awaited<ReturnType<typeof startFakeOpenDataServer>>;
let publisher: TestCookieJar;
let someoneElse: TestCookieJar;
let publisherUser: Fixture["user"] & { organizationId: number };

async function signIn(fixture: Fixture) {
  const role = await prisma.rol.findUniqueOrThrow({ where: { SClave: "ADMINISTRADOR" } });
  await prisma.usuario.update({ where: { IdUsuario: fixture.user.id }, data: { BCorreoVerificado: true, DFechaVerificacionCorreo: new Date() } });
  await prisma.miembroOrganizacion.create({ data: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id, IdRol: role.IdRol, DFechaModificacion: new Date() } });
  const token = createSecureToken();
  await prisma.sesion.create({ data: { IdUsuario: fixture.user.id, IdOrganizacion: fixture.organizationId, STokenHash: hashToken(token), DFechaExpiracion: new Date(Date.now() + 3_600_000), DFechaUltimaActividad: new Date() } });
  const jar = new TestCookieJar();
  jar.set(AUTH_SESSION_COOKIE, token);
  return jar;
}

/** Only AI posts are touched: the other tests of the blog write by hand. */
const clearAiPosts = () => prisma.publicacionBlog.deleteMany({ where: { JRedaccionIa: { not: Prisma.AnyNull } } });

before(async () => {
  openData = await startFakeOpenDataServer({
    now: NOW,
    dof: [
      { code: "7000001", office: "PODER EJECUTIVO SECRETARIA DE HACIENDA Y CREDITO PUBLICO", title: "Acuerdo inventado por el que se actualizan las tablas de valores de avalúo de inmuebles federales.", date: daysAgo(1) },
      { code: "7000002", office: "ORGANISMOS AUTONOMOS BANCO DE MEXICO", title: "Tipo de cambio para solventar obligaciones denominadas en moneda extranjera.", date: daysAgo(1) },
    ],
  });
  Object.assign(process.env, openData.env, { BANXICO_TOKEN: FAKE_BANXICO_TOKEN, INEGI_TOKEN: FAKE_INEGI_TOKEN });
  const [own, other] = await Promise.all([createValuationFixture(), createValuationFixture()]);
  publisher = await signIn(own);
  someoneElse = await signIn(other);
  publisherUser = { ...own.user, organizationId: own.organizationId };
  process.env.BLOG_PUBLISHER_EMAILS = own.user.email;
  await clearAiPosts();
});

beforeEach(() => {
  rateLimits.blogWrite.reset(`blog:${publisherUser.id}`);
  rateLimits.blogAiDrafts.reset(`blog-ai:${publisherUser.id}`);
});
afterEach(async () => {
  overrideAiGateway(undefined);
  await clearAiPosts();
});

after(async () => {
  for (const key of ENV_KEYS) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
  await openData.close();
  await prisma.$disconnect();
});

const paragraph = (text: string) => `${text} Este párrafo inventado explica el dato con calma, sin cifras nuevas, para que el valuador entienda de dónde sale, qué cubre y qué no dice.`;

/** A draft that keeps to its material: its figure is the first «Último dato» or published figure of source [1]. */
function draftFor(prompt: AiPrompt, patch: Partial<DraftAnswer> = {}): DraftAnswer {
  const topic = /Tema: (.+)/.exec(prompt.user)?.[1] ?? "Tema";
  // The first source with a figure: «Último dato: 18.1590» of a series, or «- Créditos: 12,345» of a publication.
  const blocks = prompt.user.split(/\n(?=\[\d+\] )/).flatMap((block) => {
    const value = /Último dato: ([\d.,]+)/.exec(block)?.[1] ?? /\n- [^:\n]+: ([\d.,]+)/.exec(block)?.[1];
    const n = /^\[(\d+)\]/.exec(block)?.[1];
    return value && n ? [{ value, source: Number(n) }] : [];
  });
  const figure = blocks[0] ?? { value: "", source: 1 };
  const words = topic.replace(/[\d.,%]/g, "").replace(/\s+/g, " ").trim();
  return {
    title: `Inventado: ${words}`.slice(0, 95),
    seoTitle: `Inventado: ${words}`.slice(0, 68),
    seoDescription: `Lo que dice la publicación inventada sobre ${words} y por qué le importa a quien valúa en México.`.slice(0, 198),
    summary: `Resumen inventado de ${words}, con su fuente y su fecha.`.slice(0, 290),
    slug: words,
    category: prompt.user.includes("Sección sugerida: DOF") ? "DOF" : "ECONOMIA",
    tags: ["inventado", "valuación"],
    keyPoints: ["Primer punto inventado.", "Segundo punto inventado."],
    figures: [{ label: "Dato principal", value: figure.value, period: "", source: figure.source }],
    context: paragraph("Contexto inventado."),
    relevance: paragraph("Relevancia inventada."),
    approaches: { market: "Referencia del entorno.", cost: "No aplica directamente.", income: "Describe el entorno." },
    considerations: paragraph("Limitaciones inventadas."),
    sourcesUsed: [...new Set([1, figure.source])],
    ...patch,
  };
}

const webAnswer = {
  findings: [
    {
      kind: "dof", dofCode: "7000001", title: "Nuevas tablas inventadas de valores de avalúo federal", url: "https://dof.gob.mx/x", publisher: "DOF", publishedOn: "", period: "",
      summary: "Hacienda publicó tablas inventadas.", figures: [], related: [{ title: "Explicación oficial inventada", url: "https://gob.example.test/explicacion", publisher: "Gobierno inventado" }], category: "DOF",
    },
    {
      kind: "web", dofCode: "", title: "Crédito hipotecario inventado de octubre", url: "https://sniiv.example.test/credito", publisher: "Registro inventado", publishedOn: iso(daysAgo(5)), period: "octubre de 2026",
      summary: "El registro inventado reportó créditos de vivienda.", figures: [{ label: "Créditos", value: "12,345", period: "octubre de 2026" }], related: [], category: "VIVIENDA",
    },
    {
      kind: "web", dofCode: "", title: "Nota inventada que la búsqueda no devolvió", url: "https://no-salio.example.test/nota", publisher: "X", publishedOn: iso(daysAgo(2)), period: "",
      summary: "No debe usarse.", figures: [], related: [], category: "NOTICIAS",
    },
  ],
};

function fakeProvider(options: { compositions?: (prompt: AiPrompt, index: number) => unknown } = {}) {
  return createFakeAiGateway({
    webSearch: { answer: webAnswer, resultUrls: ["https://sniiv.example.test/credito", "https://gob.example.test/explicacion"], queries: ["vivienda", "avalúo"] },
    compositions: options.compositions ?? ((prompt) => draftFor(prompt)),
  });
}

function captureNotices(t: TestContext) {
  const sent: BlogDraftsNoticeInput[] = [];
  t.mock.method(getEmailService(), "sendBlogDraftsNotice", async (input: BlogDraftsNoticeInput) => {
    sent.push(input);
  });
  return sent;
}

const aiDrafts = () => prisma.publicacionBlog.findMany({ where: { JRedaccionIa: { not: Prisma.AnyNull } }, orderBy: { IdPublicacionBlog: "asc" } });

test("a batch stores the series and writes drafts of the monitor, the DOF and the web, all as BORRADOR with their sources, and tells who publishes", async (t) => {
  const sent = captureNotices(t);
  const { gateway, prompts } = fakeProvider();
  overrideAiGateway(gateway);
  const result = await runBlogDraftBatch({ now: NOW });

  assert.equal(result.created.length, 3);
  assert.match(result.notes.join(" "), /1 hallazgos de la búsqueda se descartaron/);
  const drafts = await aiDrafts();
  assert.deepEqual(drafts.map((draft) => draft.SEstado), ["BORRADOR", "BORRADOR", "BORRADOR"]);
  const metas = drafts.map((draft) => blogAiMetaOf(draft.JRedaccionIa)!);
  assert.match(metas[0].topicKey, /^indicadores:\d{4}-W\d{2}$/);
  assert.equal(metas[1].topicKey, "dof:7000001");
  assert.equal(metas[2].topicKey, "web:sniiv.example.test/credito");
  assert.ok(metas.every((meta) => meta.notice));
  assert.equal(drafts[1].SCategoria, "DOF");
  assert.match(drafts[1].SFuenteLiga ?? "", /^https:\/\/dof\.gob\.mx\/nota_detalle\.php\?codigo=7000001/);
  assert.equal(metas[0].series[0].key, "BANXICO_FIX");
  assert.match(drafts[0].SContenido, /## Principales cifras[\s\S]*\| Dato principal \| 18\.1590 \|[\s\S]*## Relevancia para la valuación[\s\S]*## Fuentes\n\n- \[1\] \[Tipo de cambio FIX/);
  assert.ok(drafts.every((draft) => draft.SSeoTitulo && draft.SSeoTitulo.length <= 70));
  // The DOF's routine exchange rate is never a topic; the search got the relevant document.
  const search = prompts.find((prompt) => prompt.kind === "search")!;
  assert.match(search.prompt.user, /Código 7000001/);
  assert.doesNotMatch(search.prompt.user, /7000002/);

  const snapshots = await readIndicatorSnapshots();
  assert.equal(snapshots.find((snapshot) => snapshot.series.key === "BANXICO_FIX")?.last.value, 18.159);
  assert.ok(snapshots.some((snapshot) => snapshot.series.key === "INEGI_INPC" && snapshot.change?.text));

  for (const draft of drafts) assert.equal(await findPublicPost(draft.SSlug), null);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].titles.length, 3);
  assert.match(sent[0].reviewUrl, /\/publicaciones$/);
  const audit = await prisma.auditoria.findMany({ where: { SAccion: { in: ["BLOG_AI_DRAFT", "BLOG_AI_BATCH"] }, DFechaEvento: { gte: NOW } } });
  assert.equal(audit.filter((row) => row.SAccion === "BLOG_AI_DRAFT").length >= 3, true);
  assert.equal(audit.some((row) => row.SAccion === "BLOG_AI_BATCH"), true);

  // The same topics are not drafted again.
  const again = await runBlogDraftBatch({ now: NOW });
  assert.equal(again.created.length, 0);
  assert.match(again.notes.join(" "), /No hay temas nuevos/);
});

test("a draft that invents a figure is asked for once more and then discarded; the others are kept", async (t) => {
  captureNotices(t);
  const { gateway } = fakeProvider({ compositions: (prompt) => (prompt.user.includes("Sección sugerida: DOF") ? draftFor(prompt, { context: paragraph("Subió 99.9 % en un año.") }) : draftFor(prompt)) });
  overrideAiGateway(gateway);
  const result = await runBlogDraftBatch({ now: NOW });
  assert.equal(result.created.length, 2);
  assert.equal(result.rejected, 1);
  assert.equal((await aiDrafts()).some((draft) => blogAiMetaOf(draft.JRedaccionIa)?.topicKey === "dof:7000001"), false);
});

test("with too many AI drafts waiting nothing new is written, and nothing is billed", async (t) => {
  captureNotices(t);
  overrideAiGateway(fakeProvider().gateway);
  await runBlogDraftBatch({ now: NOW });
  const [first] = await aiDrafts();
  for (let index = 0; index < BLOG_AI_MAX_PENDING; index += 1) {
    const { IdPublicacionBlog: _id, UIdentificadorPublico: _uuid, ...copy } = first;
    await prisma.publicacionBlog.create({ data: { ...copy, SSlug: `${first.SSlug}-copia-${index}`, JEtiquetas: copy.JEtiquetas ?? [], JRedaccionIa: { ...(first.JRedaccionIa as object), topicKey: `copia:${index}` } } });
  }
  const { gateway, prompts } = fakeProvider();
  overrideAiGateway(gateway);
  const result = await runBlogDraftBatch({ now: NOW });
  assert.equal(result.created.length, 0);
  assert.match(result.notes.join(" "), /borradores de IA sin revisar/);
  assert.equal(prompts.length, 0);
});

const context = (id: string) => ({ params: Promise.resolve({ id }) });
const post = () => new Request("http://localhost/api/publicaciones/borradores-ia", { method: "POST" });

async function waitFor(jar: TestCookieJar): Promise<BlogDraftsJob> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const job = ((await (await withCookies(jar, () => statusRoute())).json()) as { data: BlogDraftsJob }).data;
    if (job.status !== "running") return job;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("The batch did not end.");
}

test("«Generar borradores»: 404 for whoever does not publish, 503 without AI, and for who publishes it runs in the server and says how it went", async (t) => {
  captureNotices(t);
  assert.equal((await withCookies(someoneElse, () => startRoute(post()))).status, 404);
  assert.equal((await withCookies(new TestCookieJar(), () => statusRoute())).status, 404);
  overrideAiGateway(null);
  assert.equal((await withCookies(publisher, () => startRoute(post()))).status, 503);

  overrideAiGateway(fakeProvider().gateway);
  const started = await withCookies(publisher, () => startRoute(post()));
  assert.equal(started.status, 202);
  const job = await waitFor(publisher);
  assert.equal(job.status, "done");
  assert.equal(job.result?.created.length, 3);
  const audit = await prisma.auditoria.findFirst({ where: { SAccion: "BLOG_AI_DRAFT", IdUsuario: publisherUser.id }, orderBy: { DFechaEvento: "desc" } });
  assert.ok(audit);
});

test("the reader's notice is turned off in the editor; once published the post shows its sources and its drawn cover, and a draft's cover is only for who publishes", async (t) => {
  captureNotices(t);
  overrideAiGateway(fakeProvider().gateway);
  await runBlogDraftBatch({ now: NOW, maxDrafts: 1 });
  const [draft] = await aiDrafts();
  const cover = (jar: TestCookieJar) => withCookies(jar, () => coverRoute(new Request(`http://localhost/blog/${draft.SSlug}/portada`), { params: Promise.resolve({ slug: draft.SSlug }) }));
  assert.equal((await cover(new TestCookieJar())).status, 404);
  assert.equal((await cover(someoneElse)).status, 404);
  const drawn = await cover(publisher);
  assert.equal(drawn.status, 200);
  assert.equal(drawn.headers.get("content-type"), "image/png");
  assert.equal(drawn.headers.get("cache-control"), "private, no-store");

  const fields = {
    title: draft.STitulo, slug: draft.SSlug, summary: draft.SResumen, content: draft.SContenido, category: draft.SCategoria, author: draft.SAutor,
    sourceName: draft.SFuenteNombre ?? "", sourceUrl: draft.SFuenteLiga ?? "", eventStart: null, eventEnd: null, eventVenue: "", coverAlt: "",
    seoTitle: draft.SSeoTitulo ?? "", seoDescription: draft.SSeoDescripcion ?? "", tags: draft.JEtiquetas as string[], aiNotice: false, base: draft.DFechaModificacion.toISOString(),
  };
  const json = (body: unknown) => new Request("http://localhost/", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const saved = await withCookies(publisher, () => saveRoute(json(fields), context(draft.UIdentificadorPublico)));
  assert.equal(saved.status, 200);
  assert.equal(((await saved.json()) as { data: { ai: { notice: boolean } } }).data.ai.notice, false);
  assert.equal((await withCookies(publisher, () => stateRoute(json({ action: "publicar" }), context(draft.UIdentificadorPublico)))).status, 200);

  const view = await findPublicPost(draft.SSlug);
  assert.equal(view?.ai?.notice, false);
  assert.equal(view?.coverUrl, `/blog/${draft.SSlug}/portada`);
  const open = await cover(new TestCookieJar());
  assert.equal(open.status, 200);
  assert.equal(open.headers.get("cache-control"), "public, max-age=3600");
});
