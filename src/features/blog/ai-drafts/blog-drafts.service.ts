/**
 * A batch of blog drafts written by AI (docs/BLOG.md, «Borradores con IA»):
 * refresh the official series, look for what was published lately, write a
 * draft of each new topic and tell who publishes. Run by «Generar borradores»
 * in /publicaciones and by `pnpm blog:drafts` from the server's cron.
 *
 * Everything stays a BORRADOR: nothing is published by itself. A topic
 * already drafted in the last two months (published, pending or in the
 * trash) is not drafted again, and with too many drafts waiting nothing new
 * is written: each draft is billed.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { AiGateway, AiUsage } from "@/features/ai/ai-gateway";
import { AiGatewayError } from "@/features/ai/ai-gateway";
import { getAiGateway } from "@/features/ai/ai-gateway-provider";
import type { AuthUser } from "@/features/auth/model";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { parseOperatorEmails } from "@/features/operator/operator-access";
import { prisma } from "@/infrastructure/database/prisma-client";
import { getEmailService } from "@/infrastructure/email/email.service";
import { getPublicAppUrl } from "@/lib/public-url";
import { BLOG_AUDIT_ENTITY } from "../blog-admin.service";
import { BLOG_ADMIN_HREF, blogCategory } from "../blog-categories";
import { blogPlainText } from "../blog-markdown";
import { BLOG_DEFAULT_AUTHOR, normalizeBlogSearch } from "../blog-rules";
import { readIndicatorSnapshots, refreshIndicators, type IndicatorRefresh } from "../indicators/indicators.service";
import { blogAiMetaOf, type BlogAiMeta } from "./blog-ai-meta";
import {
  assembleDraftMarkdown,
  buildDraftPrompt,
  draftAnswerSchema,
  draftProblems,
  draftSlug,
  draftTags,
  sameSubject,
  type DraftAnswer,
  type DraftTopic,
} from "./blog-draft-rules";
import { searchFindings } from "./blog-findings";
import { findingTopic, indicatorsTopic } from "./blog-topics";
import { readDofFeed, relevantDofItems } from "./dof-feed";

/** Drafts one batch writes at most. */
export const BLOG_AI_MAX_DRAFTS = 3;
/** AI drafts waiting for review beyond which a batch writes nothing new. */
export const BLOG_AI_MAX_PENDING = 6;
/** A topic drafted within these days is not drafted again. */
const RECENT_DAYS = 60;

/** List prices per million tokens and per web search (docs/IA.md, «Costo por uso»): for the record, never billed to anyone. */
const USD_PER_INPUT_TOKEN = 4 / 1_000_000;
const USD_PER_OUTPUT_TOKEN = 20 / 1_000_000;
const USD_PER_WEB_SEARCH = 10 / 1_000;

export class BlogDraftsError extends Error {
  constructor(message: string, readonly status: 409 | 503) {
    super(message);
    this.name = "BlogDraftsError";
  }
}

type Publisher = Pick<AuthUser, "id" | "organizationId">;
type Origin = { ip: string | null; userAgent: string | null };

export type BlogDraftsResult = {
  created: Array<{ id: string; title: string }>;
  /** Why fewer drafts than topics: already drafted, too many waiting, a source off… in words. */
  notes: string[];
  rejected: number;
  indicators: IndicatorRefresh | null;
  usage: { inputTokens: number; outputTokens: number; webSearches: number; usd: number };
  seconds: number;
};

type Progress = (phase: string) => void;

const sumUsage = (usages: AiUsage[]) => {
  const inputTokens = usages.reduce((sum, usage) => sum + usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens, 0);
  const outputTokens = usages.reduce((sum, usage) => sum + usage.outputTokens, 0);
  const webSearches = usages.reduce((sum, usage) => sum + (usage.webSearches ?? 0), 0);
  const usd = Math.round((inputTokens * USD_PER_INPUT_TOKEN + outputTokens * USD_PER_OUTPUT_TOKEN + webSearches * USD_PER_WEB_SEARCH) * 100) / 100;
  return { inputTokens, outputTokens, webSearches, usd };
};

