/** The blog of the site: its text is never markup, its addresses, what a post needs to be published, and what search engines read. */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AUTH_PUBLIC_PATHS } from "../src/features/auth/constants/auth.constants";
import { safeRedirectPath } from "../src/security/validation/redirect-safety";
import { isBlogPublisher } from "../src/features/blog/blog-access";
import { blogListHref } from "../src/features/blog/blog-categories";
import { parseBlogListParams } from "../src/features/blog/blog-list-params";
import { blogPlainText, parseBlogMarkdown, safeLink } from "../src/features/blog/blog-markdown";
import { blogRss } from "../src/features/blog/blog-rss";
import { blogPostActionSchema, blogPostSaveSchema, blogStatus, formatBlogDateTime, formatEventDates, mexicoDateTime, mexicoLocalInput, normalizeBlogSearch, problemsSentence, publishProblems, slugify } from "../src/features/blog/blog-rules";
import { blogPostStructuredData } from "../src/features/blog/blog-structured-data";
import type { BlogPostView } from "../src/features/blog/blog.repository";
import { BlogContent } from "../src/features/blog/components/blog-content";
import { toggleMark, togglePrefix } from "../src/features/blog/components/blog-text-editor";
import { SiteFooter, SiteHeader } from "../src/features/marketing/components/site-chrome";

const html = (source: string) => renderToStaticMarkup(<BlogContent source={source} />);

test("a post's text is drawn as headings, lists, quotes, tables and links", () => {
  const page = html("# Uno\n\n### Dos\n\nPárrafo con **negrita** y *cursiva*.\nOtro renglón.\n\n- a\n- b\n\n3. tres\n4. cuatro\n\n> cita\n\n| Zona | Variación |\n| --- | --- |\n| Norte | 1.5 |\n| Sur |");
  assert.match(page, /<h2[^>]*>Uno<\/h2>/, "the page's only H1 is its title");
  assert.match(page, /<h3[^>]*>Dos<\/h3>/);
  assert.match(page, /<strong[^>]*>negrita<\/strong> y <em>cursiva<\/em>/);
  assert.match(page, /<br\/>Otro renglón/);
  assert.match(page, /<ul[^>]*>.*a.*b.*<\/ul>/);
  assert.match(page, /<ol start="3"/);
  assert.match(page, /<blockquote[^>]*>.*cita/);
  assert.match(page, /<th scope="col"[^>]*>Zona<\/th>/);
  assert.equal((page.match(/<td/g) ?? []).length, 4, "a short row is completed");
});

test("nothing a post says becomes markup, and no link runs code or leaves the site unseen", () => {
  const page = html('<script>alert(1)</script> <img src=x onerror=alert(1)> [pulsa](javascript:alert(1)) [datos](data:text/html,x) [otro](//evil.test) [otro](/\\evil.test) [u](https://user:pass@evil.test) **<b>x</b>**');
  assert.doesNotMatch(page, /<script|<img|<b>|href=/);
  assert.match(page, /&lt;script&gt;/);
  assert.match(page, /pulsa/, "the words of a refused link stay");
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "//evil.test", "/\\evil.test", "\\\\evil.test", "java\tscript:alert(1)", "ftp://x.test", "", "#x"]) {
    assert.equal(safeLink(bad), null, bad);
  }
  assert.deepEqual(safeLink("/registro"), { href: "/registro", external: false });
  assert.deepEqual(safeLink("https://www.dof.gob.mx/nota"), { href: "https://www.dof.gob.mx/nota", external: true });
});

test("a link to another site opens apart, with no access to this page; one of the site does not", () => {
  assert.match(html("[DOF](https://www.dof.gob.mx/nota?codigo=1)"), /<a href="https:\/\/www\.dof\.gob\.mx\/nota\?codigo=1" target="_blank" rel="noopener noreferrer nofollow"/);
  assert.match(html("Ver https://www.gob.mx/shf."), /href="https:\/\/www\.gob\.mx\/shf"/, "a bare address is a link, without the final point");
  const own = html("[Crear cuenta](/registro)");
  assert.match(own, /href="\/registro"/);
  assert.doesNotMatch(own, /target=/);
});

