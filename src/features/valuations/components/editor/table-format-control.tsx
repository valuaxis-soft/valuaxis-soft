"use client";

import { Merge, Settings2, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DEFAULT_TABLE_TITLE,
  TABLE_DECIMALS_MAX,
  TABLE_INDENT_MAX,
  TABLE_ROW_HEIGHT_PX,
  TABLE_SPACING_MAX,
  canGroupTableHeaders,
  getDisplayColumns,
  groupTableHeaders,
  headerGroupColumns,
  setHeaderGroupRange,
  setTableCaptionShown,
  setTableDecimals,
  alignTable,
  setTablePrintLayout,
  setTableStartsOnNewPage,
  setTableWidthMode,
  tableDecimals,
  tablePrintLayout,
  tableStartsOnNewPage,
  ungroupTableHeaders,
  type TableAlign,
  type TableFrame,
  type TableRowHeight,
  type TableV2,
} from "@/features/valuations/services/table";
import {
  DEFAULT_CUSTOM_ROW_HEIGHT,
  FRAME_OPTIONS,
  ROW_HEIGHT_OPTIONS,
  RULE_OPTIONS,
} from "@/features/valuations/services/table-line-format";
import { countScopeTables, tableDocumentFormat } from "@/features/valuations/services/table-format-scope";
import { PageBreakControl } from "./structural-actions";
import { columnLetter } from "@/features/valuations/services/formula-references";
import { useTableFormatScope } from "./table-format-scope-context";

/**
 * How the table prints: as wide as the page or as its content, its decimals,
 * its title shown or not, the room before and after it, its indent and where
 * it sits (video 5.3 and 5.7), and a double header (one title over several
 * columns, as merging the cells above them). The same for every table, the
 * ones the calculation writes (`generated`) too: their double headers are kept
 * in their layout, and their decimals are those of their figures. Heights of
 * the titles and the rows, frame and lines too, which can be given to every
 * table of the section or of the document (videos 9.2 and 9.3).
 */