/** The topics drafted lately and the titles of every recent post: what the batch must not repeat. */
async function recentlyCovered(now: Date) {
  const since = new Date(now.getTime() - RECENT_DAYS * 86_400_000);
  const rows = await prisma.publicacionBlog.findMany({
    where: { DFechaCreacion: { gte: since } },
    select: { STitulo: true, SEstado: true, DFechaEliminacion: true, JRedaccionIa: true },
    take: 500,
  });
  const metas = rows.map((row) => ({ row, meta: blogAiMetaOf(row.JRedaccionIa) }));
  return {
    keys: new Set(metas.flatMap(({ meta }) => (meta ? [meta.topicKey] : []))),
    titles: rows.map((row) => row.STitulo),
    pending: metas.filter(({ row, meta }) => meta && row.SEstado === "BORRADOR" && !row.DFechaEliminacion).length,
  };
}

/** A draft that passed the checks, asked for twice at most. */
async function composeDraft(gateway: AiGateway, topic: DraftTopic, today: string): Promise<{ answer: DraftAnswer | null; usage: AiUsage[]; problems: string[] }> {
  const usage: AiUsage[] = [];
  let problems: string[] = [];
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const result = await gateway.compose(buildDraftPrompt(topic, today, problems.length ? problems.join(" ") : null), draftAnswerSchema);
    usage.push(result.usage);
    problems = draftProblems(result.data, topic);
    if (!problems.length) return { answer: result.data, usage, problems };
  }
  return { answer: null, usage, problems };
}

async function freeSlug(base: string) {
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const slug = attempt === 1 ? base : `${base}-${attempt}`;
    if (!(await prisma.publicacionBlog.count({ where: { SSlug: slug } }))) return slug;
  }
  return `${base}-${randomUUID().slice(0, 8)}`;
}

async function storeDraft(topic: DraftTopic, answer: DraftAnswer, usage: AiUsage[], now: Date, publisher: Publisher | null, origin: Origin | null) {
  const content = assembleDraftMarkdown(answer, topic.sources);
  const used = topic.sources.filter((source) => answer.sourcesUsed.includes(source.n) || answer.figures.some((figure) => figure.source === source.n));
  const primary = used[0] ?? topic.sources[0];
  const tags = draftTags(answer.tags);
  const title = answer.title.replace(/\s+/g, " ").trim();
  const summary = answer.summary.replace(/\s+/g, " ").trim();
  const total = sumUsage(usage);
  const meta: BlogAiMeta = {
    version: 1,
    topicKey: topic.key,
    topicLabel: topic.label,
    model: usage.at(-1)?.model ?? "",
    generatedAt: now.toISOString(),
    sources: (used.length ? used : topic.sources).map(({ text: _text, ...source }) => source),
    series: topic.series,
    notice: true,
    usage: { inputTokens: total.inputTokens, outputTokens: total.outputTokens },
  };
  const row = await prisma.publicacionBlog.create({
    data: {
      SSlug: await freeSlug(draftSlug(answer)),
      STitulo: title,
      SResumen: summary,
      SContenido: content,
      SCategoria: answer.category,
      SAutor: BLOG_DEFAULT_AUTHOR,
      SFuenteNombre: primary.publisher.slice(0, 160),
      SFuenteLiga: primary.url.slice(0, 1000),
      SSeoTitulo: answer.seoTitle.trim().slice(0, 70),
      SSeoDescripcion: answer.seoDescription.trim().slice(0, 200),
      JEtiquetas: tags,
      SBusqueda: normalizeBlogSearch([title, summary, tags.join(" "), blogCategory(answer.category)?.label ?? "", primary.publisher, blogPlainText(content)].join(" ")),
      JRedaccionIa: meta as unknown as Prisma.InputJsonValue,
      IdUsuarioCreacion: publisher?.id ?? null,
      IdUsuarioModificacion: publisher?.id ?? null,
    },
    select: { UIdentificadorPublico: true, STitulo: true },
  });
  await recordAuditEvent({
    typeKey: "CREACION",
    organizationId: publisher?.organizationId ?? null,
    userId: publisher?.id ?? null,
    entity: BLOG_AUDIT_ENTITY,
    entityId: row.UIdentificadorPublico,
    action: "BLOG_AI_DRAFT",
    result: "EXITOSO",
    ip: origin?.ip ?? null,
    userAgent: origin?.userAgent ?? null,
    metadata: { titulo: row.STitulo, tema: topic.key, modelo: meta.model, inputTokens: total.inputTokens, outputTokens: total.outputTokens, intentos: usage.length },
  });
  return { id: row.UIdentificadorPublico, title: row.STitulo };
}

