import { NextResponse } from "next/server";
import { createPost } from "@/features/blog/blog-admin.service";
import { blogApi, originOf } from "@/features/blog/blog-api";
import { blogPostCreateSchema } from "@/features/blog/blog-rules";
import { readJsonBody } from "@/lib/api-response";

/** A new draft of the blog. Only who publishes (BLOG_PUBLISHER_EMAILS); anyone else gets 404. */
export async function POST(request: Request) {
  return blogApi("/api/publicaciones", "BLOG_POST_CREATE", "No se pudo crear la publicación.", async (user) => {
    const body = await readJsonBody(request, blogPostCreateSchema, { maxBytes: 5_000 });
    if (!body.ok) return body.response;
    return NextResponse.json({ data: await createPost(user, body.data, originOf(request)) }, { status: 201 });
  });
}
