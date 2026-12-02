import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, Rss, Search } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BLOG_CATEGORIES, BLOG_HREF, blogListHref } from "@/features/blog/blog-categories";
import { parseBlogListParams } from "@/features/blog/blog-list-params";
import { BLOG_LIMITS } from "@/features/blog/blog-rules";
import { BLOG_PAGE_SIZE, listPublicPosts } from "@/features/blog/blog.repository";
import { BlogCallToAction } from "@/features/blog/components/blog-call-to-action";
import { BlogCardGrid } from "@/features/blog/components/blog-card";
import { EconomicMonitor } from "@/features/blog/components/economic-monitor";
import { readIndicatorSnapshotsSafely } from "@/features/blog/indicators/indicators.service";
import { EmptyState } from "@/features/dashboard/components/empty-state";
import { cn } from "@/lib/utils";
import { clientIp, rateLimits } from "@/security/rate-limit/rate-limiter";
import { SITE_NAME } from "../_lib/site";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const BLOG_DESCRIPTION = "Noticias de valuación en México: Diario Oficial de la Federación, vivienda y mercado, métodos de valuación y congresos de colegios.";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = parseBlogListParams(await searchParams);
  const title = params.category ? `${params.category.label} · Blog` : "Blog de valuación";
  const description = params.category?.description ?? BLOG_DESCRIPTION;
  const canonical = blogListHref({ category: params.category?.slug, page: params.page });
  return {
    title,
    description,
    alternates: { canonical, types: { "application/rss+xml": [{ url: "/blog/rss.xml", title: `Blog de ${SITE_NAME}` }] } },
    openGraph: { type: "website", locale: "es_MX", siteName: SITE_NAME, title, description, url: canonical, images: ["/opengraph-image"] },
    twitter: { card: "summary_large_image", title, description, images: ["/twitter-image"] },
    // A search is not a page of the site: its results are, each with its own address.
    robots: params.q ? { index: false, follow: true } : undefined,
  };
}

