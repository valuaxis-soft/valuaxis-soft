import type { MetadataRoute } from "next";
import { blogPostHref } from "@/features/blog/blog-categories";
import { listPublicPostAddresses } from "@/features/blog/blog.repository";
import { getSiteUrl } from "./_lib/site";

// Rendered per request so the URLs follow the runtime APP_URL.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  // The rest of the map is served even if the posts cannot be read.
  const posts = await listPublicPostAddresses().catch((error) => {
    console.error("[SITEMAP_BLOG]", error);
    return [];
  });
  return [
    { url: `${siteUrl}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${siteUrl}/registro`, changeFrequency: "yearly", priority: 0.6 },
    { url: `${siteUrl}/iniciar-sesion`, changeFrequency: "yearly", priority: 0.5 },
    { url: `${siteUrl}/blog`, changeFrequency: "weekly", priority: 0.8, lastModified: posts[0]?.updatedAt },
    ...posts.map((post) => ({ url: `${siteUrl}${blogPostHref(post.slug)}`, lastModified: post.updatedAt, changeFrequency: "monthly" as const, priority: 0.7 })),
  ];
}
