import Link from "next/link";
import { MapPinned, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requireSession } from "@/security/guards/require-session";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { hasPermission } from "@/features/auth/permissions";
import { listLatestPosts } from "@/features/blog/blog.repository";
import { LatestPostsCard } from "@/features/blog/components/latest-posts";
import { greetingFor } from "@/features/dashboard/attention";
import { ActivityFeed } from "@/features/dashboard/components/activity-feed";
import { AttentionPanel } from "@/features/dashboard/components/attention-panel";
import { PriceChangeAlert } from "@/features/billing/components/price-change-alert";
import { getActivePriceNotice } from "@/features/billing/unit-price.service";
import { CreditsCard } from "@/features/dashboard/components/credits-card";
import { DashboardHeader } from "@/features/dashboard/components/header";
import { PageContainer } from "@/features/dashboard/components/page-header";
import { QuickActions } from "@/features/dashboard/components/quick-actions";
import { RecentValuations } from "@/features/dashboard/components/recent-valuations";
import { StatsCards } from "@/features/dashboard/components/stats-cards";
import { NEW_VALUATION_HREF } from "@/features/dashboard/navigation";
import { getDashboardSummary } from "@/features/dashboard/services/dashboard-summary.service";
import { PendingInvitations } from "@/features/team/components/pending-invitations";
import { listMyInvitations } from "@/features/team/team.service";
import { ContourLines } from "@/components/brand/contour-lines";
import { cn } from "@/lib/utils";

const longDate = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Mexico_City" });

/** One sentence with where the work stands, in the person's words. */
function summarySentence(active: number, toConclude: number, total: number) {
  if (total === 0) return "Aquí verás tus avalúos, lo que espera tu atención y el movimiento del despacho.";
  const inProgress = active === 0 ? "No tienes avalúos en curso" : `Tienes ${active} ${active === 1 ? "avalúo en curso" : "avalúos en curso"}`;
  if (toConclude === 0) return `${inProgress}.`;
  return `${inProgress}; ${toConclude} ${toConclude === 1 ? "está en revisión, listo para concluir" : "están en revisión, listos para concluir"}.`;
}

