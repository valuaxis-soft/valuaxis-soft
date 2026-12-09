"use client";

import { Link2, Loader2, Plus } from "lucide-react";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  captureColumnIds,
  captureLinkPlan,
  captureRefColumnId,
  computedColumnIds,
  computedFormulaText,
  conservationCells,
  conservationCostOf,
  conservationTextOf,
  findCaptureTable,
  isCaptureUnlinked,
  normalizeCapture,
  ownTableKind,
  readCapture,
  withNewCaptureRow,
  type CaptureChoice,
  type CaptureKind,
  type ConservationCell,
} from "@/features/valuations/calculation/construction-capture";
import { CONSERVATION_CRITERION_LABELS, CONSERVATION_RATINGS, conservationCriterionOfColumns, conservationPick, constructionTypesLinkedToCosts, costColumnsOf, readConservationWord, type ConservationCriterionDto, type ConservationPick, type CostCalculationDto } from "@/features/valuations/calculation/cost-types";
import type { AppSection, TableContent } from "@/features/valuations/model";
import { ensureTableV2 } from "@/features/valuations/services/table";
import { CalculationLinkBadge } from "../calculation/calculation-link-badge";
import { ConservationRatingSelect } from "../calculation/conservation-rating-select";
import { openValuationPlace } from "../calculation/calculation-precision-control";
import { CalculatedTableProvider, type CalculatedTableLock } from "./calculated-table-context";
import { CellListProvider, type CellLists } from "./cell-list-context";
import { deleteConfirmation } from "./delete-confirm";
import { GoalProgramSolve } from "./goal-program-solve";
import { OwnTableEditor } from "./own-table-editor";
import { TableEditorItem } from "./table-editor";

/**
 * What the capture tables of the construction section need from the
 * workspace: which tables they are, the cost approach as the server holds it
 * (its conservation factors, the types it took in) and how to change the
 * link with it.
 */
export type ConstructionCaptureContextValue = {
  tables: ReadonlyMap<string, CaptureKind>;
  /** The other tables of the construction section: any of them can be linked with the cost approach. */
  linkable: ReadonlySet<string>;
  /** «Vincular con Costos»: the table becomes the capture of the installations. */
  linkInstallations: (tableId: string) => void;
  /** The same for a table that lists the construction types. */
  linkTypes: (tableId: string) => void;
  /** The tables whose conservation is one with the cost approach's. */
  conservation: ReadonlyMap<string, CaptureKind>;
  /** A state of the cost approach's criterion picked in a conservation cell. */
  pickConservation: (cell: ConservationCell, pick: ConservationPick) => void;
  costs: CostCalculationDto | null;
  /** The references of the types left out of the cost approach («Desvincular»), or none («Volver a sincronizar»). */
  setExcludedTypes: (refs: string[]) => Promise<void>;
  /** The capture can be linked and unlinked: the valuation is edited, and is not of machinery. */
  active: boolean;
  /** The capture table of each kind, linked or not, and its section; none when the valuation has no such table. */
  captures: Record<CaptureKind, { table: TableContent; sectionId: string; sectionName: string } | null>;
  /** The tables the cost approach offers to link with, of every section that may hold the capture. */
  choices: Record<CaptureKind, CaptureChoice[]>;
  /** «Vincular con la tabla…» of the cost approach: the table becomes the capture and the cost panel reads it. */
  linkFromCosts: (kind: CaptureKind, tableId: string) => Promise<void>;
  /** The capture table unlinked from the cost approach, or linked again, with «Deshacer». */
  setCaptureLinked: (kind: CaptureKind, tableId: string, linked: boolean) => void;
};

const ConstructionCaptureContext = createContext<ConstructionCaptureContextValue | null>(null);

export const ConstructionCaptureProvider = ConstructionCaptureContext.Provider;

const WORDING: Record<CaptureKind, { add: string; describe: string; removeHint: string }> = {
  types: {
    add: "Tipo de construcción",
    describe: "Cada fila es un tipo de construcción: su tipo, clasificación, calidad, superficie, edad y vida útil entran solos al enfoque de costos, donde solo se capturan sus columnas de costo. Las cifras en gris las calcula el sistema.",
    removeHint: "Esta tabla es la captura de los tipos de construcción del enfoque de costos: oculta sus columnas o su subbloque en lugar de quitarla.",
  },
  installations: {
    add: "Instalación especial",
    describe: "Cada fila es una instalación especial, elemento accesorio u obra complementaria: su descripción, unidad, cantidad, edad, vida útil y mantenimiento entran al enfoque de costos, donde se capturan su valor y sus factores. Las cifras en gris las calcula el sistema.",
    removeHint: "Esta tabla es la captura de las instalaciones especiales del enfoque de costos: oculta sus columnas o su subbloque en lugar de quitarla.",
  },
};