test("any text ends: long lines, unclosed marks and loose pipes", () => {
  const started = Date.now();
  for (const source of ["*".repeat(20_000), "[".repeat(20_000), "**a".repeat(8_000), "_a".repeat(10_000), "|".repeat(5_000), "> ".repeat(5_000), "[a](".repeat(8_000), "https://".repeat(5_000), "#", "- ", "1. ", "| a |\n| b |"]) {
    parseBlogMarkdown(source);
  }
  assert.ok(Date.now() - started < 5_000, `${Date.now() - started} ms`);
  assert.equal(blogPlainText("## Índice\n\n- **uno** [dos](https://x.test)"), "Índice uno dos");
});

test("the buttons write their marks and take them off", () => {
  const apply = (text: string, edit: { start: number; end: number; text: string }) => text.slice(0, edit.start) + edit.text + text.slice(edit.end);
  const once = toggleMark("un dato", 3, 7, "**", "negrita");
  assert.equal(apply("un dato", once), "un **dato**");
  assert.equal(apply("un **dato**", toggleMark("un **dato**", once.selectFrom, once.selectTo, "**", "negrita")), "un dato", "the same selection again undoes it");
  assert.equal(apply("un **dato**", toggleMark("un **dato**", 5, 9, "*", "cursiva")), "un ***dato***", "italic does not break a bold");
  assert.equal(apply("a dato b", toggleMark("a dato b", 1, 7, "*", "cursiva")), "a *dato* b", "the spaces stay outside");
  assert.equal(apply("", toggleMark("", 0, 0, "**", "negrita")), "**negrita**");
  assert.equal(apply("uno\ndos", togglePrefix("uno\ndos", 0, 7, "1. ")), "1. uno\n2. dos");
  assert.equal(apply("1. uno\n2. dos", togglePrefix("1. uno\n2. dos", 0, 13, "- ")), "- uno\n- dos");
  assert.equal(apply("## uno", togglePrefix("## uno", 6, 6, "## ")), "uno");
  assert.equal(apply("uno\ndos", togglePrefix("uno\ndos", 5, 5, "## ")), "uno\n## dos");
});

test("addresses, search and dates", () => {
  assert.equal(slugify("  Índice SHF: ¿qué cambió en 2027? "), "indice-shf-que-cambio-en-2027");
  assert.equal(slugify("¿?"), "publicacion");
  assert.ok(slugify("palabra ".repeat(40)).length <= 90);
  assert.equal(normalizeBlogSearch("  Valuación   MÉTODOS "), "valuacion metodos");
  assert.equal(mexicoDateTime("2027-07-15T09:30")?.toISOString(), "2027-07-15T15:30:00.000Z", "no daylight saving in central Mexico");
  assert.equal(mexicoLocalInput(new Date("2027-07-15T15:30:00Z")), "2027-07-15T09:30");
  assert.equal(mexicoDateTime("2027-02-30T09:30"), null);
  assert.equal(formatBlogDateTime("2027-01-10T22:38:00Z"), "10 de enero de 2027, 16:38");
  assert.equal(formatEventDates("2027-03-05", null), "5 de marzo de 2027");
  assert.equal(formatEventDates("2027-03-05", "2027-03-07"), "del 5 al 7 de marzo de 2027");
  assert.equal(formatEventDates("2027-03-30", "2027-04-02"), "del 30 de marzo de 2027 al 2 de abril de 2027");
});

test("a post is scheduled while its date is ahead, and nothing else is public", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  assert.equal(blogStatus("PUBLICADA", new Date("2027-01-10T12:00:01Z"), now), "PROGRAMADA");
  assert.equal(blogStatus("PUBLICADA", now, now), "PUBLICADA");
  assert.equal(blogStatus("PUBLICADA", null, now), "BORRADOR");
  assert.equal(blogStatus("DESPUBLICADA", new Date("2027-01-01T00:00:00Z"), now), "DESPUBLICADA");
  assert.equal(blogStatus("BORRADOR", null, now), "BORRADOR");
});

