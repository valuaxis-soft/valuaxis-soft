import { getCurrentUser } from "@/features/auth/session";
import { LandingMotion } from "@/features/marketing/components/landing-motion";
import { SiteFooter, SiteHeader } from "@/features/marketing/components/site-chrome";

/** The blog: public pages with the site's header and footer, also for who is signed in. */
export default async function BlogLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <div className="vx-site-paper flex min-h-dvh flex-col bg-background text-foreground">
      <a
        href="#contenido"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>
      <SiteHeader sectionLinks={false} current="/blog" signedIn={Boolean(user)} />
      <LandingMotion />
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-20 outline-none sm:px-6 sm:pt-12">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
