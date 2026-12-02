/** What the public site reads of the blog: only published posts whose date has come, never a draft or the trash. */
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/infrastructure/database/prisma-client";
import { isEventCategory, type BlogCategoryKey } from "./blog-categories";
import { BLOG_DEFAULT_AUTHOR, normalizeBlogSearch } from "./blog-rules";

export const BLOG_PAGE_SIZE = 9;

export type BlogPostCard = {
  slug: string;
  title: string;
  summary: string;
  category: BlogCategoryKey;
  publishedAt: string;
  coverUrl: string | null;
  coverAlt: string;
  eventStart: string | null;
  eventEnd: string | null;
  eventVenue: string | null;
};

export type BlogPostView = BlogPostCard & {
  content: string;
  author: string;
  updatedAt: string;
  sourceName: string | null;
  sourceUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  tags: string[];
};

/** The public address of a cover: it does not change or expire, and stops answering when the post is taken down. */
export const blogCoverUrl = (filePublicId: string) => `/api/blog/portadas/${filePublicId}`;

export const isoDay = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

export const tagsOf = (value: unknown): string[] => (Array.isArray(value) ? value.filter((tag): tag is string => typeof tag === "string") : []);

const coverSelect = { select: { UIdentificadorPublico: true } } as const;

const cardSelect = {
  SSlug: true,
  STitulo: true,
  SResumen: true,
  SCategoria: true,
  DFechaPublicacion: true,
  SPortadaTexto: true,
  DEventoInicio: true,
  DEventoFin: true,
  SEventoSede: true,
  portada: coverSelect,
} satisfies Prisma.PublicacionBlogSelect;

const viewSelect = {
  ...cardSelect,
  SContenido: true,
  SAutor: true,
  SFuenteNombre: true,
  SFuenteLiga: true,
  SSeoTitulo: true,
  SSeoDescripcion: true,
  JEtiquetas: true,
  DFechaModificacion: true,
  DFechaCreacion: true,
} satisfies Prisma.PublicacionBlogSelect;

type CardRow = Prisma.PublicacionBlogGetPayload<{ select: typeof cardSelect }>;
type ViewRow = Prisma.PublicacionBlogGetPayload<{ select: typeof viewSelect }>;

const toCard = (row: CardRow, fallbackDate: Date): BlogPostCard => ({
  slug: row.SSlug,
  title: row.STitulo,
  summary: row.SResumen,
  category: row.SCategoria as BlogCategoryKey,
  publishedAt: (row.DFechaPublicacion ?? fallbackDate).toISOString(),
  coverUrl: row.portada ? blogCoverUrl(row.portada.UIdentificadorPublico) : null,
  coverAlt: row.SPortadaTexto ?? "",
  // Kept if the post changes of category, shown only where it is an event.
  ...(isEventCategory(row.SCategoria)
    ? { eventStart: isoDay(row.DEventoInicio), eventEnd: isoDay(row.DEventoFin), eventVenue: row.SEventoSede }
    : { eventStart: null, eventEnd: null, eventVenue: null }),
});

const toView = (row: ViewRow): BlogPostView => {
  const published = row.DFechaPublicacion ?? row.DFechaModificacion;
  return {
    ...toCard(row, row.DFechaModificacion),
    content: row.SContenido,
    author: row.SAutor || BLOG_DEFAULT_AUTHOR,
    // Prepared before it was published, it was not «updated» before anyone could read it.
    updatedAt: (row.DFechaModificacion > published ? row.DFechaModificacion : published).toISOString(),
    sourceName: row.SFuenteNombre,
    sourceUrl: row.SFuenteLiga,
    seoTitle: row.SSeoTitulo,
    seoDescription: row.SSeoDescripcion,
    tags: tagsOf(row.JEtiquetas),
  };
};

/** The one rule of what the public may read. */
export const publicPostsWhere = (now = new Date()): Prisma.PublicacionBlogWhereInput => ({
  SEstado: "PUBLICADA",
  DFechaPublicacion: { lte: now },
  DFechaEliminacion: null,
});

const newestFirst = [{ DFechaPublicacion: "desc" }, { IdPublicacionBlog: "desc" }] satisfies Prisma.PublicacionBlogOrderByWithRelationInput[];