/** «Hay N borradores para revisar», to everyone in BLOG_PUBLISHER_EMAILS. A failed email does not undo the drafts. */
async function tellPublishers(created: BlogDraftsResult["created"]) {
  const recipients = [...parseOperatorEmails(process.env.BLOG_PUBLISHER_EMAILS)];
  if (!created.length || !recipients.length) return;
  let reviewUrl = BLOG_ADMIN_HREF;
  try {
    reviewUrl = `${getPublicAppUrl()}${BLOG_ADMIN_HREF}`;
  } catch {
    // Without APP_URL the link is relative; the email still says what to review.
  }
  for (const to of recipients) {
    try {
      await getEmailService().sendBlogDraftsNotice({ to, titles: created.map((draft) => draft.title), reviewUrl });
    } catch (error) {
      console.error("[BLOG_AI_DRAFTS] notice not sent", error instanceof Error ? error.message : error);
    }
  }
}

/**
 * One batch. Without ANTHROPIC_API_KEY it only refreshes the series. A
 * failure of the provider on one topic ends the batch with what was written.
 */
export async function runBlogDraftBatch(options: {
  publisher?: Publisher | null;
  origin?: Origin | null;
  now?: Date;
  maxDrafts?: number;
  onProgress?: Progress;
} = {}): Promise<BlogDraftsResult> {
  const now = options.now ?? new Date();
  const today = now.toISOString().slice(0, 10);
  const started = Date.now();
  const progress = options.onProgress ?? (() => {});
  const notes: string[] = [];
  const usage: AiUsage[] = [];
  const created: BlogDraftsResult["created"] = [];
  let rejected = 0;

  const gateway = await getAiGateway();
  if (!gateway) throw new BlogDraftsError("La asistencia con IA no está habilitada en esta instalación (falta ANTHROPIC_API_KEY).", 503);

  progress("Actualizando los indicadores de Banxico e INEGI");
  let indicators: IndicatorRefresh | null = null;
  try {
    indicators = await refreshIndicators(now);
    if (indicators.skipped.length) notes.push(`Sin token de ${indicators.skipped.join(" ni de ")}: esos indicadores no se actualizaron.`);
    if (indicators.failed.length) notes.push(`No se pudieron leer: ${indicators.failed.join(", ")}.`);
  } catch (error) {
    console.error("[BLOG_AI_DRAFTS] indicators", error);
    notes.push("No se pudieron actualizar los indicadores; se usan los que ya estaban guardados.");
  }
  const snapshots = await readIndicatorSnapshots(now);

  const covered = await recentlyCovered(now);
  const room = Math.min(options.maxDrafts ?? BLOG_AI_MAX_DRAFTS, BLOG_AI_MAX_PENDING - covered.pending);
  const finish = async () => {
    const total = sumUsage(usage);
    if (usage.length) {
      await recordAuditEvent({
        typeKey: "EXPORTACION",
        organizationId: options.publisher?.organizationId ?? null,
        userId: options.publisher?.id ?? null,
        entity: BLOG_AUDIT_ENTITY,
        entityId: "lote",
        action: "BLOG_AI_BATCH",
        result: "EXITOSO",
        ip: options.origin?.ip ?? null,
        userAgent: options.origin?.userAgent ?? null,
        metadata: { borradores: created.length, descartados: rejected, ...total, origen: options.publisher ? "BOTON" : "CRON" },
      });
    }
    await tellPublishers(created);
    return { created, notes, rejected, indicators, usage: total, seconds: Math.round((Date.now() - started) / 1000) };
  };
  if (room <= 0) {
    notes.push(`Ya hay ${covered.pending} borradores de IA sin revisar: no se redactan más hasta que revises, publiques o mandes a la papelera alguno.`);
    return finish();
  }

  const topics: DraftTopic[] = [];
  const weekly = indicatorsTopic(snapshots, now);
  if (weekly && !covered.keys.has(weekly.key)) topics.push(weekly);
  else if (!weekly) notes.push("Aún no hay indicadores guardados: falta el monitor semanal.");

  if (topics.length < room) {
    progress("Revisando el Diario Oficial de la Federación");
    const dof = relevantDofItems(await readDofFeed(), now).filter((item) => !covered.keys.has(`dof:${item.code}`)).slice(0, 8);
    progress("Buscando publicaciones recientes en la web");
    try {
      const search = await searchFindings(gateway, { today, count: Math.min(4, (room - topics.length) + 1), dof, covered: covered.titles.slice(0, 40), now });
      usage.push(search.usage);
      if (search.discarded) notes.push(`${search.discarded} hallazgos de la búsqueda se descartaron (sin liga confirmada, sin fecha o no recientes).`);
      else if (!search.findings.length) notes.push("La búsqueda web no reportó publicaciones recientes nuevas.");
      for (const finding of search.findings) {
        const topic = findingTopic(finding, snapshots, now);
        if (covered.keys.has(topic.key) || topics.some((other) => other.key === topic.key)) continue;
        if ([...covered.titles, ...topics.map((other) => other.label)].some((title) => sameSubject(title, finding.title))) continue;
        topics.push(topic);
      }
    } catch (error) {
      if (!(error instanceof AiGatewayError)) throw error;
      notes.push(`La búsqueda web no respondió (${error.message}): solo se redacta con los indicadores.`);
    }
  }

  if (!topics.length) notes.push("No hay temas nuevos: todo lo reciente ya tiene un borrador o una publicación.");
  for (const topic of topics.slice(0, room)) {
    progress(`Redactando: ${topic.label.slice(0, 90)}`);
    try {
      const draft = await composeDraft(gateway, topic, today);
      usage.push(...draft.usage);
      if (!draft.answer) {
        rejected += 1;
        console.warn(`[BLOG_AI_DRAFTS] draft rejected (${topic.key}): ${draft.problems.join(" ")}`);
        continue;
      }
      created.push(await storeDraft(topic, draft.answer, draft.usage, now, options.publisher ?? null, options.origin ?? null));
    } catch (error) {
      if (!(error instanceof AiGatewayError)) throw error;
      notes.push(`El servicio de IA falló al redactar (${error.message}).`);
      break;
    }
  }
  if (rejected) notes.push(`${rejected} ${rejected === 1 ? "borrador se descartó" : "borradores se descartaron"} por no pasar las revisiones (cifras sin fuente, recomendaciones o texto copiado).`);
  return finish();
}

