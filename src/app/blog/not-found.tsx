import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { BlogCallToAction } from "@/features/blog/components/blog-call-to-action";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Publicación no encontrada",
  robots: { index: false, follow: false },
};

/** Within the blog's header and footer: whoever followed an old link still finds the rest. */
export default function BlogNotFound() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-12">
      <div className="mx-auto grid max-w-xl justify-items-center gap-4 py-12 text-center">
        <p className="text-sm font-semibold text-brand">Error 404</p>
        <h1 className="font-display text-3xl leading-tight font-semibold text-balance text-primary sm:text-4xl">Esta publicación no está disponible</h1>
        <p className="text-muted-foreground">La dirección está incompleta o la publicación ya no está en el sitio.</p>
        <Link href="/blog" className={cn(buttonVariants({ size: "lg" }), "h-11 px-5")}>Ver el blog</Link>
      </div>
      <BlogCallToAction />
    </div>
  );
}