export async function listPublicPosts(input: { category?: BlogCategoryKey; q?: string; page: number }) {
  const words = normalizeBlogSearch(input.q ?? "").split(" ").filter(Boolean).slice(0, 8);
  const where: Prisma.PublicacionBlogWhereInput = {
    ...publicPostsWhere(),
    ...(input.category ? { SCategoria: input.category } : {}),
    // Every word typed, anywhere in the post. Prisma leaves LIKE's own characters as they come: here they are only characters.
    AND: words.map((word) => ({ SBusqueda: { contains: word.replace(/[\\%_]/g, "\\$&") } })),
  };
  const [rows, total] = await Promise.all([
    prisma.publicacionBlog.findMany({ where, select: cardSelect, orderBy: newestFirst, skip: (input.page - 1) * BLOG_PAGE_SIZE, take: BLOG_PAGE_SIZE }),
    prisma.publicacionBlog.count({ where }),
  ]);
  return { items: rows.map((row) => toCard(row, new Date())), total };
}

/** A published post by its address; null for a draft, a scheduled one, one taken down or in the trash. */
export const findPublicPost = cache(async (slug: string): Promise<BlogPostView | null> => {
  const row = await prisma.publicacionBlog.findFirst({ where: { ...publicPostsWhere(), SSlug: slug }, select: viewSelect });
  return row ? toView(row) : null;
});

/** Any post as its page would show it, for the publisher's preview. */
export async function findPostForPreview(publicId: string): Promise<BlogPostView | null> {
  const row = await prisma.publicacionBlog.findUnique({ where: { UIdentificadorPublico: publicId }, select: viewSelect });
  return row ? toView(row) : null;
}

/** «Sigue leyendo»: the latest others, those of the same category first. */
export async function listRelatedPosts(post: Pick<BlogPostCard, "slug" | "category">, take = 3): Promise<BlogPostCard[]> {
  const query = (category: Prisma.PublicacionBlogWhereInput["SCategoria"], limit: number) =>
    prisma.publicacionBlog.findMany({
      where: { ...publicPostsWhere(), SSlug: { not: post.slug }, SCategoria: category },
      select: cardSelect,
      orderBy: newestFirst,
      take: limit,
    });
  const same = await query(post.category, take);
  const others = same.length < take ? await query({ not: post.category }, take - same.length) : [];
  return [...same, ...others].map((row) => toCard(row, new Date()));
}

/**
 * The latest posts for the landing and «Inicio». Those pages must open even if
 * the blog cannot be read: an error shows no strip.
 */
export async function listLatestPosts(take = 3): Promise<BlogPostCard[]> {
  try {
    const rows = await prisma.publicacionBlog.findMany({ where: publicPostsWhere(), select: cardSelect, orderBy: newestFirst, take });
    return rows.map((row) => toCard(row, new Date()));
  } catch (error) {
    console.error("[BLOG_LATEST]", error);
    return [];
  }
}

/** Every public post for the sitemap. */
export async function listPublicPostAddresses() {
  const rows = await prisma.publicacionBlog.findMany({
    where: publicPostsWhere(),
    select: { SSlug: true, DFechaPublicacion: true, DFechaModificacion: true },
    orderBy: newestFirst,
    take: 5000,
  });
  return rows.map((row) => ({
    slug: row.SSlug,
    updatedAt: row.DFechaPublicacion && row.DFechaPublicacion > row.DFechaModificacion ? row.DFechaPublicacion : row.DFechaModificacion,
  }));
}

/** The storage key of a cover, and whether a post anyone can read shows it. */
export async function findCover(filePublicId: string) {
  const file = await prisma.archivo.findFirst({
    where: { UIdentificadorPublico: filePublicId, BActivo: true, DFechaEliminacion: null, portadasBlog: { some: {} } },
    select: { SClaveObjeto: true, portadasBlog: { where: publicPostsWhere(), select: { IdPublicacionBlog: true }, take: 1 } },
  });
  return file ? { key: file.SClaveObjeto, isPublic: file.portadasBlog.length > 0 } : null;
}
