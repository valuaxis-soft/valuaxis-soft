"use client";

import { Calculator, Loader2 } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import {
  SUMMARY_SOURCES,
  SUMMARY_SOURCE_LABELS,
  canConclude,
  conclusionEngineConfig,
  conclusionInput,
  isMethodSource,
  methodSource,
  summaryRowValues,
  summarySourceApproach,
  summarySourceLabel,
  summarySourceValue,
  type AlternativeMethodValue,
  type CalculatedSummarySource,
  type ConclusionCalculationDto,
  type ConclusionMethod,
  type ConclusionSummaryRow,
  type SummarySource,
} from "@/features/valuations/calculation/conclusion-types";
import { sameMethodValues } from "@/features/valuations/calculation/alternative-method-values";
import { APPROACH_LABELS, concludeValue, type Approach, type WeightKey } from "@/features/valuations/engine/conclusion";
import { DEFAULT_ENGINE_CONFIG, type RoundingDigits } from "@/features/valuations/engine/config";
import { parseDecimal } from "@/features/valuations/calculation/free-formula";
import { formulaOr, formulasOfFields, type CapturedFormulas } from "@/features/valuations/calculation/captured-formulas";
import { FormulaInput } from "./formula-input";
import { RoundingMenu } from "./rounding-menu";
import { CALC_SECTION_HEADING, calcPart } from "./calculation-table-style";
import { useSerializedSave } from "./use-serialized-save";
import { marketLeftOut, type ReportApproach } from "@/features/valuations/services/report-approaches";
import { formatMoneyForDocument } from "@/features/valuations/services/concept-value-format";
import { SaveRefusedNotice, saveRefusedMessage } from "./save-refused";
import { conclusiveLabelRefusal } from "@/features/valuations/services/intangible-labels";
import { CONCLUSION_KEYS, conclusionSourceLabels, summaryRowFigure } from "@/features/valuations/calculation/conclusion-document";

const APPROACHES: Approach[] = ["costos", "mercado", "ingresos"];
const weightPath = (key: WeightKey) => `method.weights.${key}`;
/** The weights as typed, by approach or by block of «Métodos alternativos» (`metodo:<id>`). */
type WeightTexts = Partial<Record<WeightKey, string>>;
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

/**
 * The same reasons in a valuation of machinery and equipment: its approaches
 * are the MEH book's, and the income approach is there when the good is
 * valued by its rents (video 9.17, 13:27: «sí puede llevar enfoque de
 * ingresos… una retroexcavadora… puede aplicar por rentas»).
 */
export const MACHINERY_UNAVAILABLE_REASONS: Record<Approach, string> = {
  costos: "Aún no hay valor físico: calcula el enfoque de costos del bien (cotización, gastos y depreciación).",
  mercado: "Aún no hay valor de mercado: calcula el enfoque de mercado con las ofertas de equipos similares.",
  ingresos: "Aún no hay valor por capitalización: si el bien se valúa por sus rentas (por ejemplo, una retroexcavadora que se renta), muestra la sección «ENF. INGRESOS» y calcúlala.",
};

/** Whether the document leaves the approach out of the dictamen ("Agregar al informe valuatorio" off). */
function leftOut(calculation: ConclusionCalculationDto, approach: Approach) {
  const excluded = new Set(calculation.excluded ?? []);
  return approach === "mercado" ? marketLeftOut(excluded) : excluded.has(approach);
}

/**
 * The values a valuation of this kind may list. A machinery valuation has no
 * market of land (27 nov 2026), and its regression and goal programming are
 * blocks of «Métodos alternativos», listed as methods.
 */
const MACHINERY_LEAVES_OUT: ReadonlySet<CalculatedSummarySource> = new Set(["mercado-terrenos", "regresion", "metas"]);
const sourcesOf = (machinery: boolean): CalculatedSummarySource[] => SUMMARY_SOURCES.filter((source) => !(machinery && MACHINERY_LEAVES_OUT.has(source)));

/** How the conclusion concludes now: the value chosen, the only row of the resumen, the approach of the method, or the weighting. */
export function concludedChoice(calculation: Pick<ConclusionCalculationDto, "concludeWith" | "summaryRows" | "method" | "marketSource">): SummarySource | "ponderado" {
  if (calculation.concludeWith) return calculation.concludeWith;
  const rows = calculation.summaryRows ?? [];
  if (rows.length === 1) return rows[0].source;
  if (calculation.method.kind === "weighted") return "ponderado";
  const { approach } = calculation.method;
  if (approach !== "mercado") return approach;
  return calculation.marketSource === "TERRENO_VENTA" ? "mercado-terrenos" : "mercado-inmuebles";
}

