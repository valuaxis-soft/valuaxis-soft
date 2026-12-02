import { NextResponse } from "next/server";
import { isAiEnabled } from "@/features/ai/ai-gateway-provider";
import { blogApi, originOf } from "@/features/blog/blog-api";
import { BlogDraftsError, currentBlogDraftsJob, startBlogDraftsJob } from "@/features/blog/ai-drafts/blog-drafts.service";
import { tooManyRequests } from "@/lib/api-response";
import { rateLimits } from "@/security/rate-limit/rate-limiter";

/**
 * «Generar borradores» (docs/BLOG.md, «Borradores con IA»): starts a batch
 * in the server and answers at once (202); the page asks GET how it goes.
 * Only who publishes (BLOG_PUBLISHER_EMAILS); anyone else gets 404. Nothing it writes is published.
 */
export async function POST(request: Request) {
  return blogApi("/api/publicaciones/borradores-ia", "BLOG_AI_DRAFTS", "No se pudieron generar los borradores.", async (user) => {
    if (!isAiEnabled()) return NextResponse.json({ error: "La asistencia con IA no está habilitada en esta instalación." }, { status: 503 });
    if (currentBlogDraftsJob()?.status === "running") return NextResponse.json({ error: "Ya se están generando borradores. Espera a que termine." }, { status: 409 });
    const limit = rateLimits.blogAiDrafts.consume(`blog-ai:${user.id}`);
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);
    try {
      return NextResponse.json({ data: startBlogDraftsJob(user, originOf(request)) }, { status: 202 });
    } catch (error) {
      if (error instanceof BlogDraftsError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }
  });
}

/** How the last batch of this server goes, or null if none ran since it started. */
export async function GET() {
  return blogApi("/api/publicaciones/borradores-ia", "BLOG_AI_DRAFTS_STATUS", "No se pudo leer el avance.", async () => NextResponse.json({ data: currentBlogDraftsJob() }));
}
