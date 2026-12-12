"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import { Badge } from "@/components/ui/badge";
import type { AiComparableQuota } from "@/features/valuations/comparable-search/web-search.service";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/**
 * The comparables obtained with AI in a valuation, «Pegar anuncio» and
 * «Buscar con IA» summed (AI annex 1.1, point 3: «Un contador visible indica
 * cuántos lleva el Usuario en ese Avalúo»). One count per valuation in the
 * browser: the counter of the screen, «Pegar anuncio» and the search read it,
 * and each answer of the server that carries it updates it.
 */
const quotas = new Map<string, AiComparableQuota>();
const loading = new Set<string>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The server's count after a reading or a search. */
export function publishAiQuota(valuationId: string, quota: AiComparableQuota) {
  quotas.set(valuationId, quota);
  notify();
}

function loadAiQuota(valuationId: string) {
  if (loading.has(valuationId)) return;
  loading.add(valuationId);
  api.ai.quota(valuationId)
    .then((quota) => publishAiQuota(valuationId, quota))
    // Without the count the functions stay offered: the server refuses the 26th anyway.
    .catch(() => undefined)
    .finally(() => loading.delete(valuationId));
}

/** The valuation's count, read once from the server when nobody has it yet; null while it loads or with `enabled` off. */
export function useAiQuota(valuationId: string | null, enabled = true): AiComparableQuota | null {
  const quota = useSyncExternalStore(subscribe, () => (valuationId ? quotas.get(valuationId) ?? null : null), () => null);
  useEffect(() => {
    if (enabled && valuationId && !quotas.has(valuationId)) loadAiQuota(valuationId);
  }, [enabled, valuationId]);
  return enabled ? quota : null;
}

/** «3 de 25»: the count as the screen says it. */
export const aiQuotaText = (quota: Pick<AiComparableQuota, "used" | "cap">) => `${quota.used} de ${quota.cap}`;

/** The 25 are used: «Pegar anuncio» and the search are off for the valuation. */
export const aiQuotaReached = (quota: Pick<AiComparableQuota, "used" | "cap"> | null) => quota !== null && quota.used >= quota.cap;

/** What the appraiser reads where the functions with AI were, once the 25 are used. */
export const AI_QUOTA_REACHED_HINT = "Ya se usaron los 25 comparables con IA de este avalúo: agrega los demás con «Capturar a mano», sin costo.";

/** «Comparables con IA: 3 de 25», on the screen of the comparables. */
export function AiQuotaCounter({ valuationId, className }: { valuationId: string; className?: string }) {
  const quota = useAiQuota(valuationId);
  if (!quota) return null;
  const reached = aiQuotaReached(quota);
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}
      title="Comparables obtenidos con «Pegar anuncio» y «Buscar con IA» en este avalúo, sumando todos sus mercados. Al llegar a 25 se agregan a mano, sin costo."
      data-ai-quota-counter={reached ? "reached" : ""}
    >
      <Sparkles className="size-3.5" aria-hidden />
      Comparables con IA:
      <Badge variant={reached ? "outline" : "secondary"} className="tabular-nums">{aiQuotaText(quota)}</Badge>
    </span>
  );
}
