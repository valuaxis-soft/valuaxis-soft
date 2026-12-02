import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { blogCategory, blogListHref } from "../blog-categories";
import { formatBlogDate, readingMinutes } from "../blog-rules";
import type { BlogPostView } from "../blog.repository";
import { BlogAiContent } from "./blog-ai-content";
import { BlogContent } from "./blog-content";
import { BlogCover, BlogEventFacts } from "./blog-card";

/** A post as the site shows it; the publisher's preview uses the same one. */
export function BlogArticle({ post }: { post: BlogPostView }) {
  const category = blogCategory(post.category);
  // The day it was published says it all unless it changed on another day.
  const changed = formatBlogDate(post.updatedAt) !== formatBlogDate(post.publishedAt);
  return (
    <article data-blog-article="" className="mx-auto grid w-full max-w-3xl grid-cols-[minmax(0,1fr)] gap-8">
      <header className="grid gap-4">
        {category ? (
          <Link href={blogListHref({ category: category.slug })} className="inline-flex min-h-6 w-fit items-center gap-2 text-xs font-semibold tracking-[0.14em] text-brand uppercase outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
            <span aria-hidden="true" className="h-px w-6 bg-current" />
            {category.label}
          </Link>
        ) : null}
        <h1 className="font-display text-3xl leading-[1.12] font-semibold tracking-tight break-words text-balance text-primary sm:text-[2.75rem]">{post.title}</h1>
        {post.summary ? <p className="text-lg leading-relaxed break-words text-pretty text-muted-foreground">{post.summary}</p> : null}
        <p className="flex flex-wrap gap-x-2 gap-y-1 text-sm text-muted-foreground tabular-nums">
          <span>Por <span className="font-medium text-foreground">{post.author}</span></span>
          <span aria-hidden="true">·</span>
          <time dateTime={post.publishedAt}>{formatBlogDate(post.publishedAt)}</time>
          {changed ? (
            <>
              <span aria-hidden="true">·</span>
              <span>Actualizado el <time dateTime={post.updatedAt}>{formatBlogDate(post.updatedAt)}</time></span>
            </>
          ) : null}
          <span aria-hidden="true">·</span>
          <span>{readingMinutes(post.content)} min de lectura</span>
        </p>
      </header>

      {post.coverUrl ? <BlogCover post={post} priority className="rounded-2xl ring-1 ring-border" /> : null}

      {post.eventStart || post.eventVenue ? (
        <section aria-label="Datos del evento" className="rounded-2xl border-l-4 border-brand bg-card p-5 shadow-soft ring-1 ring-border">
          <BlogEventFacts post={post} className="gap-2.5 text-base" />
        </section>
      ) : null}

      {post.ai ? <BlogAiContent source={post.content} ai={post.ai} /> : <BlogContent source={post.content} />}

      {/* An AI post lists all its sources at its end. */}
      {!post.ai && (post.sourceName || post.sourceUrl) ? (
        <section aria-label="Fuente" data-blog-source="" className="grid gap-1 rounded-2xl bg-muted/70 p-5 text-sm">
          <p className="text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">Fuente</p>
          {post.sourceUrl ? (
            <a href={post.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-6 w-fit items-center gap-1.5 font-medium break-words text-brand underline underline-offset-2">
              {post.sourceName || post.sourceUrl}
              <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
              <span className="sr-only">(se abre en otra pestaña)</span>
            </a>
          ) : (
            <p className="font-medium">{post.sourceName}</p>
          )}
        </section>
      ) : null}

      {post.tags.length ? (
        <ul aria-label="Etiquetas" className="flex flex-wrap gap-2 text-sm">
          {post.tags.map((tag) => (
            <li key={tag}>
              <Link href={blogListHref({ q: tag })} rel="nofollow" className="inline-flex min-h-9 items-center rounded-full bg-accent px-3 text-accent-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{tag}</Link>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}
