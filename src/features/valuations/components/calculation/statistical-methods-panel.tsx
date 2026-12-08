"use client";

import { AlertTriangle, BarChart3, Download, Loader2, Plus, Trash2 } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { LiveFormulaOwnerProvider } from "./formula-input";
import { factorDecimals } from "@/features/valuations/calculation/calculation-precision";
import {
  COMPARABLE_TYPE_LABELS,
  SALE_COMPARABLE_TYPES,
  characteristicFieldsOf,
  isRentComparableType,
  type ComparableType,
  type MarketCalculationDto,
} from "@/features/valuations/calculation/market-types";
import { COEFFICIENTS_NOTE, NO_CONTRIBUTION_NOTE, STATISTICAL_VALUE_NOTE, methodComparison, notSignificantNote, regressionContributions, regressionEquation } from "@/features/valuations/calculation/statistical-document";
import {
  DEFAULT_GOAL_TITLE,
  DEFAULT_REGRESSION_TITLE,
  STATISTICAL_METHODS,
  STATISTICAL_METHOD_LABELS,
  computeStatisticalGoal,
  computeStatisticalRegression,
  methodView,
  renumbered,
  showsComparison,
  withFoundComparables,
  withMarketComparables,
  withMethodView,
  withOwnGoalCapture,
  type StatisticalCalculationDto,
  type StatisticalComparableDto,
  type GoalExtraTable,
  type RegressionExtraTable,
  type StatisticalDependent,
  type StatisticalMethod,
  type StatisticalMethodSettings,
} from "@/features/valuations/calculation/statistical-types";
import { ConfigHint, ConfigSwitch } from "@/features/valuations/components/editor/editor-config-panel";
import type { ComparableSearchHit } from "@/features/valuations/comparable-search/types";
import { goalProgrammingWarnings } from "@/features/valuations/engine/goal-programming";
import { RECOMMENDED_REGRESSION_COMPARABLES, minimumRegressionComparables, sampleSizeRecommendation } from "@/features/valuations/engine/regression";
import { CaptureSlot, SECTION_TOP_SLOT } from "../editor/capture-host";
import { CALC_HEAD, CALC_HEAD_CELL, CALC_ROW, CALC_SECTION_HEADING, CALC_TABLE, CALC_TABLE_FRAME, calcPart } from "./calculation-table-style";
import { CalcTableContextMenu } from "./calc-table-context-menu";
import { HereTabs } from "./here-tabs";
import { MARKET_ACCENT } from "./market-accent";
import { SearchComparablesDialog } from "./search-comparables-dialog";
import { StatisticalDataTable, type SubjectSource } from "./statistical-data-table";
import { StatisticalVariables } from "./statistical-variables";
import { useSerializedSave } from "./use-serialized-save";
import { useConfirmDelete } from "@/features/valuations/components/editor/delete-confirm";
import { SaveRefusedNotice, saveRefusedMessage } from "./save-refused";

type Draft = Pick<StatisticalCalculationDto, "settings" | "comparables">;

