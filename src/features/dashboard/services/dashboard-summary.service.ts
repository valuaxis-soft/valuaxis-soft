import { AUTH_PERMISSIONS, type AuthUser } from "@/features/auth/model";
import { buildAuthorizationContext } from "@/features/auth/services/authorization-context.service";
import { getCreditSummary } from "@/features/billing/credits.service";
import { getTrialOffer, type TrialOfferDto } from "@/features/billing/trial.service";
import { isPhoneVerificationEnabled } from "@/features/account/phone/phone-verification-provider";
import type { AttentionItem } from "@/features/dashboard/attention";
import { listAttentionValuations, listRecentActivity, type ActivityItem } from "@/features/dashboard/services/dashboard-activity.service";
import { listValuationsPage } from "@/features/valuations/repositories/valuation-list.repository";
import { prisma } from "@/infrastructure/database/prisma-client";
import { editLocksOf } from "@/features/edit-lock/edit-lock.service";
import { getValuationDisplay } from "@/features/firm/valuation-display.service";
import { shownStatuses, type StatusItem, type StatusView } from "@/features/firm/valuation-statuses";
import { countValuationsByStatus } from "@/features/valuations/repositories/valuation.repository";

/** «Continúa donde te quedaste»: the one on top and the next ones. */
const RECENT_VALUATIONS = 6;

export type DashboardSummary = {
  user: {
    id: number;
    name: string;
    email: string;
    role: string;
  };
  organization: {
    id: number;
    name: string;
  };
  subscription: {
    plan: string | null;
    status: string | null;
    enabledFeatures: string[];
  };
  limits: {
    activeValuations: number;
  };
  valuations: {
    total: number;
    recent: Array<{
      id: string;
      folio: string;
      /** What it goes by for the firm, and the rest in a second line. */
      name: string;
      detail: string;
      propertyKindName: string;
      status: StatusView;
      /** Who is inside now; null when nobody is. */
      inside: string | null;
      updatedAt: Date;
    }>;
    active: number;
    /** The open ones in review. */
    inReview: number;
    /** The firm's statuses in its order, with how many each has; the hidden ones only when they have some. */
    byStatus: Array<StatusItem & { count: number }>;
  };
  actions: {
    canCreateValuation: boolean;
    canExport: boolean;
  };
  /** Open valuations waiting for something; empty without AVALUO_VER. */
  attention: AttentionItem[];
  /** The last status changes; empty without AVALUO_VER. */
  activity: ActivityItem[];
  /** The credit balance, only for who sees the billing and only while the firm pays per valuation or has its free trial. */
  credits: DashboardCredits | null;
  /** When the summary was read: the dashboard words its dates against it. */
  generatedAt: Date;
};

export type DashboardCredits = {
  balance: number;
  /** The paid part, apart from the trial (policies v2, 2.2). */
  paid: number;
  trialAvailable: number;
  trialExpiresAt: string | null;
  /** The trial still to be released by SMS (or refused), with its expiry from the sign-up on. */
  trialOffer: TrialOfferDto | null;
  smsEnabled: boolean;
};

/** The balance when the per-valuation charge is on (BCobroPorAvaluo) or the free trial is running or waiting for the SMS; null otherwise. */
async function enforcedCreditBalance(organizationId: number): Promise<DashboardCredits | null> {
  const [organization, summary, offer] = await Promise.all([
    prisma.organizacion.findUnique({ where: { IdOrganizacion: organizationId }, select: { BCobroPorAvaluo: true } }),
    getCreditSummary(organizationId),
    getTrialOffer(organizationId),
  ]);
  const trialAvailable = summary.trial?.available ?? 0;
  const trialOffer = offer && (offer.state === "pending" || offer.state === "denied") ? offer : null;
  if (!organization?.BCobroPorAvaluo && trialAvailable === 0 && !trialOffer) return null;
  return {
    balance: summary.balance,
    paid: summary.paid,
    trialAvailable,
    trialExpiresAt: trialAvailable > 0 ? summary.trial!.expiresAt.toISOString() : null,
    trialOffer,
    smsEnabled: isPhoneVerificationEnabled(),
  };
}

export async function getDashboardSummary(user: AuthUser): Promise<DashboardSummary> {
  const now = new Date();
  const display = await getValuationDisplay(user.organizationId);
  const [authorizationContext, recentPage, counts] = await Promise.all([
    buildAuthorizationContext(user.id, user.organizationId),
    listValuationsPage({ organizationId: user.organizationId, page: 1, pageSize: RECENT_VALUATIONS, openOnly: true }),
    countValuationsByStatus(user.organizationId, display.statuses),
  ]);
  const permissions = authorizationContext?.permissions ?? new Set<string>();
  // Permissions come from the membership, never from the session object.
  const canView = permissions.has(AUTH_PERMISSIONS.viewValuations);
  const seesBilling = permissions.has(AUTH_PERMISSIONS.viewBilling) || permissions.has(AUTH_PERMISSIONS.manageSubscription);
  const [attention, activity, credits, locks] = await Promise.all([
    canView ? listAttentionValuations(user.organizationId, display, now) : Promise.resolve([]),
    canView ? listRecentActivity(user.organizationId, display) : Promise.resolve([]),
    seesBilling ? enforcedCreditBalance(user.organizationId) : Promise.resolve(null),
    editLocksOf(recentPage.items.map((item) => item.id), user.organizationId),
  ]);

  const byStatus = shownStatuses(display.statuses, counts).map((status) => ({ ...status, count: counts[status.key] ?? 0 }));
  const inReview = display.statuses.filter((status) => status.stage === "en_revision").reduce((sum, status) => sum + (counts[status.key] ?? 0), 0);

  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  // Final statuses: finished or cancelled.
  const active = total - (counts.terminado ?? 0) - (counts.cancelado ?? 0);

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    organization: {
      id: user.organizationId,
      name: user.organizationName,
    },
    subscription: {
      plan: authorizationContext?.subscription.plan ?? null,
      status: authorizationContext?.subscription.status ?? null,
      enabledFeatures: Array.from(authorizationContext?.features.values() ?? [])
        .filter((feature) => feature.included)
        .map((feature) => feature.key),
    },
    limits: {
      activeValuations: active,
    },
    valuations: {
      total,
      recent: recentPage.items.map((valuation) => ({
        id: valuation.id,
        folio: valuation.folio,
        name: valuation.name,
        detail: valuation.detail,
        propertyKindName: valuation.propertyKindName,
        status: valuation.statusView,
        inside: locks.get(valuation.id) ?? null,
        updatedAt: valuation.updatedAt,
      })),
      active,
      inReview,
      byStatus,
    },
    actions: {
      canCreateValuation: permissions.has(AUTH_PERMISSIONS.createValuations),
      canExport: permissions.has(AUTH_PERMISSIONS.exportValuations),
    },
    attention,
    activity,
    credits,
    generatedAt: now,
  };
}
