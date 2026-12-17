import type { CSSProperties } from "react";
import { Fragment } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Archive,
  ArrowRight,
  BadgeCheck,
  Check,
  CircleCheck,
  DatabaseBackup,
  FileSpreadsheet,
  FileText,
  Layers,
  LockKeyhole,
  MapPinned,
  MessageSquareText,
  Plus,
  QrCode,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Users,
  X,
} from "lucide-react";
import { ValuaxisLogo } from "@/components/brand/valuaxis-logo";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentUser } from "@/features/auth/session";
import { listLatestPosts } from "@/features/blog/blog.repository";
import { LatestPostsStrip } from "@/features/blog/components/latest-posts";
import { AiMockup } from "@/features/marketing/components/ai-mockup";
import { APPROACH_MOCKUPS } from "@/features/marketing/components/approach-mockups";
import { RegressionVisual } from "@/features/marketing/components/approach-visuals";
import { ContourLines } from "@/components/brand/contour-lines";
import { DictamenMockup } from "@/features/marketing/components/dictamen-mockup";
import { HeroCovers } from "@/features/marketing/components/hero-covers";
import { LandingMotion } from "@/features/marketing/components/landing-motion";
import { MapMockup } from "@/features/marketing/components/map-mockup";
import { Odometer } from "@/features/marketing/components/odometer";
import { Accented, SectionHeading, titleAccent } from "@/features/marketing/components/section-heading";
import { SiteFooter, SiteHeader } from "@/features/marketing/components/site-chrome";
import {
  AI_TITLE,
  APPROACHES,
  APPROACHES_HEADING,
  BEFORE_AFTER,
  COMPARABLES_TITLE,
  CTA_TITLE,
  DICTAMEN_HEADING,
  DICTAMEN_POINTS,
  FAQ_TITLE,
  FAQS,
  HERO,
  PRICE_HEADING,
  PRICE_INCLUDES,
  PRICE_PER_VALUATION_MXN,
  PROOF_POINTS,
  STEPS,
  STEPS_HEADING,
  TEAM_FEATURES,
  TEAM_HEADING,
} from "@/features/marketing/content";
import { landingStructuredData } from "@/features/marketing/structured-data";
import { cn } from "@/lib/utils";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, getSiteUrl, nonceFromContentSecurityPolicy } from "./_lib/site";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

const TEAM_ICONS = [Users, SlidersHorizontal, LockKeyhole, DatabaseBackup];

const PROOF_ICONS = [Layers, MessageSquareText, Tag, Archive];

const HEADLINE = HERO.headline.split(" ");

const container = "mx-auto w-full max-w-6xl px-4 sm:px-6";
/**
 * The dark navy bands (the client prefers them, 16 Dec 2026): hero, how it
 * works, dictamen, team and the closing call, alternating with paper. On them
 * the title accent turns to the logo cyan, which reads on ink.
 */
const INK_SECTION = "relative isolate overflow-hidden bg-ink text-ink-foreground [--vx-accent:var(--brand-sky)]";
const ctaPrimary = cn(buttonVariants({ size: "lg" }), "vx-press h-12 gap-2 px-6 text-base");
/** The logo blue: the main call to action on paper and on the ink bands. */
const ctaBrand = "bg-brand text-brand-foreground hover:bg-brand/90 focus-visible:ring-brand/50";