/**
 * The rows marked «Mostrar»: the ones chosen or, before any, the three
 * approaches as always but the ones without a figure (QA of 6 Dec 2026: «Valor
 * por enfoque de ingresos» came marked though it said «Sin calcular»); the
 * first value marked starts from these.
 */
export function shownSummaryRows(calculation: Pick<ConclusionCalculationDto, "summaryRows" | "marketSource" | "available" | "methods">): ConclusionSummaryRow[] {
  const rows = calculation.summaryRows ?? [];
  if (rows.length) return rows;
  const market: SummarySource = calculation.marketSource === "TERRENO_VENTA" ? "mercado-terrenos" : "mercado-inmuebles";
  return (["costos", market, "ingresos"] as const)
    .filter((source) => summarySourceValue(calculation, source) !== null)
    .map((source) => ({ source, label: SUMMARY_SOURCE_LABELS[source] }));
}

/**
 * "Resumen de valores" (video 9.17, 14:08: «todas las opciones y seleccionar…
 * ¿cuáles quieres mostrar y con cuál quieres concluir?»): every value the
 * valuation has, its approaches, markets, statistical methods and each block
 * of «Métodos alternativos», each with «Mostrar» (it prints in the resumen,
 * under the name written) and «Concluir con este»; the weighting of the
 * approaches is one more choice. Shown in the order of the list.
 */
