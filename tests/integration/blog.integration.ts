/**
 * The blog (/blog and /publicaciones): only BLOG_PUBLISHER_EMAILS write it, anyone
 * else gets 404; the public reads only what is published and whose date has
 * come; the trash gives back; every change is audited. Everything is invented.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import sharp from "sharp";
import sitemap from "../../src/app/sitemap";
import { GET as coverRoute } from "../../src/app/api/blog/portadas/[id]/route";
import { POST as createRoute } from "../../src/app/api/publicaciones/route";
import { DELETE as deleteRoute, PUT as saveRoute } from "../../src/app/api/publicaciones/[id]/route";
import { POST as stateRoute } from "../../src/app/api/publicaciones/[id]/estado/route";
import { DELETE as removeCoverRoute, POST as uploadCoverRoute } from "../../src/app/api/publicaciones/[id]/portada/route";
import { GET as rssRoute } from "../../src/app/blog/rss.xml/route";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BLOG_AUDIT_ENTITY, type BlogPostDraft } from "../../src/features/blog/blog-admin.service";
import { findPublicPost, listLatestPosts, listPublicPosts } from "../../src/features/blog/blog.repository";
import { rateLimits } from "../../src/security/rate-limit/rate-limiter";
import { GET as userDirectoryExport } from "../../src/app/api/operador/usuarios/exportar/route";
import { requireBlogPublisherPage } from "../../src/security/guards/blog-publisher-guard";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { createValuationFixture, prisma, TestCookieJar, withCookies } from "./support";

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;
const previousOperators = process.env.OPERATOR_EMAILS;
const previousPublishers = process.env.BLOG_PUBLISHER_EMAILS;
const tag = `zq${randomUUID().slice(0, 8)}`;

let operator: TestCookieJar;
let someoneElse: TestCookieJar;
/** A platform operator who is not in the list of who publishes. */
let platformOperator: TestCookieJar;
let organization = "";
let operatorId = 0;

async function signIn(fixture: Fixture) {
  const role = await prisma.rol.findUniqueOrThrow({ where: { SClave: "ADMINISTRADOR" } });
  await prisma.usuario.update({ where: { IdUsuario: fixture.user.id }, data: { BCorreoVerificado: true, DFechaVerificacionCorreo: new Date() } });
  await prisma.miembroOrganizacion.create({ data: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id, IdRol: role.IdRol, DFechaModificacion: new Date() } });
  const token = createSecureToken();
  await prisma.sesion.create({
    data: { IdUsuario: fixture.user.id, IdOrganizacion: fixture.organizationId, STokenHash: hashToken(token), DFechaExpiracion: new Date(Date.now() + 3_600_000), DFechaUltimaActividad: new Date() },
  });
  const jar = new TestCookieJar();
  jar.set(AUTH_SESSION_COOKIE, token);
  return jar;
}

before(async () => {
  const [own, other, runner] = await Promise.all([createValuationFixture(), createValuationFixture(), createValuationFixture()]);
  operator = await signIn(own);
  someoneElse = await signIn(other);
  platformOperator = await signIn(runner);
  process.env.OPERATOR_EMAILS = runner.user.email;
  operatorId = own.user.id;
  process.env.BLOG_PUBLISHER_EMAILS = `otra@example.test, ${own.user.email.toUpperCase()}`;
  organization = (await prisma.organizacion.findUniqueOrThrow({ where: { IdOrganizacion: own.organizationId } })).UIdentificadorPublico;
});

beforeEach(() => rateLimits.blogWrite.reset(`blog:${operatorId}`));

after(async () => {
  process.env.OPERATOR_EMAILS = previousOperators;
  process.env.BLOG_PUBLISHER_EMAILS = previousPublishers;
  await prisma.publicacionBlog.deleteMany({ where: { STitulo: { contains: tag } } });
  await rm(join(process.cwd(), "public", "organizaciones", organization), { recursive: true, force: true });
  await prisma.$disconnect();
});

