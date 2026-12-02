import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { blogPostHref } from "@/features/blog/blog-categories";
import { blogPostStructuredData } from "@/features/blog/blog-structured-data";
import { findPublicPost, listRelatedPosts } from "@/features/blog/blog.repository";
import { BlogArticle } from "@/features/blog/components/blog-article";
import { BlogCallToAction } from "@/features/blog/components/blog-call-to-action";
import { BlogCardGrid } from "@/features/blog/components/blog-card";
import { SITE_NAME, getSiteUrl, nonceFromContentSecurityPolicy } from "../../_lib/site";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await findPublicPost((await params).slug);
  if (!post) return { title: "Publicación no encontrada", robots: { index: false, follow: false } };
  const title = post.seoTitle || post.title;
  const description = post.seoDescription || post.summary;
  const url = blogPostHref(post.slug);
  const images = [post.coverUrl ? { url: post.coverUrl, alt: post.coverAlt } : { url: "/opengraph-image", width: 1200, height: 630 }];
  return {
    title,
    description,
    keywords: post.tags.length ? post.tags : undefined,
    authors: [{ name: post.author }],
    alternates: { canonical: url, types: { "application/rss+xml": [{ url: "/blog/rss.xml", title: `Blog de ${SITE_NAME}` }] } },
    openGraph: {
      type: "article",
      locale: "es_MX",
      siteName: SITE_NAME,
      title,
      description,
      url,
      images,
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      authors: [post.author],
      tags: post.tags,
    },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

/** A published post. A draft, a scheduled one, one taken down or in the trash: 404. */
export default async function BlogPostPage({ params }: Props) {
  const post = await findPublicPost((await params).slug);
  if (!post) notFound();
  const [related, requestHeaders] = await Promise.all([listRelatedPosts(post), headers()]);
  const nonce = nonceFromContentSecurityPolicy(requestHeaders.get("content-security-policy"));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10">
      <script type="application/ld+json" nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: blogPostStructuredData(post, { name: SITE_NAME, url: getSiteUrl() }) }} />
      <nav aria-label="Ruta" className="mx-auto w-full max-w-3xl text-sm text-muted-foreground">
        <ol className="flex flex-wrap gap-1.5">
          <li><Link href="/" className="inline-flex min-h-6 items-center hover:text-foreground hover:underline">Inicio</Link></li>
          <li aria-hidden="true">/</li>
          <li><Link href="/blog" className="inline-flex min-h-6 items-center hover:text-foreground hover:underline">Blog</Link></li>
        </ol>
      </nav>
      <BlogArticle post={post} />
      {related.length ? (
        <section aria-labelledby="sigue-leyendo" className="grid gap-6 border-t pt-10">
          <h2 id="sigue-leyendo" className="font-display text-2xl font-semibold text-primary sm:text-3xl">Sigue leyendo</h2>
          {/* At the foot of a long article: lazy, they were not asked for until the reader got there and showed only the panel. */}
          <BlogCardGrid posts={related} headingLevel="h3" eager />
        </section>
      ) : null}
      <BlogCallToAction />
    </div>
  );
}
