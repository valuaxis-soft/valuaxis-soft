import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { SheetFieldName } from "./sheet-field-name";

/**
 * The look of a comparable's sheet, like the tables of the dictamen: a light
 * blue band for each group and label cells in gray beside their values.
 * `printable` drops the dark-mode tones (the calculation memory prints on
 * white whatever the screen theme).
 */
const tones = (printable: boolean) => ({
  frame: printable ? "border-slate-300" : "border-slate-300 dark:border-slate-700",
  band: printable ? "bg-[var(--doc-pastel-soft,#DCE6F2)] text-[color:var(--doc-on-pastel-soft,#00285A)]" : "bg-[var(--doc-pastel-soft,#DCE6F2)] text-[color:var(--doc-on-pastel-soft,#00285A)] dark:bg-[#12345a] dark:text-blue-100",
  label: printable ? "bg-slate-100 text-slate-600" : "bg-slate-100 text-slate-600 dark:bg-slate-800/80 dark:text-slate-300",
  value: printable ? "bg-white text-black" : "bg-background",
});

/** On paper: as the memory of before print rules 2, or compact (three pairs a row, video 8.16). */
export type Printable = boolean | "compact";

/** A group of the sheet: its title band over its content. */
export function SheetSection(props: { title: string; children: ReactNode; printable?: Printable; className?: string; aside?: ReactNode }) {
  const tone = tones(Boolean(props.printable));
  return (
    <section className={cn("break-inside-avoid overflow-hidden rounded-sm border", tone.frame, props.className)} aria-label={props.title}>
      <h3 className={cn("flex items-center justify-between gap-2 px-2 text-[11px]", props.printable === "compact" ? "py-0.5" : "py-1", "font-bold tracking-wide uppercase", tone.band)}>
        <span>{props.title}</span>
        {props.aside}
      </h3>
      <div className={tone.value}>{props.children}</div>
    </section>
  );
}

/** A group of a capture form with the sheet's band: the same groups the card shows. */
export function SheetFormSection(props: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <SheetSection title={props.title} className={props.className}>
      <div className="grid gap-3 p-3">
        {props.hint ? <p className="text-xs text-muted-foreground">{props.hint}</p> : null}
        {props.children}
      </div>
    </SheetSection>
  );
}

export type SheetItem ={ label: string; value: ReactNode; wide?: boolean };

/** The items in rows of up to `perRow` pairs; a wide item takes a row of its own. */
export function sheetRows<T extends { wide?: boolean }>(items: T[], perRow = 2): T[][] {
  const rows: T[][] = [];
  let current: T[] = [];
  for (const item of items) {
    if (item.wide) {
      if (current.length) rows.push(current);
      rows.push([item]);
      current = [];
      continue;
    }
    current.push(item);
    if (current.length === perRow) {
      rows.push(current);
      current = [];
    }
  }
  if (current.length) rows.push(current);
  return rows;
}

/** Label and value pairs as a table, two pairs per row (three when compact); a wide item takes the whole row. */
export function SheetTable({ items, printable = false }: { items: SheetItem[]; printable?: Printable }) {
  const tone = tones(Boolean(printable));
  const compact = printable === "compact";
  const perRow = compact ? 3 : 2;
  const cell = cn("border-t text-left align-top", compact ? "px-1.5 py-0.5" : "px-2 py-1", tone.frame);
  const label = cn(cell, tone.label, "font-medium", !compact && "w-[18%]");
  // The pairs of a short row and a wide item run to the edge.
  const span = (item: SheetItem, row: SheetItem[], index: number) =>
    item.wide ? perRow * 2 - 1 : index === row.length - 1 ? 1 + (perRow - row.length) * 2 : 1;
  return (
    <table className={cn("w-full table-fixed border-collapse", compact ? "text-[9.5px] leading-tight" : "text-xs")}>
      {compact ? <colgroup>{Array.from({ length: perRow * 2 }, (_, index) => <col key={index} className={index % 2 ? undefined : "w-[13%]"} />)}</colgroup> : null}
      <tbody>
        {sheetRows(items, perRow).map((row, index) => (
          <tr key={index} className="break-inside-avoid">
            {row.map((item, position) => (
              <SheetPair key={item.label} item={item} labelClass={label} valueClass={cn(cell, "wrap-break-word")} span={span(item, row, position)} />
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * A field of the editable sheet: its label beside its control, as the card
 * shows a datum beside its name. `rename`: a datum of the card the market
 * names (its label is a text), by its key in the card, renamed here and in its columns.
 */
export type SheetField = { key: string; label: ReactNode; htmlFor?: string; control: ReactNode; wide?: boolean; rename?: { key: string; onRename: (label: string) => void } };

/**
 * The editable sheet (24 nov 2026, «una sola ventana»): the same label and
 * value cells as the card, two pairs a row on a wide screen and one on a
 * phone, with the field inside the value cell. Every field keeps its own
 * label (`htmlFor`), so it is read and focused as before.
 */
export function SheetFieldTable({ items, autoComplete = "off" }: { items: SheetField[]; autoComplete?: string }) {
  const tone = tones(false);
  const cell = cn("border-t", tone.frame);
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] text-xs sm:grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_minmax(0,9.5rem)_minmax(0,1fr)]",
        // The fields of the form, as small as the text of the card.
        "[&_[data-slot=input]]:h-7 [&_[data-slot=input]]:text-xs [&_[data-slot=native-select]]:h-7 [&_[data-slot=native-select]]:text-xs [&_textarea]:text-xs",
      )}
      data-sheet-fields=""
    >
      {sheetRows(items).map((row) => row.map((item) => (
        <div key={item.key} className="contents">
          <div className={cn(cell, tone.label, "flex items-start px-2 py-1.5 font-medium")}>
            {item.rename && typeof item.label === "string" ? (
              <SheetFieldName label={item.label} htmlFor={item.htmlFor} fieldKey={item.rename.key} onRename={item.rename.onRename} autoComplete={autoComplete} />
            ) : item.htmlFor ? <label htmlFor={item.htmlFor}>{item.label}</label> : <span>{item.label}</span>}
          </div>
          <div className={cn(cell, "grid min-w-0 content-start gap-1 px-1.5 py-1", (item.wide || row.length === 1) && "sm:col-span-3")} data-sheet-field={item.key}>
            {item.control}
          </div>
        </div>
      )))}
    </div>
  );
}

function SheetPair({ item, labelClass, valueClass, span }: { item: SheetItem; labelClass: string; valueClass: string; span: number }) {
  return (
    <>
      <th scope="row" className={labelClass}>{item.label}</th>
      <td className={valueClass} colSpan={span}>{item.value}</td>
    </>
  );
}
