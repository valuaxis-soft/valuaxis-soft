/**
 * Rules of the blog: its fields, what a post needs before it is published, its
 * state and its address. Pure: the form, the API and the tests share them.
 */
import { z } from "zod";
import { BLOG_CATEGORY_KEYS, isEventCategory, requiresSource, type BlogCategoryKey } from "./blog-categories";
import { blogPlainText } from "./blog-markdown";

export const BLOG_LIMITS = {
  title: 160,
  slug: 120,
  summary: 400,
  content: 60_000,
  author: 120,
  sourceName: 160,
  sourceUrl: 1000,
  venue: 200,
  coverAlt: 200,
  seoTitle: 70,
  seoDescription: 200,
  tags: 10,
  tag: 40,
  search: 80,
} as const;

/** The default author: the site itself. */
export const BLOG_DEFAULT_AUTHOR = "Valuaxis Soft";

/** What the trash, the list and the editor call each state. */
export const BLOG_STATUSES = ["BORRADOR", "PROGRAMADA", "PUBLICADA", "DESPUBLICADA"] as const;
export type BlogStatus = (typeof BLOG_STATUSES)[number];

export const BLOG_STATUS_LABELS: Record<BlogStatus, string> = {
  BORRADOR: "Borrador",
  PROGRAMADA: "Programada",
  PUBLICADA: "Publicada",
  DESPUBLICADA: "Despublicada",
};

/** The stored state and its date: a published post whose date is ahead is scheduled. */
export function blogStatus(stored: string, publishedAt: Date | null, now = new Date()): BlogStatus {
  if (stored === "PUBLICADA" && publishedAt) return publishedAt.getTime() > now.getTime() ? "PROGRAMADA" : "PUBLICADA";
  return stored === "DESPUBLICADA" ? "DESPUBLICADA" : "BORRADOR";
}

const stripAccents = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** A title as the end of an address: «Índice de precios 2027» → indice-de-precios-2027. */
export function slugify(text: string) {
  const slug = stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90)
    .replace(/-+$/, "");
  return slug || "publicacion";
}

/** Text as the blog's search compares it: no accents, no capitals, single spaces. */
export const normalizeBlogSearch = (text: string) => stripAccents(text).toLowerCase().replace(/\s+/g, " ").trim();

/** A web address someone else can open: http(s) with a host, and no user or password inside. */
export function isWebUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !url.username && !url.password;
  } catch {
    return false;
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

const text = (max: number) => z.string().trim().max(max);
const category = z.enum(BLOG_CATEGORY_KEYS, "Elige una categoría.");
const day = z
  .string()
  .regex(DATE, "La fecha no es válida.")
  .refine(isRealDate, "La fecha no es válida.")
  .nullable();

export const blogPostCreateSchema = z
  .object({ title: text(BLOG_LIMITS.title).min(1, "Escribe el título."), category })
  .strict();

export const blogPostSaveSchema = z
  .object({
    title: text(BLOG_LIMITS.title).min(1, "Escribe el título."),
    slug: z
      .string()
      .trim()
      .max(BLOG_LIMITS.slug)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "La dirección solo lleva minúsculas sin acento, números y guiones."),
    summary: text(BLOG_LIMITS.summary),
    content: z.string().max(BLOG_LIMITS.content),
    category,
    author: text(BLOG_LIMITS.author),
    sourceName: text(BLOG_LIMITS.sourceName),
    sourceUrl: text(BLOG_LIMITS.sourceUrl).refine((value) => !value || isWebUrl(value), "La liga de la fuente debe empezar con https:// o http://."),
    eventStart: day,
    eventEnd: day,
    eventVenue: text(BLOG_LIMITS.venue),
    coverAlt: text(BLOG_LIMITS.coverAlt),
    seoTitle: text(BLOG_LIMITS.seoTitle),
    seoDescription: text(BLOG_LIMITS.seoDescription),
    tags: z.array(text(BLOG_LIMITS.tag).min(1)).max(BLOG_LIMITS.tags),
    /** A draft written with AI: whether the reader sees the notice that says so. Ignored on a post written by hand. */
    aiNotice: z.boolean().optional(),
    /** `updatedAt` as the editor read it: a save over someone else's newer one is refused. */
    base: z.string().max(40),
  })
  .strict()
  .refine((post) => !post.eventStart || !post.eventEnd || post.eventEnd >= post.eventStart, {
    path: ["eventEnd"],
    message: "El evento no puede terminar antes de empezar.",
  });

