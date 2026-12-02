import { NextResponse } from "next/server";
import { changePostState } from "@/features/blog/blog-admin.service";
import { blogApi, originOf, postIdOf, postNotFound } from "@/features/blog/blog-api";
import { blogPostActionSchema } from "@/features/blog/blog-rules";
import { readJsonBody } from "@/lib/api-response";

/** Publishes, schedules, takes off the site or restores a post. Only who publishes. */
export async function POST(request: Request, { params }: RouteContext<"/api/publicaciones/[id]/estado">) {
  return blogApi("/api/publicaciones/[id]/estado", "BLOG_POST_STATE", "No se pudo cambiar el estado de la publicación.", async (user) => {
    const id = postIdOf((await params).id);
    if (!id) return postNotFound();
    const body = await readJsonBody(request, blogPostActionSchema, { maxBytes: 2_000 });
    if (!body.ok) return body.response;
    return NextResponse.json({ data: await changePostState(user, id, body.data, originOf(request)) });
  });
}