const COST_LINK_LABELS = {
  linked: "Vinculado con Costos",
  unlinked: "Desvinculado de Costos",
  title: { linked: "Vinculado con el enfoque de costos", unlinked: "Desvinculado del enfoque de costos" },
  relink: "Volver a sincronizar",
};

/**
 * Above a construction section that has no capture table (its subbloque was
 * deleted, or the valuation was created without it): the way to put it back,
 * since the types and the installations are captured there. Nothing is
 * captured here.
 */
export function ConstructionCaptureAccess({ section, readOnly, onAdd, elsewhere }: {
  section: AppSection;
  readOnly: boolean;
  onAdd: (kind: CaptureKind) => void;
  /** The capture tables found in another section (INFO TERRENO, video 10.2, 06:22): nothing is missing for them. */
  elsewhere?: ReadonlySet<CaptureKind>;
}) {
  const missing = (["types", "installations"] as const).filter((kind) => !findCaptureTable(section, kind) && !elsewhere?.has(kind));
  if (!missing.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3 text-xs text-muted-foreground" data-capture-access="">
      <p className="min-w-0 flex-1">
        {missing.length === 2
          ? "Esta sección no tiene la tabla de tipos de construcción ni la de instalaciones especiales: son la captura del enfoque de costos."
          : missing[0] === "types"
            ? "Esta sección no tiene la tabla de tipos de construcción: es la captura de los tipos del enfoque de costos."
            : "Esta sección no tiene la tabla de instalaciones especiales: es la captura de las instalaciones del enfoque de costos."}
      </p>
      {!readOnly ? missing.map((kind) => (
        <Button key={kind} type="button" size="sm" variant="outline" onClick={() => onAdd(kind)}>
          <Plus data-icon="inline-start" /> {kind === "types" ? "Tabla de tipos de construcción" : "Tabla de instalaciones especiales"}
        </Button>
      )) : null}
    </div>
  );
}

/**
 * A table of the editor: a capture table of the construction section (video
 * 5.3, «una sola tabla») when the workspace says so, any table otherwise.
 */
export function EditorTable(props: {
  table: TableContent;
  readOnly: boolean;
  onAddColumn: (tableId: string) => void;
  onAddRow: (tableId: string) => void;
  onRemove: (tableId: string) => void;
  onUpdate: (tableId: string, updater: (table: TableContent) => TableContent) => void;
  footer?: ReactNode;
}) {
  const context = useContext(ConstructionCaptureContext);
  const lists = useConservationLists(props.table, context, props.readOnly);
  const kind = context?.tables.get(props.table.id);
  if (context && !kind && context.linkable.has(props.table.id)) {
    return (
      <CellListProvider value={lists}>
        <OwnTableEditor {...props} actions={<LinkWithCosts table={props.table} context={context} readOnly={props.readOnly} />} />
      </CellListProvider>
    );
  }
  // The weights of the goal programming of «Método» are solved from their own table (video 9.15).
  if (ensureTableV2(props.table).schema?.goalProgram === "coefficients") {
    return <OwnTableEditor {...props} actions={<GoalProgramSolve table={props.table} readOnly={props.readOnly} onUpdate={props.onUpdate} />} />;
  }
  if (!context || !kind) return <OwnTableEditor {...props} />;
  return (
    <CellListProvider value={lists}>
      <CaptureTableEditor {...props} kind={kind} context={context} lists={lists} />
    </CellListProvider>
  );
}

/**
 * The list of the conservation cells of a table of the construction section
 * (video 8.16, 06:04: «la conservación aquí debería ir… la misma lista que
 * acá se configura»): the states of the criterion of the cost approach.
 * Picking one writes its name here and its factor in Costos; a cell that says
 * another thing than Costos is marked.
 */
