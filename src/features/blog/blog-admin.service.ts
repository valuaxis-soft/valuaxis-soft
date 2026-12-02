/**
 * Writing the blog (/publicaciones): only who publishes (BLOG_PUBLISHER_EMAILS)
 * gets here; the routes check it. Every change leaves its trace in the audit log; nothing is
 * published by itself except what the publisher scheduled, and nothing is
 * erased: a deleted post waits in the trash.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { AuthUser } from "@/features/auth/model";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { saveUpload } from "@/features/files/services/upload";
import { prisma } from "@/infrastructure/database/prisma-client";
import { buildOrganizationAssetKey } from "@/infrastructure/storage/storage-keys";
import { storageProvider } from "@/infrastructure/storage/storage-provider";
import { blogAiMetaOf, type BlogAiMeta } from "./ai-drafts/blog-ai-meta";
import { blogCategory, isEventCategory, type BlogCategoryKey } from "./blog-categories";
import { blogPlainText } from "./blog-markdown";
import { blogCoverUrl, isoDay, tagsOf } from "./blog.repository";
import {
  BLOG_DEFAULT_AUTHOR,
  blogStatus,
  mexicoDateTime,
  normalizeBlogSearch,
  problemsSentence,
  publishProblems,
  slugify,
  type BlogPostAction,
  type BlogPostInput,
  type BlogStatus,
} from "./blog-rules";

export const BLOG_AUDIT_ENTITY = "PublicacionBlog";
const COVER_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const COVER_MAX_SIDE = 1280;

export class BlogPostError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409) {
    super(message);
    this.name = "BlogPostError";
  }
}

type Publisher = Pick<AuthUser, "id" | "organizationId">;
type Origin = { ip: string | null; userAgent: string | null };

const select = {
  IdPublicacionBlog: true,
  UIdentificadorPublico: true,
  SSlug: true,
  STitulo: true,
  SResumen: true,
  SContenido: true,
  SCategoria: true,
  SEstado: true,
  DFechaPublicacion: true,
  SAutor: true,
  SFuenteNombre: true,
  SFuenteLiga: true,
  DEventoInicio: true,
  DEventoFin: true,
  SEventoSede: true,
  SPortadaTexto: true,
  SSeoTitulo: true,
  SSeoDescripcion: true,
  JEtiquetas: true,
  DFechaModificacion: true,
  DFechaEliminacion: true,
  JRedaccionIa: true,
  portada: { select: { IdArchivo: true, UIdentificadorPublico: true, SClaveObjeto: true } },
} satisfies Prisma.PublicacionBlogSelect;

type Row = Prisma.PublicacionBlogGetPayload<{ select: typeof select }>;

export type BlogPostDraft = Omit<BlogPostInput, "base" | "aiNotice"> & {
  id: string;
  status: BlogStatus;
  publishedAt: string | null;
  /** Its address has been public: it stays, so the links people shared keep working. */
  slugLocked: boolean;
  coverUrl: string | null;
  updatedAt: string;
  deleted: boolean;
  /** Drafted with AI: its sources, data and notice (docs/BLOG.md); null when written by hand. */
  ai: BlogAiMeta | null;
};

/** Once it could be read, a post keeps its address. A scheduled one has not been read yet. */
const slugLocked = (row: Pick<Row, "DFechaPublicacion">, now = new Date()) => Boolean(row.DFechaPublicacion && row.DFechaPublicacion <= now);

function toDraft(row: Row): BlogPostDraft {
  return {
    id: row.UIdentificadorPublico,
    title: row.STitulo,
    slug: row.SSlug,
    summary: row.SResumen,
    content: row.SContenido,
    category: row.SCategoria as BlogCategoryKey,
    author: row.SAutor,
    sourceName: row.SFuenteNombre ?? "",
    sourceUrl: row.SFuenteLiga ?? "",
    eventStart: isoDay(row.DEventoInicio),
    eventEnd: isoDay(row.DEventoFin),
    eventVenue: row.SEventoSede ?? "",
    coverAlt: row.SPortadaTexto ?? "",
    seoTitle: row.SSeoTitulo ?? "",
    seoDescription: row.SSeoDescripcion ?? "",
    tags: tagsOf(row.JEtiquetas),
    status: blogStatus(row.SEstado, row.DFechaPublicacion),
    publishedAt: row.DFechaPublicacion?.toISOString() ?? null,
    slugLocked: slugLocked(row),
    coverUrl: row.portada ? blogCoverUrl(row.portada.UIdentificadorPublico) : null,
    updatedAt: row.DFechaModificacion.toISOString(),
    deleted: row.DFechaEliminacion !== null,
    ai: blogAiMetaOf(row.JRedaccionIa),
  };
}