export type BlogPostInput = z.infer<typeof blogPostSaveSchema>;

export const blogPostActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publicar") }).strict(),
  z.object({ action: z.literal("programar"), at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Elige la fecha y la hora.") }).strict(),
  z.object({ action: z.literal("despublicar") }).strict(),
  z.object({ action: z.literal("restaurar") }).strict(),
]);

export type BlogPostAction = z.infer<typeof blogPostActionSchema>;

type Publishable = Pick<BlogPostInput, "title" | "summary" | "content" | "sourceName" | "sourceUrl" | "eventStart" | "eventVenue" | "coverAlt"> & {
  category: BlogCategoryKey;
  hasCover: boolean;
};

/** What a post still needs before anyone can read it, in the order of the form. */
export function publishProblems(post: Publishable): string[] {
  const problems: string[] = [];
  if (!post.title.trim()) problems.push("el título");
  if (!post.summary.trim()) problems.push("el resumen");
  if (!blogPlainText(post.content)) problems.push("el texto");
  if (requiresSource(post.category)) {
    if (!post.sourceName.trim()) problems.push("el nombre de la fuente oficial");
    if (!isWebUrl(post.sourceUrl)) problems.push("la liga de la fuente oficial");
  }
  if (isEventCategory(post.category)) {
    if (!post.eventStart) problems.push("la fecha del evento");
    if (!post.eventVenue.trim()) problems.push("la sede del evento");
  }
  if (post.hasCover && !post.coverAlt.trim()) problems.push("la descripción de la portada");
  return problems;
}

/** «Falta el resumen y la liga de la fuente oficial.» */
export function problemsSentence(problems: readonly string[]) {
  return `Falta ${problems.length > 1 ? `${problems.slice(0, -1).join(", ")} y ${problems.at(-1)}` : problems[0]}.`;
}

/** Central Mexico has had no daylight saving since 2022: the date of the form, at its hour, is always −06:00. */
export function mexicoDateTime(local: string): Date | null {
  const date = new Date(`${local}:00-06:00`);
  return Number.isNaN(date.getTime()) || !isRealDate(local.slice(0, 10)) ? null : date;
}

/** A moment as the form's date and hour, in central Mexico. */
export const mexicoLocalInput = (date: Date) => new Date(date.getTime() - 6 * 3_600_000).toISOString().slice(0, 16);

const longDate = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" });
// Not «timeStyle»: the server and the browser join the date and the hour with different words, and the page would not hydrate.
const hourOfDay = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Mexico_City" });
const eventDay = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const formatBlogDate = (iso: string) => longDate.format(new Date(iso));
export const formatBlogDateTime = (iso: string) => `${longDate.format(new Date(iso))}, ${hourOfDay.format(new Date(iso))}`;

/** «5 de marzo de 2027», or «del 5 al 7 de marzo de 2027». */
export function formatEventDates(start: string, end: string | null) {
  const first = new Date(`${start}T00:00:00Z`);
  if (!end || end === start) return eventDay.format(first);
  const last = new Date(`${end}T00:00:00Z`);
  if (start.slice(0, 7) === end.slice(0, 7)) return `del ${first.getUTCDate()} al ${eventDay.format(last)}`;
  return `del ${eventDay.format(first)} al ${eventDay.format(last)}`;
}

const READING_WORDS_PER_MINUTE = 200;
/** Whole minutes of reading, never less than one. */
export const readingMinutes = (content: string) =>
  Math.max(1, Math.round(blogPlainText(content).split(/\s+/).filter(Boolean).length / READING_WORDS_PER_MINUTE));
