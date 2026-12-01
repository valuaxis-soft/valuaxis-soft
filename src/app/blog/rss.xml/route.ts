import { blogRss } from "@/features/blog/blog-rss";
import { listLatestPosts } from "@/features/blog/blog.repository";
import { SITE_NAME, getSiteUrl } from "../../_lib/site";

export const dynamic = "force-dynamic";

/** The 30 latest published posts, as RSS. Public. */
export async function GET() {
  const body = blogRss(await listLatestPosts(30), {
    name: SITE_NAME,
    url: getSiteUrl(),
    description: "Noticias de valuación en México: Diario Oficial de la Federación, vivienda y mercado, métodos y congresos.",
  });
  return new Response(body, { headers: { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, max-age=600" } });
}
