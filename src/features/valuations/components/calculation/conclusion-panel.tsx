"use client";

import { Calculator, Loader2, Trash2 } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { api } from "@/lib/api-client";
import {
  SUMMARY_SOURCES,
  SUMMARY_SOURCE_LABELS,
  canConclude,
  conclusionEngineConfig,
  conclusionInput,
  summaryRowValues,
  summaryRowsWith,
  type ConclusionCalculationDto,
  type ConclusionMethod,
  type ConclusionSummaryRow,
  type SummarySource,
} from "@/features/valuations/calculation/conclusion-types";
import { APPROACH_LABELS, concludeValue, type Approach } from "@/features/valuations/engine/conclusion";
import { DEFAULT_ENGINE_CONFIG, type RoundingDigits } from "@/features/valuations/engine/config";
import { parseDecimal } from "@/features/valuations/calculation/free-formula";
import { formulaOr, formulasOfFields, type CapturedFormulas } from "@/features/valuations/calculation/captured-formulas";
import { FormulaInput } from "./formula-input";
import { RoundingMenu } from "./rounding-menu";
import { CALC_SECTION_HEADING, calcPart } from "./calculation-table-style";
import { useSerializedSave } from "./use-serialized-save";
import { marketLeftOut } from "@/features/valuations/services/report-approaches";
import { formatMoneyForDocument } from "@/features/valuations/services/concept-value-format";
import { SaveRefusedNotice, saveRefusedMessage } from "./save-refused";
import { conclusiveLabelRefusal } from "@/features/valuations/services/intangible-labels";
import { CONCLUSION_KEYS, conclusionSourceLabels, summaryRowFigure } from "@/features/valuations/calculation/conclusion-document";

const APPROACHES: Approach[] = ["costos", "mercado", "ingresos"];
const weightPath = (approach: Approach) => `method.weights.${approach}`;
const MARKET_SOURCE_LABELS: Record<NonNullable<ConclusionCalculationDto["marketSource"]>, string> = {
  INMUEBLE_VENTA: "inmuebles",
  TERRENO_VENTA: "terrenos",
  MAQUINARIA_VENTA: "maquinaria y equipo",
};
const money = (value: number) => value.toLocaleString("es-MX", { style: "currency", currency: "MXN" });

/**
 * Why an approach has no value to conclude with, said where it shows
 * "No aplica" (UNI-02): the value comes from the approach's own section and
 * there is none saved yet.
 */
const APPROACH_UNAVAILABLE_REASONS: Record<Approach, string> = {
  costos: "Aún no hay valor físico: calcula el enfoque de costos (terreno y construcciones).",
  mercado: "Aún no hay valor de mercado: calcula el mercado de inmuebles o de terrenos con sus comparables.",
  ingresos: "Aún no hay valor por capitalización: calcula el enfoque de ingresos (rentas y tasa), si el bien lo lleva.",
};

/** The same reasons in a valuation of machinery and equipment: its approaches are the MEH book's, and it has no income approach. */
export const MACHINERY_UNAVAILABLE_REASONS: Record<Approach, string> = {
  costos: "Aún no hay valor físico: calcula el enfoque de costos del bien (cotización, gastos y depreciación).",
  mercado: "Aún no hay valor de mercado: calcula el enfoque de mercado con las ofertas de equipos similares.",
  ingresos: "Un avalúo de maquinaria y equipo no lleva enfoque de ingresos.",
};

/** Whether the document leaves the approach out of the dictamen ("Agregar al informe valuatorio" off). */
function leftOut(calculation: ConclusionCalculationDto, approach: Approach) {
  const excluded = new Set(calculation.excluded ?? []);
  return approach === "mercado" ? marketLeftOut(excluded) : excluded.has(approach);
}

/**
 * "Resumen de valores": which values the conclusion lists and under what
 * name (video 5.1, 3 Nov 2026). Without rows the three approaches print as
 * always; with one row only, the concluded value is that value.
 */
