import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { isAiEnabled } from "@/features/ai/ai-gateway-provider";
import { currentBlogDraftsJob } from "@/features/blog/ai-drafts/blog-drafts.service";
import { countDeletedPosts, listPostDrafts } from "@/features/blog/blog-admin.service";
import { GenerateDraftsButton } from "@/features/blog/components/blog-ai-drafts-button";
import { BLOG_HREF, BLOG_ADMIN_HREF } from "@/features/blog/blog-categories";
import { BlogPostList, NewPostButton } from "@/features/blog/components/blog-post-list";
import { DashboardHeader } from "@/features/dashboard/components/header";
import { EmptyState } from "@/features/dashboard/components/empty-state";
import { PageContainer, PageHeader } from "@/features/dashboard/components/page-header";
import { cn } from "@/lib/utils";
import { requireBlogPublisherPage } from "@/security/guards/blog-publisher-guard";

export const metadata: Metadata = {
  title: "Blog del sitio",
  robots: { index: false, follow: false },
};

/**
 * The posts of the public blog, for who publishes (BLOG_PUBLISHER_EMAILS;
 * docs/BLOG.md): drafts, scheduled, published and taken down, and the trash.
 * Anyone else gets 404.
 */
export default async function OperatorBlogPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireBlogPublisherPage(BLOG_ADMIN_HREF);
  const trash = (await searchParams).ver === "papelera";
  const [posts, deleted] = await Promise.all([listPostDrafts({ deleted: trash }), countDeletedPosts()]);

  return (
    <div className="min-h-dvh bg-background">
      <DashboardHeader user={user} />
      <PageContainer>
        <PageHeader
          eyebrow="Sitio público"
          title={trash ? "Papelera del blog" : "Blog del sitio"}
          description={
            trash
              ? "Lo que se quitó de la lista. Nada se borra: al restaurar una publicación vuelve fuera del sitio, para que decidas cuándo publicarla."
              : "Noticias, publicaciones oficiales, datos de vivienda, métodos y congresos del sitio público. Nada sale al sitio hasta que lo publicas o llega la fecha que programaste. «Generar borradores» pide a la IA borradores con datos y publicaciones recientes; también quedan como borrador."
          }
          actions={
            <>
              {trash ? (
                <Link href={BLOG_ADMIN_HREF} className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4 sm:h-10")}>Volver al blog</Link>
              ) : (
                <>
                  <a href={BLOG_HREF} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: "ghost" }), "h-11 px-4 sm:h-10")}>Ver el blog</a>
                  <Link href={`${BLOG_ADMIN_HREF}?ver=papelera`} className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4 sm:h-10")}>
                    Papelera{deleted ? ` (${deleted})` : ""}
                  </Link>
                  <GenerateDraftsButton
                    disabledReason={isAiEnabled() ? null : "La asistencia con IA no está habilitada en esta instalación (falta ANTHROPIC_API_KEY)."}
                    initialJob={currentBlogDraftsJob()}
                  />
                  <NewPostButton />
                </>
              )}
            </>
          }
        />
        <section aria-label="Publicaciones" className="rounded-2xl border border-border bg-card p-3 sm:p-5">
          {posts.length ? (
            <BlogPostList posts={posts} trash={trash} />
          ) : (
            <EmptyState
              illustration={trash ? "all-clear" : "activity"}
              title={trash ? "La papelera está vacía" : "Todavía no hay publicaciones"}
              description={trash ? undefined : "Empieza con «Nueva publicación»: se guarda como borrador hasta que la publiques."}
            />
          )}
        </section>
      </PageContainer>
    </div>
  );
}
