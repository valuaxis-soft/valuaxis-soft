import { blogCategory, blogListHref, blogPostHref } from "./blog-categories";
import { BLOG_DEFAULT_AUTHOR } from "./blog-rules";
import type { BlogPostView } from "./blog.repository";

/** `<` is escaped so the JSON can never close its script element. */
const serialize = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

/** JSON-LD of a post: the article, with its source or its event, and where it sits in the site. */
export function blogPostStructuredData(post: BlogPostView, site: { name: string; url: string }) {
  const page = `${site.url}${blogPostHref(post.slug)}`;
  const category = blogCategory(post.category);
  const organization = { "@type": "Organization", "@id": `${site.url}/#organizacion`, name: site.name, url: `${site.url}/`, logo: { "@type": "ImageObject", url: `${site.url}/brand/valuaxis-soft.png`, width: 1614, height: 513 } };
  return serialize({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": `${page}#articulo`,
        mainEntityOfPage: page,
        headline: post.title,
        description: post.seoDescription || post.summary,
        image: [post.coverUrl ? `${site.url}${post.coverUrl}` : `${site.url}/opengraph-image`],
        datePublished: post.publishedAt,
        dateModified: post.updatedAt,
        author: post.author === BLOG_DEFAULT_AUTHOR ? { "@type": "Organization", name: site.name, url: `${site.url}/` } : { "@type": "Person", name: post.author },
        publisher: organization,
        inLanguage: "es-MX",
        ...(category ? { articleSection: category.label } : {}),
        ...(post.tags.length ? { keywords: post.tags.join(", ") } : {}),
        // A post drafted with AI cites every source it used, each with its date.
        ...(post.ai?.sources.length
          ? { citation: post.ai.sources.map((source) => ({ "@type": "CreativeWork", name: source.title, url: source.url, publisher: { "@type": "Organization", name: source.publisher }, ...(source.publishedOn ? { datePublished: source.publishedOn } : {}) })) }
          : post.sourceUrl ? { citation: { "@type": "CreativeWork", name: post.sourceName || post.sourceUrl, url: post.sourceUrl } } : {}),
        ...(post.eventStart
          ? {
              about: {
                "@type": "Event",
                name: post.title,
                startDate: post.eventStart,
                endDate: post.eventEnd ?? post.eventStart,
                ...(post.eventVenue ? { location: { "@type": "Place", name: post.eventVenue } } : {}),
              },
            }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Inicio", item: `${site.url}/` },
          { "@type": "ListItem", position: 2, name: "Blog", item: `${site.url}/blog` },
          ...(category ? [{ "@type": "ListItem", position: 3, name: category.label, item: `${site.url}${blogListHref({ category: category.slug })}` }] : []),
          { "@type": "ListItem", position: category ? 4 : 3, name: post.title, item: page },
        ],
      },
    ],
  });
}
