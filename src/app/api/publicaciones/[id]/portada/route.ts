import { NextResponse } from "next/server";
import { removeCover, replaceCover } from "@/features/blog/blog-admin.service";
import { blogApi, originOf, postIdOf, postNotFound } from "@/features/blog/blog-api";
import { env } from "@/lib/env";
import { uploadRateLimitResponse } from "@/security/rate-limit/upload-limit";

/** Uploads the cover (JPG, PNG or WebP), in place of the one it had. Only who publishes. */
export async function POST(request: Request, { params }: RouteContext<"/api/publicaciones/[id]/portada">) {
  return blogApi("/api/publicaciones/[id]/portada", "BLOG_POST_COVER", "No se pudo subir la portada.", async (user) => {
    const id = postIdOf((await params).id);
    if (!id) return postNotFound();
    const limited = uploadRateLimitResponse(user.id);
    if (limited) return limited;
    if (Number(request.headers.get("content-length") ?? 0) > env.MAX_UPLOAD_SIZE_MB * 1024 * 1024 + 64 * 1024) {
      return NextResponse.json({ error: `La imagen pesa más de ${env.MAX_UPLOAD_SIZE_MB} MB.` }, { status: 413 });
    }
    const candidate = (await request.formData().catch(() => null))?.get("file");
    if (!(candidate instanceof File)) return NextResponse.json({ error: "No se envió ninguna imagen." }, { status: 400 });
    return NextResponse.json({ data: await replaceCover(user, id, candidate, originOf(request)) }, { status: 201 });
  });
}

/** Removes the cover. Only who publishes. */
export async function DELETE(request: Request, { params }: RouteContext<"/api/publicaciones/[id]/portada">) {
  return blogApi("/api/publicaciones/[id]/portada", "BLOG_POST_COVER_REMOVE", "No se pudo quitar la portada.", async (user) => {
    const id = postIdOf((await params).id);
    if (!id) return postNotFound();
    return NextResponse.json({ data: await removeCover(user, id, originOf(request)) });
  });
}