function useConservationLists(table: TableContent, context: ConstructionCaptureContextValue | null, readOnly: boolean): CellLists | null {
  const kind = context?.conservation.get(table.id);
  const costs = context?.costs ?? null;
  const pick = context?.pickConservation;
  return useMemo(() => {
    if (!kind || !costs || !pick || isCaptureUnlinked(table)) return null;
    const columns = costColumnsOf(costs.columns);
    const criterion = conservationCriterionOfColumns(kind === "types" ? columns.constructions : columns.installations);
    const excluded = new Set((columns.excludedTypes ?? []).map((ref) => ref.trim().toLowerCase()));
    const cells = new Map(conservationCells(table, kind).map((cell) => [`${cell.rowId}:${cell.columnId}`, cell]));
    return {
      columns: new Set([...cells.values()].map((cell) => cell.columnId)),
      of: (rowId, columnId) => {
        const cell = cells.get(`${rowId}:${columnId}`);
        if (!cell || (kind === "types" && excluded.has(cell.ref.trim().toLowerCase()))) return null;
        const cost = conservationCostOf(kind, cell.ref, costs);
        const written = readConservationWord(cell.text, criterion, cost ?? null);
        const same = !cost || cell.text.trim() === "" || cell.text.trim() === "—" || conservationTextOf(kind, cell.ref, costs) === cell.text || (written !== null && written.conservation === cost.conservation);
        return {
          control: (
            <ConservationRatingSelect
              wordsOnly
              value={criterion.kind === "ROSS_HEIDECKE" ? String(cost?.conservationRating ?? "") : written?.conservationState ?? ""}
              criterion={criterion}
              disabled={readOnly}
              label={`Estado de conservación de ${cell.ref}: la lista del criterio de Costos`}
              onChange={(value) => pick(cell, conservationPick(criterion, value))}
            />
          ),
          warning: same ? null : conservationWarning(cell.text, cell.ref, conservationTextOf(kind, cell.ref, costs), criterion),
        };
      },
    };
  }, [table, kind, costs, pick, readOnly]);
}

/**
 * Why a conservation cell is yellow (video 9.3, 01:11: «sale en amarillo, no
 * sé por qué… ah, porque son otros criterios»): what Costos has for it, and
 * whether what is written is one of the states of the criterion Costos rates by.
 */
export function conservationWarning(written: string, ref: string, inCosts: string, criterion: ConservationCriterionDto): string {
  const name = criterion.kind === "PROPIO" && criterion.name.trim() ? criterion.name.trim() : CONSERVATION_CRITERION_LABELS[criterion.kind];
  const states = [...new Set(criterion.kind === "ROSS_HEIDECKE" ? CONSERVATION_RATINGS.map((item) => item.state) : criterion.options.map((option) => option.label))];
  const known = readConservationWord(written, criterion, null) !== null;
  return [
    `Aquí dice «${written.trim()}» y en Costos la ${ref} está como «${inCosts}», que es lo que se calcula.`,
    known ? "" : `«${written.trim()}» no es un estado del criterio de Costos (${name}: ${states.join(", ")}).`,
    "Para dejarlos iguales, elige el estado en la flecha de la celda.",
  ].filter(Boolean).join(" ");
}

/**
 * «Vincular con Costos» on any table of the construction section (video 7.4,
 * 21:53: his installations were in a «Tabla configurable» of his own and the
 * cost approach did not take them). It says which columns it takes by their
 * headers, which ones the system writes and what the cost approach had, and
 * asks before linking.
 */
function LinkWithCosts({ table, context, readOnly }: { table: TableContent; context: ConstructionCaptureContextValue; readOnly: boolean }) {
  const types = ownTableKind(table) === "types";
  const link = () => {
    if (!confirmCaptureLink(table, types ? "types" : "installations", context)) return;
    if (types) context.linkTypes(table.id);
    else context.linkInstallations(table.id);
  };
  return (
    <Button type="button" size="sm" variant="outline" disabled={readOnly || !context.costs} title={types ? "Usar esta tabla como la captura de los tipos de construcción del enfoque de costos" : "Usar esta tabla como la captura de las instalaciones especiales del enfoque de costos"} onClick={link} data-capture-link={table.id}>
      <Link2 data-icon="inline-start" /> Vincular con Costos
    </Button>
  );
}

/**
 * What linking a table with Costos takes and changes, asked before (from
 * the table and from the cost approach alike): the columns it takes by
 * their headers, the ones the system writes and what Costos had. False when
 * the table cannot be linked (said) or the appraiser says no.
 */
