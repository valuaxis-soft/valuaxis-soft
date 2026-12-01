import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/features/auth/session";
import { findCover } from "@/features/blog/blog.repository";
import { isPlatformOperator } from "@/features/operator/operator-access";
import { storageProvider } from "@/infrastructure/storage/storage-provider";
import { internalError } from "@/lib/api-response";

const notFound = () => NextResponse.json({ error: "Imagen no encontrada." }, { status: 404 });

/**
 * The cover of a post: a redirect to a freshly signed address. Public only
 * while a published post shows it; of a draft, only for the operator. No other
 * stored file can be asked for here.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/blog/portadas/[id]">) {
  try {
    const { id } = await params;
    if (!z.uuid().safeParse(id).success) return notFound();
    const cover = await findCover(id);
    if (!cover) return notFound();
    if (!cover.isPublic) {
      const user = await getCurrentUser();
      if (!user?.emailVerified || !isPlatformOperator(user.email)) return notFound();
    }
    const url = await storageProvider.getPrivateDownloadUrl(cover.key);
    return NextResponse.redirect(new URL(url, request.url), {
      status: 302,
      // Less than the 15 minutes the signed address lasts.
      headers: { "Cache-Control": cover.isPublic ? "public, max-age=300" : "private, no-store" },
    });
  } catch (error) {
    return internalError("BLOG_COVER", error, "No se pudo cargar la imagen.");
  }
}