export default async function DashboardPage() {
  const user = await requireSession("/dashboard");
  const [summary, invitations, priceNotice, latestPosts] = await Promise.all([getDashboardSummary(user), listMyInvitations(user), getActivePriceNotice(), listLatestPosts()]);
  const canCreate = hasPermission(user, AUTH_PERMISSIONS.createValuations);
  const canView = hasPermission(user, AUTH_PERMISSIONS.viewValuations);
  const firstName = user.name.split(" ")[0];
  const now = summary.generatedAt;

  return (
    <div className="min-h-dvh bg-background">
      <DashboardHeader user={user} active="dashboard" />

      <PageContainer>
        <section className="relative mb-5 grid overflow-hidden rounded-2xl border border-border bg-card shadow-soft lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0 px-5 py-5 sm:px-8 sm:py-6">
            <p className="text-sm font-medium text-muted-foreground first-letter:uppercase">
              {longDate.format(now)} · {user.organizationName}
            </p>
            <h1 className="mt-1 font-display text-3xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-4xl">
              {greetingFor(now)}, {firstName}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-pretty text-muted-foreground sm:text-base">
              {summarySentence(summary.valuations.active, summary.valuations.inReview, summary.valuations.total)}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {canCreate ? (
                <Link href={NEW_VALUATION_HREF} className={cn(buttonVariants(), "h-11 gap-2 px-4 sm:h-10")}>
                  <Plus className="size-4" aria-hidden="true" />
                  Nuevo avalúo
                </Link>
              ) : null}
              {canView ? (
                <Link href="/comparables" className={cn(buttonVariants({ variant: "outline" }), "h-11 gap-2 px-4 sm:h-10")}>
                  <MapPinned className="size-4" aria-hidden="true" />
                  Buscar comparables
                </Link>
              ) : null}
            </div>
          </div>
          <HeroArt />
        </section>

        <PendingInvitations invitations={invitations} />

        {priceNotice ? (
          <div className="mb-5">
            <PriceChangeAlert notice={priceNotice} withLink />
          </div>
        ) : null}

        {/* First what is being worked on (video 9.3, 18:36); what waits, folded under it. */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5">
            <RecentValuations valuations={summary.valuations.recent} now={now} canCreate={canCreate} />
            <StatsCards stats={{ total: summary.valuations.total, byStatus: summary.valuations.byStatus }} />
            {canView ? <AttentionPanel items={summary.attention} /> : null}
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-5">
            {summary.credits ? <CreditsCard balance={summary.credits.balance} trialAvailable={summary.credits.trialAvailable} trialExpiresAt={summary.credits.trialExpiresAt} /> : null}
            <QuickActions
              canCreateValuation={canCreate}
              canViewValuations={canView}
              canEditValuations={hasPermission(user, AUTH_PERMISSIONS.editValuations)}
            />
            {canView ? <ActivityFeed items={summary.activity} now={now} /> : null}
            <LatestPostsCard posts={latestPosts} />
          </div>
        </div>
      </PageContainer>
    </div>
  );
}

/**
 * The greeting's own column (lg and up): a street plan with the subject's lot
 * measured, located and approved, over the brand's contour lines. Decoration
 * only, never under the text or the buttons.
 */
function HeroArt() {
  return (
    <div aria-hidden="true" className="relative hidden overflow-hidden bg-ink lg:block">
      <div className="absolute inset-0 bg-linear-to-br from-brand/45 via-transparent to-brand-sky/20" />
      <ContourLines className="absolute inset-0 size-full text-brand-sky opacity-[0.16]" />
      <svg focusable="false" className="absolute inset-0 size-full" viewBox="0 0 384 220" preserveAspectRatio="xMidYMid slice">
        <g transform="rotate(-9 192 110)">
          {/* Blocks between streets. */}
          <g className="fill-ink-foreground/[0.07] stroke-ink-foreground/25" strokeWidth="1">
            <path d="M-30 -20h118v66H-30zM104 -20h126v66H104zM246 -20h170v66H246z" />
            <path d="M-30 62h118v84H-30zM246 62h170v84H246z" />
            <path d="M-30 162h118v84H-30zM104 162h126v84H104zM246 162h170v84H246z" />
          </g>
          {/* Lots. */}
          <g className="stroke-ink-foreground/20" strokeWidth="1" fill="none">
            <path d="M9 -20v66M48 -20v66M146 -20v66M188 -20v66M303 -20v66M360 -20v66M9 162v84M48 162v84M146 162v84M188 162v84M303 162v84M360 162v84" />
            <path d="M-30 104h118M30 62v84M246 104h170M303 62v84M360 62v84" />
          </g>
          {/* The subject's block and lot. */}
          <path d="M104 62h126v84H104z" className="fill-ink-foreground/[0.1] stroke-ink-foreground/35" strokeWidth="1" />
          <path d="M146 62v84M188 62v84" className="stroke-ink-foreground/25" strokeWidth="1" />
          <path d="M146 62h42v84h-42z" className="fill-brand stroke-brand-sky" strokeWidth="2" />
          <path d="M152 92h30v34h-30zM152 92l15-12 15 12" className="fill-ink-foreground/90 stroke-ink" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M163 126v-13h8v13" className="fill-brand-sky" />
          {/* Its measures. */}
          <g className="stroke-brand-sky" strokeWidth="1.2" fill="none">
            <path d="M146 154h42M146 151v6M188 151v6M196 62v84M193 62h6M193 146h6" />
          </g>
          {/* Streets' axes. */}
          <g className="stroke-ink-foreground/30" strokeWidth="1" strokeDasharray="5 6" fill="none">
            <path d="M-40 54h480M96 -40v320M238 -40v320" />
          </g>
        </g>
        {/* Located and approved. */}
        <g transform="translate(196 22)">
          <ellipse cx="0" cy="52" rx="11" ry="3" className="fill-ink/60" />
          <path d="M0 50C-5 40-19 32-19 17a19 19 0 1 1 38 0c0 15-14 23-19 33Z" className="fill-success stroke-ink-foreground" strokeWidth="2" strokeLinejoin="round" />
          <path d="M-8 17l6 6 11-12" className="stroke-ink-foreground" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
      </svg>
    </div>
  );
}