function ConclusionSummaryEditor({
  calculation,
  readOnly,
  machinery,
  weights,
  onWeights,
  onRows,
  onConclude,
}: {
  calculation: ConclusionCalculationDto;
  readOnly: boolean;
  machinery: boolean;
  weights: WeightTexts;
  onWeights: (weights: WeightTexts | null) => void;
  onRows: (rows: ConclusionSummaryRow[]) => void;
  onConclude: (choice: SummarySource | "ponderado") => void;
}) {
  const methods = calculation.methods ?? [];
  const sources: SummarySource[] = [...sourcesOf(machinery), ...methods.map((method) => methodSource(method.id))];
  const shown = shownSummaryRows(calculation);
  const shownBySource = new Map(shown.map((row) => [row.source, row]));
  const choice = concludedChoice(calculation);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const figure = (source: SummarySource) => summaryRowFigure(calculation, source, summarySourceValue(calculation, source));
  const toggle = (source: SummarySource, on: boolean) => {
    const next = on
      ? sources.flatMap((item) => (item === source ? [{ source, label: summarySourceLabel(source, methods) }] : shownBySource.has(item) ? [shownBySource.get(item)!] : []))
      : shown.filter((row) => row.source !== source);
    // A row of before that the list no longer offers (a method whose block was deleted) keeps its place at the end.
    const kept = shown.filter((row) => !sources.includes(row.source) && row.source !== source);
    onRows([...next, ...kept]);
  };
  const rename = (row: ConclusionSummaryRow) => {
    const label = (draft[row.source] ?? row.label).trim() || summarySourceLabel(row.source, methods);
    setDraft((current) => { const next = { ...current }; delete next[row.source]; return next; });
    // A value of the resumen never concludes on intangibles (24 Nov 2026): the name goes back.
    const refusal = conclusiveLabelRefusal(label);
    if (refusal) {
      toast.error(refusal);
      return;
    }
    if (label !== row.label) onRows(shown.map((item) => (item.source === row.source ? { ...item, label } : item)));
  };
  const excluded = new Set(calculation.excluded ?? []);
  const unavailable = (source: SummarySource) => {
    if (isMethodSource(source)) return "Sin calcular: el bloque todavía no tiene un recuadro de valores con cifra.";
    if (source === "costos" && excluded.has("costos")) return "No incluido en el informe";
    if (source === "ingresos" && excluded.has("ingresos")) return "No incluido en el informe";
    // Each market for sale by its own switch: a calculated market turned off read «Sin calcular» (7 Dec 2026).
    if ((source === "mercado-inmuebles" || source === "mercado-terrenos") && (excluded.has(source) || marketLeftOut(excluded))) return "No incluido en el informe";
    if (source === "mercado-rentas" && excluded.has(source)) return "No incluido en el informe";
    return "Sin calcular";
  };

  return (
    <fieldset disabled={readOnly} className={calcPart(0)} data-conclusion-summary>
      <h4 className={CALC_SECTION_HEADING}>Resumen de valores y con cuál se concluye</h4>
      <FieldDescription>
        Marca en «Mostrar» los valores que se imprimen en el resumen (con el nombre que escribas) y elige con cuál se concluye, o la ponderación de enfoques
        (que también puede pesar los métodos alternativos que elijas).
        Cada bloque de «Métodos alternativos» es un método: su valor es la cifra de su recuadro de valores.
      </FieldDescription>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm" data-conclusion-values>
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="w-20 py-1.5 pr-2 font-medium">Mostrar</th>
              <th className="py-1.5 pr-2 font-medium">Valor</th>
              <th className="py-1.5 pr-2 text-right font-medium">Cifra</th>
              <th className="w-28 py-1.5 text-center font-medium">Concluir con este</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((source) => {
              const row = shownBySource.get(source);
              const value = figure(source);
              const name = summarySourceLabel(source, methods);
              return (
                <tr key={source} className="border-b border-border/60 last:border-b-0" data-summary-source={source} data-summary-row={row ? source : undefined}>
                  <td className="py-1.5 pr-2">
                    <Checkbox aria-label={`Mostrar ${name} en el resumen`} checked={Boolean(row)} onCheckedChange={(checked) => toggle(source, checked === true)} />
                  </td>
                  <td className="py-1.5 pr-2">
                    {row ? (
                      <Input
                        aria-label={`Nombre del valor ${name}`}
                        className="h-8"
                        value={draft[source] ?? row.label}
                        maxLength={200}
                        onChange={(event) => setDraft((current) => ({ ...current, [source]: event.target.value }))}
                        aria-invalid={draft[source] !== undefined && conclusiveLabelRefusal(draft[source]) ? true : undefined}
                        onBlur={() => rename(row)}
                      />
                    ) : (
                      <span className="text-muted-foreground">{name}</span>
                    )}
                    {isMethodSource(source) ? <span className="block text-xs text-muted-foreground">Método alternativo</span> : null}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums" data-summary-value={value === null ? "" : String(value)}>
                    {value === null ? <span className="text-xs text-muted-foreground">{unavailable(source)}</span> : money(value)}
                  </td>
                  <td className="py-1.5 text-center">
                    <input
                      type="radio"
                      name="conclusion-choice"
                      className="size-4 accent-primary"
                      aria-label={`Concluir con ${name}`}
                      checked={choice === source}
                      disabled={value === null}
                      onChange={() => onConclude(source)}
                    />
                  </td>
                </tr>
              );
            })}
            <tr data-summary-source="ponderado">
              <td />
              <td className="py-1.5 pr-2 font-medium" colSpan={2}>
                Ponderación de enfoques
                {choice === "ponderado" ? (
                  <div className="mt-2 grid max-w-xl grid-cols-2 gap-2 sm:grid-cols-3" onBlur={() => onWeights(null)} data-conclusion-weights>
                    {APPROACHES.map((approach) => (
                      <Field key={approach}>
                        <FieldLabel htmlFor={`conclusion-weight-${approach}`} className="text-xs font-normal">Peso {approach} (%)</FieldLabel>
                        <FormulaInput
                          id={`conclusion-weight-${approach}`}
                          value={weights[approach] ?? ""}
                          disabled={calculation.values[approach] === null}
                          onChange={(event) => onWeights({ ...weights, [approach]: event.target.value })}
                        />
                      </Field>
                    ))}
                    {/* Each block of «Métodos alternativos» may be weighted too (7 Dec 2026), under the name of its block. */}
                    {methods.map((method, index) => {
                      const key = methodSource(method.id);
                      return (
                        <Field key={key} data-weight-source={key}>
                          <FieldLabel htmlFor={`conclusion-weight-method-${index}`} className="text-xs font-normal">
                            <span className="line-clamp-2 break-words" title={summarySourceLabel(key, methods)}>Peso {summarySourceLabel(key, methods)} (%)</span>
                          </FieldLabel>
                          <FormulaInput
                            id={`conclusion-weight-method-${index}`}
                            value={weights[key] ?? ""}
                            // A weight given before the block lost its figure can still be cleared.
                            disabled={method.value === null && !weights[key]}
                            onChange={(event) => onWeights({ ...weights, [key]: event.target.value })}
                          />
                        </Field>
                      );
                    })}
                  </div>
                ) : null}
              </td>
              <td className="py-1.5 text-center align-top">
                <input
                  type="radio"
                  name="conclusion-choice"
                  className="mt-0.5 size-4 accent-primary"
                  aria-label="Concluir con la ponderación de enfoques"
                  checked={choice === "ponderado"}
                  onChange={() => onConclude("ponderado")}
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      {!(calculation.summaryRows ?? []).length ? (
        <FieldDescription>Sin elegir nada, el dictamen lista los tres enfoques como siempre.</FieldDescription>
      ) : null}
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
  /** The blocks of «Métodos alternativos» with the value the editor reads in each (alternative-method-values.ts). */
  methods?: AlternativeMethodValue[];
  /** Given when the document lost the concluded value's box: puts it back. */
  onRestoreConcludedValue?: () => void;
  /**
   * The approaches the editor leaves out of the dictamen now, saved or not
   * («Agregar al informe valuatorio»): the resumen reads with them.
   */
  excluded?: readonly ReportApproach[];
  /** The concluded value's names in the block (`concludedValueNames`). */
  concludedNames?: { label: string; ownLabel?: string } | null;
}) {
  const { valuationId } = props;
  // A change of the switches reads the conclusion again; each save sends them too.
  const excludedKey = props.excluded?.join(",");
  const [calculation, setCalculation] = useState<ConclusionCalculationDto | null>(null);
  const [justification, setJustification] = useState("");
  const [weights, setWeights] = useState<WeightTexts>({ costos: "", mercado: "", ingresos: "" });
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
      const weight = (key: WeightKey) => formulaOr(next.formulas, weightPath(key), String((saved[key] ?? 0) * 100));
      const methodKeys = (Object.keys(saved) as WeightKey[]).filter(isMethodSource);
      setWeights({ costos: weight("costos"), mercado: weight("mercado"), ingresos: weight("ingresos"), ...Object.fromEntries(methodKeys.map((key) => [key, weight(key)])) });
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
    concludeWith?: SummarySource | null;
    methods?: AlternativeMethodValue[];
    excluded?: readonly ReportApproach[];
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
    const excluded = excludedKey === undefined ? undefined : excludedKey.split(",").filter(Boolean);
    api.conclusion.get(valuationId, "panel", excluded)
      .then((next) => { if (active) applyServerState(next); })
      .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "No se pudo cargar la conclusión."); });
    return () => { active = false; };
  }, [valuationId, excludedKey]);

  useEffect(() => {
    if (calculation) report(calculation);
  }, [calculation]);

  // The values of the methods follow the document: what the editor reads now is saved, so the server concludes with it.
  const methodsNow = props.methods;
  const syncMethods = useEffectEvent((methods: AlternativeMethodValue[]) => {
    if (!calculation || readOnly || sameMethodValues(calculation.methods, methods)) return;
    setCalculation({ ...calculation, methods });
    save({ methods });
  });
  useEffect(() => {
    if (!methodsNow) return;
    const timer = setTimeout(() => syncMethods(methodsNow), 600);
    return () => clearTimeout(timer);
  }, [methodsNow, calculation?.methods]);

  if (loadError) return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{loadError}</p>;
  if (!calculation) {
    return (
      <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Cargando la conclusión…
      </div>
    );
  }

  // The approaches always carry their weight, as before; a method only once one is typed, so a weighting of approaches stores as it did.
  const weightKeys: WeightKey[] = [...APPROACHES, ...(Object.keys(weights) as WeightKey[]).filter((key) => isMethodSource(key) && (weights[key] ?? "").trim() !== "")];
  const weightedMethod: ConclusionMethod = {
    kind: "weighted",
    weights: Object.fromEntries(weightKeys.map((key) => [key, (parseDecimal(weights[key] ?? "") ?? 0) / 100])),
  };
  const method = calculation.method.kind === "weighted" ? weightedMethod : calculation.method;
  const current = { ...calculation, method };
  const summaryRows = summaryRowValues(calculation);
  const result = canConclude(current) ? concludeValue(conclusionInput(current), conclusionEngineConfig(calculation)) : null;
  const rounding = calculation.rounding === undefined ? DEFAULT_ENGINE_CONFIG.rounding.conclusion : calculation.rounding;
  function save(next: {
    method?: ConclusionMethod;
    justification?: string;
    rounding?: RoundingDigits;
    summaryRows?: ConclusionSummaryRow[];
    concludedNameFromRow?: boolean;
    valueChart?: boolean;
    concludeWith?: SummarySource | null;
    methods?: AlternativeMethodValue[];
  }) {
    if (readOnly || !calculation) return;
    const sent = next.method ?? method;
    void enqueueSave({
      method: sent,
      justification: (next.justification ?? justification).trim() || null,
      rounding: next.rounding === undefined ? rounding : next.rounding,
      summaryRows: next.summaryRows ?? calculation.summaryRows ?? [],
      concludedNameFromRow: next.concludedNameFromRow ?? calculation.concludedNameFromRow === true,
      valueChart: next.valueChart ?? calculation.valueChart === true,
      // The weights' formulas go with the weights; concluding with one approach has none.
      formulas: sent.kind === "weighted" ? formulasOfFields(weightKeys.map((key) => [weightPath(key), weights[key] ?? ""] as const)) : {},
      ...(next.concludeWith !== undefined ? { concludeWith: next.concludeWith } : {}),
      ...(next.methods ? { methods: next.methods } : {}),
      ...(props.excluded ? { excluded: props.excluded } : {}),
    });
  }
  const choice = concludedChoice(calculation);
  const chosenRow = choice === "ponderado" ? undefined : summaryRows.find((row) => row.source === choice);
  // The name the concluded value prints with: its row's with the option on, its own otherwise (7 Dec 2026: «no veo ningún cambio»).
  const ownName = props.concludedNames ? (props.concludedNames.ownLabel ?? props.concludedNames.label).trim() : "";
  const printedName = chosenRow && calculation.concludedNameFromRow === true ? chosenRow.label : ownName;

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
        machinery={props.machinery === true}
        weights={weights}
        onWeights={(next) => {
          if (next) setWeights(next);
          else save({});
        }}
        onRows={(rows) => {
          setCalculation({ ...calculation, summaryRows: rows });
          save({ summaryRows: rows });
        }}
        onConclude={(picked) => {
          if (picked === "ponderado") {
            setCalculation({ ...calculation, method: weightedMethod, concludeWith: undefined });
            save({ method: weightedMethod, concludeWith: null });
            return;
          }
          const next: ConclusionMethod = { kind: "single", approach: summarySourceApproach(picked) };
          setCalculation({ ...calculation, method: next, concludeWith: picked });
          save({ method: next, concludeWith: picked });
        }}
      />

      <fieldset disabled={readOnly} className="grid gap-2 text-sm empty:hidden" data-conclusion-print-options>
        {chosenRow ? (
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
              El valor concluido lleva el nombre de la fila del resumen («{chosenRow.label}»)
              <span className="block text-xs text-muted-foreground" data-concluded-own-name>
                {ownName ? `Apagado, lleva el nombre que le diste en el bloque («${ownName}»).` : "Apagado, conserva el nombre que le diste en el bloque (por ejemplo «Valor de mercado»)."}
              </span>
            </span>
          </label>
        ) : null}
      </fieldset>

      <div className={calcPart(1)}>
      <h4 className={CALC_SECTION_HEADING}>Cómo se concluye</h4>
      {props.onRestoreConcludedValue && !readOnly ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-highlight-strong/50 bg-highlight/10 p-2 text-sm" role="status" data-concluded-value-missing>
          <span className="min-w-48 flex-1">El documento ya no tiene el recuadro del valor concluido: el dictamen no imprimirá el valor ni su cifra en letra.</span>
          <Button type="button" size="sm" variant="outline" onClick={props.onRestoreConcludedValue}>Restaurar el recuadro</Button>
        </div>
      ) : null}
      {/* The justification written here before printed nothing: it is shown so it can be taken to «Cómo se concluye», which prints. */}
      {justification.trim() ? (
        <p className="rounded-md border bg-background p-2 text-xs text-muted-foreground" data-legacy-justification>
          Justificación escrita antes aquí (no se imprime): «{justification.trim()}». Escríbela en el subbloque «Cómo se concluye» para que salga en el dictamen.
        </p>
      ) : null}

      {result ? (
        // Which value the concluded value is linked to, in one line: the figure itself is in its subbloque (video 8.14, 49:02).
        <p className="text-sm" data-concluded-value-link>
          <span className="text-muted-foreground">El valor concluido</span>
          {printedName ? <span className="text-muted-foreground"> («<span className="font-medium text-foreground" data-concluded-value-name>{printedName}</span>»)</span> : null}
          <span className="text-muted-foreground"> está vinculado con </span>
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
          {choice === "ponderado" ? "Los pesos de los enfoques y métodos con valor deben sumar 100 %." : "El valor elegido para concluir todavía no está calculado."}
        </p>
      )}
      </div>
    </section>
  );
}
