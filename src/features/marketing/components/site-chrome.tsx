import Link from "next/link";
import { ValuaxisLogo } from "@/components/brand/valuaxis-logo";
import { buttonVariants } from "@/components/ui/button";
import { CookiePreferencesButton } from "@/features/legal/components/cookie-consent";
import { LEGAL_FOOTER_LINKS } from "@/features/legal/legal-links";
import { cn } from "@/lib/utils";
import { NAV_LINKS, SITE_LINKS } from "../content";

const navLinkClass =
  "vx-nav-link relative rounded-md px-3 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none aria-[current]:text-foreground";

/**
 * Sticky header of the public page: anchors and links. `LandingMotion` adds
 * `data-scrolled` (the bar compacts with transforms, so nothing below moves)
 * and marks the link of the section in view with `aria-current`. Pages other
 * than the landing (the legal documents, the blog) show «Inicio» and «Blog»
 * instead of its section anchors; `current` marks the one it is on. Whoever
 * is signed in gets the way back to «Inicio» of the app instead of signing in.
 */
export function SiteHeader({
  sectionLinks = true,
  current,
  signedIn = false,
}: { sectionLinks?: boolean; current?: (typeof SITE_LINKS)[number]["href"]; signedIn?: boolean } = {}) {
  return (
    <header data-vx-header="" className="pointer-events-none sticky top-0 z-40 isolate">
      <div aria-hidden="true" className="vx-header-shadow absolute inset-0 -z-20 origin-top shadow-lift" />
      <div
        aria-hidden="true"
        className="vx-header-bg absolute inset-0 -z-10 origin-top border-b border-border/70 bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/75"
      />
      <div className="vx-header-row mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 [&>*]:pointer-events-auto">
        <Link href="/" aria-label="Valuaxis Soft, inicio" className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <ValuaxisLogo className="vx-header-logo h-10 origin-left" />
        </Link>
        <nav data-vx-nav="" aria-label="Principal" className={cn("hidden items-center gap-1 text-sm", sectionLinks ? "lg:flex" : "sm:flex")}>
          {sectionLinks
            ? NAV_LINKS.map((link) => (
                <a key={link.href} href={link.href} className={navLinkClass}>
                  {link.label}
                </a>
              ))
            : null}
          {SITE_LINKS.filter((link) => !sectionLinks || link.href !== "/").map((link) => (
            <Link key={link.href} href={link.href} aria-current={current === link.href ? "page" : undefined} className={navLinkClass}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {signedIn ? (
            <Link href="/dashboard" className={cn(buttonVariants({ size: "lg" }), "h-11 px-4")}>
              Ir a mis avalúos
            </Link>
          ) : (
            <>
              <Link href="/iniciar-sesion" className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "h-11 px-3")}>
                <span className="sm:hidden">Entrar</span>
                <span className="hidden sm:inline">Iniciar sesión</span>
              </Link>
              <Link href="/registro" className={cn(buttonVariants({ size: "lg" }), "h-11 bg-brand px-4 text-brand-foreground hover:bg-brand/90")}>
                Crear cuenta
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t bg-background">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:grid-cols-2 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="grid content-start gap-3">
          <ValuaxisLogo className="h-11" />
          <p className="max-w-xs text-sm text-muted-foreground">
            Software de avalúos inmobiliarios y de maquinaria para valuadores y despachos en México.
          </p>
        </div>
        <nav aria-label="Producto" className="grid content-start gap-1 text-sm">
          <p className="mb-1 font-semibold">Producto</p>
          {NAV_LINKS.map((link) => (
            // The footer is also under the legal documents and the blog: the anchors go to the landing.
            <a key={link.href} href={`/${link.href}`} className="w-fit py-1.5 text-muted-foreground hover:text-foreground">
              {link.label}
            </a>
          ))}
          <Link href="/blog" className="w-fit py-1.5 text-muted-foreground hover:text-foreground">
            Blog
          </Link>
        </nav>
        <nav aria-label="Cuenta" className="grid content-start gap-1 text-sm">
          <p className="mb-1 font-semibold">Cuenta</p>
          <Link href="/registro" className="w-fit py-1.5 text-muted-foreground hover:text-foreground">
            Crear cuenta
          </Link>
          <Link href="/iniciar-sesion" className="w-fit py-1.5 text-muted-foreground hover:text-foreground">
            Iniciar sesión
          </Link>
          <Link href="/recuperar-contrasena" className="w-fit py-1.5 text-muted-foreground hover:text-foreground">
            Recuperar contraseña
          </Link>
        </nav>
        <nav aria-label="Legal" className="grid content-start gap-1 text-sm" data-legal-footer="">
          <p className="mb-1 font-semibold">Legal</p>
          {LEGAL_FOOTER_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="w-fit py-1.5 text-muted-foreground hover:text-foreground">
              {link.label}
            </Link>
          ))}
          <CookiePreferencesButton className="py-1.5 text-muted-foreground hover:text-foreground" />
        </nav>
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-muted-foreground sm:px-6">
          © {new Date().getFullYear()} Valuaxis Soft · valuaxissoft.com · Hecho en México
        </p>
      </div>
    </footer>
  );
}