function confirmCaptureLink(table: TableContent, kind: CaptureKind, context: ConstructionCaptureContextValue): boolean {
  const plan = captureLinkPlan(table, kind);
  if (!plan.ok) {
    window.alert(plan.reason);
    return false;
  }
  const taken = `Columnas que se toman: ${plan.taken.map((item) => (item.header === item.field ? item.header : `${item.header} → ${item.field}`)).join(", ")}.`;
  const computed = plan.computed.length ? [`Columnas que escribe el sistema (se reemplaza lo que tengan): ${plan.computed.join(", ")}.`] : [];
  if (kind === "types") {
    const listed = new Set(conservationCells(table, "types").map((cell) => cell.ref.trim().toLowerCase()));
    const gone = (context.costs?.types ?? []).filter((type) => !listed.has(type.ref.trim().toLowerCase())).map((type) => type.ref);
    return window.confirm([
      `¿Vincular «${table.title.trim() || "esta tabla"}» con Costos como la tabla de tipos de construcción?`,
      "",
      taken,
      ...computed,
      "Los tipos con la misma referencia conservan su valor unitario y sus factores de Costos; lo que diga esta tabla (descripción, superficie, edad, vida útil) es lo que toma Costos.",
      ...(gone.length ? [`Salen de Costos, porque esta tabla no los tiene: ${gone.join(", ")}.`] : []),
    ].join("\n"));
  }
  const before = context.costs?.installations.length ?? 0;
  const current = findCaptureTableId(context);
  return window.confirm([
    `¿Vincular «${table.title.trim() || "esta tabla"}» con Costos como la tabla de instalaciones especiales?`,
    "",
    taken,
    ...(plan.addsRef ? ["Se agrega una columna # con el número de cada instalación."] : []),
    ...computed,
    `Sus ${plan.rows === 1 ? "1 instalación" : `${plan.rows} instalaciones`} reemplazan ${before === 1 ? "la 1 que tiene" : `las ${before} que tiene`} Costos; las de igual número conservan su valor unitario y sus factores.`,
    ...(current && current !== table.id ? ["La tabla de instalaciones que estaba vinculada queda como tabla tuya, desvinculada."] : []),
  ].join("\n"));
}

const COST_LINK_WORDING: Record<CaptureKind, { link: string; other: string; none: string; picked: string }> = {
  types: {
    link: "Vincular con la tabla de construcciones",
    other: "Vincular con otra tabla de construcciones",
    none: "Ninguna tabla del avalúo lista tipos de construcción. Agrega una con Ref., Tipo, Clasificación, Calidad, Edad, VUT y Superficie (en INF. CONSTRUCCIÓN o en otra sección) o usa «+ Construcción».",
    picked: "Sus tipos entran a B) con su referencia, descripción, superficie, edad y vida útil; aquí capturas sus columnas de costo.",
  },
  installations: {
    link: "Vincular con la tabla de instalaciones especiales, elementos accesorios y obras complementarias",
    other: "Vincular con otra tabla de instalaciones especiales, elementos accesorios y obras complementarias",
    none: "Ninguna tabla del avalúo lista instalaciones especiales (necesita al menos una columna «Descripción»). Agrégala en la sección que quieras o usa «Agregar apartado de instalaciones…».",
    picked: "Sus renglones entran a C) con su descripción, unidad, cantidad, edad y vida útil; aquí capturas su valor y sus factores.",
  },
};

/**
 * In B) and C) of the cost approach (video 10.5, 00:50: «si no lo detecta de
 * inicio… aquí debe de aparecer el botón… de vincular con la tabla de
 * construcciones»): the table the calculation is linked with, with the same
 * «Vinculado con Costos» the table shows (and «Desvincular», undone with
 * «Deshacer»), and the way to link it with a table of any section when it
 * has none or another one is wanted. Linking is the table's «Vincular con
 * Costos»: the calculation takes its rows.
 */