/**
 * The batch started by «Generar borradores»: it takes minutes, more than the
 * proxy waits, so it runs in the server and the page asks how it goes. One
 * at a time per server; a restart ends it (the drafts written stay).
 */
export type BlogDraftsJob = {
  id: string;
  status: "running" | "done" | "failed";
  phase: string;
  startedAt: string;
  result: BlogDraftsResult | null;
  error: string | null;
};

// On globalThis: in development each route is its own bundle, and the page and the route that asks must see the batch another one started.
const store = globalThis as typeof globalThis & { valuaxisBlogDraftsJob?: BlogDraftsJob | null };

export const currentBlogDraftsJob = () => store.valuaxisBlogDraftsJob ?? null;

export function startBlogDraftsJob(publisher: Publisher, origin: Origin, run: typeof runBlogDraftBatch = runBlogDraftBatch): BlogDraftsJob {
  if (store.valuaxisBlogDraftsJob?.status === "running") throw new BlogDraftsError("Ya se están generando borradores. Espera a que termine.", 409);
  const current: BlogDraftsJob = { id: randomUUID(), status: "running", phase: "Empezando", startedAt: new Date().toISOString(), result: null, error: null };
  store.valuaxisBlogDraftsJob = current;
  void run({ publisher, origin, onProgress: (phase) => { current.phase = phase; } })
    .then((result) => {
      current.status = "done";
      current.result = result;
    })
    .catch((error: unknown) => {
      current.status = "failed";
      current.error = error instanceof BlogDraftsError || error instanceof AiGatewayError ? error.message : "No se pudieron generar los borradores. Intenta más tarde.";
      if (!(error instanceof BlogDraftsError)) console.error("[BLOG_AI_DRAFTS]", error);
    });
  return current;
}