const json = (method: string, body: unknown) => new Request("http://localhost/api/publicaciones", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const data = async (response: Response) => ((await response.json()) as { data: BlogPostDraft }).data;
const errorOf = async (response: Response) => ((await response.json()) as { error: string }).error;

async function create(title = `Publicación ${tag}`, category = "METODOS", jar = operator) {
  const response = await withCookies(jar, () => createRoute(json("POST", { title, category })));
  assert.equal(response.status, 201);
  return ((await response.json()) as { data: { id: string } }).data.id;
}

const save = (id: string, patch: object, jar = operator) => withCookies(jar, () => saveRoute(json("PUT", patch), context(id)));
const state = (id: string, body: object, jar = operator) => withCookies(jar, () => stateRoute(json("POST", body), context(id)));
const trash = (id: string, jar = operator) => withCookies(jar, () => deleteRoute(new Request("http://localhost/", { method: "DELETE" }), context(id)));

async function fields(id: string) {
  const row = await prisma.publicacionBlog.findUniqueOrThrow({ where: { UIdentificadorPublico: id } });
  return {
    title: row.STitulo, slug: row.SSlug, summary: "Un resumen inventado", content: "## Título\n\nTexto con **acentuación** inventada.", category: row.SCategoria, author: "Ana Inventada",
    sourceName: "", sourceUrl: "", eventStart: null as string | null, eventEnd: null as string | null, eventVenue: "", coverAlt: "", seoTitle: "", seoDescription: "", tags: ["homologación"],
    base: row.DFechaModificacion.toISOString(),
  };
}

const isPublic = async (slug: string) => (await findPublicPost(slug)) !== null;
const image = async () => new File([new Uint8Array(await sharp({ create: { width: 1800, height: 1000, channels: 3, background: "#123456" } }).png().toBuffer())], "portada.png", { type: "image/png" });
const upload = async (id: string, file: File, jar = operator) => {
  const form = new FormData();
  form.set("file", file);
  return withCookies(jar, () => uploadCoverRoute(new Request("http://localhost/", { method: "POST", body: form }), context(id)));
};

test("only who publishes writes: a platform operator, anyone else, signed in or not, gets 404", async () => {
  const id = await create(`Ajena ${tag}`);
  for (const jar of [platformOperator, someoneElse, new TestCookieJar()]) {
    const attempts = [
      withCookies(jar, () => createRoute(json("POST", { title: "x", category: "DOF" }))),
      save(id, await fields(id), jar),
      state(id, { action: "publicar" }, jar),
      trash(id, jar),
      upload(id, await image(), jar),
      withCookies(jar, () => removeCoverRoute(new Request("http://localhost/", { method: "DELETE" }), context(id))),
    ];
    for (const response of await Promise.all(attempts)) assert.equal(response.status, 404);
  }
  assert.equal((await prisma.publicacionBlog.findUniqueOrThrow({ where: { UIdentificadorPublico: id } })).DFechaEliminacion, null);
  assert.equal((await save("no-es-uuid", {})).status, 404);
  assert.equal((await save(randomUUID(), await fields(id))).status, 404);
});

test("from draft to the site and back: what is not published is not found", async () => {
  const id = await create(`Camino ${tag}`);
  const draft = await fields(id);
  assert.equal(draft.slug, `camino-${tag}`);
  assert.equal(await isPublic(draft.slug), false);

  // Incomplete, it is not published.
  const early = await state(id, { action: "publicar" });
  assert.equal(early.status, 400);
  assert.match(await errorOf(early), /falta el resumen y el texto/);

  assert.equal((await save(id, draft)).status, 200);
  const published = await state(id, { action: "publicar" });
  assert.equal(published.status, 200);
  assert.equal((await data(published)).status, "PUBLICADA");
  assert.equal(await isPublic(draft.slug), true);
  assert.ok((await sitemap()).some((entry) => entry.url.endsWith(`/blog/${draft.slug}`)));
  assert.match(await (await rssRoute()).text(), new RegExp(`/blog/${draft.slug}<`));
  assert.ok((await listLatestPosts(50)).some((post) => post.slug === draft.slug));

  // On the site it stays complete, and keeps its address.
  const now = await fields(id);
  assert.match(await errorOf(await save(id, { ...now, summary: "" })), /Falta el resumen\. La publicación está a la vista/);
  assert.match(await errorOf(await save(id, { ...now, slug: `otra-${tag}` })), /dirección ya no se cambia/);
  const firstDate = (await prisma.publicacionBlog.findUniqueOrThrow({ where: { UIdentificadorPublico: id } })).DFechaPublicacion;

  assert.equal((await data(await state(id, { action: "despublicar" }))).status, "DESPUBLICADA");
  assert.equal(await isPublic(draft.slug), false);
  assert.ok(!(await sitemap()).some((entry) => entry.url.endsWith(`/blog/${draft.slug}`)));
  assert.equal((await state(id, { action: "despublicar" })).status, 400);

  assert.equal((await state(id, { action: "publicar" })).status, 200);
  const again = await prisma.publicacionBlog.findUniqueOrThrow({ where: { UIdentificadorPublico: id } });
  assert.deepEqual(again.DFechaPublicacion, firstDate, "published again, it keeps its first date");

  const actions = (await prisma.auditoria.findMany({ where: { SEntidad: BLOG_AUDIT_ENTITY, SIdentificadorEntidad: id }, orderBy: { DFechaEvento: "asc" } })).map((row) => row.SAccion);
  assert.deepEqual(actions, ["BLOG_POST_CREATE", "BLOG_POST_SAVE", "BLOG_POST_PUBLISH", "BLOG_POST_UNPUBLISH", "BLOG_POST_PUBLISH"]);
});

test("news and the DOF need their official source; a congress, its date and venue", async () => {
  const news = await create(`Noticia ${tag}`, "DOF");
  await save(news, await fields(news));
  assert.match(await errorOf(await state(news, { action: "publicar" })), /fuente oficial/);
  await save(news, { ...(await fields(news)), sourceName: "Fuente inventada", sourceUrl: "https://fuente.example.test/nota" });
  assert.equal((await state(news, { action: "publicar" })).status, 200);

  const congress = await create(`Congreso ${tag}`, "CONGRESOS");
  await save(congress, await fields(congress));
  assert.match(await errorOf(await state(congress, { action: "publicar" })), /la fecha del evento y la sede del evento/);
  await save(congress, { ...(await fields(congress)), eventStart: "2027-03-05", eventEnd: "2027-03-07", eventVenue: "Ciudad Inventada" });
  assert.equal((await state(congress, { action: "publicar" })).status, 200);
  const post = await findPublicPost(`congreso-${tag}`);
  assert.deepEqual([post?.eventStart, post?.eventEnd, post?.eventVenue], ["2027-03-05", "2027-03-07", "Ciudad Inventada"]);
});

test("scheduled: hidden until its date, and only a date still ahead", async () => {
  const id = await create(`Programada ${tag}`);
  await save(id, await fields(id));
  assert.equal((await state(id, { action: "programar", at: "2020-01-01T09:00" })).status, 400);
  const at = new Date(Date.now() + 3 * 86_400_000 - 6 * 3_600_000).toISOString().slice(0, 16);
  assert.equal((await data(await state(id, { action: "programar", at }))).status, "PROGRAMADA");
  assert.equal(await isPublic(`programada-${tag}`), false);

  // Its date comes: no one has to do anything.
  await prisma.publicacionBlog.update({ where: { UIdentificadorPublico: id }, data: { DFechaPublicacion: new Date(Date.now() - 1000) } });
  assert.equal(await isPublic(`programada-${tag}`), true);

  const other = await create(`Desprogramada ${tag}`);
  await save(other, await fields(other));
  await state(other, { action: "programar", at });
  const back = await data(await state(other, { action: "despublicar" }));
  assert.deepEqual([back.status, back.publishedAt, back.slugLocked], ["BORRADOR", null, false]);
});

test("the trash: off the site at once, and back as it was but out of sight", async () => {
  const id = await create(`Papelera ${tag}`);
  await save(id, await fields(id));
  await state(id, { action: "publicar" });
  assert.equal((await trash(id)).status, 204);
  assert.equal(await isPublic(`papelera-${tag}`), false);
  assert.equal((await save(id, await fields(id))).status, 404, "nothing is written in the trash");
  // Its address stays its own meanwhile.
  const twin = await create(`Papelera ${tag}`);
  assert.equal((await fields(twin)).slug, `papelera-${tag}-2`);
  assert.equal((await save(twin, { ...(await fields(twin)), slug: `papelera-${tag}` })).status, 409);

  const restored = await data(await state(id, { action: "restaurar" }));
  assert.deepEqual([restored.status, restored.content, restored.slug], ["DESPUBLICADA", "## Título\n\nTexto con **acentuación** inventada.", `papelera-${tag}`]);
  assert.equal(await isPublic(`papelera-${tag}`), false);
  assert.equal((await state(id, { action: "publicar" })).status, 200);
});

test("a save over someone else's newer one is refused", async () => {
  const id = await create(`Dos pestañas ${tag}`);
  const tab = await fields(id);
  assert.equal((await save(id, { ...tab, summary: "De la otra pestaña" })).status, 200);
  const late = await save(id, { ...tab, summary: "De esta" });
  assert.equal(late.status, 409);
  assert.equal((await prisma.publicacionBlog.findUniqueOrThrow({ where: { UIdentificadorPublico: id } })).SResumen, "De la otra pestaña");
});

test("the list: by category, by words without accents, and page by page", async () => {
  const words = `palabra${tag}`;
  for (let index = 0; index < 11; index += 1) {
    const id = await create(`Lista ${index} ${tag}`, index === 0 ? "VIVIENDA" : "METODOS");
    await save(id, { ...(await fields(id)), content: `Valuación ${words} número ${index}` });
    await state(id, { action: "publicar" });
  }
  const first = await listPublicPosts({ q: `VALUACION ${words}`, page: 1 });
  assert.deepEqual([first.total, first.items.length], [11, 9]);
  const second = await listPublicPosts({ q: words, page: 2 });
  assert.equal(second.items.length, 2);
  assert.equal(new Set([...first.items, ...second.items].map((post) => post.slug)).size, 11);
  assert.equal((await listPublicPosts({ category: "VIVIENDA", q: words, page: 1 })).total, 1);
  assert.equal((await listPublicPosts({ q: `${words} ausente`, page: 1 })).total, 0);
  assert.equal((await listPublicPosts({ q: "%", page: 1 })).total, 0, "% is a character, not a wildcard");
});

test("the cover: an image of its own, public only while its post is", async () => {
  const id = await create(`Portada ${tag}`);
  const text = new File(["<svg xmlns='http://www.w3.org/2000/svg'/>"], "x.svg", { type: "image/svg+xml" });
  assert.equal((await upload(id, text)).status, 400);
  const before = await fields(id);
  const uploaded = await data(await upload(id, await image()));
  const coverId = uploaded.coverUrl?.split("/").at(-1) ?? "";
  assert.ok(coverId);
  // Uploading it does not make the text being written look old.
  assert.equal((await save(id, before)).status, 200);
  assert.match(await errorOf(await state(id, { action: "publicar" })), /descripción de la portada/);

  const open = (jar: TestCookieJar, file = coverId) => withCookies(jar, () => coverRoute(new Request(`http://localhost/api/blog/portadas/${file}`), context(file)));
  assert.equal((await open(new TestCookieJar())).status, 404, "of a draft, nobody");
  assert.equal((await open(someoneElse)).status, 404);
  assert.equal((await open(operator)).status, 302, "but the operator");

  await save(id, { ...(await fields(id)), coverAlt: "Una sala inventada" });
  assert.equal((await state(id, { action: "publicar" })).status, 200);
  const shown = await open(new TestCookieJar());
  assert.equal(shown.status, 302);
  assert.match(shown.headers.get("cache-control") ?? "", /^public, max-age=300$/);
  const stored = await prisma.archivo.findUniqueOrThrow({ where: { UIdentificadorPublico: coverId } });
  assert.equal(stored.STipoMime, "image/jpeg");
  assert.equal((await sharp(join(process.cwd(), "public", stored.SClaveObjeto)).metadata()).width, 1280);

  // A file that is no cover cannot be asked for here.
  const other = await prisma.archivo.create({
    data: {
      UIdentificadorPublico: randomUUID(), IdOrganizacion: stored.IdOrganizacion, IdUsuarioCarga: stored.IdUsuarioCarga, IdTipoArchivo: stored.IdTipoArchivo, SBucket: "local",
      SClaveObjeto: `organizaciones/${organization}/privado-${tag}.jpg`, SNombreOriginal: "x.jpg", STipoMime: "image/jpeg", ITamanoBytes: BigInt(1), SChecksum: "x",
    },
  });
  assert.equal((await open(new TestCookieJar(), other.UIdentificadorPublico)).status, 404);
  assert.equal((await open(operator, "no-es-uuid")).status, 404);

  // Replaced, the one before stops answering; off the site, the new one too.
  const next = await data(await upload(id, await image()));
  assert.equal((await open(operator)).status, 404);
  const nextId = next.coverUrl?.split("/").at(-1) ?? "";
  assert.equal((await open(new TestCookieJar(), nextId)).status, 302);
  await state(id, { action: "despublicar" });
  assert.equal((await open(new TestCookieJar(), nextId)).status, 404);
  const removed = await withCookies(operator, () => removeCoverRoute(new Request("http://localhost/", { method: "DELETE" }), context(id)));
  assert.equal((await data(removed)).coverUrl, null);
});

test("writing has a limit", async () => {
  for (let index = 0; index < 60; index += 1) rateLimits.blogWrite.consume(`blog:${operatorId}`);
  const response = await withCookies(operator, () => createRoute(json("POST", { title: `De más ${tag}`, category: "METODOS" })));
  assert.equal(response.status, 429);
  assert.ok(response.headers.get("retry-after"));
});

/** What next/navigation throws: a redirect to where, or a 404. */
async function pageOutcome(jar: TestCookieJar) {
  try {
    await withCookies(jar, () => requireBlogPublisherPage("/publicaciones"));
    return "abre";
  } catch (error) {
    const digest = String((error as { digest?: string }).digest ?? "");
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    if (digest.endsWith(";404")) return "404";
    throw error;
  }
}

test("the pages: who publishes opens them; the operator and anyone else get 404; without a session, the login", async () => {
  assert.equal(await pageOutcome(operator), "abre");
  assert.equal(await pageOutcome(platformOperator), "404");
  assert.equal(await pageOutcome(someoneElse), "404");
  assert.match(await pageOutcome(new TestCookieJar()), /^\/iniciar-sesion\?reason=required&redirectTo=%2Fpublicaciones$/);
  const denied = await prisma.auditoria.count({ where: { SAccion: "BLOG_ACCESS_DENIED", IdUsuario: { not: null }, DFechaEvento: { gte: new Date(Date.now() - 60_000) } } });
  assert.ok(denied >= 2, "who is turned away leaves a trace");
});

test("publishing opens nothing else: not the operator's pages", async () => {
  const response = await withCookies(operator, () => userDirectoryExport(new Request("http://localhost/api/operador/usuarios/exportar")));
  assert.equal(response.status, 404);
});

test("without the list nobody publishes", async () => {
  const list = process.env.BLOG_PUBLISHER_EMAILS;
  process.env.BLOG_PUBLISHER_EMAILS = "";
  try {
    assert.equal(await pageOutcome(operator), "404");
    assert.equal((await withCookies(operator, () => createRoute(json("POST", { title: "x", category: "DOF" })))).status, 404);
  } finally {
    process.env.BLOG_PUBLISHER_EMAILS = list;
  }
});
