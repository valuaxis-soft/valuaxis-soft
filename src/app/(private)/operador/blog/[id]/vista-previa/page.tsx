import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { findPostDraft } from "@/features/blog/blog-admin.service";
import { OPERATOR_BLOG_HREF } from "@/features/blog/blog-categories";
import { findPostForPreview } from "@/features/blog/blog.repository";
import { BlogArticle } from "@/features/blog/components/blog-article";
import { BlogCallToAction } from "@/features/blog/components/blog-call-to-action";
import { BlogStatusBadge } from "@/features/blog/components/blog-status-badge";
import { SiteFooter, SiteHeader } from "@/features/marketing/components/site-chrome";
import { cn } from "@/lib/utils";
import { requireOperatorPage } from "@/security/guards/operator-guard";

export const metadata: Metadata = {
  title: "Vista previa",
  robots: { index: false, follow: false },
};

/** A post as the site will show it, whatever its state. Operator only; anyone else gets 404. */
export default async function OperatorBlogPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireOperatorPage(`${OPERATOR_BLOG_HREF}/[id]/vista-previa`);
  const [post, draft] = z.uuid().safeParse(id).success ? await Promise.all([findPostForPreview(id), findPostDraft(id)]) : [null, null];
  if (!post || !draft || draft.deleted) notFound();
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <div role="note" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b bg-accent px-4 py-2.5 text-sm text-accent-foreground">
        <BlogStatusBadge status={draft.status} />
        <span>Vista previa: así se verá en el sitio.</span>
        <Link href={`${OPERATOR_BLOG_HREF}/${id}`} className={cn(buttonVariants({ variant: "outline" }), "h-9")}>Volver a editar</Link>
      </div>
      <SiteHeader sectionLinks={false} current="/blog" signedIn />
      <main id="contenido" className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-[minmax(0,1fr)] content-start gap-10 px-4 pt-8 pb-20 sm:px-6 sm:pt-12">
        <BlogArticle post={post} />
        <BlogCallToAction />
      </main>
      <SiteFooter />
    </div>
  );
}