export function TableFormatControl({
  table,
  readOnly,
  onChange,
  generated = false,
  open,
  onOpenChange,
}: {
  table: TableV2;
  readOnly: boolean;
  onChange: (updater: (table: TableV2) => TableV2) => void;
  generated?: boolean;
  /** Opened from outside too: "Formato de la tabla…" of the right click on a cell, a header or the title. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const columns = getDisplayColumns(table);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [title, setTitle] = useState("");
  const groups = table.schema?.headerGroups ?? [];
  const print = tablePrintLayout(table);
  // A table still named as the editor created it prints no title whatever this says.
  const untitled = !table.title.trim() || table.title.trim() === DEFAULT_TABLE_TITLE;
  const groupable = canGroupTableHeaders(table) && columns.length > 1;
  const fromId = columns.some((column) => column.id === from) ? from : columns[0]?.id ?? "";
  const toId = columns.some((column) => column.id === to) ? to : columns[Math.min(1, columns.length - 1)]?.id ?? "";
  const label = (columnId: string) => {
    const index = columns.findIndex((column) => column.id === columnId);
    return `${columnLetter(index)} · ${columns[index]?.name.trim() || "Sin título"}`;
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange ? (next) => onOpenChange(next) : undefined}>
      {/* A gear with its name, where the appraiser looks for it (video 7.3, 00:00: the ⅄ alone was not found). */}
      <PopoverTrigger
        render={
          <Button type="button" size="sm" variant="outline" aria-label="Formato de la tabla" title="Formato de la tabla: título, ancho, espacio, sangría, alto de títulos y filas, marco, líneas, decimales y encabezado doble" disabled={readOnly} data-table-format="">
            <Settings2 data-icon="inline-start" />
            Formato de la tabla
          </Button>
        }
      />
      <PopoverContent align="end" className="grid max-h-[min(80vh,640px)] w-80 gap-4 overflow-y-auto p-3">
        <Field orientation="horizontal">
          <Checkbox
            id={`table-caption-${table.id}`}
            checked={table.schema?.hideCaption !== true}
            onCheckedChange={(checked) => onChange((current) => setTableCaptionShown(current, checked === true))}
          />
          <div className="grid gap-1">
            <FieldLabel htmlFor={`table-caption-${table.id}`}>Mostrar el título en el dictamen</FieldLabel>
            <FieldDescription>
              {untitled
                ? "Ponle un nombre a la tabla para imprimirlo arriba de ella."
                : `«${table.title.trim()}» se imprime arriba de la tabla. Sin marcar, solo la nombra en el editor (para importarla o buscarla).`}
            </FieldDescription>
          </div>
        </Field>

        <Field className="gap-1.5">
          <FieldLabel htmlFor={`table-width-${table.id}`}>Ancho de la tabla</FieldLabel>
          <NativeSelect
            id={`table-width-${table.id}`}
            className="w-full"
            value={table.schema?.widthMode === "content" ? "content" : "page"}
            onChange={(event) => onChange((current) => setTableWidthMode(current, event.target.value === "content" ? "content" : "page"))}
          >
            <NativeSelectOption value="page">Ajustar a la página</NativeSelectOption>
            <NativeSelectOption value="content">Ajustar al contenido</NativeSelectOption>
          </NativeSelect>
        </Field>

        <TableLinesFields table={table} generated={generated} onChange={onChange} />

        <div className="grid grid-cols-2 gap-2">
          <PixelField
            id={`table-spacing-before-${table.id}`}
            label="Espacio antes"
            value={print.spacingBefore ?? 0}
            max={TABLE_SPACING_MAX}
            onChange={(value) => onChange((current) => setTablePrintLayout(current, { spacingBefore: value }))}
          />
          <PixelField
            id={`table-spacing-after-${table.id}`}
            label="Espacio después"
            value={print.spacingAfter ?? 0}
            max={TABLE_SPACING_MAX}
            onChange={(value) => onChange((current) => setTablePrintLayout(current, { spacingAfter: value }))}
          />
          <PixelField
            id={`table-indent-${table.id}`}
            label="Sangría"
            value={print.indent ?? 0}
            max={TABLE_INDENT_MAX}
            onChange={(value) => onChange((current) => setTablePrintLayout(current, { indent: value }))}
          />
          <Field className="gap-1">
            <FieldLabel className="text-xs" htmlFor={`table-align-${table.id}`}>Alineación</FieldLabel>
            <NativeSelect
              id={`table-align-${table.id}`}
              className="w-full"
              value={print.align ?? "left"}
              onChange={(event) => onChange((current) => alignTable(current, event.target.value as TableAlign))}
            >
              <NativeSelectOption value="left">Izquierda</NativeSelectOption>
              <NativeSelectOption value="center">Centro</NativeSelectOption>
              <NativeSelectOption value="right">Derecha</NativeSelectOption>
            </NativeSelect>
          </Field>
          <FieldDescription className="col-span-2">
            En puntos de la página (px). La sangría recorre la tabla desde el margen izquierdo. Al alinear al centro o a la derecha, la tabla se ajusta a su contenido para que la alineación se vea.
          </FieldDescription>
        </div>

        <Field className="gap-1.5">
          <FieldLabel htmlFor={`table-decimals-${table.id}`}>Decimales</FieldLabel>
          <NativeSelect
            id={`table-decimals-${table.id}`}
            className="w-full"
            value={tableDecimals(table) === undefined ? "auto" : String(tableDecimals(table))}
            onChange={(event) => onChange((current) => setTableDecimals(current, event.target.value === "auto" ? null : Number(event.target.value)))}
          >
            <NativeSelectOption value="auto">{generated ? "Automático (según el cálculo)" : "Automático (según la fórmula)"}</NativeSelectOption>
            {Array.from({ length: TABLE_DECIMALS_MAX + 1 }, (_, decimals) => (
              <NativeSelectOption key={decimals} value={String(decimals)}>{decimals === 0 ? "Sin decimales" : `${decimals} ${decimals === 1 ? "decimal" : "decimales"}`}</NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>
            {generated
              ? "Con cuántos decimales se imprimen las cifras con decimales, montos y porcentajes de esta tabla. El cálculo conserva sus valores completos; las claves, edades y conteos quedan como están."
              : "Con cuántos decimales se muestran los resultados de las fórmulas de esta tabla, aquí y en el dictamen. Una celda con formato propio lo conserva."}
          </FieldDescription>
        </Field>

        {groupable ? (
          <div className="grid gap-2">
            <p className="text-sm font-medium">Encabezado doble</p>
            <p className="text-xs text-muted-foreground">Un título de grupo sobre varias columnas, como combinar las celdas del encabezado.</p>
            {/* Each double header with the columns it spans, changed here without taking it off and combining again (video 8.13, 22:46). */}
            {groups.length ? (
              <ul className="grid gap-2 text-sm" aria-label="Encabezados dobles de la tabla">
                {groups.map((group) => {
                  const spanned = headerGroupColumns(table, group.id);
                  if (!spanned.length) return null;
                  const first = spanned[0];
                  const last = spanned.at(-1)!;
                  return (
                    <li key={group.id} className="grid gap-1.5 rounded-md border px-2 py-1.5" data-header-group-range={group.id}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-medium">{group.title}</span>
                        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Separar el grupo ${group.title}`} title="Quitar el encabezado doble" onClick={() => onChange((current) => ungroupTableHeaders(current, group.id))}>
                          <Trash2 />
                        </Button>
                      </span>
                      <span className="grid grid-cols-2 gap-2">
                        <Field className="gap-1">
                          <FieldLabel className="text-xs" htmlFor={`group-${group.id}-from`}>De la columna</FieldLabel>
                          <NativeSelect id={`group-${group.id}-from`} className="w-full" value={first} onChange={(event) => onChange((current) => setHeaderGroupRange(current, group.id, event.target.value, last))}>
                            {columns.map((column) => <NativeSelectOption key={column.id} value={column.id}>{label(column.id)}</NativeSelectOption>)}
                          </NativeSelect>
                        </Field>
                        <Field className="gap-1">
                          <FieldLabel className="text-xs" htmlFor={`group-${group.id}-to`}>A la columna</FieldLabel>
                          <NativeSelect id={`group-${group.id}-to`} className="w-full" value={last} onChange={(event) => onChange((current) => setHeaderGroupRange(current, group.id, first, event.target.value))}>
                            {columns.map((column) => <NativeSelectOption key={column.id} value={column.id}>{label(column.id)}</NativeSelectOption>)}
                          </NativeSelect>
                        </Field>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {groups.length ? <p className="text-xs font-medium">Otro encabezado doble</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <Field className="gap-1">
                <FieldLabel className="text-xs" htmlFor={`group-from-${table.id}`}>De la columna</FieldLabel>
                <NativeSelect id={`group-from-${table.id}`} className="w-full" value={fromId} onChange={(event) => setFrom(event.target.value)}>
                  {columns.map((column) => <NativeSelectOption key={column.id} value={column.id}>{label(column.id)}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
              <Field className="gap-1">
                <FieldLabel className="text-xs" htmlFor={`group-to-${table.id}`}>A la columna</FieldLabel>
                <NativeSelect id={`group-to-${table.id}`} className="w-full" value={toId} onChange={(event) => setTo(event.target.value)}>
                  {columns.map((column) => <NativeSelectOption key={column.id} value={column.id}>{label(column.id)}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
            </div>
            <Input aria-label="Título del grupo" placeholder="Título del grupo" value={title} onChange={(event) => setTitle(event.target.value)} />
            <Button
              type="button"
              size="sm"
              disabled={!title.trim() || !fromId || !toId}
              onClick={() => {
                onChange((current) => groupTableHeaders(current, fromId, toId, title));
                setTitle("");
              }}
            >
              <Merge data-icon="inline-start" />
              Combinar encabezados
            </Button>
          </div>
        ) : (
          <FieldDescription>El encabezado de esta tabla sigue su propio formato.</FieldDescription>
        )}

      </PopoverContent>
    </Popover>
  );
}

/** Heights, frame and lines, and giving them to the other tables. */
function TableLinesFields({ table, generated, onChange }: { table: TableV2; generated: boolean; onChange: (updater: (table: TableV2) => TableV2) => void }) {
  const print = tablePrintLayout(table);
  const scope = useTableFormatScope();
  // Short, so the list does not cut it («Automático (d‹», video 9.10, 00:02); what it means goes in its tooltip.
  const own = generated ? "Automático: como lo imprime el cálculo" : "Automático: como se imprime siempre";
  const frameId = useId();
  const rulesId = useId();
  const frameHeaderId = useId();
  const applyTo = (target: "section" | "document") => {
    if (!scope) return;
    scope.apply(table.id, target, tableDocumentFormat(table));
    const count = countScopeTables(scope.sections, table.id, target);
    toast.success(`Alto, ancho, marco y líneas aplicados a ${count} ${count === 1 ? "tabla" : "tablas"} ${target === "section" ? "de la sección" : "del documento"}.`, { description: "Se deshace con Ctrl+Z." });
  };
  return (
    <div className="grid grid-cols-2 gap-2" data-table-lines="">
      <RowHeightField label="Alto de títulos" automatic={own} value={print.headerHeight} onChange={(headerHeight) => onChange((current) => setTablePrintLayout(current, { headerHeight }))} />
      <RowHeightField label="Alto de filas" automatic={own} value={print.rowHeight} onChange={(rowHeight) => onChange((current) => setTablePrintLayout(current, { rowHeight }))} />
      <Field className="gap-1">
        <FieldLabel className="text-xs" htmlFor={frameId}>Marco de la tabla</FieldLabel>
        <NativeSelect id={frameId} className="w-full" title="Automático: el «Marco de las tablas» de Formato del documento (Carátula)" value={print.frame ?? "auto"} onChange={(event) => onChange((current) => setTablePrintLayout(current, { frame: event.target.value === "auto" ? null : (event.target.value as TableFrame) }))}>
          <NativeSelectOption value="auto">Del documento</NativeSelectOption>
          {FRAME_OPTIONS.map((option) => <NativeSelectOption key={option.value} value={option.value}>{option.label}</NativeSelectOption>)}
        </NativeSelect>
      </Field>
      <Field orientation="horizontal" className="col-span-2 gap-2">
        <Checkbox
          id={frameHeaderId}
          checked={print.frameHeader === true}
          disabled={print.frame === "none"}
          onCheckedChange={(checked) => onChange((current) => setTablePrintLayout(current, { frameHeader: checked === true ? true : null }))}
        />
        <FieldLabel className="text-xs font-normal" htmlFor={frameHeaderId}>
          Encerrar también los títulos de las columnas en el marco
        </FieldLabel>
      </Field>
      <Field className="gap-1">
        <FieldLabel className="text-xs" htmlFor={rulesId}>Líneas entre filas</FieldLabel>
        <NativeSelect id={rulesId} className="w-full" value={print.rules ?? "auto"} onChange={(event) => onChange((current) => setTablePrintLayout(current, { rules: event.target.value === "auto" ? null : (event.target.value as TableFrame) }))}>
          <NativeSelectOption value="auto">Automático</NativeSelectOption>
          {RULE_OPTIONS.map((option) => <NativeSelectOption key={option.value} value={option.value}>{option.label}</NativeSelectOption>)}
        </NativeSelect>
      </Field>
      <FieldDescription className="col-span-2">
        «Compacto» deja la tabla tan delgada como las del enfoque de ingresos. Con «Otro valor» escribes el alto en puntos de la página (px); una fila con más texto crece lo que necesita.
      </FieldDescription>
      {scope ? (
        <div className="col-span-2 flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" className="h-auto py-1 whitespace-normal" onClick={() => applyTo("section")}>Aplicar a la sección</Button>
          <Button type="button" size="sm" variant="outline" className="h-auto py-1 whitespace-normal" onClick={() => applyTo("document")}>Aplicar a todo el documento</Button>
        </div>
      ) : null}
    </div>
  );
}

/** The height of the titles or of the rows: as the format prints it, one of three or a value in px. */
function RowHeightField({ label, automatic, value, onChange }: { label: string; automatic: string; value: TableRowHeight | undefined; onChange: (value: TableRowHeight | null) => void }) {
  // The list says «Automático»; the field says what that is (video 9.10, 00:02: «Automático (d‹», cut).
  const id = useId();
  const custom = typeof value === "number";
  // While a value is typed, what is typed shows; it is applied when it is a height a row can have.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field className="gap-1">
      <FieldLabel className="text-xs" htmlFor={id}>{label}</FieldLabel>
      <NativeSelect
        id={id}
        className="w-full"
        title={automatic}
        value={value === undefined ? "auto" : custom ? "custom" : value}
        onChange={(event) => {
          const chosen = event.target.value;
          setDraft(null);
          onChange(chosen === "auto" ? null : chosen === "custom" ? DEFAULT_CUSTOM_ROW_HEIGHT : (chosen as TableRowHeight));
        }}
      >
        <NativeSelectOption value="auto">Automático</NativeSelectOption>
        {ROW_HEIGHT_OPTIONS.map((option) => <NativeSelectOption key={option.value} value={option.value}>{option.label}</NativeSelectOption>)}
        <NativeSelectOption value="custom">Otro valor (px)</NativeSelectOption>
      </NativeSelect>
      {custom ? (
        <Input
          type="number"
          inputMode="numeric"
          autoComplete="off"
          aria-label={`${label} en puntos de la página`}
          className="tabular-nums"
          min={TABLE_ROW_HEIGHT_PX.min}
          max={TABLE_ROW_HEIGHT_PX.max}
          value={draft ?? value}
          onChange={(event) => {
            setDraft(event.target.value);
            const typed = Number(event.target.value);
            if (Number.isFinite(typed) && typed >= TABLE_ROW_HEIGHT_PX.min && typed <= TABLE_ROW_HEIGHT_PX.max) onChange(Math.round(typed));
          }}
          onBlur={() => setDraft(null)}
        />
      ) : null}
    </Field>
  );
}

/** A length in px of "Formato de la tabla", from 0 to `max`; it is applied as it is typed. */
function PixelField({ id, label, value, max, onChange }: { id: string; label: string; value: number; max: number; onChange: (value: number) => void }) {
  return (
    <Field className="gap-1">
      <FieldLabel className="text-xs" htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        step={2}
        className="tabular-nums"
        value={value}
        onChange={(event) => {
          const typed = Number(event.target.value);
          if (Number.isFinite(typed)) onChange(Math.max(0, Math.min(max, Math.round(typed))));
        }}
      />
    </Field>
  );
}

/** What each choice of the page break of a table does: a table starts on a new page or follows what is before it. */
const TABLE_PAGE_BREAK_HINTS = {
  auto: "Sigue a lo que va antes; si no cabe, continúa en la página siguiente con sus encabezados.",
  "new-page": "Empieza arriba de la página siguiente, con su título y lo que va arriba de ella.",
} as const;

/**
 * «Salto de página» of a table (video 10.6, 00:17: «a las tablas también… la
 * opción de iniciar en siguiente página»): the same control a block and a
 * subbloque have, in the same place of its toolbar, with the two choices that
 * apply to a table. The right click on the table offers it too.
 */
export function TablePageBreakControl({ table, readOnly, onChange, size = "icon" }: {
  table: Pick<TableV2, "schema">;
  readOnly: boolean;
  onChange: (updater: (table: TableV2) => TableV2) => void;
  /** Smaller in the bar of boxes alone, as its other buttons. */
  size?: "icon" | "icon-sm";
}) {
  return (
    <PageBreakControl
      itemLabel="tabla"
      ofItem="de la tabla"
      modes={["auto", "new-page"]}
      hints={TABLE_PAGE_BREAK_HINTS}
      size={size}
      disabled={readOnly}
      value={tableStartsOnNewPage(table) ? "new-page" : "auto"}
      onChange={(mode) => onChange((current) => setTableStartsOnNewPage(current, mode === "new-page"))}
    />
  );
}
