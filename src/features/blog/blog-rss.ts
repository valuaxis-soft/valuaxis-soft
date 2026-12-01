import { BLOG_HREF, blogCategory, blogPostHref } from "./blog-categories";
import type { BlogPostCard } from "./blog.repository";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
// XML has no place for control characters, not even escaped.
const xml = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "").replace(/[&<>"']/g, (character) => ESCAPES[character]);

/** The blog as RSS 2.0: title, summary and link of the latest posts. */
export function blogRss(posts: readonly BlogPostCard[], site: { name: string; url: string; description: string }) {
  const items = posts.map((post) => {
    const link = `${site.url}${blogPostHref(post.slug)}`;
    return [
      "    <item>",
      `      <title>${xml(post.title)}</title>`,
      `      <link>${xml(link)}</link>`,
      `      <guid isPermaLink="true">${xml(link)}</guid>`,
      `      <description>${xml(post.summary)}</description>`,
      `      <category>${xml(blogCategory(post.category)?.label ?? "")}</category>`,
      `      <pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>`,
      "    </item>",
    ].join("\n");
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${xml(`Blog de ${site.name}`)}</title>`,
    `    <link>${xml(`${site.url}${BLOG_HREF}`)}</link>`,
    `    <atom:link href="${xml(`${site.url}${BLOG_HREF}/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    `    <description>${xml(site.description)}</description>`,
    "    <language>es-mx</language>",
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