const money = (value: number | null) => (value === null ? "—" : value.toLocaleString("es-MX", { style: "currency", currency: "MXN" }));
const figure = (value: number | null, digits: number) =>
  (value === null ? "—" : value.toLocaleString("es-MX", { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const significant = (value: number) => value.toLocaleString("es-MX", { maximumSignificantDigits: 8 });
const draftOf = (calculation: StatisticalCalculationDto): Draft => ({ settings: calculation.settings, comparables: calculation.comparables });
const newId = () => globalThis.crypto.randomUUID();

/**
 * Each method's colour on its tab and on the bar «Estás en» (audio of 7 Dec
 * 2026: «con los colorcitos de esas barras»), from the tokens of globals.css:
 * the regression in the turquoise of the section, the goal programming in rose.
 */
const METHOD_ACCENT: Record<StatisticalMethod, { border: string; dot: string; here: string }> = {
  regression: { border: "border-status-turquesa", dot: "bg-status-turquesa", here: "bg-approach-methods text-foreground" },
  goal: { border: "border-status-rosa", dot: "bg-status-rosa", here: "bg-approach-goal text-foreground" },
};

/** «Calcular por …» of a whole tab: every market of the method turned on (and shown in the dictamen) or off at once. */
type MethodCommand = { method: StatisticalMethod; enabled: boolean; at: number };

/**
 * "Métodos alternativos" of the markets (sale and rent, in their own section
 * since V7.3-19), one tab per method (audio of 7 Dec 2026: «las pestañitas…
 * que tú picas en una o en otra y estás viendo únicamente eso»): in each, the
 * markets in the books' order (terrenos, then inmuebles en venta, then the
 * rents), each with the method's own comparables, criteria, tables and
 * conclusion, apart from the market approach.
 */
export function StatisticalMethodsPanel(props: {
  valuationId: string;
  types?: readonly ComparableType[];
  readOnly: boolean;
  onCalculation: (calculation: StatisticalCalculationDto) => void;
  /** The method of the tab open: the editor below shows only its pages (V7.2-01). */
  onActiveChange?: (method: StatisticalMethod) => void;
}) {
  const { valuationId } = props;
  const types = props.types ?? SALE_COMPARABLE_TYPES;
  const typesKey = types.join(",");
  const [method, setMethod] = useState<StatisticalMethod>("regression");
  const reportActive = useEffectEvent((item: StatisticalMethod) => props.onActiveChange?.(item));
  useEffect(() => {
    reportActive(method);
  }, [method]);
  const [shown, setShown] = useState<ReadonlySet<ComparableType>>(new Set());
  // The markets added here in this visit start with the method of the tab they were added from.
  const [added, setAdded] = useState<Partial<Record<ComparableType, StatisticalMethod>>>({});
  // Which method each market calculates, as its card has it: the switch of the tab reads them.
  const [enabled, setEnabled] = useState<Partial<Record<ComparableType, Record<StatisticalMethod, boolean>>>>({});
  const [command, setCommand] = useState<MethodCommand | null>(null);

  // A type with stored methods, or a regression the market kept before, has its card from the start.
  useEffect(() => {
    let active = true;
    const all = typesKey.split(",") as ComparableType[];
    void Promise.all(all.map((item) => api.statistical.get(valuationId, item)
      .then((calculation) => ((calculation.configured || calculation.fromMarket) && !calculation.settings.removed ? item : null))
      .catch(() => null)))
      .then((found) => {
        if (!active) return;
        const present = found.filter((item): item is ComparableType => item !== null);
        setShown((current) => new Set([...current, ...present]));
      });
    return () => { active = false; };
  }, [typesKey, valuationId]);

  const visible = types.filter((item) => shown.has(item));
  const missing = types.filter((item) => !shown.has(item));
  const tabOn = visible.some((item) => enabled[item]?.[method]);
  // "Quitar este cálculo": the card goes, the capture is kept (undo, or adding the type again, brings it back).
  const removed = (item: ComparableType) => setShown((current) => new Set([...current].filter((kept) => kept !== item)));
  const restored = (item: ComparableType) => setShown((current) => new Set([...current, item]));
  const add = (item: ComparableType) => {
    setAdded((current) => ({ ...current, [item]: method }));
    setShown((current) => new Set([...current, item]));
  };

  return (
    <section
      className="grid gap-3 rounded-lg border-2 border-dashed border-chart-4/40 bg-muted/20 p-3 sm:p-4"
      aria-labelledby="statistical-methods-title"
    >
      {/* Which method is in front, in sight over the whole section while it scrolls, as the markets' bar. */}
      <CaptureSlot at={{ table: SECTION_TOP_SLOT, part: "before" }} fallback>
        <HereTabs
          label="Métodos alternativos"
          tabs={STATISTICAL_METHODS.map((item) => ({ key: item, label: STATISTICAL_METHOD_LABELS[item], dot: METHOD_ACCENT[item].dot, border: METHOD_ACCENT[item].border }))}
          active={method}
          onSelect={setMethod}
          border={METHOD_ACCENT[method].border}
          here={METHOD_ACCENT[method].here}
          data-methods-here={method}
        >
          <ConfigHint label="Los métodos alternativos">
            Cada método en su pestaña, con sus propios comparables, criterios, tablas y recuadros de valores por mercado. Abajo ves solo las páginas del
            método abierto; el dictamen imprime primero la regresión lineal de cada mercado y después la programación por metas.
          </ConfigHint>
        </HereTabs>
      </CaptureSlot>
      <header className="flex items-center gap-2">
        <h3 id="statistical-methods-title" className="flex items-center gap-2 font-display text-lg font-semibold">
          <BarChart3 className="size-5" /> Métodos alternativos para estimación de valor
        </h3>
        <ConfigHint label="Qué son los métodos alternativos">
          Regresión lineal múltiple y programación por metas, cada una en su pestaña y con sus propios comparables (pueden ser los mismos u otros). Son una
          referencia: no cambian el valor del enfoque de mercado ni la conclusión, salvo que los elijas en el resumen de valores. Se imprimen en esta sección
          del dictamen con «Calcular» y «Mostrar en el dictamen» de cada mercado, aunque el mercado se quite del informe.
        </ConfigHint>
      </header>
      <div role="tabpanel" aria-label={STATISTICAL_METHOD_LABELS[method]} className="grid gap-4" data-method-tab={method}>
        {visible.length ? (
          <ConfigSwitch
            checked={tabOn}
            disabled={props.readOnly}
            label={`Calcular por ${STATISTICAL_METHOD_LABELS[method].toLowerCase()}`}
            description={tabOn
              ? "Se calcula en los mercados marcados abajo y se imprime en los que tienen «Mostrar en el dictamen»."
              : "No se calcula ni se imprime en ningún mercado; lo capturado se conserva."}
            onCheckedChange={(checked) => setCommand({ method, enabled: checked, at: Date.now() })}
          />
        ) : props.readOnly ? <span className="text-xs text-muted-foreground">Sin métodos alternativos capturados.</span> : null}
        {/* Every market keeps its card mounted across the tabs: one draft per market, whichever tab saves it. */}
        {visible.map((item) => (
          // Its cells belong to this apartado: what is circular for them depends on it (live-formulas.ts).
          <LiveFormulaOwnerProvider key={item} owner={`ESTADISTICO:${item}`}>
            <StatisticalTypePanel
              {...props}
              type={item}
              method={method}
              startWith={added[item]}
              command={command}
              onEnabled={(state) => setEnabled((current) => (current[item]?.regression === state.regression && current[item]?.goal === state.goal ? current : { ...current, [item]: state }))}
              onRemoved={removed}
              onRestored={restored}
            />
          </LiveFormulaOwnerProvider>
        ))}
        {!props.readOnly && missing.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Agregar un mercado:</span>
            {missing.map((item) => (
              <Button key={item} type="button" size="sm" variant="outline" onClick={() => add(item)}>
                <span className={cn("size-2 shrink-0 rounded-full", MARKET_ACCENT[item].dot)} aria-hidden />
                <Plus data-icon="inline-start" /> {COMPARABLE_TYPE_LABELS[item]}
              </Button>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Part(props: { number: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={calcPart(props.number - 1)} aria-label={props.title}>
      <h4 className={CALC_SECTION_HEADING}>
        <span>{props.number}. {props.title}</span>
        {props.aside}
      </h4>
      {props.children}
    </section>
  );
}

/** "Calcular", "Mostrar en el dictamen" and the title of a method's apartado. */
function MethodControls(props: {
  label: string;
  method: StatisticalMethodSettings;
  defaultTitle: string;
  readOnly: boolean;
  onChange: (patch: Partial<StatisticalMethodSettings>) => void;
}) {
  const { method, readOnly } = props;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
      <label className="flex items-center gap-1.5">
        <Checkbox checked={method.enabled} disabled={readOnly} onCheckedChange={(checked) => props.onChange({ enabled: checked === true })} />
        {props.label}
      </label>
      <label className="flex items-center gap-1.5 text-xs">
        <Checkbox
          checked={method.showInDictamen}
          disabled={readOnly || !method.enabled}
          onCheckedChange={(checked) => props.onChange({ showInDictamen: checked === true })}
        />
        Mostrar en el dictamen
      </label>
      {method.enabled ? (
        <label className="flex min-w-72 flex-1 items-center gap-1.5 text-xs">
          Título
          <input
            key={method.title ?? ""}
            aria-label={`Título de ${props.label}`}
            className="h-7 flex-1 rounded-md border border-input bg-field px-2 text-xs"
            disabled={readOnly}
            defaultValue={method.title ?? ""}
            placeholder={props.defaultTitle}
            onBlur={(event) => {
              const title = event.target.value.trim() || null;
              if (title !== (method.title ?? null)) props.onChange({ title });
            }}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
          />
        </label>
      ) : null}
    </div>
  );
}

/** Item 6 of 27 Oct: marked to print but not computable, the appraiser is told, never silently left out. */
function NotPrintedWarning({ reason }: { reason: string }) {
  return (
    <p role="alert" className="flex items-start gap-1.5 rounded-md border border-highlight/50 bg-highlight/10 p-2 text-xs text-foreground">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
      <span>Marcaste «Mostrar en el dictamen», pero no se imprimirá hasta que se resuelva: {reason}</span>
    </p>
  );
}

/**
 * One market of the apartado in the tab of `method`: the method's own
 * comparables and criteria (`methodView`), its results and conclusion, and
 * its comparison with the market. Its draft holds both methods, so a change
 * in one tab never undoes one of the other.
 */
function StatisticalTypePanel(props: {
  valuationId: string;
  type: ComparableType;
  method: StatisticalMethod;
  readOnly: boolean;
  onCalculation: (calculation: StatisticalCalculationDto) => void;
  /** Added from a tab in this visit: a new apartado starts with that method on. */
  startWith?: StatisticalMethod;
  command: MethodCommand | null;
  onEnabled: (state: Record<StatisticalMethod, boolean>) => void;
  /** "Quitar este cálculo" took the type away; «Deshacer» brought it back. */
  onRemoved: (type: ComparableType) => void;
  onRestored: (type: ComparableType) => void;
}) {
  const { valuationId, type, method } = props;
  const rent = isRentComparableType(type);
  const unit = rent ? "$/m²/mes" : "$/m²";
  const [calculation, setCalculation] = useState<StatisticalCalculationDto | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [market, setMarket] = useState<MarketCalculationDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // The last draft sent: a server answer to an older one does not replace what was typed after it.
  const latestDraft = useRef<Draft | null>(null);
  // Set once the save is defined; a reader never restores (the save checks it too).
  const restoreRemoved = useRef<(next: StatisticalCalculationDto) => void>(() => undefined);
  const startMethod = useRef<(next: StatisticalCalculationDto) => void>(() => undefined);

  useEffect(() => {
    let active = true;
    api.statistical.get(valuationId, type, "panel")
      .then((next) => {
        if (!active) return;
        setCalculation(next);
        // The goal programming with data of its own from the first change on: a copy of the regression's, which it read until now.
        const own = next.locked ? draftOf(next) : withOwnGoalCapture(draftOf(next));
        setDraft(own);
        latestDraft.current = own;
        // A type taken away and added again (or brought back with «Deshacer») comes back with its capture.
        if (next.settings.removed && !next.locked) restoreRemoved.current(next);
        else if (!next.configured && !next.fromMarket && !next.locked) startMethod.current(next);
      })
      .catch((error: unknown) => { if (active) setLoadError(error instanceof Error ? error.message : "No se pudieron cargar los métodos alternativos."); });
    // The market of the same type: the subject's data for "=", and its comparables to import.
    api.market.get(valuationId, type).then((next) => { if (active) setMarket(next); }).catch(() => undefined);
    return () => { active = false; };
  }, [type, valuationId]);

  const readOnly = props.readOnly || Boolean(calculation?.locked);
  const confirmDelete = useConfirmDelete();
  // What «Importar del enfoque de mercado» would add, asked in the app's dialog before it happens.
  const [importQuestion, setImportQuestion] = useState<string[] | null>(null);

  const reportCalculation = useEffectEvent((next: StatisticalCalculationDto) => {
    if (!props.readOnly && !next.locked) props.onCalculation(next);
  });
  // The dictamen follows what the server stored.
  useEffect(() => {
    if (calculation) reportCalculation(calculation);
  }, [calculation]);

  const enqueue = useSerializedSave(async (sent: Draft) => {
    setSaving(true);
    try {
      const next = await api.statistical.save(valuationId, sent);
      setCalculation(next);
      // Only the answer to the last draft replaces it: a change typed meanwhile stays.
      if (latestDraft.current === sent) setDraft(draftOf(next));
      setSaveError(null);
    } catch (error) {
      const message = saveRefusedMessage(error, "No se pudo guardar.");
      setSaveError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  });
  const updateAll = (change: (current: Draft) => Draft) => {
    if (readOnly || !latestDraft.current) return;
    const next = change(latestDraft.current);
    latestDraft.current = next;
    setDraft(next);
    void enqueue(next);
  };
  // What the tab captures is its method's own data.
  const update = (change: (current: Draft) => Draft) => updateAll((current) => withMethodView(current, method, change(methodView(current, method))));
  useEffect(() => {
    restoreRemoved.current = (next) => {
      if (props.readOnly) return;
      const own = withOwnGoalCapture(draftOf(next));
      const sent = { ...own, settings: { ...own.settings, removed: false } };
      latestDraft.current = sent;
      setDraft(sent);
      void enqueue(sent);
    };
    // A market added from a tab starts with that tab's method on, in the dictamen too.
    startMethod.current = () => {
      const start = props.startWith;
      if (start) updateAll((current) => ({ ...current, settings: { ...current.settings, [start]: { ...current.settings[start], enabled: true, showInDictamen: true } } }));
    };
  });

  // The tab's switch: every market of the method on (and in the dictamen) or off.
  const applyCommand = useEffectEvent((order: MethodCommand) => {
    const current = latestDraft.current?.settings[order.method];
    if (!current || current.enabled === order.enabled) return;
    updateAll((draftNow) => ({
      ...draftNow,
      settings: { ...draftNow.settings, [order.method]: { ...draftNow.settings[order.method], enabled: order.enabled, showInDictamen: order.enabled } },
    }));
  });
  useEffect(() => {
    if (props.command) applyCommand(props.command);
  }, [props.command]);
  const reportEnabled = useEffectEvent((state: Record<StatisticalMethod, boolean>) => props.onEnabled(state));
  const regressionOn = draft?.settings.regression.enabled ?? false;
  const goalOn = draft?.settings.goal.enabled ?? false;
  useEffect(() => {
    reportEnabled({ regression: regressionOn, goal: goalOn });
  }, [regressionOn, goalOn]);

  // Saved before the card goes, so «Deshacer» reads it back from the server.
  const removeCalculation = () => confirmDelete({
    title: `¿Quitar los métodos alternativos de ${COMPARABLE_TYPE_LABELS[type].toLowerCase()}?`,
    description: "Se quita el mercado de las dos pestañas (regresión lineal y programación por metas) y sus páginas del dictamen; lo capturado se "
      + "conserva. Puedes deshacerlo con «Deshacer» en el aviso que aparece, o volver a agregar el mercado con su botón.",
    confirmLabel: "Quitar este cálculo",
    onConfirm: () => {
      const current = latestDraft.current;
      if (!current || readOnly) return;
      void (async () => {
        try {
          const next = await api.statistical.save(valuationId, { ...current, settings: { ...current.settings, removed: true } });
          props.onCalculation(next);
          props.onRemoved(type);
          toast.success("Métodos alternativos quitados.", {
            duration: 15000,
            action: { label: "Deshacer", onClick: () => props.onRestored(type) },
          });
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "No se pudo quitar el cálculo.");
        }
      })();
    },
  });

  const accent = MARKET_ACCENT[type];
  const label = COMPARABLE_TYPE_LABELS[type];
  if (loadError) return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{loadError}</p>;
  if (!calculation || !draft) {
    return (
      <div className={cn("flex items-center gap-2 rounded-lg border border-l-4 p-4 text-sm text-muted-foreground", accent.border)}>
        <Loader2 className="size-4 animate-spin" /> Cargando {label.toLowerCase()}…
      </div>
    );
  }

  const view = methodView(draft, method);
  const { settings, comparables } = view;
  const live = { ...draft, goal: calculation.goal, market: calculation.market, precision: calculation.precision, locked: calculation.locked, configured: calculation.configured, fromMarket: calculation.fromMarket };
  const regression = method === "regression" ? computeStatisticalRegression(draft) : null;
  const goal = method === "goal" ? computeStatisticalGoal(live) : null;
  const decimals = factorDecimals(calculation.precision);
  const included = comparables.filter((comparable) => !comparable.excluded).length;
  const k = settings.variables.length;
  const priceLabel = rent ? "Renta mensual ($)" : "Precio de oferta ($)";
  const marketSubject: SubjectSource[] = market ? [
    ...(market.settings.subjectArea ? [{ label: `${characteristicFieldsOf(market.settings).find((field) => field.key === "area")?.label ?? "SUPERFICIE"} (sujeto)`, value: String(market.settings.subjectArea) }] : []),
    ...characteristicFieldsOf(market.settings).flatMap((field) => {
      const value = market.settings.subjectCharacteristics?.[field.key]?.trim();
      return value && field.key !== "area" ? [{ label: `${field.label} (sujeto)`, value }] : [];
    }),
  ] : [];
  const setMethod = (which: StatisticalMethod, patch: Partial<StatisticalMethodSettings>) =>
    update((current) => ({ ...current, settings: { ...current.settings, [which]: { ...current.settings[which], ...patch } } }));
  const importMarket = () => {
    if (!market?.comparables.length) {
      toast.info("El enfoque de mercado de este tipo no tiene comparables.");
      return;
    }
    // What the import would add, told before it happens: the comparables and the characteristics the market brings.
    const preview = withMarketComparables(view, market, () => "preview");
    const newFields = preview.settings.fields.slice(view.settings.fields.length).map((field) => field.label);
    if (!preview.imported && !newFields.length) {
      toast.info("Los comparables y las características del mercado ya estaban importados.");
      return;
    }
    const lines = [
      `Se agregarán ${preview.imported} comparables del enfoque de mercado (quedarán ${view.comparables.length + preview.imported}).`,
      newFields.length ? `Se agregarán ${newFields.length} características: ${newFields.join(", ")}.` : "No se agregan características nuevas.",
      "Los comparables que ya estaban importados no se repiten.",
    ];
    setImportQuestion(lines);
  };
  const confirmImport = () => {
    setImportQuestion(null);
    if (!market) return;
    let imported = 0;
    update((current) => {
      const next = withMarketComparables(current, market, newId);
      imported = next.imported;
      return { settings: next.settings, comparables: next.comparables };
    });
    toast.success(imported ? `Se importaron ${imported} comparables del enfoque de mercado.` : "Los comparables del mercado ya estaban importados.");
  };
  const addFound = (found: ComparableSearchHit[]) => {
    let added = 0;
    update((current) => {
      const next = withFoundComparables(current, found, newId);
      added = next.added;
      return { settings: next.settings, comparables: next.comparables };
    });
    toast.success(added ? `Se agregaron ${added} comparables a este análisis.` : "Esos comparables ya estaban en este análisis.");
  };
  const fitted = regression?.ok ? new Map(regression.result.fit.residuals.map((row) => [row.id, row])) : null;
  const comparison = methodComparison(live, { regression: method === "regression", goal: method === "goal" });
  const methodLabel = STATISTICAL_METHOD_LABELS[method];
  const methodSettings = draft.settings[method];

  return (
    <section
      className={cn("grid gap-4 rounded-lg border border-l-4 bg-background/60 p-3", accent.border)}
      aria-label={`${methodLabel}: ${label}`}
      data-comparable-type={type}
      data-method={method}
    >
      <AlertDialog open={importQuestion !== null} onOpenChange={(open) => { if (!open) setImportQuestion(null); }}>
        <AlertDialogContent size="sm" data-import-confirm="">
          <AlertDialogHeader>
            <AlertDialogTitle>¿Importar del enfoque de mercado?</AlertDialogTitle>
            <AlertDialogDescription className="grid gap-1">
              {(importQuestion ?? []).map((line) => <span key={line}>{line}</span>)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction type="button" onClick={confirmImport}>Importar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* The market, in its colour as on the market's own tabs; then the method's switches for it. */}
      <header className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md px-2 py-1.5", accent.here)}>
        <h4 className="flex items-center gap-1.5 text-sm font-semibold">
          <span className={cn("size-2 shrink-0 rounded-full", accent.dot)} aria-hidden />
          {label}
        </h4>
        <div className="flex-1">
          <MethodControls
            label="Calcular"
            method={methodSettings}
            defaultTitle={method === "regression" ? DEFAULT_REGRESSION_TITLE : DEFAULT_GOAL_TITLE}
            readOnly={readOnly}
            onChange={(patch) => setMethod(method, patch)}
          />
        </div>
        {saving ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Guardando" /> : null}
        {!readOnly ? (
          <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={removeCalculation}>
            <Trash2 data-icon="inline-start" /> Quitar este cálculo
          </Button>
        ) : null}
      </header>
      {calculation.locked ? <p className="text-sm text-muted-foreground">El avalúo está concluido: el cálculo es de solo lectura.</p> : null}
      {settings.excludedFromReport ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-highlight/50 bg-highlight/10 p-2 text-xs text-foreground" data-excluded-from-report="">
          <AlertTriangle className="size-3.5 shrink-0" />
          <span className="flex-1">{label} está fuera del informe valuatorio: no se imprime ninguno de sus métodos; lo capturado se conserva.</span>
          {!readOnly ? (
            <Button type="button" size="sm" variant="outline" onClick={() => updateAll((current) => ({ ...current, settings: { ...current.settings, excludedFromReport: false } }))}>
              Agregar al informe valuatorio
            </Button>
          ) : null}
        </div>
      ) : null}
      {calculation.fromMarket && method === "regression" ? (
        <p className="rounded-md border border-brand/25 bg-brand/5 p-2 text-xs text-foreground dark:bg-brand/10">
          Esta regresión se capturó dentro del enfoque de mercado, antes de que los métodos alternativos fueran un apartado propio. Se lee de ahí con los
          comparables del mercado; al primer cambio que hagas aquí se guarda una copia propia y el mercado queda como estaba.
        </p>
      ) : null}
      <SaveRefusedNotice message={saveError} />
      {!methodSettings.enabled ? (
        <p className="text-xs text-muted-foreground" data-method-off="">
          No se calcula por {methodLabel.toLowerCase()} en {label.toLowerCase()} ni se imprime. Marca «Calcular» para capturar sus comparables y criterios.
        </p>
      ) : (
        <>
          <Part
            number={1}
            title="Comparables y características"
            aside={(
              <span className="flex items-center gap-2 text-xs font-normal">
                {!readOnly ? (
                  <Button type="button" size="sm" variant="outline" onClick={importMarket} disabled={!market}>
                    <Download data-icon="inline-start" /> Importar del enfoque de mercado
                  </Button>
                ) : null}
                {!readOnly ? (
                  <SearchComparablesDialog
                    valuationId={valuationId}
                    type={type}
                    readOnly={readOnly}
                    label="Agregar de mis comparables"
                    description={
                      "Busca entre los comparables que ya capturaste en otros avalúos (la base de tu despacho) por zona, colonia, municipio, calle o ID "
                      + "(C-00123), o con los filtros. Los elegidos se copian a esta tabla con su precio, superficie y características; no se agregan al "
                      + "enfoque de mercado."
                    }
                    onChoose={addFound}
                  />
                ) : null}
              </span>
            )}
          >
            <StatisticalDataTable
              calculation={view}
              readOnly={readOnly}
              priceLabel={priceLabel}
              subjectSources={marketSubject}
              onFields={(fields) => update((current) => ({
                ...current,
                settings: {
                  ...current.settings,
                  fields,
                  // A criterion whose characteristic is removed goes with it.
                  variables: current.settings.variables.filter((variable) => fields.some((field) => field.key === variable.key)),
                },
              }))}
              onSubject={(key, text) => update((current) => {
                const { [key]: _previous, ...rest } = current.settings.subject;
                return { ...current, settings: { ...current.settings, subject: text.trim() ? { ...rest, [key]: text.trim() } : rest } };
              })}
              onComparable={(id, change) => update((current) => ({ ...current, comparables: current.comparables.map((item) => (item.id === id ? change(item) : item)) }))}
              onAdd={() => update((current) => ({
                ...current,
                comparables: [...current.comparables, { id: newId(), reference: current.comparables.length + 1, price: null, values: {} }],
              }))}
              onRemove={(id) => update((current) => ({ ...current, comparables: renumbered(current.comparables.filter((item) => item.id !== id)) }))}
              onRemoveMany={(ids) => {
                // Several at once (video 10.2, 01:35); «Deshacer» puts them back in their places, the rest as they are now.
                let before: StatisticalComparableDto[] = [];
                update((current) => {
                  before = current.comparables;
                  return { ...current, comparables: renumbered(current.comparables.filter((item) => !ids.includes(item.id))) };
                });
                return () => update((current) => {
                  const now = new Map(current.comparables.map((item) => [item.id, item]));
                  const back = before.filter((item) => ids.includes(item.id) || now.has(item.id)).map((item) => now.get(item.id) ?? item);
                  const added = current.comparables.filter((item) => !before.some((old) => old.id === item.id));
                  return { ...current, comparables: renumbered([...back, ...added]) };
                });
              }}
            />
            <p className="text-xs text-muted-foreground">
              Entran {included} de {comparables.length} comparables. Son solo de {methodLabel.toLowerCase()}: los de la otra pestaña pueden ser los mismos u otros.
            </p>
          </Part>

          <Part number={2} title="Criterios (variables), codificación y escalas">
            <StatisticalVariables draft={view} readOnly={readOnly} onUpdate={update} />
          </Part>

          {method === "regression" ? (
            <Part number={3} title="Regresión lineal múltiple (RLM)">
              <div className="grid gap-3">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    Variable dependiente (Y)
                    <NativeSelect
                      className="h-7 text-xs"
                      disabled={readOnly}
                      value={settings.dependent}
                      onChange={(event) => update((current) => ({ ...current, settings: { ...current.settings, dependent: event.target.value as StatisticalDependent } }))}
                    >
                      <NativeSelectOption value="PRICE">{rent ? "Renta mensual" : "Precio total de oferta"} ($)</NativeSelectOption>
                      <NativeSelectOption value="UNIT_VALUE">Valor unitario ({unit})</NativeSelectOption>
                    </NativeSelect>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <Checkbox
                      checked={settings.regression.showResidual === true}
                      disabled={readOnly}
                      onCheckedChange={(checked) => setMethod("regression", { showResidual: checked === true } as Partial<StatisticalMethodSettings>)}
                    />
                    Mostrar la columna «Residuo»
                  </label>
                  <span className="text-muted-foreground">Necesita al menos {minimumRegressionComparables(Math.max(k, 1))} comparables (criterios + 2).</span>
                </div>
                <ExtraTablesControl
                  label="Imprimir también en el dictamen"
                  options={REGRESSION_TABLE_LABELS}
                  value={settings.regression.printedTables}
                  disabled={readOnly || !settings.regression.showInDictamen}
                  onChange={(printedTables) => setMethod("regression", { printedTables } as Partial<StatisticalMethodSettings>)}
                />
                {regression?.ok ? (
                  <div className="grid gap-3 rounded-md border bg-background p-3 text-sm" aria-label="Resultado de la regresión lineal">
                    <p className="text-xs"><span className="font-medium">Ecuación de regresión lineal:</span> <span className="font-mono">{regressionEquation(regression.result.fit)}</span></p>
                    <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-5">
                      <div><dt className="text-xs text-muted-foreground">R (correlación múltiple)</dt><dd className="tabular-nums">{figure(regression.result.fit.multipleR, decimals)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">R²</dt><dd className="tabular-nums">{figure(regression.result.fit.rSquared, decimals)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">R² ajustado</dt><dd className="tabular-nums">{figure(regression.result.fit.adjustedRSquared, decimals)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Error típico</dt><dd className="tabular-nums">{figure(regression.result.fit.standardError, decimals)}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">Observaciones</dt><dd className="tabular-nums">{regression.result.fit.n}</dd></div>
                    </dl>
                    {regression.result.fit.anova ? (
                      <CalcTableContextMenu className={CALC_TABLE_FRAME} readOnly={true}>
                        <table className={cn(CALC_TABLE, "w-full")} aria-label="Análisis de varianza">
                          <thead className={CALC_HEAD}>
                            <tr>
                              {["Análisis de varianza", "Grados de libertad", "Suma de cuadrados", "Promedio de los cuadrados", "F", "Valor crítico de F"].map((name) => (
                                <th key={name} className={cn(CALC_HEAD_CELL, "text-left")}>{name}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {([
                              ["Regresión", regression.result.fit.anova.regression, regression.result.fit.anova.f, regression.result.fit.anova.significanceF],
                              ["Residuos", regression.result.fit.anova.residual, null, null],
                              ["Total", regression.result.fit.anova.total, null, null],
                            ] as const).map(([name, row, f, significance]) => (
                              <tr key={name} className={CALC_ROW}>
                                <td className="px-1.5 py-1">{name}</td>
                                <td className="px-1.5 py-1 tabular-nums">{row.df}</td>
                                <td className="px-1.5 py-1 tabular-nums">{figure(row.sumSquares, decimals)}</td>
                                <td className="px-1.5 py-1 tabular-nums">{row.meanSquare === null ? "" : figure(row.meanSquare, decimals)}</td>
                                <td className="px-1.5 py-1 tabular-nums">{f === null ? "" : figure(f, decimals)}</td>
                                <td className="px-1.5 py-1 tabular-nums">{significance === null ? "" : figure(significance, Math.max(decimals, 4))}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </CalcTableContextMenu>
                    ) : null}
                    <CalcTableContextMenu className={CALC_TABLE_FRAME} readOnly={true}>
                      <table className={cn(CALC_TABLE, "w-full")} aria-label="Coeficientes de la regresión">
                        <thead className={CALC_HEAD}>
                          <tr>
                            {["", "Coeficientes", "Error típico", "Estadístico t", "Probabilidad", "Inferior 95 %", "Superior 95 %"].map((name, index) => (
                              <th key={name || "nombre"} className={cn(CALC_HEAD_CELL, index ? "text-right" : "text-left")}>{name}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {regression.result.fit.coefficientTable.map((row) => {
                            const stat = (value: number | null) => (value === null ? "" : figure(value, Math.max(decimals, 4)));
                            return (
                              <tr key={row.constant} className={CALC_ROW} data-coefficient={row.constant}>
                                <td className="px-1.5 py-1">{row.name === "Intercepción" ? row.name : `${row.constant} (${row.name})`}</td>
                                <td className="px-1.5 py-1 text-right font-mono tabular-nums">{row.coefficient.toLocaleString("es-MX", { maximumSignificantDigits: 8 })}</td>
                                <td className="px-1.5 py-1 text-right tabular-nums">{stat(row.standardError)}</td>
                                <td className="px-1.5 py-1 text-right tabular-nums">{stat(row.t)}</td>
                                <td className={cn("px-1.5 py-1 text-right tabular-nums", row.p !== null && row.p < 0.05 && "font-medium")}>{stat(row.p)}</td>
                                <td className="px-1.5 py-1 text-right tabular-nums">{stat(row.lower95)}</td>
                                <td className="px-1.5 py-1 text-right tabular-nums">{stat(row.upper95)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <p className="px-1.5 py-1 text-xs text-muted-foreground">{COEFFICIENTS_NOTE}</p>
                      {notSignificantNote(regression.result.fit) ? <p className="px-1.5 pb-1 text-xs text-highlight-strong" data-not-significant="">{notSignificantNote(regression.result.fit)}</p> : null}
                    </CalcTableContextMenu>
                    <CalcTableContextMenu className={CALC_TABLE_FRAME} readOnly={true}>
                      <table className={cn(CALC_TABLE, "w-full")} aria-label="Tabla de contribución de criterios (regresión)">
                        <thead className={CALC_HEAD}>
                          <tr>
                            {["Criterio", "Coeficiente", "Sujeto", "Contribución"].map((name, index) => (
                              <th key={name} className={cn(CALC_HEAD_CELL, index ? "text-right" : "text-left")}>{name}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {regressionContributions(regression.result.fit, regression.result.data.subject).map((row) => (
                            <tr key={row.constant} className={CALC_ROW} data-contribution={row.constant}>
                              <td className="px-1.5 py-1">{row.constant} ({row.name})</td>
                              <td className="px-1.5 py-1 text-right font-mono tabular-nums">{significant(row.coefficient)}</td>
                              <td className="px-1.5 py-1 text-right tabular-nums">{significant(row.subjectValue)}</td>
                              <td className="px-1.5 py-1 text-right tabular-nums">{figure(row.contribution, 2)}</td>
                            </tr>
                          ))}
                          <tr className={cn(CALC_ROW, "font-semibold")}>
                            <td className="px-1.5 py-1" colSpan={3}>Y estimado (suma de las contribuciones)</td>
                            <td className="px-1.5 py-1 text-right tabular-nums">{figure(regression.result.fit.estimate, 2)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </CalcTableContextMenu>
                    <CalcTableContextMenu className={CALC_TABLE_FRAME} readOnly={true}>
                      <table className={cn(CALC_TABLE, "w-full")} aria-label="Valores estimados por la regresión">
                        <thead className={CALC_HEAD}>
                          <tr>
                            <th className={cn(CALC_HEAD_CELL, "text-left")}>Ref</th>
                            <th className={cn(CALC_HEAD_CELL, "text-left")}>Y ({settings.dependent === "PRICE" ? "$" : unit})</th>
                            <th className={cn(CALC_HEAD_CELL, "text-left")}>Y estimado</th>
                            {settings.regression.showResidual ? <th className={cn(CALC_HEAD_CELL, "text-left")}>Residuo</th> : null}
                          </tr>
                        </thead>
                        <tbody>
                          {regression.result.data.rows.map((row) => {
                            const estimate = fitted?.get(String(row.reference));
                            return (
                              <tr key={row.reference} className={CALC_ROW}>
                                <td className="px-1.5 py-1">{row.reference}</td>
                                <td className="px-1.5 py-1 tabular-nums">{figure(row.y, 2)}</td>
                                <td className="px-1.5 py-1 tabular-nums">{estimate ? figure(estimate.fitted, 2) : "—"}</td>
                                {settings.regression.showResidual ? <td className="px-1.5 py-1 tabular-nums">{estimate ? figure(estimate.residual, 2) : "—"}</td> : null}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </CalcTableContextMenu>
                    <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-3">
                      <div>
                        <dt className="text-xs text-muted-foreground">Valor unitario estimado ({unit})</dt>
                        <dd className="tabular-nums">{money(regression.result.unitValue)}</dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">{rent ? "Renta mensual estimada" : "Valor estimado del inmueble"}</dt>
                        <dd className="text-base font-semibold tabular-nums">{money(regression.result.value)}</dd>
                      </div>
                      {calculation.market?.mean !== null && calculation.market ? (
                        <div className="sm:col-span-3">
                          <dt className="text-xs text-muted-foreground">Promedio y mediana homologados del enfoque de mercado ({unit})</dt>
                          <dd className="tabular-nums">{money(calculation.market.mean)} · {money(calculation.market.median)}</dd>
                        </div>
                      ) : null}
                    </dl>
                    <p className="text-xs text-muted-foreground">{STATISTICAL_VALUE_NOTE}</p>
                    {!regression.result.fit.reliable ? (
                      <p className="flex items-center gap-1 text-xs text-highlight-strong">
                        <AlertTriangle className="size-3.5 shrink-0" /> Con {regression.result.fit.n} comparables (se recomiendan más de {RECOMMENDED_REGRESSION_COMPARABLES}) la
                        regresión es poco confiable y muy sensible a errores de captura.
                      </p>
                    ) : null}
                    <SampleSizeAdvice n={regression.result.fit.n} k={regression.result.fit.k} />
                  </div>
                ) : regression && !regression.ok ? (
                  <div className="grid gap-1">
                    <p className="text-sm text-muted-foreground">{regression.reason}</p>
                    <SampleSizeAdvice n={included} k={k} />
                  </div>
                ) : null}
                {settings.regression.showInDictamen && regression && !regression.ok ? <NotPrintedWarning reason={regression.reason} /> : null}
              </div>
            </Part>
          ) : (
            <Part number={3} title="Programación por metas (PM)">
              <div className="grid gap-3">
                <p className="text-xs text-muted-foreground">
                  Con sus propios comparables y criterios; Y es el precio total de oferta. Mínimo de Σ (p + n) con Σ criterio × coeficiente + p − n = precio, coeficientes y
                  desviaciones ≥ 0, sin ordenada al origen, como LINGO. Se resuelve en el servidor (HiGHS) al guardar.
                </p>
                <ExtraTablesControl
                  label="Imprimir también en el dictamen"
                  options={GOAL_TABLE_LABELS}
                  value={settings.goal.printedTables}
                  disabled={readOnly || !settings.goal.showInDictamen}
                  onChange={(printedTables) => setMethod("goal", { printedTables } as Partial<StatisticalMethodSettings>)}
                />
                <SampleSizeAdvice n={goal?.outcome.ok ? goal.outcome.fit.n : included} k={goal?.outcome.ok ? goal.outcome.fit.k : k} />
                {goal?.outcome.ok ? (
                  <div className="grid gap-3 rounded-md border bg-background p-3 text-sm" aria-label="Resultado de la programación por metas">
                    {goalProgrammingWarnings(goal.outcome.fit.n, goal.outcome.fit.k).map((warning) => (
                      <p key={warning} className="flex items-center gap-1 text-xs text-highlight-strong"><AlertTriangle className="size-3.5 shrink-0" /> {warning}</p>
                    ))}
                    <CalcTableContextMenu className={CALC_TABLE_FRAME} readOnly={true}>
                      <table className={cn(CALC_TABLE, "w-full")} aria-label="Tabla de contribución de criterios (programación por metas)">
                        <thead className={CALC_HEAD}>
                          <tr>
                            {["Criterio", "Coeficiente", "Valor sujeto", "Contribución", ""].map((name, index) => <th key={index} className={cn(CALC_HEAD_CELL, "text-left")}>{name}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {goal.outcome.fit.contributions.map((row) => (
                            <tr key={row.name} className={cn(CALC_ROW, !row.contributes && "text-muted-foreground")}>
                              <td className="px-1.5 py-1">{row.name}</td>
                              <td className="px-1.5 py-1 tabular-nums">{significant(row.coefficient)}</td>
                              <td className="px-1.5 py-1 tabular-nums">{significant(row.subjectValue)}</td>
                              <td className="px-1.5 py-1 tabular-nums">{money(row.contribution)}</td>
                              <td className="px-1.5 py-1 text-xs">{row.contributes ? "" : NO_CONTRIBUTION_NOTE}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </CalcTableContextMenu>
                    <CalcTableContextMenu className={CALC_TABLE_FRAME} readOnly={true}>
                      <table className={cn(CALC_TABLE, "w-full")} aria-label="Desviaciones de cada comparable">
                        <thead className={CALC_HEAD}>
                          <tr>
                            {["Ref", "Precio", "Estimado", "p (por debajo)", "n (por encima)", ""].map((name, index) => <th key={index} className={cn(CALC_HEAD_CELL, "text-left")}>{name}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {goal.outcome.fit.deviations.map((row) => (
                            <tr key={row.id} className={cn(CALC_ROW, row.observe && "font-medium")}>
                              <td className="px-1.5 py-1">{row.id}</td>
                              <td className="px-1.5 py-1 tabular-nums">{money(row.observed)}</td>
                              <td className="px-1.5 py-1 tabular-nums">{money(row.fitted)}</td>
                              <td className="px-1.5 py-1 tabular-nums">{money(row.positive)}</td>
                              <td className="px-1.5 py-1 tabular-nums">{money(row.negative)}</td>
                              <td className="px-1.5 py-1 text-xs">{row.observe ? <span className="text-highlight-strong">A observar</span> : ""}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </CalcTableContextMenu>
                    <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-3">
                      <div><dt className="text-xs text-muted-foreground">Suma de desviaciones</dt><dd className="tabular-nums">{money(goal.outcome.fit.objective)}</dd></div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">{rent ? "Renta mensual estimada" : "Valor estimado del inmueble"}</dt>
                        <dd className="text-base font-semibold tabular-nums">{money(goal.outcome.fit.estimate)}</dd>
                      </div>
                    </dl>
                    <p className="text-xs text-muted-foreground">{STATISTICAL_VALUE_NOTE}</p>
                  </div>
                ) : goal ? (
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    {goal.pending ? <Loader2 className="size-3.5 animate-spin" /> : null} {goal.outcome.ok ? null : goal.outcome.reason}
                  </p>
                ) : null}
                {settings.goal.showInDictamen && goal && !goal.outcome.ok && !goal.pending ? <NotPrintedWarning reason={goal.outcome.reason} /> : null}
              </div>
            </Part>
          )}

          <Part
            number={4}
            title="Comparación con el enfoque de mercado"
            aside={(
              <label className="flex items-center gap-1.5 text-xs font-normal">
                <Checkbox
                  checked={showsComparison(draft.settings, method)}
                  disabled={readOnly}
                  onCheckedChange={(checked) => setMethod(method, { showComparison: checked === true })}
                />
                Mostrar en el dictamen
              </label>
            )}
          >
            {comparison.length ? (
              <CalcTableContextMenu className={CALC_TABLE_FRAME} readOnly={true}>
                <table className={cn(CALC_TABLE, "w-full")} aria-label="Comparación de métodos">
                  <thead className={CALC_HEAD}>
                    <tr>
                      <th className={cn(CALC_HEAD_CELL, "text-left")}>Método</th>
                      <th className={cn(CALC_HEAD_CELL, "text-left")}>{rent ? "Renta unitaria" : "Valor unitario"} ({unit})</th>
                      <th className={cn(CALC_HEAD_CELL, "text-left")}>{rent ? "Renta mensual" : "Valor"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {comparison.map((row) => (
                      <tr key={row.method} className={CALC_ROW}>
                        <td className="px-1.5 py-1">{row.method}</td>
                        <td className="px-1.5 py-1 tabular-nums">{money(row.unitValue)}</td>
                        <td className="px-1.5 py-1 tabular-nums">{money(row.value)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CalcTableContextMenu>
            ) : <p className="text-xs text-muted-foreground">Calcula el método para compararlo con la homologación del enfoque de mercado.</p>}
            <p className="text-xs text-muted-foreground">Ningún método se adopta automáticamente: el valor lo concluye el valuador.</p>
          </Part>
        </>
      )}
    </section>
  );
}

const REGRESSION_TABLE_LABELS: Record<RegressionExtraTable, string> = {
  products: "Tabla de sumas y productos",
  statistics: "Estadísticas de la regresión",
  anova: "Análisis de varianza",
  coefficients: "Coeficientes",
  contributions: "Contribución de criterios",
};
const GOAL_TABLE_LABELS: Record<GoalExtraTable, string> = { deviations: "Desviaciones", contributions: "Contribución de criterios" };

/**
 * The technical tables of a method (video 5.3, 21:48): they are always in the
 * calculation memory; marked, they print in the dictamen too, before the
 * conclusion.
 */
function ExtraTablesControl<K extends string>(props: {
  label: string;
  options: Record<K, string>;
  value: K[] | undefined;
  disabled: boolean;
  onChange: (value: K[]) => void;
}) {
  const chosen = new Set(props.value ?? []);
  const keys = Object.keys(props.options) as K[];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" data-extra-tables="">
      <span className="font-medium">{props.label}:</span>
      {keys.map((key) => (
        <label key={key} className="flex items-center gap-1.5">
          <Checkbox
            checked={chosen.has(key)}
            disabled={props.disabled}
            onCheckedChange={(checked) => props.onChange(keys.filter((item) => (item === key ? checked === true : chosen.has(item))))}
          />
          {props.options[key]}
        </label>
      ))}
      <span className="text-muted-foreground">Sin marcar, van solo a la memoria de cálculo; el dictamen lleva una tabla breve y la conclusión.</span>
    </div>
  );
}

/** The appraiser's rule of ten to twenty comparables per criterion, as advice: nothing stops for it. */
function SampleSizeAdvice({ n, k }: { n: number; k: number }) {
  const advice = sampleSizeRecommendation(n, k);
  if (!advice) return null;
  return (
    <p className="rounded-md border border-brand/25 bg-brand/5 p-2 text-xs text-foreground dark:bg-brand/10" data-sample-size-advice="">
      {advice}
    </p>
  );
}