async function findRow(id: string, options: { deleted: boolean }): Promise<Row> {
  const row = await prisma.publicacionBlog.findFirst({
    where: { UIdentificadorPublico: id, DFechaEliminacion: options.deleted ? { not: null } : null },
    select,
  });
  if (!row) throw new BlogPostError("No se encontró la publicación.", 404);
  return row;
}

export async function findPostDraft(id: string): Promise<BlogPostDraft | null> {
  const row = await prisma.publicacionBlog.findUnique({ where: { UIdentificadorPublico: id }, select });
  return row ? toDraft(row) : null;
}

export type BlogPostListItem = Pick<BlogPostDraft, "id" | "title" | "slug" | "category" | "status" | "publishedAt" | "updatedAt" | "deleted"> & {
  /** Drafted with AI. */
  ai: boolean;
};

/** Every post for the publisher, or the trash; the last one touched first. */
export async function listPostDrafts(scope: { deleted: boolean }): Promise<BlogPostListItem[]> {
  const rows = await prisma.publicacionBlog.findMany({
    where: { DFechaEliminacion: scope.deleted ? { not: null } : null },
    orderBy: { DFechaModificacion: "desc" },
    take: 500,
    select: { UIdentificadorPublico: true, STitulo: true, SSlug: true, SCategoria: true, SEstado: true, DFechaPublicacion: true, DFechaModificacion: true, JRedaccionIa: true },
  });
  return rows.map((row) => ({
    id: row.UIdentificadorPublico,
    title: row.STitulo,
    slug: row.SSlug,
    category: row.SCategoria as BlogCategoryKey,
    status: blogStatus(row.SEstado, row.DFechaPublicacion),
    publishedAt: row.DFechaPublicacion?.toISOString() ?? null,
    updatedAt: row.DFechaModificacion.toISOString(),
    deleted: scope.deleted,
    ai: row.JRedaccionIa !== null,
  }));
}

export const countDeletedPosts = () => prisma.publicacionBlog.count({ where: { DFechaEliminacion: { not: null } } });

const isDuplicateSlug = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

function audit(publisher: Publisher, origin: Origin, row: { UIdentificadorPublico: string; STitulo: string }, typeKey: string, action: string, metadata: Record<string, string | null> = {}) {
  return recordAuditEvent({
    typeKey,
    organizationId: publisher.organizationId,
    userId: publisher.id,
    entity: BLOG_AUDIT_ENTITY,
    entityId: row.UIdentificadorPublico,
    action,
    result: "EXITOSO",
    ip: origin.ip,
    userAgent: origin.userAgent,
    metadata: { titulo: row.STitulo, ...metadata },
  });
}

const searchText = (post: { title: string; summary: string; tags: readonly string[]; category: string; content: string; eventVenue: string; sourceName: string }) =>
  normalizeBlogSearch([post.title, post.summary, post.tags.join(" "), blogCategory(post.category)?.label ?? "", post.eventVenue, post.sourceName, blogPlainText(post.content)].join(" "));