export function CostCaptureLink({ kind, readOnly }: { kind: CaptureKind; readOnly: boolean }) {
  const context = useContext(ConstructionCaptureContext);
  const [busy, setBusy] = useState(false);
  // A concluded valuation (or one of machinery) has nothing to link: Costos shows what it holds.
  if (!context?.costs || !context.active) return null;
  const capture = context.captures[kind];
  const linked = capture !== null && !isCaptureUnlinked(capture.table);
  const choices = context.choices[kind].filter((choice) => !(linked && choice.id === capture?.table.id));
  const wording = COST_LINK_WORDING[kind];
  const pick = async (choice: CaptureChoice) => {
    const relinking = capture?.table.id === choice.id;
    if (!relinking && !confirmCaptureLink(choice.table, kind, context)) return;
    setBusy(true);
    try {
      await context.linkFromCosts(kind, choice.id);
    } finally {
      setBusy(false);
    }
  };
  const where = capture ? [{
    label: `${capture.sectionName} › ${capture.table.title.trim() || "Tabla sin título"}`,
    detail: "La tabla con la que está vinculado este cálculo: lo que escribas en ella llega aquí y lo de aquí se escribe allá.",
    onOpen: () => openValuationPlace({ sectionId: capture.sectionId, selector: `[data-table-editor="${window.CSS.escape(capture.table.id)}"]` }),
  }] : [];
  return (
    <span className="inline-flex flex-wrap items-center gap-2" data-cost-link={kind}>
      {capture && linked ? (
        <CaptureLinkBadge
          kind={kind}
          table={capture.table}
          context={context}
          readOnly={readOnly}
          places={where}
          onUnlinkTable={() => context.setCaptureLinked(kind, capture.table.id, false)}
          onRelinkTable={() => context.setCaptureLinked(kind, capture.table.id, true)}
        />
      ) : null}
      {!linked || choices.length ? (
        <Popover>
          <PopoverTrigger
            render={(
              <Button type="button" size="sm" variant={linked ? "ghost" : "outline"} disabled={readOnly || busy} data-cost-link-pick={kind}>
                {busy ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Link2 data-icon="inline-start" />} {linked ? wording.other : wording.link}
              </Button>
            )}
          />
          <PopoverContent align="start" className="grid w-96 gap-2 p-3 text-xs">
            <p className="text-sm font-medium">{linked ? wording.other : wording.link}</p>
            {choices.length ? (
              <>
                <p className="text-muted-foreground">Elige la tabla. {wording.picked}</p>
                <div className="grid max-h-72 gap-1 overflow-y-auto">
                  {choices.map((choice) => (
                    <Button
                      key={choice.id}
                      type="button"
                      variant="ghost"
                      className="h-auto justify-start whitespace-normal px-2 py-1.5 text-left"
                      data-capture-link-choice={choice.id}
                      onClick={() => void pick(choice)}
                    >
                      <span className="grid gap-0.5">
                        <span className="font-medium">{choice.title}</span>
                        <span className="text-muted-foreground">{choice.place}</span>
                      </span>
                    </Button>
                  ))}
                </div>
              </>
            ) : <p className="text-muted-foreground">{wording.none}</p>}
          </PopoverContent>
        </Popover>
      ) : null}
    </span>
  );
}

const findCaptureTableId = (context: ConstructionCaptureContextValue) => [...context.tables].find(([, kind]) => kind === "installations")?.[0] ?? null;

/** Under the table, how many cells are yellow and why, without pointing at each one. */
function ConservationWarnings({ lists, table }: { lists: CellLists | null; table: TableContent }) {
  const warnings = lists ? ensureTableV2(table).rows.flatMap((row) => [...lists.columns].flatMap((columnId) => lists.of(row.id, columnId)?.warning ?? [])) : [];
  if (!warnings.length) return null;
  return (
    <p className="mt-2 rounded-md border border-amber-400 bg-amber-50 px-2 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" role="note" data-conservation-warnings={warnings.length}>
      {warnings.length === 1 ? "1 celda de Conservación está en amarillo: " : `${warnings.length} celdas de Conservación están en amarillo: `}
      su estado no es el que tiene el enfoque de costos. El cálculo usa el de Costos; elige el estado en la flecha de la celda para dejarlos iguales.
    </p>
  );
}

/**
 * The construction types (or the special installations) as one table of
 * the dictamen, edited as any table and saved as the capture of the cost
 * approach: «+ Tipo de construcción» adds a row with the next reference, the
 * right click inserts, duplicates, moves and deletes rows, and the figures
 * of the system (VUR, unit value) are locked in gray.
 */
