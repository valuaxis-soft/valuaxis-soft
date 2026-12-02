import { NextResponse } from "next/server";
import { deletePost, savePost } from "@/features/blog/blog-admin.service";
import { blogApi, originOf, postIdOf, postNotFound } from "@/features/blog/blog-api";
import { blogPostSaveSchema } from "@/features/blog/blog-rules";
import { readJsonBody } from "@/lib/api-response";

/** Saves a post whole. Only who publishes. 409 when it was saved since `base`. */
export async function PUT(request: Request, { params }: RouteContext<"/api/publicaciones/[id]">) {
  return blogApi("/api/publicaciones/[id]", "BLOG_POST_SAVE", "No se pudo guardar la publicación.", async (user) => {
    const id = postIdOf((await params).id);
    if (!id) return postNotFound();
    const body = await readJsonBody(request, blogPostSaveSchema, { maxBytes: 300_000 });
    if (!body.ok) return body.response;
    return NextResponse.json({ data: await savePost(user, id, body.data, originOf(request)) });
  });
}

/** To the trash: off the site at once, and restorable. Only who publishes. */
export async function DELETE(request: Request, { params }: RouteContext<"/api/publicaciones/[id]">) {
  return blogApi("/api/publicaciones/[id]", "BLOG_POST_DELETE", "No se pudo mandar a la papelera.", async (user) => {
    const id = postIdOf((await params).id);
    if (!id) return postNotFound();
    await deletePost(user, id, originOf(request));
    return new NextResponse(null, { status: 204 });
  });
}