const complete = { title: "T", summary: "R", content: "Texto", sourceName: "", sourceUrl: "", eventStart: null, eventVenue: "", coverAlt: "", hasCover: false };

test("what a post needs before it is published, by category", () => {
  assert.deepEqual(publishProblems({ ...complete, category: "METODOS" }), []);
  for (const category of ["NOTICIAS", "DOF"] as const) {
    assert.deepEqual(publishProblems({ ...complete, category }), ["el nombre de la fuente oficial", "la liga de la fuente oficial"]);
    assert.deepEqual(publishProblems({ ...complete, category, sourceName: "DOF", sourceUrl: "https://www.dof.gob.mx/x" }), []);
    assert.equal(publishProblems({ ...complete, category, sourceName: "DOF", sourceUrl: "javascript:alert(1)" }).length, 1);
  }
  assert.deepEqual(publishProblems({ ...complete, category: "CONGRESOS" }), ["la fecha del evento", "la sede del evento"]);
  assert.deepEqual(publishProblems({ ...complete, category: "METODOS", hasCover: true }), ["la descripción de la portada"]);
  assert.deepEqual(publishProblems({ ...complete, category: "METODOS", title: " ", summary: "", content: "  \n " }), ["el título", "el resumen", "el texto"]);
  assert.equal(problemsSentence(["el título", "el resumen", "el texto"]), "Falta el título, el resumen y el texto.");
});

const input = { ...complete, hasCover: undefined, slug: "t", category: "METODOS", author: "", eventEnd: null, seoTitle: "", seoDescription: "", tags: [], base: "2027-01-01T00:00:00.000Z" };

test("the API takes only the fields of a post, well formed", () => {
  const { hasCover: _, ...valid } = input;
  const ok = (patch: object) => blogPostSaveSchema.safeParse({ ...valid, ...patch }).success;
  assert.equal(ok({}), true);
  for (const patch of [{ title: " " }, { slug: "Á" }, { slug: "a.b" }, { slug: "../x" }, { slug: "-a" }, { category: "OTRA" }, { sourceUrl: "javascript:alert(1)" }, { sourceUrl: "www.dof.gob.mx" }, { eventStart: "2027-02-30" }, { eventStart: "2027-03-05", eventEnd: "2027-03-04" }, { tags: Array(11).fill("x") }, { content: "x".repeat(60_001) }, { status: "PUBLICADA" }, { publishedAt: "2020-01-01" }]) {
    assert.equal(ok(patch), false, JSON.stringify(patch).slice(0, 60));
  }
  assert.equal(blogPostActionSchema.safeParse({ action: "programar", at: "mañana" }).success, false);
  assert.equal(blogPostActionSchema.safeParse({ action: "eliminar" }).success, false);
});

test("the address of the list: what is not valid falls back to the whole list", () => {
  assert.deepEqual(parseBlogListParams({ categoria: "nada", q: "  ", page: "-3" }), { category: undefined, q: undefined, page: 1 });
  const params = parseBlogListParams({ categoria: "vivienda-y-mercado", q: ` a${"x".repeat(200)}`, page: "3" });
  assert.equal(params.category?.key, "VIVIENDA");
  assert.equal(params.q?.length, 80);
  assert.equal(params.page, 3);
  assert.equal(blogListHref({ category: "dof", q: "casa habitación", page: 2 }), "/blog?categoria=dof&q=casa+habitaci%C3%B3n&page=2");
  assert.equal(blogListHref({ page: 1 }), "/blog");
});

