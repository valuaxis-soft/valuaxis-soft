import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { findPostDraft } from "@/features/blog/blog-admin.service";
import { OPERATOR_BLOG_HREF } from "@/features/blog/blog-categories";
import { BlogPostEditor } from "@/features/blog/components/blog-post-editor";
import { DashboardHeader } from "@/features/dashboard/components/header";
import { PageContainer } from "@/features/dashboard/components/page-header";
import { requireOperatorPage } from "@/security/guards/operator-guard";

export const metadata: Metadata = {
  title: "Editar publicación",
  robots: { index: false, follow: false },
};

/** The editor of one post. Operator only; anyone else gets 404. */
export default async function OperatorBlogPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireOperatorPage(`${OPERATOR_BLOG_HREF}/[id]`);
  const post = z.uuid().safeParse(id).success ? await findPostDraft(id) : null;
  if (!post) notFound();
  if (post.deleted) redirect(`${OPERATOR_BLOG_HREF}?ver=papelera`);
  return (
    <div className="min-h-dvh bg-background">
      <DashboardHeader user={user} />
      <PageContainer>
        <BlogPostEditor key={post.id} initial={post} />
      </PageContainer>
    </div>
  );
}