/** A new draft: its title and category; the rest is written in the editor. */
export async function createPost(publisher: Publisher, input: { title: string; category: BlogCategoryKey }, origin: Origin) {
  const base = slugify(input.title);
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    // The trash keeps its addresses: a restored post must find its own free.
    if (await prisma.publicacionBlog.count({ where: { SSlug: slug } })) continue;
    try {
      const row = await prisma.publicacionBlog.create({
        data: {
          SSlug: slug,
          STitulo: input.title,
          SCategoria: input.category,
          SAutor: BLOG_DEFAULT_AUTHOR,
          SBusqueda: searchText({ ...input, summary: "", tags: [], content: "", eventVenue: "", sourceName: "" }),
          IdUsuarioCreacion: publisher.id,
          IdUsuarioModificacion: publisher.id,
        },
        select,
      });
      await audit(publisher, origin, row, "CREACION", "BLOG_POST_CREATE", { categoria: input.category });
      return { id: row.UIdentificadorPublico };
    } catch (error) {
      if (!isDuplicateSlug(error)) throw error;
    }
  }
  throw new BlogPostError("Ya hay muchas publicaciones con ese título. Escribe otro.", 409);
}

/** The reader's notice of an AI draft, turned on or off from the editor; a post written by hand has none. */
function aiNoticeChange(row: Row, notice: boolean | undefined): Pick<Prisma.PublicacionBlogUncheckedUpdateManyInput, "JRedaccionIa"> {
  const meta = blogAiMetaOf(row.JRedaccionIa);
  if (!meta || notice === undefined || meta.notice === notice) return {};
  return { JRedaccionIa: { ...meta, notice } as unknown as Prisma.InputJsonValue };
}

/** What the stored post still needs to be public (problemsSentence says it). */
const rowProblems = (row: Row) => publishProblems({ ...toDraft(row), hasCover: Boolean(row.portada) });

export async function savePost(publisher: Publisher, id: string, input: BlogPostInput, origin: Origin): Promise<BlogPostDraft> {
  const row = await findRow(id, { deleted: false });
  if (input.slug !== row.SSlug && slugLocked(row)) {
    throw new BlogPostError("La dirección ya no se cambia: la publicación ya se pudo leer y las ligas compartidas dejarían de abrir.", 400);
  }
  if (row.SEstado === "PUBLICADA") {
    // Readers see it as soon as it is saved (or on its date): it stays complete.
    const problems = publishProblems({ ...input, hasCover: Boolean(row.portada) });
    if (problems.length) throw new BlogPostError(`${problemsSentence(problems)} La publicación ${blogStatus(row.SEstado, row.DFechaPublicacion) === "PROGRAMADA" ? "está programada" : "está a la vista"}; complétala, o quítala del sitio para guardarla incompleta.`, 400);
  }
  const base = new Date(input.base);
  try {
    const { count } = await prisma.publicacionBlog.updateMany({
      where: { IdPublicacionBlog: row.IdPublicacionBlog, DFechaEliminacion: null, DFechaModificacion: Number.isNaN(base.getTime()) ? new Date(0) : base, SEstado: row.SEstado },
      data: {
        STitulo: input.title,
        SSlug: input.slug,
        SResumen: input.summary,
        SContenido: input.content.replace(/\r\n?/g, "\n"),
        SCategoria: input.category,
        SAutor: input.author || BLOG_DEFAULT_AUTHOR,
        SFuenteNombre: input.sourceName || null,
        SFuenteLiga: input.sourceUrl || null,
        DEventoInicio: input.eventStart ? new Date(`${input.eventStart}T00:00:00Z`) : null,
        DEventoFin: input.eventEnd ? new Date(`${input.eventEnd}T00:00:00Z`) : null,
        SEventoSede: input.eventVenue || null,
        SPortadaTexto: input.coverAlt || null,
        SSeoTitulo: input.seoTitle || null,
        SSeoDescripcion: input.seoDescription || null,
        JEtiquetas: input.tags,
        ...aiNoticeChange(row, input.aiNotice),
        SBusqueda: searchText(isEventCategory(input.category) ? input : { ...input, eventVenue: "" }),
        IdUsuarioModificacion: publisher.id,
        DFechaModificacion: new Date(),
      },
    });
    if (!count) throw new BlogPostError("La publicación se guardó en otra pestaña o por otra persona. Copia tus cambios y recarga la página para no escribir encima.", 409);
  } catch (error) {
    if (isDuplicateSlug(error)) throw new BlogPostError("Otra publicación (quizá en la papelera) ya usa esa dirección. Escribe otra.", 409);
    throw error;
  }
  await audit(publisher, origin, { ...row, STitulo: input.title }, "MODIFICACION", "BLOG_POST_SAVE", { estado: row.SEstado });
  return toDraft(await findRow(id, { deleted: false }));
}

