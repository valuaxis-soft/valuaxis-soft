import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { findPostDraft } from "@/features/blog/blog-admin.service";
import { BLOG_ADMIN_HREF } from "@/features/blog/blog-categories";
import { BlogPostEditor } from "@/features/blog/components/blog-post-editor";
import { DashboardHeader } from "@/features/dashboard/components/header";
import { PageContainer } from "@/features/dashboard/components/page-header";
import { requireBlogPublisherPage } from "@/security/guards/blog-publisher-guard";

export const metadata: Metadata = {
  title: "Editar publicación",
  robots: { index: false, follow: false },
};

/** The editor of one post. Only who publishes (BLOG_PUBLISHER_EMAILS); anyone else gets 404. */
export default async function OperatorBlogPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireBlogPublisherPage(`${BLOG_ADMIN_HREF}/[id]`);
  const post = z.uuid().safeParse(id).success ? await findPostDraft(id) : null;
  if (!post) notFound();
  if (post.deleted) redirect(`${BLOG_ADMIN_HREF}?ver=papelera`);
  return (
    <div className="min-h-dvh bg-background">
      <DashboardHeader user={user} />
      <PageContainer>
        <BlogPostEditor key={post.id} initial={post} />
      </PageContainer>
    </div>
  );
}