function CaptureTableEditor({ table, kind, context, lists, readOnly, onAddColumn, onRemove, onUpdate, footer }: {
  lists: CellLists | null;
  table: TableContent;
  kind: CaptureKind;
  context: ConstructionCaptureContextValue;
  readOnly: boolean;
  onAddColumn: (tableId: string) => void;
  onRemove: (tableId: string) => void;
  onUpdate: (tableId: string, updater: (table: TableContent) => TableContent) => void;
  footer?: ReactNode;
}) {
  const wording = WORDING[kind];
  const linked = !isCaptureUnlinked(table);
  const { costs } = context;
  const lock = useMemo<CalculatedTableLock | null>(() => {
    if (!linked) return null;
    const computed = new Set(computedColumnIds(table));
    const keys = new Set(captureColumnIds(table));
    const saved = new Set(readCapture(table, kind, null).flatMap(({ rowId, item }) => {
      const onServer = kind === "types"
        ? costs?.types.some((type) => type.ref.trim().toLowerCase() === item.ref.trim().toLowerCase())
        : costs?.installations.some((row) => row.ref.trim().toLowerCase() === item.ref.trim().toLowerCase());
      return onServer ? [rowId] : [];
    }));
    const refOf = (rowId: string) => readCapture(table, kind, null).find((entry) => entry.rowId === rowId)?.item.ref;
    return {
      row: () => true,
      column: (columnId) => computed.has(columnId),
      capture: {
        keyColumn: (columnId) => keys.has(columnId),
        rowRemoval: (rowId) => (saved.has(rowId) ? deleteConfirmation(kind === "types" ? "constructionType" : "installation", refOf(rowId)) : null),
        removeHint: wording.removeHint,
        refColumn: (columnId) => columnId === captureRefColumnId(table),
        refProblem: (rowId, ref) => {
          const key = ref.trim().toLowerCase();
          const taken = key !== "" && readCapture(table, kind, null).some((entry) => entry.rowId !== rowId && entry.item.ref.trim().toLowerCase() === key);
          return taken ? `Ya hay ${kind === "types" ? "un tipo" : "una instalación"} con la referencia «${ref.trim()}». Escribe otra: las referencias no se repiten.` : null;
        },
        formula: (rowId, columnId) => computedFormulaText(table, rowId, columnId),
      },
    };
  }, [costs, kind, linked, table, wording.removeHint]);

  // Every edit leaves the table as the capture keeps it: references, VUR, conservation.
  const edit = (tableId: string, change: (current: TableContent) => TableContent) =>
    onUpdate(tableId, (current) => {
      const next = change(current);
      return isCaptureUnlinked(next) ? next : normalizeCapture(next, costs);
    });
  const addRow = () => {
    const { columnId } = withNewCaptureRow(table);
    onUpdate(table.id, (current) => withNewCaptureRow(current).table);
    // The new row's first datum takes the focus, to be written at once.
    window.setTimeout(() => {
      const column = columnId ? `[data-column-id="${window.CSS.escape(columnId)}"]` : "";
      const inputs = document.querySelectorAll<HTMLInputElement>(`input[data-table-cell="${window.CSS.escape(table.id)}"]${column}`);
      inputs[inputs.length - 1]?.focus();
    }, 80);
  };

  return (
    <CalculatedTableProvider value={lock}>
      <div className="min-w-0" data-capture-table={kind}>
        <TableEditorItem
          table={table}
          readOnly={readOnly}
          onAddColumn={onAddColumn}
          onAddRow={addRow}
          onRemove={onRemove}
          onUpdate={edit}
          actions={(
            <CaptureLinkBadge
              kind={kind}
              table={table}
              context={context}
              readOnly={readOnly}
              onUnlinkTable={() => context.setCaptureLinked(kind, table.id, false)}
              onRelinkTable={() => context.setCaptureLinked(kind, table.id, true)}
            />
          )}
          footer={(
            <>
              {footer}
              <ConservationWarnings lists={lists} table={table} />
              <div className="mt-2 flex flex-wrap items-center gap-3" data-capture-footer="">
                {!readOnly ? (
                  <Button type="button" size="sm" variant="outline" onClick={addRow} data-capture-add={kind}>
                    <Plus data-icon="inline-start" /> {wording.add}
                  </Button>
                ) : null}
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                  {linked ? wording.describe : "Desvinculada: lo que escribas aquí no entra al enfoque de costos ni el enfoque de costos escribe aquí."}
                </p>
              </div>
            </>
          )}
        />
      </div>
    </CalculatedTableProvider>
  );
}

/**
 * «Vinculado con Costos» on the table. For the types, «Desvincular» takes
 * every type out of the cost approach (they stay described here); for the
 * installations it leaves the table as the appraiser's own, and the cost
 * approach keeps what it has.
 */
