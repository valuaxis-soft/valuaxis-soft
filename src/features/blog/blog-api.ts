import { NextResponse } from "next/server";
import { z } from "zod";
import type { AuthUser } from "@/features/auth/model";
import { UploadError } from "@/features/files/services/upload";
import { internalError, tooManyRequests } from "@/lib/api-response";
import { requireBlogPublisherApi } from "@/security/guards/blog-publisher-guard";
import { clientIp, rateLimits } from "@/security/rate-limit/rate-limiter";
import { BlogPostError } from "./blog-admin.service";

export const originOf = (request: Request) => ({ ip: clientIp(request.headers), userAgent: request.headers.get("user-agent") });

/**
 * Every route of /api/publicaciones: the session of who publishes
 * (BLOG_PUBLISHER_EMAILS; anyone else gets 404), the write limit, and the errors a person can act on in their words.
 */
export async function blogApi(path: string, context: string, failure: string, run: (user: AuthUser) => Promise<Response>): Promise<Response> {
  try {
    const auth = await requireBlogPublisherApi(path);
    if (!auth.ok) return auth.response;
    const limit = rateLimits.blogWrite.consume(`blog:${auth.user.id}`);
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);
    return await run(auth.user);
  } catch (error) {
    if (error instanceof BlogPostError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof UploadError) return NextResponse.json({ error: error.message, code: error.code }, { status: 400 });
    return internalError(context, error, failure);
  }
}

/** The post of the route, or null: its address is a UUID or it does not exist. */
export const postIdOf = (id: string) => (z.uuid().safeParse(id).success ? id : null);

export const postNotFound = () => NextResponse.json({ error: "No se encontró la publicación." }, { status: 404 });
