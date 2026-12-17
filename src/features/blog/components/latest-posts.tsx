import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { SectionHeading } from "@/features/marketing/components/section-heading";
import { cn } from "@/lib/utils";
import { BLOG_HREF, blogCategory, blogPostHref } from "../blog-categories";
import { formatBlogDate, formatEventDates } from "../blog-rules";
import type { BlogPostCard } from "../blog.repository";
import { BlogCardGrid } from "./blog-card";

/** The latest posts on the landing. Nothing published: no strip. */
export function LatestPostsStrip({ posts }: { posts: readonly BlogPostCard[] }) {
  if (!posts.length) return null;
  return (
    <section aria-labelledby="blog-title" className="scroll-mt-20 border-t bg-secondary/60" data-latest-posts="">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:py-28">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHeading id="blog-title" eyebrow="Blog" title={["Lo último para", "quien valúa", "."]}>
            Noticias, publicaciones oficiales, datos de vivienda, métodos y congresos.
          </SectionHeading>
          <Link href={BLOG_HREF} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "vx-press h-12 gap-2 px-5 text-base")}>
            Ver todo el blog
            <ArrowRight className="vx-nudge size-4" aria-hidden="true" />
          </Link>
        </div>
        <BlogCardGrid posts={posts} headingLevel="h3" />
      </div>
    </section>
  );
}

/** «Noticias» of «Inicio» (the app): the latest posts, under «Actividad reciente». Nothing published: no card. */
export function LatestPostsCard({ posts }: { posts: readonly BlogPostCard[] }) {
  if (!posts.length) return null;
  return (
    <section aria-labelledby="noticias-title" className="rounded-2xl border border-border bg-card p-5 sm:p-6" data-latest-posts="">
      <div className="flex items-center justify-between gap-3">
        <h2 id="noticias-title" className="text-base font-semibold">Noticias</h2>
        <Link href={BLOG_HREF} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1")}>
          Ver todas
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] divide-y">
        {posts.map((post) => (
          <li key={post.slug} className="py-3 first:pt-0 last:pb-0">
            <p className="text-xs text-muted-foreground">
              {blogCategory(post.category)?.label} · <time dateTime={post.publishedAt} className="tabular-nums">{formatBlogDate(post.publishedAt)}</time>
            </p>
            <Link href={blogPostHref(post.slug)} className="mt-0.5 block text-sm font-medium break-words text-pretty underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
              {post.title}
            </Link>
            {post.eventStart ? <p className="mt-0.5 text-xs text-muted-foreground tabular-nums first-letter:uppercase">{formatEventDates(post.eventStart, post.eventEnd)}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
