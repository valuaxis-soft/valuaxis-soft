/**
 * What a post drafted with AI keeps besides its text (JRedaccionIa, migration
 * 071): the topic, the sources with their link and dates, the series it used,
 * the model and whether the reader sees the notice. Pure: the site, the
 * editor and the service share it. A post written by hand has none.
 */
import { z } from "zod";

const point = z.object({ date: z.string(), period: z.string(), value: z.number() });

const source = z.object({
  /** Its number in the post: «[2]». */
  n: z.number().int().positive(),
  kind: z.enum(["indicador", "dof", "web"]),
  title: z.string(),
  publisher: z.string(),
  url: z.string(),
  /** When the source published it (yyyy-mm-dd), apart from the period its data refer to. */
  publishedOn: z.string().nullable(),
  period: z.string().nullable(),
  /** When it was read (yyyy-mm-dd). */
  consultedOn: z.string(),
  /** A web page the provider opened, and every figure kept is written in it; false: nobody opened it, review it. */
  verified: z.boolean().optional(),
});

const series = z.object({
  key: z.string(),
  label: z.string(),
  unit: z.string(),
  source: z.string(),
  decimals: z.number().int().min(0).max(8),
  points: z.array(point).max(40),
});

export const blogAiMetaSchema = z.object({
  version: z.literal(1),
  topicKey: z.string(),
  topicLabel: z.string(),
  model: z.string(),
  generatedAt: z.string(),
  sources: z.array(source),
  series: z.array(series).max(4),
  /** The reader sees «Redactado con apoyo de IA…» (docs/BLOG.md; a question for the lawyer). */
  notice: z.boolean(),
  usage: z.object({ inputTokens: z.number(), outputTokens: z.number(), webSearches: z.number().optional() }),
});

export type BlogAiMeta = z.infer<typeof blogAiMetaSchema>;
export type BlogAiSeries = BlogAiMeta["series"][number];

/** The stored metadata, or null for a post written by hand (or one that cannot be read). */
export function blogAiMetaOf(value: unknown): BlogAiMeta | null {
  if (value === null || value === undefined) return null;
  const parsed = blogAiMetaSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** What the reader reads under an AI post whose notice is on. */
export const BLOG_AI_NOTICE =
  "Esta publicación se redactó con apoyo de inteligencia artificial a partir de las fuentes citadas, y el equipo de Valuaxis Soft la revisó antes de publicarla. Las cifras son de sus fuentes; consúltalas antes de usarlas en un avalúo.";