/** The tables of the cost approach a capture table of the construction section feeds, as the «Vinculado» popover lists them. */
const COST_PLACES: Record<CaptureKind, Array<{ label: string; detail: string; table: string }>> = {
  types: [
    { label: "Enfoque de costos › B) Construcciones", detail: "Tipos de construcción: referencia, descripción, superficie, edad y vida útil vienen de aquí; Cons. y los factores se capturan allá.", table: "tabla-construcciones-tipos" },
    { label: "Enfoque de costos › B) Valor de las construcciones", detail: "El valor unitario de reposición nuevo se captura allá y se muestra aquí.", table: "tabla-construcciones-valores" },
  ],
  installations: [
    { label: "Enfoque de costos › C) Instalaciones especiales", detail: "Descripción, unidad, cantidad, edad y vida útil vienen de aquí; la conservación (Cons.) y los factores se capturan allá y se muestran aquí.", table: "tabla-instalaciones-partidas" },
    { label: "Enfoque de costos › C) Valor de las instalaciones", detail: "El valor unitario de reposición nuevo se captura allá.", table: "tabla-instalaciones-valores" },
  ],
};

const costPlaces = (kind: CaptureKind) => COST_PLACES[kind].map((place) => ({
  label: place.label,
  detail: place.detail,
  onOpen: () => openValuationPlace({ sectionKey: "COSTOS", selector: `[data-generated-table$="-${place.table}" i]` }),
}));

function CaptureLinkBadge({ kind, table, context, readOnly, places = costPlaces(kind), onUnlinkTable, onRelinkTable }: {
  kind: CaptureKind;
  table: TableContent;
  context: ConstructionCaptureContextValue;
  readOnly: boolean;
  /** Where what is linked appears: the tables of Costos, seen from the table; the table, seen from Costos. */
  places?: Array<{ label: string; detail?: string; onOpen: () => void }>;
  onUnlinkTable: () => void;
  onRelinkTable: () => void;
}) {
  const { costs } = context;
  if (kind === "installations") {
    const linked = !isCaptureUnlinked(table);
    return (
      <CalculationLinkBadge
        linked={linked}
        labels={COST_LINK_LABELS}
        description={linked
          ? "Lo que escribas en esta tabla (descripción, unidad, cantidad, edad, vida útil y mantenimiento) entra al enfoque de costos, y lo que cambies allá se escribe aquí. Al desvincularla, la tabla queda como tuya y el enfoque de costos conserva lo que tiene."
          : "La tabla es tuya: lo que escribas aquí no entra al enfoque de costos. Al volver a sincronizar, cada instalación de costos llena su fila y las filas nuevas entran a costos."}
        readOnly={readOnly}
        places={places}
        onUnlink={() => {
          if (window.confirm("¿Desvincular la tabla del enfoque de costos? Lo que escribas en ella ya no entrará a costos; costos conserva las instalaciones que tiene.")) onUnlinkTable();
        }}
        onRelink={onRelinkTable}
      />
    );
  }
  if (!costs) return null;
  const columns = costColumnsOf(costs.columns);
  const types = readCapture(table, "types", null).map(({ item }) => item);
  const linked = constructionTypesLinkedToCosts(types, columns);
  const named = types.map((type) => type.ref.trim()).filter(Boolean);
  return (
    <CalculationLinkBadge
      linked={linked}
      labels={COST_LINK_LABELS}
      description={linked
        ? "Cada tipo entra solo al enfoque de costos con su referencia, descripción, clasificación, calidad, superficie, edad y vida útil; ahí solo se capturan sus columnas de costo. Al cambiar un tipo aquí, el cálculo se rehace."
        : "Los tipos no entran solos al enfoque de costos. Los que ya tienen renglón ahí lo conservan y siguen leyendo sus datos de esta tabla; los demás vuelven con «+ Construcción» o al sincronizar."}
      notice={costs.configured ? undefined : "El enfoque de costos aún no se ha capturado: el vínculo se podrá soltar cuando exista."}
      readOnly={readOnly}
      places={places}
      disabled={!named.length}
      onUnlink={() => {
        if (window.confirm("¿Desvincular los tipos del enfoque de costos? Dejarán de entrar solos; los que ya tienen renglón ahí lo conservan y vuelven con «+ Construcción».")) void context.setExcludedTypes(named);
      }}
      onRelink={() => void context.setExcludedTypes([])}
    />
  );
}