function ConclusionSummaryEditor({
  calculation,
  readOnly,
  onChange,
}: {
  calculation: ConclusionCalculationDto;
  readOnly: boolean;
  onChange: (rows: ConclusionSummaryRow[]) => void;
}) {
  const rows = calculation.summaryRows ?? [];
  const available = calculation.available ?? {};
  const unused = SUMMARY_SOURCES.filter((source) => !rows.some((row) => row.source === source));
  const [draft, setDraft] = useState<Record<number, string>>({});
  const valueText = (source: SummarySource) => {
    const value = summaryRowFigure(calculation, source, available[source]);
    return value === null ? "sin calcular" : money(value);
  };
  return (
    <fieldset disabled={readOnly} className={calcPart(0)} data-conclusion-summary>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className={`${CALC_SECTION_HEADING} min-w-48 flex-1 border-b-0 pb-0`}>Resumen de valores</h4>
        {unused.length ? (
          <NativeSelect
            aria-label="Agregar un valor al resumen"
            className="w-64"
            value=""
            onChange={(event) => {
              const source = event.target.value as SummarySource | "";
              if (!source) return;
              onChange(summaryRowsWith(calculation, source));
            }}
          >
            <NativeSelectOption value="">Agregar un valor…</NativeSelectOption>
            {unused.map((source) => (
              <NativeSelectOption key={source} value={source}>
                {SUMMARY_SOURCE_LABELS[source]} · {valueText(source)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : null}
      </div>
      {rows.length ? (
        <ul className="grid gap-2">
          {rows.map((row, index) => (
            <li key={row.source} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2" data-summary-row={row.source}>
              <Input
                aria-label={`Nombre del valor ${SUMMARY_SOURCE_LABELS[row.source]}`}
                value={draft[index] ?? row.label}
                maxLength={200}
                onChange={(event) => setDraft((current) => ({ ...current, [index]: event.target.value }))}
                aria-invalid={draft[index] !== undefined && conclusiveLabelRefusal(draft[index]) ? true : undefined}
                onBlur={() => {
                  const label = (draft[index] ?? row.label).trim() || SUMMARY_SOURCE_LABELS[row.source];
                  setDraft((current) => { const next = { ...current }; delete next[index]; return next; });
                  // A value of the resumen never concludes on intangibles (24 Nov 2026): the name goes back.
                  const refusal = conclusiveLabelRefusal(label);
                  if (refusal) {
                    toast.error(refusal);
                    return;
                  }
                  if (label !== row.label) onChange(rows.map((item, position) => (position === index ? { ...item, label } : item)));
                }}
              />
              <span className="text-sm tabular-nums text-muted-foreground">{valueText(row.source)}</span>
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Eliminar ${row.label} del resumen`} title="Eliminar del resumen" onClick={() => onChange(rows.filter((_, position) => position !== index))}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <FieldDescription>
          Sin filas, el dictamen lista los tres enfoques como siempre. Al agregar un valor (mercado de inmuebles, terrenos, rentas, costos, ingresos, regresión o programación por metas), el resumen parte de esos tres enfoques y le suma el nuevo: quita los que no concluyas y nombra cada uno como debe leerse.
        </FieldDescription>
      )}
      {rows.length === 1 ? <FieldDescription>Con un solo valor en el resumen, el valor concluido es ese valor.</FieldDescription> : null}
    </fieldset>
  );
}

/**
 * Why an approach has no value, or that it is left out of the report: only
 * those. The values themselves are listed once, in the resumen de valores
 * (video 8.15, 3:36: «no necesito tener tantas veces esto»).
 */
export function ApproachValues({ calculation, machinery = false }: { calculation: ConclusionCalculationDto; machinery?: boolean }) {
  const reasons = machinery ? MACHINERY_UNAVAILABLE_REASONS : APPROACH_UNAVAILABLE_REASONS;
  const missing = APPROACHES.filter((approach) => leftOut(calculation, approach) || calculation.values[approach] === null);
  if (!missing.length) return null;
  return (
    <dl className="grid gap-x-4 gap-y-1 rounded-md border bg-background p-3 text-sm sm:grid-cols-3" data-approaches-without-value>
      {missing.map((approach) => (
        <div key={approach}>
          <dt className="text-xs text-muted-foreground">
            {APPROACH_LABELS[approach]}
            {approach === "mercado" && calculation.marketSource ? ` (${MARKET_SOURCE_LABELS[calculation.marketSource]})` : ""}
          </dt>
          <dd className="tabular-nums">
            {leftOut(calculation, approach)
              ? <span className="text-muted-foreground" data-approach-left-out="">No incluido en el informe</span>
              : calculation.values[approach] === null ? "No aplica" : money(calculation.values[approach] as number)}
          </dd>
          {!leftOut(calculation, approach) && calculation.values[approach] === null ? (
            <dd className="text-xs text-muted-foreground" data-approach-unavailable={approach}>{reasons[approach]}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

export function ConclusionPanel(props: {
  valuationId: string;
  readOnly: boolean;
  onCalculation: (calculation: ConclusionCalculationDto) => void;
  /** A valuation of machinery and equipment: the reasons speak of its approaches. */
  machinery?: boolean;
}) {
  const { valuationId } = props;
  const [calculation, setCalculation] = useState<ConclusionCalculationDto | null>(null);
  const [justification, setJustification] = useState("");
  const [weights, setWeights] = useState<Record<Approach, string>>({ costos: "", mercado: "", ingresos: "" });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const readOnly = props.readOnly || Boolean(calculation?.locked);

  const applyServerState = (next: ConclusionCalculationDto) => {
    setCalculation(next);
    setJustification(next.justification ?? "");
    if (next.method.kind === "weighted") {
      const saved = next.method.weights;
      // A weight typed as a formula reads back as typed.
      const weight = (approach: Approach) => formulaOr(next.formulas, weightPath(approach), String((saved[approach] ?? 0) * 100));
      setWeights({ costos: weight("costos"), mercado: weight("mercado"), ingresos: weight("ingresos") });
    }
  };
  const enqueueSave = useSerializedSave(async (settings: {
    method: ConclusionMethod;
    justification: string | null;
    rounding: RoundingDigits;
    formulas: CapturedFormulas;
    summaryRows: ConclusionSummaryRow[];
    concludedNameFromRow: boolean;
    valueChart: boolean;
  }) => {
    setSaving(true);
    try {
      applyServerState(await api.conclusion.save(valuationId, settings));
      setSaveError(null);
    } catch (error) {
      const message = saveRefusedMessage(error, "No se pudo guardar la conclusión.");
      setSaveError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  });
  const report = useEffectEvent((next: ConclusionCalculationDto) => {
    if (!props.readOnly) props.onCalculation(next);
  });

  useEffect(() => {
    let active = true;
    api.conclusion.get(valuationId, "panel")
      .then((next) => { if (active) applyServerState(next); })
      .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "No se pudo cargar la conclusión."); });
    return () => { active = false; };
  }, [valuationId]);

  useEffect(() => {
    if (calculation) report(calculation);
  }, [calculation]);

  if (loadError) return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{loadError}</p>;
  if (!calculation) {
    return (
      <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Cargando la conclusión…
      </div>
    );
  }

  const weightedMethod: ConclusionMethod = {
    kind: "weighted",
    weights: Object.fromEntries(APPROACHES.map((approach) => [approach, (parseDecimal(weights[approach]) ?? 0) / 100])),
  };
  const method = calculation.method.kind === "weighted" ? weightedMethod : calculation.method;
  const current = { ...calculation, method };
  const summaryRows = summaryRowValues(calculation);
  const result = canConclude(current) ? concludeValue(conclusionInput(current), conclusionEngineConfig(calculation)) : null;
  const rounding = calculation.rounding === undefined ? DEFAULT_ENGINE_CONFIG.rounding.conclusion : calculation.rounding;
  const save = (next: {
    method?: ConclusionMethod;
    justification?: string;
    rounding?: RoundingDigits;
    summaryRows?: ConclusionSummaryRow[];
    concludedNameFromRow?: boolean;
    valueChart?: boolean;
  }) => {
    if (readOnly) return;
    const sent = next.method ?? method;
    void enqueueSave({
      method: sent,
      justification: (next.justification ?? justification).trim() || null,
      rounding: next.rounding === undefined ? rounding : next.rounding,
      summaryRows: next.summaryRows ?? calculation.summaryRows ?? [],
      concludedNameFromRow: next.concludedNameFromRow ?? calculation.concludedNameFromRow === true,
      valueChart: next.valueChart ?? calculation.valueChart === true,
      // The weights' formulas go with the weights; concluding with one approach has none.
      formulas: sent.kind === "weighted" ? formulasOfFields(APPROACHES.map((approach) => [weightPath(approach), weights[approach]] as const)) : {},
    });
  };
  const methodValue = calculation.method.kind === "weighted" ? "ponderado" : calculation.method.approach;

  return (
    <section className="grid gap-4 rounded-lg border bg-muted/20 p-3 sm:p-4" aria-labelledby="conclusion-title">
      <SaveRefusedNotice message={saveError} />
      <header className="flex items-center justify-between gap-2">
        <h3 id="conclusion-title" className="flex items-center gap-2 text-sm font-semibold">
          <Calculator className="size-4" /> Conclusión de valor
        </h3>
        {saving ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Guardando" /> : null}
      </header>

      <p className="sr-only">
        La conclusión se imprime con los subbloques de su bloque, en el orden que les des: resumen de valores, gráfica de valores, cómo se concluye,
        el valor concluido con su cifra en letra y la firma. Aquí eliges qué valores lleva el resumen y con cuál se concluye.
      </p>
      <ApproachValues calculation={calculation} machinery={props.machinery} />

      <ConclusionSummaryEditor
        calculation={calculation}
        readOnly={readOnly}
        onChange={(rows) => {
          setCalculation({ ...calculation, summaryRows: rows });
          save({ summaryRows: rows });
        }}
      />

      <fieldset disabled={readOnly} className="grid gap-2 text-sm empty:hidden" data-conclusion-print-options>
        {summaryRows.length === 1 ? (
          <label className="flex items-start gap-2">
            <Checkbox
              className="mt-0.5"
              checked={calculation.concludedNameFromRow === true}
              onCheckedChange={(checked) => {
                const on = checked === true;
                setCalculation({ ...calculation, concludedNameFromRow: on });
                save({ concludedNameFromRow: on });
              }}
            />
            <span>
              El valor concluido lleva el nombre de la fila del resumen («{summaryRows[0].label}»)
              <span className="block text-xs text-muted-foreground">Apagado, conserva el nombre que le diste en el bloque (por ejemplo «Valor de mercado»).</span>
            </span>
          </label>
        ) : null}
      </fieldset>

      <div className={calcPart(1)}>
      <h4 className={CALC_SECTION_HEADING}>Cómo se concluye</h4>
      <fieldset disabled={readOnly || summaryRows.length === 1} className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="conclusion-method">Se concluye con</FieldLabel>
          <NativeSelect
            id="conclusion-method"
            className="w-full"
            value={methodValue}
            onChange={(event) => {
              const value = event.target.value;
              const next: ConclusionMethod = value === "ponderado" ? weightedMethod : { kind: "single", approach: value as Approach };
              setCalculation({ ...calculation, method: next });
              save({ method: next });
            }}
          >
            {APPROACHES.map((approach) => (
              <NativeSelectOption key={approach} value={approach} disabled={calculation.values[approach] === null}>
                {APPROACH_LABELS[approach]}
              </NativeSelectOption>
            ))}
            <NativeSelectOption value="ponderado">Ponderación de enfoques</NativeSelectOption>
          </NativeSelect>
        </Field>
        {calculation.method.kind === "weighted" ? (
          <div className="grid grid-cols-3 gap-2" onBlur={() => save({})}>
            {APPROACHES.map((approach) => (
              <Field key={approach}>
                <FieldLabel htmlFor={`conclusion-weight-${approach}`} className="text-xs">Peso {approach} (%)</FieldLabel>
                <FormulaInput
                  id={`conclusion-weight-${approach}`}
                  value={weights[approach]}
                  disabled={calculation.values[approach] === null}
                  onChange={(event) => setWeights((current) => ({ ...current, [approach]: event.target.value }))}
                />
              </Field>
            ))}
          </div>
        ) : null}
      </fieldset>
      {/* The justification written here before printed nothing: it is shown so it can be taken to «Cómo se concluye», which prints. */}
      {justification.trim() ? (
        <p className="rounded-md border bg-background p-2 text-xs text-muted-foreground" data-legacy-justification>
          Justificación escrita antes aquí (no se imprime): «{justification.trim()}». Escríbela en el subbloque «Cómo se concluye» para que salga en el dictamen.
        </p>
      ) : null}

      {result ? (
        // Which value the concluded value is linked to, in one line: the figure itself is in its subbloque (video 8.14, 49:02).
        <p className="text-sm" data-concluded-value-link>
          <span className="text-muted-foreground">El valor concluido está vinculado con </span>
          <span className="font-medium">{conclusionSourceLabels(current)[CONCLUSION_KEYS.value]}</span>
          <span className="text-muted-foreground">: </span>
          {/* Its rounding is an option of the figure itself (video 8.14, 05:20): «⋯» or right click, no box apart. */}
          <RoundingMenu
            label="valor concluido"
            value={rounding}
            readOnly={readOnly}
            onChange={(digits) => {
              setCalculation({ ...calculation, rounding: digits });
              save({ rounding: digits });
            }}
          >
            <span className="font-semibold tabular-nums" data-concluded-value>{formatMoneyForDocument(result.value, { legalTender: true })}</span>
          </RoundingMenu>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {summaryRows.length === 1
            ? "El valor elegido en el resumen todavía no está calculado."
            : calculation.method.kind === "weighted" ? "Los pesos de los enfoques con valor deben sumar 100 %." : "El enfoque elegido todavía no tiene valor."}
        </p>
      )}
      </div>
    </section>
  );
}
