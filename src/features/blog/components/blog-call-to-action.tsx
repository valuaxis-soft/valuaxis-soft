import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ContourLines } from "@/components/brand/contour-lines";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/features/auth/session";
import { cn } from "@/lib/utils";

/** The invitation at the end of the blog's pages: whoever came for a news item meets the software. Not for who already works in it. */
export async function BlogCallToAction() {
  if (await getCurrentUser()) return null;
  return (
    <aside aria-labelledby="blog-cta" className="relative isolate grid gap-6 overflow-hidden rounded-3xl bg-ink px-6 py-10 text-ink-foreground sm:px-10 md:grid-cols-[1fr_auto] md:items-center">
      <ContourLines className="absolute inset-0 -z-10 size-full text-ink-foreground/[0.08]" />
      <div className="grid gap-2">
        <h2 id="blog-cta" className="font-display text-2xl leading-tight font-semibold text-balance sm:text-3xl">¿Haces avalúos? Hazlos en Valuaxis Soft.</h2>
        <p className="max-w-xl text-ink-foreground/80">
          Comparables con mapa, los enfoques de mercado, costos e ingresos, y el dictamen en PDF, en un solo lugar.{" "}
          <Link href="/" className="font-medium text-ink-foreground underline underline-offset-4">Conoce cómo funciona</Link>
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/registro" className={cn(buttonVariants({ size: "lg" }), "vx-press h-12 gap-2 px-6 text-base")}>
          Crear cuenta
          <ArrowRight className="vx-nudge size-4" aria-hidden="true" />
        </Link>
        <Link href="/iniciar-sesion" className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "vx-press h-12 px-5 text-base text-ink-foreground hover:bg-ink-foreground/10 hover:text-ink-foreground")}>
          Iniciar sesión
        </Link>
      </div>
    </aside>
  );
}
