"use client";

import { Loader2, Sigma } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAiAssist } from "@/features/ai/ai-assist-context";
import { goalProgrammingWarnings } from "@/features/valuations/engine/goal-programming";
import type { TableContent } from "@/features/valuations/model";
import { goalProgramRequestOf, withGoalCoefficients } from "@/features/valuations/services/goal-program-table";
import { ensureTableV2 } from "@/features/valuations/services/table";
import { evaluateTableFormulas } from "@/features/valuations/services/table-formula-engine";
import { api, SessionExpiredError } from "@/lib/api-client";
import { useFormulaEditing } from "./formula-editing";

const money = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

/**
 * «Resolver como LINGO» over the weights of the goal programming of «Método»
 * (video 9.15, 06:08): reads its comparables' table, of the same block, has
 * the server solve it, and writes the weights; the deviations and the value
 * are formulas of the block and follow. Ctrl/⌘+Z takes them back.
 */
export function GoalProgramSolve({ table, readOnly, onUpdate }: {
  table: TableContent;
  readOnly: boolean;
  onUpdate: (tableId: string, updater: (table: TableContent) => TableContent) => void;
}) {
  const { valuationId } = useAiAssist();
  const { index } = useFormulaEditing();
  const [busy, setBusy] = useState(false);
  if (readOnly) return null;
  const solve = async () => {
    const own = index.tableById.get(table.id);
    const comparables = index.tables.find((entry) => entry.table.schema?.goalProgram === "comparables" && entry.blockId === own?.blockId)
      ?? index.tables.find((entry) => entry.table.schema?.goalProgram === "comparables");
    if (!comparables) {
      toast.error("No está la tabla de comparables de la programación por metas en este bloque.");
      return;
    }
    const read = goalProgramRequestOf(comparables.table, evaluateTableFormulas(comparables.table));
    if (!read.ok) {
      toast.error("Faltan datos para resolver", { description: read.reason, duration: 12_000 });
      return;
    }
    if (!valuationId) {
      toast.info("Se resuelve dentro de un avalúo: en una plantilla escribe los pesos a mano.");
      return;
    }
    setBusy(true);
    try {
      const outcome = await api.goalProgram.solve(valuationId, read.request);
      if (!outcome.ok) {
        toast.error("No se pudo resolver", { description: outcome.reason, duration: 12_000 });
        return;
      }
      const { fit } = outcome;
      if (!withGoalCoefficients(ensureTableV2(table), fit.coefficients)) {
        toast.error("La tabla de pesos necesita un renglón por criterio.", { description: `Hay ${fit.k} criterios en la tabla de comparables.` });
        return;
      }
      onUpdate(table.id, (current) => (withGoalCoefficients(ensureTableV2(current), fit.coefficients) ?? current) as unknown as TableContent);
      const warnings = goalProgrammingWarnings(fit.n, fit.k);
      toast.success("Pesos calculados como en LINGO", {
        description: [`∑ (p + n) = ${money.format(fit.objective)} · sujeto: ${money.format(fit.estimate)}.`, ...warnings].join(" "),
        duration: 12_000,
      });
    } catch (failure) {
      toast.error(failure instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : failure instanceof Error ? failure.message : "No se pudo resolver la programación por metas.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={busy} onClick={() => void solve()} title="Calcula los pesos que hacen mínima la suma de las desviaciones de los comparables, como LINGO" data-goal-program-solve="">
      {busy ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Sigma data-icon="inline-start" />}
      Resolver como LINGO
    </Button>
  );
}