/** Index and timing variables for the sequence classes in motion.css. */
const seq = (index: number, base = 0, stagger?: number): CSSProperties =>
  ({
    ["--vx-i" as string]: index,
    ["--vx-base" as string]: `${base}ms`,
    ...(stagger === undefined ? {} : { ["--vx-stagger" as string]: `${stagger}ms` }),
  }) as CSSProperties;

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/dashboard");

  const [requestHeaders, latestPosts] = await Promise.all([headers(), listLatestPosts()]);
  const nonce = nonceFromContentSecurityPolicy(requestHeaders.get("content-security-policy"));
  const structuredData = landingStructuredData({ name: SITE_NAME, description: SITE_DESCRIPTION, url: getSiteUrl() });

  return (
    <div className="vx-smooth-scroll vx-site-paper flex min-h-dvh flex-col bg-background text-foreground">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: structuredData }} />
      <a
        href="#contenido"
        className="sr-only z-50 rounded-md bg-primary px-4 py-3 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Saltar al contenido
      </a>

      <SiteHeader />
      <LandingMotion />

      <main id="contenido" className="flex-1">
        {/* Hero */}
        <section aria-labelledby="hero-title" className={INK_SECTION}>
          <div aria-hidden="true" className="vx-parallax absolute -inset-[8%] -z-10">
            <ContourLines className="h-full w-full text-ink-foreground/[0.07]" />
          </div>
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[radial-gradient(55%_60%_at_88%_12%,color-mix(in_oklch,var(--brand-sky)_22%,transparent),transparent_70%),radial-gradient(45%_55%_at_0%_100%,color-mix(in_oklch,var(--brand)_35%,transparent),transparent_70%)]"
          />
          <div className={cn(container, "grid items-center gap-12 pt-12 pb-16 lg:grid-cols-[1fr_1.12fr] lg:gap-10 lg:pt-16 lg:pb-20")}>
            <div className="grid gap-6">
              <h1
                id="hero-title"
                className="vx-words font-display text-[2.35rem] leading-[1.06] font-semibold tracking-tight text-balance sm:text-5xl lg:text-[3.2rem]"
              >
                {HEADLINE.map((word, index) => (
                  <Fragment key={index}>
                    <span className="vx-word" style={seq(index)}>
                      {word}
                    </span>{" "}
                  </Fragment>
                ))}
                <span className="vx-word whitespace-nowrap" style={seq(HEADLINE.length)}>
                  <span className={titleAccent}>{HERO.accent}</span>.
                </span>
              </h1>
              <p className="max-w-xl text-lg leading-relaxed text-pretty text-ink-foreground/80">{HERO.lead}</p>
              <div className="grid gap-3">
                <div className="flex flex-wrap gap-3">
                  <Link href="/registro" className={cn(ctaPrimary, ctaBrand, "font-semibold shadow-lift")}>
                    {HERO.primaryCta}
                    <ArrowRight className="vx-nudge size-4" aria-hidden="true" />
                  </Link>
                  <a
                    href="#como-funciona"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "lg" }),
                      "vx-press h-12 border-ink-foreground/30 bg-transparent px-6 text-base text-ink-foreground hover:bg-ink-foreground/10 hover:text-ink-foreground",
                    )}
                  >
                    {HERO.secondaryCta}
                  </a>
                </div>
                <p className="text-sm text-ink-foreground/75">{HERO.trial}</p>
              </div>
              <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-foreground/85">
                {HERO.checks.map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <CircleCheck className="size-4 shrink-0 text-brand-sky" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-ink-foreground/75 lg:mt-6">
                <span className="font-display text-lg italic">«{HERO.motto}»</span>
                <span className="text-sm">
                  — <span className="font-semibold text-brand-sky">{SITE_NAME}</span>
                </span>
              </p>
            </div>
            <HeroCovers />
          </div>
        </section>

        {/* Proof points */}
        <section aria-label="Valuaxis Soft en cifras">
          <ul data-vx="in" className={cn(container, "grid gap-5 pt-16 sm:grid-cols-2 lg:grid-cols-4 lg:pt-20")}>
            {PROOF_POINTS.map((point, index) => {
              const Icon = PROOF_ICONS[index];
              return (
                <li
                  key={point.title}
                  className="vx-reveal relative grid content-start gap-3 overflow-hidden rounded-2xl bg-card p-6 shadow-soft ring-1 ring-border"
                >
                  <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-primary via-brand to-brand-sky" />
                  <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-brand">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <p className="font-display text-5xl font-semibold tracking-tight text-primary tabular-nums">
                    <Odometer value={point.value} delay={index * 150} />
                  </p>
                  <h3 className="leading-snug font-semibold text-primary">{point.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{point.description}</p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Before / after */}
        <section aria-labelledby="antes-title" className="scroll-mt-20">
          <div className={cn(container, "grid gap-12 py-20 lg:py-28")}>
            <SectionHeading
              id="antes-title"
              eyebrow={BEFORE_AFTER.eyebrow}
              title={BEFORE_AFTER.title}
            >
              <strong className="font-semibold text-primary">{BEFORE_AFTER.leadStrong}</strong> {BEFORE_AFTER.lead}
            </SectionHeading>
            <div data-vx="in" className="relative grid gap-8 md:grid-cols-2 md:gap-9">
              <div className="vx-reveal overflow-hidden rounded-2xl bg-secondary ring-1 ring-input">
                <h3 className="flex items-center gap-3 border-b border-input px-6 py-5 text-lg font-semibold text-foreground/75 sm:px-8">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-card/70 ring-1 ring-input">
                    <FileSpreadsheet className="size-5" aria-hidden="true" />
                  </span>
                  Con Excel y Word
                </h3>
                <ul className="grid px-6 py-2 sm:px-8">
                  {BEFORE_AFTER.before.map((item, index) => (
                    <li
                      key={item.text}
                      className="flex gap-3.5 border-b border-dashed border-input py-4 text-foreground/75 last:border-0"
                      style={seq(index, 300, 260)}
                    >
                      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-destructive/10 ring-1 ring-destructive/40">
                        <X className="vx-seq-draw size-3.5 text-destructive" strokeWidth={2.5} aria-hidden="true" />
                      </span>
                      <span>
                        {item.file ? (
                          <code className="rounded-md bg-card/80 px-1.5 py-0.5 font-mono text-[0.8em] break-all ring-1 ring-input">“{item.file}”</code>
                        ) : null}
                        {item.text}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <span
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 z-10 hidden size-12 -translate-1/2 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground shadow-lift ring-4 ring-background md:flex"
              >
                vs
              </span>
              <div className="vx-reveal relative overflow-hidden rounded-2xl bg-card shadow-float ring-1 ring-brand/30">
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-primary via-brand to-brand-sky" />
                <h3 className="flex items-center gap-3 border-b bg-linear-to-b from-accent/60 to-card px-6 py-5 text-lg font-semibold text-primary sm:px-8">
                  Con
                  <ValuaxisLogo tone="light" className="h-10" />
                </h3>
                <ul className="grid px-6 py-2 sm:px-8">
                  {BEFORE_AFTER.after.map((item, index) => (
                    <li
                      key={item}
                      className="flex gap-3.5 border-b py-4 last:border-0"
                      style={seq(index, 300 + BEFORE_AFTER.before.length * 260 + 200, 260)}
                    >
                      <span className="vx-seq-pop mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground shadow-soft">
                        <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* How it works: numbered circles joined by a line that fills (motion.css, `vx-steps-fill`). */}
        <section id="como-funciona" aria-labelledby="como-title" className={cn(INK_SECTION, "scroll-mt-20")}>
          <ContourLines className="absolute inset-0 -z-10 h-full w-full text-ink-foreground/[0.05]" />
          <div
            aria-hidden="true"
            className="absolute inset-0 -z-10 bg-[radial-gradient(50%_60%_at_85%_0%,color-mix(in_oklch,var(--brand)_30%,transparent),transparent_70%)]"
          />
          <div className={cn(container, "grid gap-14 py-20 lg:py-28")}>
            <SectionHeading id="como-title" eyebrow={STEPS_HEADING.eyebrow} title={STEPS_HEADING.title} tone="inverse">
              {STEPS_HEADING.lead}
            </SectionHeading>
            <ol
              data-vx="in"
              className="relative grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8 lg:before:absolute lg:before:top-7 lg:before:right-[calc(25%-1.75rem)] lg:before:left-7 lg:before:h-0.5 lg:before:-translate-y-1/2 lg:before:rounded-full lg:before:bg-ink-foreground/15 lg:before:content-['']"
            >
              <span
                aria-hidden="true"
                className="vx-steps-fill absolute top-7 right-[calc(25%-1.75rem)] left-7 hidden h-0.5 -translate-y-1/2 rounded-full bg-linear-to-r from-brand via-brand to-brand-sky lg:block"
              />
              {STEPS.map((step, index) => (
                <li key={step.title} className="vx-reveal relative grid content-start gap-3">
                  <span className="relative flex size-14 items-center justify-center rounded-full bg-ink font-display text-2xl font-semibold text-ink-foreground ring-1 ring-ink-foreground/25">
                    {index + 1}
                    <span
                      aria-hidden="true"
                      className="vx-step-on absolute inset-0 flex items-center justify-center rounded-full bg-linear-to-b from-brand-sky/60 to-brand text-brand-foreground shadow-[0_0_0_6px_color-mix(in_oklch,var(--brand)_28%,transparent),0_10px_28px_-8px_var(--brand)] ring-1 ring-ink-foreground/30"
                      style={seq(index)}
                    >
                      {index + 1}
                    </span>
                  </span>
                  <h3 className="mt-3 text-lg font-semibold">{step.title}</h3>
                  <p className="text-ink-foreground/80">{step.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Approaches */}
        <section id="enfoques" aria-labelledby="enfoques-title" className="scroll-mt-20">
          <div className={cn(container, "grid gap-12 py-20 lg:py-28")}>
            <SectionHeading
              id="enfoques-title"
              eyebrow={APPROACHES_HEADING.eyebrow}
              title={APPROACHES_HEADING.title}
            >
              {APPROACHES_HEADING.lead}
            </SectionHeading>
            <ol className="grid">
              {APPROACHES.map((approach, index) => {
                const Mockup = APPROACH_MOCKUPS[approach.id];
                return (
                  <li
                    key={approach.id}
                    className="vx-reveal grid min-w-0 gap-8 border-t py-10 first:pt-10 last:pb-0 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-12 lg:py-14"
                  >
                    <div className="grid content-start gap-4">
                      <span
                        aria-hidden="true"
                        className="flex size-8 items-center justify-center rounded-full bg-brand text-xs font-bold text-brand-foreground tabular-nums"
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <h3 className="font-display text-2xl font-semibold text-primary sm:text-[1.75rem]">{approach.title}</h3>
                      <p className="text-muted-foreground">{approach.description}</p>
                      <ul className="mt-1 grid gap-2.5 font-medium text-primary">
                        {approach.points.map((point) => (
                          <li key={point} className="flex gap-2.5">
                            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
                              <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                            </span>
                            {point}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="min-w-0">
                      <Mockup />
                    </div>
                  </li>
                );
              })}
            </ol>

            <div className="vx-reveal relative isolate grid gap-8 overflow-hidden rounded-3xl bg-ink p-6 text-ink-foreground sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:items-center">
              <ContourLines className="absolute inset-0 -z-10 h-full w-full text-ink-foreground/[0.06]" />
              <div className="grid gap-4">
                <p className="text-xs font-semibold tracking-[0.14em] text-brand-sky uppercase">Métodos alternativos</p>
                <h3 className="font-display text-2xl leading-tight font-semibold text-balance sm:text-3xl">
                  Regresión lineal múltiple y programación por metas, sin salir del avalúo.
                </h3>
                <p className="text-ink-foreground/80">
                  Codifica hasta 12 criterios con tus escalas. Obtén la ecuación, R, R² ajustado y el análisis de varianza como en Excel,
                  y la solución de programación por metas como en LINGO. Compáralos con el promedio y la mediana homologados: tú
                  eliges qué entra al dictamen.
                </p>
              </div>
              <div data-vx="in" className="rounded-2xl bg-ink-foreground/[0.06] p-4 ring-1 ring-ink-foreground/10">
                <RegressionVisual />
                <div className="mt-2 flex flex-wrap gap-2 text-xs">
                  <span className="rounded-full bg-ink-foreground/10 px-2.5 py-1 tabular-nums">R² ajustado 0.91</span>
                  <span className="rounded-full bg-ink-foreground/10 px-2.5 py-1">ANOVA y F crítica</span>
                  <span className="rounded-full bg-highlight px-2.5 py-1 font-medium text-highlight-foreground">Sujeto estimado</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Dictamen */}
        <section id="dictamen" aria-labelledby="dictamen-title" className={cn(INK_SECTION, "group/dictamen scroll-mt-20")}>
          <ContourLines className="absolute inset-0 -z-10 h-full w-full text-ink-foreground/[0.05]" />
          <div className={cn(container, "grid items-center gap-14 py-20 lg:grid-cols-[1.2fr_1fr] lg:py-28")}>
            <div data-vx="in" className="vx-reveal order-2 lg:order-1">
              <DictamenMockup />
            </div>
            <div className="order-1 grid gap-10 lg:order-2">
              <SectionHeading id="dictamen-title" eyebrow={DICTAMEN_HEADING.eyebrow} title={DICTAMEN_HEADING.title} tone="inverse">
                {DICTAMEN_HEADING.lead}
              </SectionHeading>
              <ul className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                {DICTAMEN_POINTS.map((point) => (
                  <li key={point.title} className="grid gap-1">
                    <h3 className="flex items-center gap-2 font-semibold">
                      <FileText className="size-4 text-brand-sky" aria-hidden="true" />
                      {point.title}
                    </h3>
                    <p className="text-sm text-ink-foreground/75">{point.description}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Comparables and map */}
        <section id="comparables" aria-labelledby="comparables-title" className="scroll-mt-20">
          <div className={cn(container, "grid items-center gap-14 py-20 lg:grid-cols-[1fr_1.1fr] lg:py-28")}>
            <div className="grid gap-8">
              <SectionHeading id="comparables-title" eyebrow="Comparables y mapa" title={COMPARABLES_TITLE}>
                Cada comparable que capturas queda en tu base, con su número, fotos, fuente y vigencia, listo para tu siguiente avalúo.
              </SectionHeading>
              <ul className="grid gap-4">
                {[
                  { icon: MapPinned, text: "Ubica el inmueble y sus comparables en el mapa y genera los croquis de macro y microlocalización." },
                  { icon: FileSpreadsheet, text: "Importa desde Excel o CSV con la plantilla y exporta tu base cuando quieras." },
                  { icon: BadgeCheck, text: "Detecta duplicados al capturar y filtra por vigencia, tipo, fuente o ubicación." },
                ].map((item) => (
                  <li key={item.text} className="flex gap-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                      <item.icon className="size-5" aria-hidden="true" />
                    </span>
                    <p className="pt-2">{item.text}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div data-vx="in" className="vx-reveal">
              <MapMockup />
            </div>
          </div>
        </section>

        {/* AI */}
        <section id="ia" aria-labelledby="ia-title" className="scroll-mt-20 border-y bg-card">
          <div className={cn(container, "grid gap-12 py-20 lg:py-28")}>
            <SectionHeading id="ia-title" eyebrow="Asistencia con IA" title={AI_TITLE} align="center">
              La IA lee el anuncio que pegaste y te propone los datos del comparable, cada uno con el fragmento literal de donde lo tomó.
              Tú corriges lo que haga falta y decides si lo usas.
            </SectionHeading>
            <div data-vx="in" className="vx-reveal">
              <AiMockup />
            </div>
            <p className="mx-auto flex max-w-2xl items-start gap-3 rounded-xl bg-muted px-5 py-4 text-sm">
              <Sparkles className="mt-0.5 size-5 shrink-0 text-highlight-strong" aria-hidden="true" />
              <span>
                <strong className="font-semibold">Tu criterio no se toca.</strong> La IA nunca estima valores, factores ni conclusiones, y
                nada se guarda hasta que tú lo revisas.
              </span>
            </p>
          </div>
        </section>

        {/* Team, security, accreditation */}
        <section id="equipo" aria-labelledby="equipo-title" className={cn(INK_SECTION, "scroll-mt-20")}>
          <ContourLines className="absolute inset-0 -z-10 h-full w-full text-ink-foreground/[0.05]" />
          <div className={cn(container, "grid gap-12 py-20 lg:py-28")}>
            <SectionHeading id="equipo-title" eyebrow={TEAM_HEADING.eyebrow} title={TEAM_HEADING.title} tone="inverse">
              {TEAM_HEADING.lead}
            </SectionHeading>
            <div className="grid gap-5 lg:grid-cols-[1fr_1fr_1.15fr]">
              <ul className="grid gap-5 sm:grid-cols-2 lg:col-span-2">
                {TEAM_FEATURES.map((feature, index) => {
                  const Icon = TEAM_ICONS[index];
                  return (
                    <li
                      key={feature.title}
                      className="vx-reveal rounded-2xl bg-ink-foreground/[0.06] p-6 ring-1 ring-ink-foreground/12 transition-[background-color,transform] duration-300 ease-(--ease-out-quint) hover:-translate-y-1 hover:bg-ink-foreground/[0.09]"
                    >
                      <Icon className="size-6 text-brand-sky" aria-hidden="true" />
                      <h3 className="mt-4 font-semibold">{feature.title}</h3>
                      <p className="mt-2 text-sm text-ink-foreground/80">{feature.description}</p>
                    </li>
                  );
                })}
              </ul>
              <div className="vx-reveal relative isolate flex flex-col overflow-hidden rounded-2xl bg-brand p-6 text-brand-foreground shadow-lift sm:p-8">
                <ContourLines className="absolute inset-0 -z-10 h-full w-full text-white/[0.1]" />
                <span className="flex size-12 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
                  <QrCode className="size-6" aria-hidden="true" />
                </span>
                <h3 className="mt-5 font-display text-2xl font-semibold">Usuarios acreditados</h3>
                <p className="mt-3 opacity-85">
                  Sube tu Constancia de Situación Profesional de la SEP, en PDF o con la imagen de su código QR. Una vez cotejada, tus
                  dictámenes y memorias salen sin el aviso «Documento sin validez oficial».
                </p>
                <p className="mt-auto flex items-center gap-2 pt-6 text-sm font-medium">
                  <BadgeCheck className="size-5" aria-hidden="true" />
                  La acreditación es permanente.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Price */}
        <section id="precio" aria-labelledby="precio-title" className="scroll-mt-20 border-y bg-secondary/60">
          <div className={cn(container, "grid items-center gap-12 py-20 lg:grid-cols-[1fr_1.05fr] lg:py-28")}>
            <SectionHeading id="precio-title" eyebrow={PRICE_HEADING.eyebrow} title={PRICE_HEADING.title}>
              {PRICE_HEADING.lead}
            </SectionHeading>
            <div data-vx="in" className="vx-reveal relative rounded-3xl bg-card p-7 shadow-float ring-1 ring-border sm:p-10">
              <p className="text-sm font-semibold text-muted-foreground">Por avalúo</p>
              <p className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-7xl font-semibold tracking-tight text-primary tabular-nums sm:text-8xl">
                  <Odometer value={`$${PRICE_PER_VALUATION_MXN}`} delay={200} />
                </span>
                <span className="text-lg font-medium text-muted-foreground">MXN</span>
              </p>
              <p className="mt-1 text-sm font-medium text-brand">IVA incluido</p>
              <ul className="mt-7 grid gap-3 border-t pt-7">
                {PRICE_INCLUDES.map((item) => (
                  <li key={item} className="flex gap-3">
                    <Check className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <Link href="/registro" className={cn(ctaPrimary, ctaBrand, "vx-shine mt-8 w-full")}>
                Crear cuenta
                <ArrowRight className="vx-nudge size-4" aria-hidden="true" />
              </Link>
              <p className="mt-3 text-center text-xs text-muted-foreground">Pago únicamente en la página segura de Stripe.</p>
            </div>
          </div>
        </section>

        {/* FAQ: a soft blue panel; the open question gets a blue rule and its marker turns blue. */}
        <section id="preguntas" aria-labelledby="preguntas-title" className="scroll-mt-20">
          <div className={cn(container, "grid gap-12 py-20 lg:grid-cols-[0.8fr_1.2fr] lg:py-28")}>
            <SectionHeading id="preguntas-title" eyebrow="Preguntas frecuentes" title={FAQ_TITLE} className="content-start self-start lg:sticky lg:top-24" />
            <div className="grid gap-3 rounded-3xl bg-surface-tint p-3 ring-1 ring-brand/15 sm:p-4">
              {FAQS.map((faq) => (
                <details
                  key={faq.question}
                  className="vx-faq group relative overflow-hidden rounded-xl bg-card ring-1 ring-border transition-shadow open:shadow-soft open:ring-brand/30"
                >
                  <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-linear-to-b from-brand to-brand-sky opacity-0 transition-opacity group-open:opacity-100" />
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-xl px-5 py-3 font-semibold outline-none group-open:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                    <h3>{faq.question}</h3>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-brand transition-colors group-open:bg-brand group-open:text-brand-foreground">
                      <Plus className="size-4 transition-transform duration-300 group-open:rotate-45" aria-hidden="true" />
                    </span>
                  </summary>
                  <p className="px-5 pb-5 text-muted-foreground">{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <LatestPostsStrip posts={latestPosts} />

        {/* Final call to action */}
        <section aria-labelledby="cta-title" className="px-4 pb-20 sm:px-6 lg:pb-28">
          <div className="relative isolate mx-auto grid max-w-6xl gap-8 overflow-hidden rounded-3xl bg-ink px-6 py-14 text-ink-foreground [--vx-accent:var(--brand-sky)] sm:px-12 md:grid-cols-[1fr_auto] md:items-center lg:py-16">
            <ContourLines className="absolute inset-0 -z-10 h-full w-full text-ink-foreground/[0.08]" />
            <div className="grid gap-3">
              <h2 id="cta-title" className="font-display text-3xl leading-tight font-semibold text-balance sm:text-4xl">
                <Accented title={CTA_TITLE} />
              </h2>
              <p className="max-w-xl text-lg text-ink-foreground/80">
                Crea tu cuenta, solo o con tu equipo, y captura tu primer avalúo hoy. Tus primeros tres avalúos van por nuestra cuenta.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/registro" className={cn(ctaPrimary, ctaBrand)}>
                Crear cuenta
                <ArrowRight className="vx-nudge size-4" aria-hidden="true" />
              </Link>
              <Link
                href="/iniciar-sesion"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "lg" }),
                  "vx-press h-12 px-5 text-base text-ink-foreground hover:bg-ink-foreground/10 hover:text-ink-foreground",
                )}
              >
                Iniciar sesión
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
