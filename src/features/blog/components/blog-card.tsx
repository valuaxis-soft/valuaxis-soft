import Link from "next/link";
import { CalendarDays, MapPin } from "lucide-react";
import { ContourLines } from "@/components/brand/contour-lines";
import { cn } from "@/lib/utils";
import { blogCategory, blogPostHref } from "../blog-categories";
import { formatBlogDate, formatEventDates } from "../blog-rules";
import type { BlogPostCard } from "../blog.repository";

/**
 * The cover of a post at 16:9 over the brand's panel with its category: the
 * panel is what shows while the image is on its way (a drawn cover is made on
 * request) and when a post has none. `eager` asks for it with the page, for
 * covers a full-page view needs without scrolling to them first.
 */
export function BlogCover({ post, priority = false, eager = false, className }: { post: Pick<BlogPostCard, "coverUrl" | "coverAlt" | "category">; priority?: boolean; eager?: boolean; className?: string }) {
  return (
    <div className={cn("relative isolate aspect-video overflow-hidden bg-ink", className)}>
      <ContourLines className="absolute inset-0 -z-10 size-full text-ink-foreground/[0.08]" />
      <span aria-hidden="true" className="absolute inset-x-5 bottom-4 font-display text-2xl font-semibold text-balance text-brand-sky">{blogCategory(post.category)?.label}</span>
      {post.coverUrl ? (
        // The cover is a stored file behind a redirect to a signed address: the image optimizer cannot follow it.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.coverUrl}
          alt={post.coverAlt}
          width={1280}
          height={720}
          loading={priority || eager ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
    </div>
  );
}

/** Where and when, for a congress. */
export function BlogEventFacts({ post, className }: { post: Pick<BlogPostCard, "eventStart" | "eventEnd" | "eventVenue">; className?: string }) {
  if (!post.eventStart && !post.eventVenue) return null;
  return (
    <dl className={cn("grid gap-1.5 text-sm", className)}>
      {post.eventStart ? (
        <div className="flex gap-2">
          <dt><CalendarDays className="mt-0.5 size-4 text-brand" aria-hidden="true" /><span className="sr-only">Fecha del evento</span></dt>
          <dd className="tabular-nums first-letter:uppercase">{formatEventDates(post.eventStart, post.eventEnd)}</dd>
        </div>
      ) : null}
      {post.eventVenue ? (
        <div className="flex gap-2">
          <dt><MapPin className="mt-0.5 size-4 text-brand" aria-hidden="true" /><span className="sr-only">Sede</span></dt>
          <dd className="min-w-0 break-words">{post.eventVenue}</dd>
        </div>
      ) : null}
    </dl>
  );
}

/** One post in a list. The whole card opens it; its link is the title. */
export function BlogCard({ post, headingLevel: Heading = "h2", priority = false, eager = false }: { post: BlogPostCard; headingLevel?: "h2" | "h3"; priority?: boolean; eager?: boolean }) {
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl bg-card shadow-soft ring-1 ring-border transition-[box-shadow,transform] duration-300 ease-(--ease-out-quint) focus-within:ring-2 focus-within:ring-ring hover:shadow-lift motion-safe:hover:-translate-y-1">
      <BlogCover post={post} priority={priority} eager={eager} className="border-b" />
      <div className="flex flex-1 flex-col gap-3 p-5 sm:p-6">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="font-semibold tracking-[0.1em] text-brand uppercase">{blogCategory(post.category)?.label}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={post.publishedAt} className="tabular-nums">{formatBlogDate(post.publishedAt)}</time>
        </p>
        <Heading className="font-display text-xl leading-snug font-semibold break-words text-balance text-primary">
          <Link href={blogPostHref(post.slug)} className="outline-none after:absolute after:inset-0 after:content-['']">
            {post.title}
          </Link>
        </Heading>
        <p className="line-clamp-3 text-sm break-words text-muted-foreground">{post.summary}</p>
        <BlogEventFacts post={post} className="mt-auto border-t pt-3" />
      </div>
    </article>
  );
}

export function BlogCardGrid({ posts, headingLevel, priority = false, eager = false }: { posts: readonly BlogPostCard[]; headingLevel?: "h2" | "h3"; priority?: boolean; eager?: boolean }) {
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((post, index) => (
        <li key={post.slug} className="min-w-0">
          <BlogCard post={post} headingLevel={headingLevel} priority={priority && index === 0} eager={eager} />
        </li>
      ))}
    </ul>
  );
}