/** Publishes, schedules, takes down or brings back from the trash. */
export async function changePostState(publisher: Publisher, id: string, input: BlogPostAction, origin: Origin): Promise<BlogPostDraft> {
  const row = await findRow(id, { deleted: input.action === "restaurar" });
  const now = new Date();
  const status = blogStatus(row.SEstado, row.DFechaPublicacion, now);

  if (input.action === "restaurar") {
    // It comes back out of sight: whoever restores it decides when to publish it again.
    await writeState(row, { DFechaEliminacion: null }, publisher);
    await audit(publisher, origin, row, "RESTAURACION", "BLOG_POST_RESTORE");
  } else if (input.action === "despublicar") {
    if (status === "PROGRAMADA") await writeState(row, { SEstado: "BORRADOR", DFechaPublicacion: null }, publisher);
    else if (status === "PUBLICADA") await writeState(row, { SEstado: "DESPUBLICADA" }, publisher);
    else throw new BlogPostError("La publicación no está en el sitio.", 400);
    await audit(publisher, origin, row, "CAMBIO_ESTADO", "BLOG_POST_UNPUBLISH", { de: status });
  } else {
    const problems = rowProblems(row);
    if (problems.length) throw new BlogPostError(`Para publicar: ${problemsSentence(problems).replace(/^Falta/, "falta")}`, 400);
    if (input.action === "programar") {
      if (status === "PUBLICADA") throw new BlogPostError("La publicación ya está en el sitio. Quítala del sitio antes de programarla.", 400);
      const at = mexicoDateTime(input.at);
      if (!at) throw new BlogPostError("La fecha no es válida.", 400);
      if (at <= now) throw new BlogPostError("Elige una fecha y hora que todavía no pasen.", 400);
      if (at.getTime() - now.getTime() > 366 * 86_400_000) throw new BlogPostError("Programa la publicación para dentro de un año o menos.", 400);
      // Taken down and scheduled again: its first date stays behind, and its address with it.
      if (slugLocked(row, now)) throw new BlogPostError("Esta publicación ya estuvo en el sitio: vuelve a publicarla directamente.", 400);
      await writeState(row, { SEstado: "PUBLICADA", DFechaPublicacion: at }, publisher);
      await audit(publisher, origin, row, "CAMBIO_ESTADO", "BLOG_POST_SCHEDULE", { de: status, fecha: at.toISOString() });
    } else {
      if (status === "PUBLICADA") throw new BlogPostError("La publicación ya está en el sitio.", 400);
      // Published again, it keeps its first date; from scheduled, its date is now.
      const first = row.DFechaPublicacion && row.DFechaPublicacion <= now ? row.DFechaPublicacion : now;
      await writeState(row, { SEstado: "PUBLICADA", DFechaPublicacion: first }, publisher);
      await audit(publisher, origin, row, "CAMBIO_ESTADO", "BLOG_POST_PUBLISH", { de: status });
    }
  }
  return toDraft(await findRow(id, { deleted: false }));
}

/** To the trash and off the site at once. */
export async function deletePost(publisher: Publisher, id: string, origin: Origin) {
  const row = await findRow(id, { deleted: false });
  const status = blogStatus(row.SEstado, row.DFechaPublicacion);
  await writeState(
    row,
    {
      DFechaEliminacion: new Date(),
      ...(status === "PROGRAMADA" ? { SEstado: "BORRADOR", DFechaPublicacion: null } : status === "PUBLICADA" ? { SEstado: "DESPUBLICADA" } : {}),
    },
    publisher,
  );
  await audit(publisher, origin, row, "ELIMINACION_LOGICA", "BLOG_POST_DELETE", { estado: status });
}

