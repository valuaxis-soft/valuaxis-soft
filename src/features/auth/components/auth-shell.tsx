import type { CSSProperties, ReactNode } from "react";
import { Photo } from "@/components/brand/photo";
import Link from "next/link";
import { Check } from "lucide-react";
import { ValuaxisLogo } from "@/components/brand/valuaxis-logo";
import { ContourLines } from "@/components/brand/contour-lines";
import { cn } from "@/lib/utils";
import { HERO, SITE_LINKS } from "@/features/marketing/content";
import { CookiePreferencesButton } from "@/features/legal/components/cookie-consent";
import { LEGAL_FOOTER_LINKS } from "@/features/legal/legal-links";

const highlights = [
  "Mercado, costos e ingresos con las fórmulas de tus libros",
  "Tus comparables con mapa y croquis",
  "Dictamen en PDF con numeración, anexos y firmas",
];

const order = (index: number): CSSProperties => ({ ["--vx-i" as string]: index }) as CSSProperties;

/**
 * Frame for the sign-in, sign-up and recovery pages: the brand panel on wide
 * screens and the form on paper. Layout only; each page keeps its own logic.
 * The brand panel stays in place while a long form scrolls beside it; `wide`
 * gives that form the room of its half (the sign-up, in two columns).
 * On arrival (CSS only, once, under 5 s) the photo settles, the contours drift
 * in and the panel text and the card rise into place (motion.css).
 */
export function AuthShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside
        aria-label="Valuaxis Soft"
        className="relative isolate hidden overflow-hidden bg-ink p-10 text-ink-foreground lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col xl:p-14"
      >
        {/* Stock photo (docs/DISENO.md, "Imágenes") under an ink veil that keeps the text at AA. */}
        <Photo
          src="/marketing/acceso-fachada.webp"
          fill
          preload
          sizes="(min-width: 1024px) 48vw, 1px"
          className="vx-auth-photo -z-20 object-cover"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/85 via-ink/75 to-ink/95" />
        <ContourLines className="vx-auth-contours absolute inset-0 -z-10 h-full w-full text-ink-foreground/[0.08]" />
        <Link
          href="/"
          aria-label="Valuaxis Soft, ir al inicio"
          className="w-fit rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ValuaxisLogo tone="dark" className="h-12" />
        </Link>
        <div className="vx-auth-enter my-auto grid max-w-md gap-6 py-12">
          {/* The landing's headline, from its one source. */}
          <p style={order(0)} className="font-display text-4xl leading-[1.1] font-semibold text-balance xl:text-[2.75rem]">
            {HERO.headline} <span className="font-medium text-brand-sky italic">{HERO.accent}</span>.
          </p>
          <ul style={order(1)} className="grid gap-3 text-ink-foreground/85">
            {highlights.map((item) => (
              <li key={item} className="flex gap-3">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-sky/20 text-brand-sky">
                  <Check className="size-3.5" aria-hidden="true" />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-ink-foreground/70">Software de valuación de bienes.</p>
      </aside>

      {/* Touch-sized fields and full-width buttons (44 px) on these pages only. */}
      <main className="flex min-h-dvh items-center justify-center px-4 py-10 sm:px-8 [&_.w-full[data-slot=button]]:h-11 [&_[data-slot=input]]:h-11 [&_[data-slot=input]~[data-slot=button]]:size-10">

        <div className={cn("vx-auth-card grid w-full gap-6", wide ? "max-w-3xl" : "max-w-md")}>
          <div className="grid justify-items-center gap-2 text-center lg:hidden">
            <Link href="/" aria-label="Valuaxis Soft, ir al inicio" className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <ValuaxisLogo className="h-12" />
            </Link>
            <p className="text-sm text-muted-foreground">Software de valuación de bienes</p>
          </div>
          {children}
          <nav aria-label="Sitio" className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
            {SITE_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="inline-flex min-h-8 items-center hover:text-foreground hover:underline">
                {link.label}
              </Link>
            ))}
          </nav>
          <nav aria-label="Legal" data-legal-footer="" className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {LEGAL_FOOTER_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="py-1 hover:text-foreground">
                {link.label}
              </Link>
            ))}
            <CookiePreferencesButton className="py-1 hover:text-foreground" />
          </nav>
        </div>
      </main>
    </div>
  );
}