const view: BlogPostView = {
  slug: "congreso-inventado",
  title: "Congreso </script><script>alert(1)</script>",
  summary: "Resumen & más",
  category: "CONGRESOS",
  publishedAt: "2027-01-10T12:00:00.000Z",
  updatedAt: "2027-01-11T12:00:00.000Z",
  coverUrl: "/api/blog/portadas/1",
  coverAlt: "Sala",
  eventStart: "2027-03-05",
  eventEnd: "2027-03-07",
  eventVenue: "Ciudad Inventada",
  content: "Texto",
  author: "Ana Inventada",
  sourceName: "Colegio Inventado",
  sourceUrl: "https://colegio.example.test/",
  seoTitle: null,
  seoDescription: null,
  tags: ["valuación"],
  ai: null,
};

test("JSON-LD of a post: the article, its author, dates, source and event, and it can never close its script", () => {
  const json = blogPostStructuredData(view, { name: "Valuaxis Soft", url: "https://valuaxissoft.com" });
  assert.equal(json.includes("<"), false);
  const [article, trail] = (JSON.parse(json) as { "@graph": Record<string, unknown>[] })["@graph"];
  assert.equal(article["@type"], "Article");
  assert.equal(article.headline, view.title);
  assert.equal(article.mainEntityOfPage, "https://valuaxissoft.com/blog/congreso-inventado");
  assert.deepEqual(article.image, ["https://valuaxissoft.com/api/blog/portadas/1"]);
  assert.deepEqual(article.author, { "@type": "Person", name: "Ana Inventada" });
  assert.equal(article.datePublished, view.publishedAt);
  assert.equal(article.dateModified, view.updatedAt);
  assert.equal((article.about as Record<string, unknown>).startDate, "2027-03-05");
  assert.equal((article.citation as Record<string, unknown>).url, view.sourceUrl);
  assert.equal(trail["@type"], "BreadcrumbList");
});

test("RSS is well-formed whatever the titles say", () => {
  const feed = blogRss([{ ...view, title: `A & B <c> "d" ${String.fromCharCode(1)}` }], { name: "Valuaxis Soft", url: "https://valuaxissoft.com", description: "x" });
  assert.match(feed, /<title>A &amp; B &lt;c&gt; &quot;d&quot; <\/title>/);
  assert.match(feed, /<link>https:\/\/valuaxissoft\.com\/blog\/congreso-inventado<\/link>/);
  assert.match(feed, /<pubDate>Sun, 10 Jan 2027 12:00:00 GMT<\/pubDate>/);
});

test("the blog is public and the site links to it, also away from the landing", () => {
  assert.ok((AUTH_PUBLIC_PATHS as readonly string[]).includes("/blog"));
  const landing = renderToStaticMarkup(<SiteHeader />);
  assert.match(landing, /href="\/blog"/);
  const blog = renderToStaticMarkup(<SiteHeader sectionLinks={false} current="/blog" />);
  assert.match(blog, /<a[^>]*aria-current="page"[^>]*href="\/blog"|<a[^>]*href="\/blog"[^>]*aria-current="page"/);
  assert.match(blog, /href="\/iniciar-sesion"/);
  assert.match(blog, /href="\/registro"/);
  const signedIn = renderToStaticMarkup(<SiteHeader sectionLinks={false} signedIn />);
  assert.match(signedIn, /href="\/dashboard"/);
  assert.doesNotMatch(signedIn, /href="\/iniciar-sesion"/);
  const footer = renderToStaticMarkup(<SiteFooter />);
  assert.match(footer, /href="\/blog"/);
  assert.doesNotMatch(footer, /href="#/, "the footer is also under other pages: its anchors go to the landing");
});

test("who publishes is only who is in BLOG_PUBLISHER_EMAILS, apart from the operators", () => {
  const list = " Autor@Example.test ,otra@example.test,";
  assert.equal(isBlogPublisher("AUTOR@example.TEST", list), true);
  assert.equal(isBlogPublisher("x-autor@example.test", list), false);
  assert.equal(isBlogPublisher("autor@example.test", ""), false, "empty: nobody publishes");
  assert.equal(isBlogPublisher("autor@example.test", undefined), false);
  assert.equal(isBlogPublisher(null, list), false);
  assert.equal(safeRedirectPath("/publicaciones/abc"), "/publicaciones/abc", "after signing in, back to the post being written");
});