/** Only over the state just read: two clicks, or two people, never apply over each other. */
async function writeState(row: Row, data: Prisma.PublicacionBlogUncheckedUpdateManyInput, publisher: Publisher) {
  const { count } = await prisma.publicacionBlog.updateMany({
    where: { IdPublicacionBlog: row.IdPublicacionBlog, DFechaModificacion: row.DFechaModificacion },
    data: { ...data, IdUsuarioModificacion: publisher.id, DFechaModificacion: new Date() },
  });
  if (!count) throw new BlogPostError("La publicación cambió mientras tanto. Recarga la página e inténtalo de nuevo.", 409);
}

/** Replaces the cover with an image of the publisher's own. */
export async function replaceCover(publisher: Publisher, id: string, file: File, origin: Origin): Promise<BlogPostDraft> {
  const row = await findRow(id, { deleted: false });
  const organization = await prisma.organizacion.findUniqueOrThrow({
    where: { IdOrganizacion: publisher.organizationId },
    select: { UIdentificadorPublico: true },
  });
  const filePublicId = randomUUID();
  const upload = await saveUpload(file, {
    allowedMimeTypes: COVER_MIME_TYPES,
    generateDownloadUrl: false,
    maxSide: COVER_MAX_SIDE,
    key: buildOrganizationAssetKey(organization.UIdentificadorPublico, "compartidos", ["blog"], filePublicId, "jpg"),
  });
  try {
    await prisma.$transaction(async (tx) => {
      const fileType = await tx.tipoArchivo.findFirstOrThrow({ where: { SClave: "OTRO", BActivo: true }, select: { IdTipoArchivo: true } });
      const stored = await tx.archivo.create({
        data: {
          UIdentificadorPublico: filePublicId,
          IdOrganizacion: publisher.organizationId,
          IdUsuarioCarga: publisher.id,
          IdTipoArchivo: fileType.IdTipoArchivo,
          SBucket: upload.bucket,
          SClaveObjeto: upload.key,
          SNombreOriginal: upload.filename,
          SNombreAlmacenado: upload.storedFilename,
          STipoMime: upload.mimeType,
          SExtension: ".jpg",
          ITamanoBytes: BigInt(upload.size),
          SChecksum: upload.checksum,
          BPrivado: true,
          JMetadatos: { uso: "BLOG_PORTADA" },
        },
      });
      if (row.portada) await tx.archivo.update({ where: { IdArchivo: row.portada.IdArchivo }, data: { BActivo: false, DFechaEliminacion: new Date() } });
      await writeCover(tx, row, stored.IdArchivo, publisher);
    });
  } catch (error) {
    await discard(upload.key);
    throw error;
  }
  if (row.portada) await discard(row.portada.SClaveObjeto);
  await audit(publisher, origin, row, "CARGA_ARCHIVO", "BLOG_POST_COVER", { archivo: filePublicId });
  return toDraft(await findRow(id, { deleted: false }));
}

export async function removeCover(publisher: Publisher, id: string, origin: Origin): Promise<BlogPostDraft> {
  const row = await findRow(id, { deleted: false });
  if (row.portada) {
    const { IdArchivo, SClaveObjeto } = row.portada;
    await prisma.$transaction(async (tx) => {
      await writeCover(tx, row, null, publisher);
      await tx.archivo.update({ where: { IdArchivo }, data: { BActivo: false, DFechaEliminacion: new Date() } });
    });
    await discard(SClaveObjeto);
    await audit(publisher, origin, row, "MODIFICACION", "BLOG_POST_COVER_REMOVE");
  }
  return toDraft(await findRow(id, { deleted: false }));
}

/** The cover travels apart from the text: it keeps the date of the last save, so the text being written is not taken for an old one. */
async function writeCover(tx: Prisma.TransactionClient, row: Row, fileId: bigint | null, publisher: Publisher) {
  const { count } = await tx.publicacionBlog.updateMany({
    where: { IdPublicacionBlog: row.IdPublicacionBlog, DFechaModificacion: row.DFechaModificacion },
    data: { IdArchivoPortada: fileId, IdUsuarioModificacion: publisher.id, DFechaModificacion: row.DFechaModificacion },
  });
  if (!count) throw new BlogPostError("La publicación cambió mientras tanto. Inténtalo de nuevo.", 409);
}

const discard = (key: string) => storageProvider.deleteObject(key).catch((error) => console.error("[BLOG_COVER_CLEANUP]", error));