export default async function BlogPage({ searchParams }: Props) {
  const params = parseBlogListParams(await searchParams);
  const category = params.category;
  const limited = Boolean(params.q) && !rateLimits.blogSearch.consume(`blog-search:${clientIp(await headers())}`).allowed;
  const { items, total } = limited ? { items: [], total: 0 } : await listPublicPosts({ category: category?.key, q: params.q, page: params.page });
  const pages = Math.max(1, Math.ceil(total / BLOG_PAGE_SIZE));
  const href = (page: number) => blogListHref({ category: category?.slug, q: params.q, page });
  if (total > 0 && params.page > pages) redirect(href(pages));
  // The monitor opens the blog and its economy section, not a search or a later page.
  const showMonitor = !params.q && params.page === 1 && (!category || category.key === "ECONOMIA");
  const snapshots = showMonitor ? await readIndicatorSnapshotsSafely() : [];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10">
      <header className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-end">
        <div className="grid gap-3">
          <nav aria-label="Ruta" className="text-sm text-muted-foreground">
            <ol className="flex flex-wrap gap-1.5">
              <li><Link href="/" className="inline-flex min-h-6 items-center hover:text-foreground hover:underline">Inicio</Link></li>
              <li aria-hidden="true">/</li>
              <li>{category ? <Link href={BLOG_HREF} className="inline-flex min-h-6 items-center hover:text-foreground hover:underline">Blog</Link> : <span aria-current="page" className="text-foreground">Blog</span>}</li>
              {category ? (
                <>
                  <li aria-hidden="true">/</li>
                  <li aria-current="page" className="text-foreground">{category.label}</li>
                </>
              ) : null}
            </ol>
          </nav>
          <h1 className="font-display text-4xl leading-[1.08] font-semibold tracking-tight text-balance text-primary sm:text-5xl">{category?.label ?? "Blog de valuación"}</h1>
          <p className="max-w-2xl text-lg text-pretty text-muted-foreground">
            {category?.description ?? "Noticias, publicaciones oficiales, datos de vivienda, métodos y congresos para quien valúa en México."}
          </p>
        </div>
        <form method="get" action={BLOG_HREF} role="search" className="flex items-end gap-2">
          {category ? <input type="hidden" name="categoria" value={category.slug} /> : null}
          <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium">
            {category ? `Buscar en ${category.label}` : "Buscar en el blog"}
            <Input type="search" name="q" defaultValue={params.q} maxLength={BLOG_LIMITS.search} autoComplete="off" className="h-11 bg-card" />
          </label>
          <button type="submit" className={cn(buttonVariants(), "h-11 gap-2 px-4")}>
            <Search className="size-4" aria-hidden="true" />
            Buscar
          </button>
        </form>
      </header>

      <nav aria-label="Categorías" className="flex flex-wrap items-center gap-2 border-y py-4">
        <CategoryLink href={blogListHref({ q: params.q })} active={!category}>Todo</CategoryLink>
        {BLOG_CATEGORIES.map((option) => (
          <CategoryLink key={option.key} href={blogListHref({ category: option.slug, q: params.q })} active={category?.key === option.key}>{option.label}</CategoryLink>
        ))}
        <a href="/blog/rss.xml" className="ml-auto inline-flex min-h-11 items-center gap-1.5 px-2 text-sm text-muted-foreground hover:text-foreground">
          <Rss className="size-4" aria-hidden="true" />
          RSS
        </a>
      </nav>

      <EconomicMonitor snapshots={snapshots} />

      {params.q && !limited ? (
        <p className="text-sm text-muted-foreground" role="status">
          <span className="font-medium text-foreground tabular-nums">{total}</span> {total === 1 ? "publicación" : "publicaciones"} con «{params.q}».{" "}
          <Link href={blogListHref({ category: category?.slug })} className="inline-flex min-h-6 items-center font-medium text-brand underline underline-offset-2">Quitar la búsqueda</Link>
        </p>
      ) : null}

      {items.length ? (
        <BlogCardGrid posts={items} priority />
      ) : limited ? (
        <EmptyState illustration="search" title="Demasiadas búsquedas seguidas" description="Espera un momento y vuelve a buscar." />
      ) : params.q ? (
        <EmptyState illustration="search" title="Nada con esas palabras" description="Prueba con otras palabras o revisa todas las categorías." />
      ) : (
        <EmptyState
          illustration="activity"
          title={category ? `Todavía no hay publicaciones en ${category.label}` : "Muy pronto, las primeras publicaciones"}
          description={category ? "Mientras tanto, revisa las demás categorías." : "Aquí encontrarás noticias y publicaciones oficiales sobre valuación, datos de vivienda, métodos y congresos."}
        />
      )}

      {pages > 1 ? (
        <nav aria-label="Paginación" className="flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
          <p className="tabular-nums">Página {params.page} de {pages}</p>
          <div className="flex gap-2">
            <PageLink href={href(params.page - 1)} rel="prev" disabled={params.page <= 1}><ChevronLeft className="size-4" aria-hidden="true" />Anteriores</PageLink>
            <PageLink href={href(params.page + 1)} rel="next" disabled={params.page >= pages}>Siguientes<ChevronRight className="size-4" aria-hidden="true" /></PageLink>
          </div>
        </nav>
      ) : null}

      <BlogCallToAction />
    </div>
  );
}

function CategoryLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium ring-1 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "bg-primary text-primary-foreground ring-primary" : "bg-card text-foreground ring-border hover:bg-accent",
      )}
    >
      {children}
    </Link>
  );
}

function PageLink({ href, rel, disabled, children }: { href: string; rel: "prev" | "next"; disabled: boolean; children: React.ReactNode }) {
  const className = cn(buttonVariants({ variant: "outline" }), "h-11 gap-1 px-4");
  if (disabled) return <span aria-disabled="true" className={cn(className, "pointer-events-none opacity-50")}>{children}</span>;
  return <Link href={href} rel={rel} className={className}>{children}</Link>;
}
