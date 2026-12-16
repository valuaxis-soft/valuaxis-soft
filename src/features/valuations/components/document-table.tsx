import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import {
  TableBody,
  TableCaption,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import type { TableContent } from "@/features/valuations/model";
import { cn } from "@/lib/utils";
import { BOX_FRAME_PX, arrangeBoxes, boxFrameFor, boxFrameOf, boxStyleOf, placeBoxes, printedBoxLines, printsOnlyBoxes, type BoxRowView, type BoxView } from "../calculation/conclusion-boxes";
import { boxRowPrintedText } from "../services/box-row-text";
import { BOX_SHADOW_COLOR } from "../services/document-palette";
import {
  DEFAULT_TABLE_TITLE,
  ensureTableV2,
  columnWidthOf,
  getTableHeaderLayout,
  headerLineChars,
  printableColumns,
  printsTightRows,
  printableRows,
  tablePrintLayout,
  type TableColumn,
  type TableNote,
  type TableResultGroup,
  type TableSummaryBox,
  type FormulaResult,
  type TableV2,
} from "../services/table";
import { bodyCellHeight, frameBorder, headerCellHeight, ruleWidth } from "../services/table-line-format";
import { evaluateTableFormulas, getCellPrintedValue } from "../services/table-formula-engine";
import { TITLE_STYLE_KEY, cellStyleCss, cellStyleKey, headerStyleKey, tableCellStyle } from "../services/table-cell-style";
import type { DocumentTableFragment } from "../services/table-pagination";
import { HALVES_GAP_PX, halvesLineCount, halvesRows, planTableHalves, type TableHalvesFit } from "../services/table-halves";
import { TABLE_FIT_STEPS, canvasTextMeasure, planTablePrintFit, printFitColumns, textWidthEm, type TablePrintFit } from "../services/table-print-fit";
import { useLayoutInvalidation } from "./document-preview-page";
import { TABLE_HEADER_BAND, TABLE_HEADER_RULE, TABLE_TEXT_SIZE } from "./document-theme";
import type { NumberPresentation } from "../services/number-presentation";
import { printsWith } from "../services/print-version";
import { textScaleOf } from "../services/document-typography";
import { usePagePresentation } from "./page-presentation-context";
import { useNumberPresentation } from "./number-presentation-context";
import { usePrintVersion } from "./print-version-context";

const EMPTY_VALUE = "No se proporcionó";

/** Whether the long, narrow report tables inside print in two halves side by side (table-halves.ts). */
export const TableHalvesContext = createContext(false);

export function DocumentTable({
  table,
  variant = "document",
  fragment,
}: {
  table: TableContent;
  variant?: "document" | "report" | "compact";
  /** Report tables only: the rows this page prints of a table that continues on others. */
  fragment?: DocumentTableFragment;
}) {
  if (variant === "report") return <ReportDocumentTable table={table} fragment={fragment} />;
  if (variant === "compact") return <CompactDocumentTable table={table} />;
  return <DefaultDocumentTable table={table} />;
}

/** The empty column between the two halves of a table: the white of the page through the header and the shaded rows. */
const HALVES_GAP = "[border-style:hidden] bg-white p-0 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]";

/* ================================================================== */
/*  Schema-aware header rendering (uses shared helper)                  */
/* ================================================================== */

/**
 * A column's header as printed: a long one takes two lines instead of
 * widening its column, and a line broken by hand in the editor stays broken.
 */
const LONG_HEADER_CHARS = 12;

function HeaderText({ name, fixed }: { name: string; fixed: boolean }) {
  const text = name.trim() || EMPTY_VALUE;
  const brokenByHand = text.includes("\n");
  // A short header never needs a second line.
  if (!brokenByHand && text.length <= LONG_HEADER_CHARS) return text;
  // A table of fixed columns sets the widths itself: the header only wraps in them.
  if (fixed) return brokenByHand ? <span className="whitespace-pre-line">{text}</span> : text;
  return (
    <span className="inline-block w-min whitespace-pre-line" style={{ minWidth: `max(100%, ${headerLineChars(text)}ch)` }}>
      {text}
    </span>
  );
}

function renderSchemaHeader(
  tableV2: TableV2,
  columns: TableColumn[],
  { fixed = false, fit, compact = false, halves = false }: {
    fixed?: boolean;
    fit?: Extract<TablePrintFit, { kind: "fit" }>;
    compact?: boolean;
    /** The header twice, over each half of the table. */
    halves?: boolean;
  } = {},
) {
  const layout = getTableHeaderLayout(tableV2);
  const columnMap = new Map(columns.map((c) => [c.id, c]));
  // White rules between the headers, as thick as the rule under the apartado titles (video 5.4).
  // A table narrowed to the page breaks a word only when it cannot fit whole.
  const height = headerCellHeight(tablePrintLayout(tableV2).headerHeight, compact);
  const cell = cn(TABLE_HEADER_RULE, "px-1.5", height.className, "text-center align-middle text-wrap font-bold break-words", fit && !fit.fits && "[overflow-wrap:anywhere]");
  const lastOfRow = "last:border-r-0";
  const padding = { ...(fit ? { paddingLeft: fit.paddingPx, paddingRight: fit.paddingPx } : {}), ...(height.minHeight ? { height: height.minHeight } : {}) };
  // Bold, italic, underline and alignment chosen on a selection of the headers.
  const headerCss = (columnId: string) => ({ ...cellStyleCss(tableCellStyle(tableV2, headerStyleKey(columnId))), ...padding });

  if (!layout.hasGroups) {
    const headers = (side: string) => columns.map((column, index) => (
      <th className={cn(cell, lastOfRow, halves && index === columns.length - 1 && "border-r-0")} style={headerCss(column.id)} key={`${side}${column.id}`}>
        <HeaderText name={column.name} fixed={fixed || Boolean(fit)} />
      </th>
    ));
    return (
      <thead className={TABLE_HEADER_BAND}>
        <tr>
          {headers("")}
          {halves ? <th aria-hidden="true" className={HALVES_GAP} /> : null}
          {halves ? headers("right-") : null}
        </tr>
      </thead>
    );
  }

  // The headers under a group end the table only when the group is the last thing of the top row;
  // otherwise a column spanning both rows follows them and the rule between them must print.
  const topCells = layout.topRow.filter((item) => (item.kind === "column"
    ? columnMap.has(item.columnId)
    : (tableV2.schema?.zones.find((zone) => zone.id === item.group.zoneId)?.columnIds.some((id) => columnMap.has(id)) ?? item.colSpan > 0)));
  const groupEndsTable = topCells.at(-1)?.kind === "group-title";

  return (
    <thead className={TABLE_HEADER_BAND}>
      <tr>
        {layout.topRow.map((item) => {
          // A column hidden in the editor prints neither its header nor its place under a group.
          if (item.kind === "column") {
            const column = columnMap.get(item.columnId);
            if (!column) return null;
            return (
              <th rowSpan={item.rowSpan} className={cn(cell, lastOfRow)} style={headerCss(item.columnId)} key={item.columnId}>
                <HeaderText name={column.name} fixed={fixed || Boolean(fit)} />
              </th>
            );
          }
          const zone = tableV2.schema?.zones.find((candidate) => candidate.id === item.group.zoneId);
          const colSpan = zone ? zone.columnIds.filter((id) => columnMap.has(id)).length : item.colSpan;
          if (!colSpan) return null;
          return (
            <th colSpan={colSpan} className={cn(cell, lastOfRow, "border-b-2")} style={padding} key={item.group.id}>
              {item.group.title}
            </th>
          );
        })}
      </tr>
      {layout.bottomRow && (
        <tr>
          {layout.bottomRow.filter((colId) => columnMap.has(colId)).map((colId) => {
            const column = columnMap.get(colId);
            // The same size and weight as the headers above: a header group is one band.
            return (
              <th className={cn(cell, groupEndsTable && lastOfRow)} style={headerCss(colId)} key={colId}>
                <HeaderText name={column?.name ?? ""} fixed={fixed || Boolean(fit)} />
              </th>
            );
          })}
        </tr>
      )}
    </thead>
  );
}

/* ================================================================== */
/*  Summary boxes                                                      */
/* ================================================================== */

/** Dark gray, as the text of the other sections: tables do not print in black. */
const TABLE_TEXT = "text-[#333333]";
/** Rules of the boxes: a soft blue gray of the document's palette, not black (BOX_RULE_COLOR, which the editor draws them in). */
const BOX_RULE = "border-[var(--doc-rule,#A9BCD6)]";
/** A box or a cell marked with an X is shaded, as the appraiser asked, and prints so. */
const MARKED = "bg-[var(--doc-pastel,#BDD7EE)] text-[color:var(--doc-ink-on-pastel,inherit)] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]";
/** "( X )", the mark of the option chosen in a grid of options. */
const isMarkedCell = (text: string) => /^\(\s*x\s*\)$/i.test(text.trim());

const ALIGN_ORDER = { start: 0, center: 1, end: 2 } as const;
const LONG_LABEL = 60;
const BOX_ALIGN = { start: "mr-auto", center: "mx-auto", end: "ml-auto" } as const;
/** Where a line of boxes, each as wide as what it holds, sits (print rules, entry 7). */
const LINE_SIDE = { start: "justify-start", center: "justify-center", end: "justify-end" } as const;

/** Boxes of one position, grouped in lines: a box joins the line while it sits further right than the one before. */
function summaryLines(boxes: TableSummaryBox[], position: TableSummaryBox["position"]) {
  const lines: TableSummaryBox[][] = [];
  for (const box of boxes) {
    if (box.position !== position || !box.rows.length) continue;
    const line = lines.at(-1);
    const previous = line?.at(-1);
    if (line && previous && ALIGN_ORDER[box.align ?? "start"] > ALIGN_ORDER[previous.align ?? "start"]) line.push(box);
    else lines.push([box]);
  }
  return lines;
}

/** A value longer than this takes the lines it needs («Sin renta unitaria: captura…»); an amount stays on one. */
const LONG_VALUE = 28;

/** The background of a row in the colours of the palette, with the letter that reads over it; printed as chosen (print rules, entry 3). */
/** «Tamaño» of a row or a title of a box (video 9.15, 03:31): larger than the table's letter. */
const BOX_TEXT_SIZE = { normal: undefined, large: "1.25em", xlarge: "1.5em" } as const;

const ROW_SHADE = {
  none: "",
  pastel: "bg-[var(--doc-zebra-strong,#E2E8F0)] text-[color:var(--doc-on-zebra-strong,inherit)]",
  solid: "bg-[var(--caratula-dark-blue)] text-[color:var(--doc-on-strong,#fff)]",
} as const;

/**
 * A box of a line of two or three (print rules, entry 4): as wide as its rows
 * read whole, the line's room shared among them by what each holds, and on
 * the next line when it does not fit beside the others (QA of videos 9.2 and
 * 9.3: «Superficie rentable del sujeto (m²):» went to two lines in a third of
 * the page). Only a box wider than the page wraps its labels.
 */
const FITTED_BOX = "max-w-full flex-[1_1_auto]";
/** «Ajustar al contenido» (video 9.11, 19:43): as wide as what it holds, not stretched to share the line. */
const FIT_CONTENT_BOX = "max-w-full flex-[0_1_auto]";
/** A relief so a box does not read flat (video 9.11, 03:15): a shadow at its side, or a soft tone inside; in the document's palette. */
const BOX_RELIEF = {
  shadow: "shadow-[2px_2px_0_var(--doc-rule,#A9BCD6)] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]",
  tone: "bg-[var(--doc-zebra,#F1F5F9)] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]",
} as const;

/**
 * The boxes over or under a table as the editor arranges them («recuadros de
 * conclusión», print rules, entry 3): one to three in a line, as wide as each
 * other, each closed by its frame, its rows with the format chosen. They
 * belong to the table's own item of the page flow, as the boxes of before.
 */
function ConclusionBoxes({ tableV2, position, formulaResults }: { tableV2: TableV2; position: TableSummaryBox["position"]; formulaResults: Map<string, FormulaResult> }) {
  const presentation = useNumberPresentation();
  const version = usePrintVersion();
  // Print rules, entry 4: each box of a line as wide as what it holds, the one that does not fit on the next line.
  const fitted = printsWith(version, 4);
  // Print rules, entry 5: only framed, their width and relief as chosen (video 9.11).
  const framedOnly = printsWith(version, 5);
  const documentFrame = usePagePresentation().tableFrame;
  // The boxes over the table and the ones under it, each group with its own frame, width and relief (video of 15 Dec 2026);
  // a dictamen saved before holds one for all, which both groups read.
  const style = framedOnly ? boxStyleOf(tableV2, position) : {};
  const textOf = (row: BoxRowView) => boxRowPrintedText(tableV2, row, formulaResults, presentation);
  // Print rules, entry 7: the lines as the editor shows them, each label measured on one line (video 10.2, 11:21).
  const asEditor = printsWith(version, 7);
  const lines = printedBoxLines(arrangeBoxes(tableV2, undefined, undefined, { oneLineLabels: asEditor }), position, textOf);
  if (!lines.length) return null;
  const compact = tableV2.schema?.compact === true;
  const only = printsOnlyBoxes(tableV2);
  // The thickness of their frame, when the appraiser chose one (video 9.2, 20:05); «Automático» takes the document's
  // «Marco de las tablas» once it has one (print rules, entry 5; video 9.10, 01:02: «un solo recuadro que sí tenga esos marcos»).
  const automaticFrame = framedOnly && documentFrame && documentFrame !== "none" ? documentFrame : null;
  // Print rules, entry 7: a box with a frame of its own prints it (video 10.2, 18:44); none was chosen before.
  const ownLooks = asEditor;
  const lookOf = (box: BoxView): BoxLook => {
    const chosenFrame = (ownLooks ? boxFrameFor(tableV2, box, position) : boxFrameOf(tableV2, position)) ?? automaticFrame;
    const frameWidth = chosenFrame && (framedOnly || chosenFrame !== "none") ? BOX_FRAME_PX[chosenFrame] : undefined;
    // Print rules, entry 7: no rule under the title of a box, only its frame (video 10.2, 01:55: «no tengo una configuración de las líneas… y aquí aparece esta línea»).
    // Print rules, entry 9: the title of a box of options («Homologación de acuerdo a:») on the line of its first row.
    // Print rules, entry 11: the «x» of each option beside its label, after that title.
    return { frameWidth, framedOnly, relief: style.relief, deepShadow: printsWith(version, 6), titleRule: !ownLooks, titleBeside: printsWith(version, 9), markByOption: printsWith(version, 11) };
  };
  return (
    <div
      className={cn("flex flex-col gap-1.5", compact ? "leading-[1.15]" : "leading-snug", TABLE_TEXT_SIZE, TABLE_TEXT, only ? "" : position === "top" ? "mb-1.5" : compact ? "mt-1" : "mt-1.5")}
      data-table-summary={position}
    >
      {lines.map((line) => {
        if (line.boxes.length === 1) {
          return (
            <div className="flex" data-box-line="1" key={line.id}>
              <ConclusionBox box={line.boxes[0]} className={cn("max-w-full", BOX_ALIGN[line.align])} textOf={textOf} look={lookOf(line.boxes[0])} alone />
            </div>
          );
        }
        // Print rules, entry 7: each box of a line where it was placed, fitted to what it holds when chosen for it, and
        // the ones not placed by their order, the last at the right (video 10.2, 10:07); before, all packed to the left.
        // Print rules, entry 12: a box placed at the left of a line put in the centre or at the right goes to the left.
        const places = ownLooks ? placeBoxes(line, style.fit === true, true, printsWith(version, 12)) : null;
        return (
          <div
            className={fitted
              // Print rules, entry 7: a line prints whole, as the editor shows it, on the side it was put on (video 10.2, 03:40 and 11:21).
              ? (asEditor ? cn("flex flex-nowrap items-start gap-x-2.5 gap-y-1.5", LINE_SIDE[line.align]) : "flex flex-wrap items-start gap-x-2.5 gap-y-1.5")
              : "grid items-start gap-x-2.5"}
            style={fitted ? undefined : { gridTemplateColumns: `repeat(${line.boxes.length}, minmax(0, 1fr))` }}
            data-box-line={line.boxes.length}
            data-box-line-fit={fitted ? "" : undefined}
            key={line.id}
          >
            {line.boxes.map((box, index) => {
              const place = places?.[index];
              const width = !fitted ? "min-w-0" : place ? (place.fit ? FIT_CONTENT_BOX : FITTED_BOX) : style.fit ? FIT_CONTENT_BOX : FITTED_BOX;
              const margin = place?.margin === "both" ? "mx-auto" : place?.margin === "left" ? "ml-auto" : place?.margin === "right" ? "mr-auto" : "";
              return <ConclusionBox box={box} className={cn(width, fitted && margin, fitted && asEditor && "min-w-0")} textOf={textOf} look={lookOf(box)} align={place?.align} key={box.id} />;
            })}
          </div>
        );
      })}
    </div>
  );
}

/**
 * «Alineación del texto» of a box (video of 15 Dec 2026): its rows, as wide as what they hold, at the left, in the
 * middle or at the right of the box, the names in one column and the figures in another. Only a box it was chosen for.
 */
const BOX_TEXT_TABLE = { start: "mr-auto w-auto max-w-full", center: "mx-auto w-auto max-w-full", end: "ml-auto w-auto max-w-full" } as const;
const BOX_TEXT_TITLE = { start: "text-left", center: "text-center", end: "text-right" } as const;

type BoxLook = { frameWidth?: number; framedOnly: boolean; relief?: "shadow" | "tone"; deepShadow?: boolean; titleRule: boolean; titleBeside: boolean; markByOption: boolean };

function ConclusionBox({ box, className, textOf, look, align, alone = false }: { box: BoxView; className?: string; textOf: (row: BoxRowView) => string; look: BoxLook; align?: string; alone?: boolean }) {
  const { frameWidth, framedOnly, relief, deepShadow, titleRule, titleBeside, markByOption } = look;
  // Print rule 6: the shadow darker, so a box shaded in the strong colour shows it too (video 9.17, 09:03; document-palette.ts).
  const shadow = relief === "shadow" && deepShadow ? { boxShadow: `2px 2px 0 ${BOX_SHADOW_COLOR}` } : {};
  const reliefClass = relief && (shadow.boxShadow ? "[-webkit-print-color-adjust:exact] [print-color-adjust:exact]" : BOX_RELIEF[relief]);
  const marked = box.rows.some((row) => row.mark !== undefined);
  // Print rules, entry 5: no line between the rows nor beside the «x», only the frame (video 9.11, 19:37).
  const ruled = marked && !framedOnly;
  // Print rules, entry 9: the title of a box of options («Homologación de acuerdo a:») goes on the line of its first
  // row, at its left, so the box is as tall as its options and as the box beside it (audio of 15 Dec 2026: «que no
  // queden tres renglones, sino que queden en dos»).
  const beside = titleBeside && marked && Boolean(box.title);
  // Print rules, entry 11: the «x» goes with the option it marks, between that title and «Lote Tipo:» or «Lote
  // Sujeto:», and the title takes the room left, so each «x» reads next to its label (audio of 15 Dec 2026: «que no
  // queden por detrás de "Homologación de acuerdo a", sino atrás de Lote Tipo y Lote Sujeto»). Before, at the left of the title.
  const markAfterTitle = beside && markByOption;
  // Print rules, entry 5: a box with a long value («Cifra en letras») sizes its column by it, not by the 1px of the short
  // ones (a column with a width never grows past its longest word), so the value reads on one line and wraps only at the
  // page's edge (video 9.11, 03:01).
  const longValue = framedOnly && box.rows.some((row) => textOf(row).length > LONG_VALUE);
  const textAlign = box.look.text;
  return (
    <div
      className={cn("border-[1.5px]", BOX_RULE, reliefClass, className)}
      style={{ ...(frameWidth !== undefined ? { borderWidth: frameWidth } : {}), ...shadow }}
      data-conclusion-box={box.id}
      data-box-frame={frameWidth}
      data-box-relief={relief}
      data-box-align={align}
      data-box-text={textAlign}
    >
      {box.title && !beside ? (
        // Print rules, entry 5: its title with the format chosen (video 9.15, 02:37); bold, as always, otherwise.
        framedOnly ? (
          <p
            className={cn("px-2 py-px [-webkit-print-color-adjust:exact] [print-color-adjust:exact]", textAlign && BOX_TEXT_TITLE[textAlign], titleRule && cn("border-b", BOX_RULE), box.titleStyle.bold ? "font-bold" : "font-normal", box.titleStyle.italic && "italic", box.titleStyle.underline && "underline", ROW_SHADE[box.titleStyle.shade])}
            style={BOX_TEXT_SIZE[box.titleStyle.size] ? { fontSize: BOX_TEXT_SIZE[box.titleStyle.size] } : undefined}
            data-conclusion-box-title=""
            data-box-title-rule={titleRule ? "" : undefined}
            data-box-title-shade={box.titleStyle.shade === "none" ? undefined : box.titleStyle.shade}
          >
            {box.title}
          </p>
        ) : <p className={cn("border-b px-2 py-px font-bold", BOX_RULE)} data-conclusion-box-title="">{box.title}</p>
      ) : null}
      <table className={cn("border-collapse", textAlign ? BOX_TEXT_TABLE[textAlign] : "w-full")}>
        <tbody>
          {box.rows.map((row, index) => {
            const value = textOf(row);
            const weight = row.style.bold ? "font-bold" : row.defaultStyle.bold ? "font-normal" : "";
            const mark = <td className={cn("w-6 px-1 py-px text-center font-bold", ruled && cn("border-r", BOX_RULE), row.mark && MARKED)} data-box-mark={markAfterTitle ? (row.mark ? "on" : "off") : undefined}>{row.mark ? "x" : ""}</td>;
            return (
              <tr
                className={cn("[-webkit-print-color-adjust:exact] [print-color-adjust:exact]", ROW_SHADE[row.style.shade], row.style.italic && "italic", row.style.underline && "underline", ruled && cn("border-b last:border-b-0", BOX_RULE))}
                data-box-shade={row.style.shade === "none" ? undefined : row.style.shade}
                // Print rules, entry 5: a row larger when asked, its value the most (video 9.15, 03:31).
                style={framedOnly && BOX_TEXT_SIZE[row.style.size] ? { fontSize: BOX_TEXT_SIZE[row.style.size] } : undefined}
                data-box-row-size={framedOnly && row.style.size !== "normal" ? row.style.size : undefined}
                key={row.key}
              >
                {marked && !markAfterTitle ? mark : null}
                {beside ? (
                  index === 0 ? (
                    <td
                      className={cn("px-2 py-px text-left align-top text-wrap [-webkit-print-color-adjust:exact] [print-color-adjust:exact]", markAfterTitle && "w-full", box.titleStyle.bold ? "font-bold" : "font-normal", box.titleStyle.italic ? "italic" : "not-italic", box.titleStyle.underline && "underline", ROW_SHADE[box.titleStyle.shade])}
                      style={BOX_TEXT_SIZE[box.titleStyle.size] ? { fontSize: BOX_TEXT_SIZE[box.titleStyle.size] } : undefined}
                      data-conclusion-box-title=""
                      data-box-title-beside=""
                      data-box-title-shade={box.titleStyle.shade === "none" ? undefined : box.titleStyle.shade}
                    >
                      {box.title}
                    </td>
                  ) : <td />
                ) : null}
                {markAfterTitle ? mark : null}
                <th
                  // Print rules, entry 11: the label of an option on one line, so the room left goes to the title and not between the «x» and it.
                  className={cn("px-2 py-px", textAlign === "start" ? "text-left" : "text-right", weight || "font-semibold", (alone || markAfterTitle) && row.label.length <= LONG_LABEL ? "whitespace-nowrap" : "text-wrap break-words")}
                  scope="row"
                >
                  {row.label}
                </th>
                {/* Alone in its line, a long value («Cifra en letras») takes the width it needs and wraps only at the page's edge (print rules, entry 5). */}
                <td className={cn("px-2 py-px text-right tabular-nums", weight, value.length > LONG_VALUE ? (framedOnly ? "text-wrap" : "w-1/2 text-wrap break-words") : longValue ? "min-w-[72px] whitespace-nowrap" : "w-px min-w-[72px] whitespace-nowrap")} data-box-value-long={value.length > LONG_VALUE ? "" : undefined}>{value}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The boxes a table carries above or below it, as a dictamen concluded before
 * print rule 3 prints them. They belong to the table's own
 * item of the page flow, so the subtotals and the final value never part from it.
 */
function SummaryBoxes({ tableV2, position }: { tableV2: TableV2; position: TableSummaryBox["position"] }) {
  const lines = summaryLines(tableV2.schema?.summaryBoxes ?? [], position);
  if (!lines.length) return null;
  // The boxes of a table printed tight are tight too.
  const compact = printsTightRows(tableV2);

  return (
    <div className={cn("flex flex-col gap-1.5", compact ? "leading-[1.15]" : "leading-snug", TABLE_TEXT_SIZE, TABLE_TEXT, position === "top" ? (compact ? "mb-1" : "mb-1.5") : compact ? "mt-1" : "mt-1.5")} data-table-summary={position}>
      {lines.map((line) => (
        // Boxes that do not fit side by side go down a line, the last one still at the right: never cut at the margin
        // («B) Valor de las Construcciones» beside «Superficie valuada» and «Valor Unitario Medio», FAL-17).
        <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5" data-table-summary-line="" key={line[0].id}>
          {line.map((box) => {
            const marked = box.rows.some((row) => row.mark !== undefined);
            return (
              <div className={cn("flex min-w-0 items-start gap-2", BOX_ALIGN[box.align ?? "start"])} key={box.id}>
                {box.caption ? <span className="py-px font-bold">{box.caption}</span> : null}
                <table className={cn("border-collapse border", BOX_RULE)}>
                  <tbody>
                    {box.rows.map((row, index) => (
                      <tr
                        className={cn(
                          "[-webkit-print-color-adjust:exact] [print-color-adjust:exact]",
                          row.emphasis === "total" && "bg-[var(--caratula-dark-blue)] font-bold text-[color:var(--doc-on-strong,#fff)]",
                          row.emphasis === "strong" && "bg-[var(--doc-zebra-strong,#E2E8F0)] font-bold",
                          row.emphasis === "bold" && "font-bold",
                          marked && cn("border-b last:border-b-0", BOX_RULE),
                        )}
                        key={index}
                      >
                        {marked ? (
                          <td className={cn("w-6 border-r px-1 py-px text-center font-bold", BOX_RULE, row.mark && MARKED)}>{row.mark ? "x" : ""}</td>
                        ) : null}
                        {/* Short labels stay on one line when boxes share a line; a sentence-long one wraps. */}
                        <th
                          className={cn("px-2 py-px text-right", row.emphasis ? "font-bold" : "font-semibold", row.label.length > LONG_LABEL ? "text-wrap" : "whitespace-nowrap")}
                          scope="row"
                        >
                          {row.label}
                        </th>
                        <td className="min-w-[96px] px-2 py-px text-right whitespace-nowrap tabular-nums">{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The notes a table carries above or below it, in the same item of the page flow. */
function TableNotes({ tableV2, position }: { tableV2: TableV2; position: TableNote["position"] }) {
  const notes = (tableV2.schema?.notes ?? []).filter((note) => note.position === position && note.text.trim());
  if (!notes.length) return null;
  // The justification of the factors runs together, in its own toned frame; the other notes print as written.
  const runs: Array<{ justification: boolean; notes: TableNote[] }> = [];
  for (const note of notes) {
    const justification = note.justification === true;
    const last = runs.at(-1);
    if (last && last.justification === justification) last.notes.push(note);
    else runs.push({ justification, notes: [note] });
  }
  return (
    <div className={cn("leading-snug", TABLE_TEXT_SIZE, TABLE_TEXT, position === "top" ? "mb-1.5" : printsTightRows(tableV2) ? "mt-0.5" : "mt-1.5")} data-table-notes={position}>
      {runs.map((run, runIndex) => (run.justification ? (
        <FactorJustificationNotes notes={run.notes} key={runIndex} />
      ) : run.notes.map((note, index) => (note.heading ? (
        <p className="mt-1 font-bold first:mt-0" key={`${runIndex}-${index}`}>{note.text}</p>
      ) : (
        <p className={cn("text-justify", note.small && "text-[0.85em] italic")} data-table-note-source={note.small ? "" : undefined} key={`${runIndex}-${index}`}>
          {note.label ? <strong>{note.label} </strong> : null}
          {note.text}
        </p>
      )))))}
    </div>
  );
}

/**
 * «Justificación de los factores utilizados» in the tones of the document's
 * palette, not as plain dark text (video 8.14, 36:16: «denle un formatito de
 * tonos, colores»): a soft band with a rule of the palette, the title and the
 * number of each comparable in its strong colour. Each colour falls back to
 * the one of the default palette.
 */
function FactorJustificationNotes({ notes }: { notes: TableNote[] }) {
  return (
    <div
      className="mt-1.5 break-inside-avoid-page rounded-sm border-l-[3px] border-[var(--doc-apartado,#2F5495)] bg-[var(--doc-pastel-soft,#E7EEF7)] px-2.5 py-1.5 first:mt-0 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]"
      data-factor-justification=""
    >
      {notes.map((note, index) => (note.heading ? (
        <p className="mb-0.5 font-bold text-[color:var(--doc-on-pastel-soft,#00285A)]" key={index}>{note.text}</p>
      ) : (
        <p className="text-justify" key={index}>
          {note.label ? <strong className="text-[color:var(--doc-on-pastel-soft,#00285A)]">{note.label} </strong> : null}
          {note.text}
        </p>
      )))}
    </div>
  );
}

const CELL_ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const;

/**
 * Alignment and wrapping the schema gives the cells of a column. A row the
 * appraiser added to a table the calculation writes (a note, a total) wraps
 * its text even in a column of figures kept on one line.
 */
function cellPresentation(tableV2: TableV2, columnId: string, rowId?: string, squeezed = false) {
  const presentation = tableV2.schema?.columnPresentation?.[columnId];
  const ownRow = rowId !== undefined && Boolean(tableV2.schema?.generated?.layout.extraRows?.some((row) => row.id === rowId));
  return cn(
    presentation?.align && CELL_ALIGN[presentation.align],
    // Squeezed into a page too narrow even at the smallest letter, a figure wraps too rather than leave its cell.
    squeezed ? "whitespace-normal text-wrap tabular-nums [overflow-wrap:anywhere]"
      : presentation?.noWrap && !ownRow ? "whitespace-nowrap tabular-nums" : "whitespace-normal text-wrap break-words",
    presentation?.bold && "font-bold",
  );
}

/* ================================================================== */
/*  Result group rendering                                             */
/* ================================================================== */

function ResultGroups({ groups, tableV2, formulaResults }: { groups: TableResultGroup[]; tableV2: TableV2; formulaResults: Map<string, { ok: boolean; value?: number }> }) {
  if (!groups.length) return null;

  const byAlign = {
    start: groups.filter((g) => g.align === "start" || !g.align),
    center: groups.filter((g) => g.align === "center"),
    end: groups.filter((g) => g.align === "end"),
  };

  return (
    <div className="mt-3 border-t border-slate-200 pt-3">
      <div className="flex items-start justify-between gap-4 text-[11px]">
        <div className="flex flex-col gap-1">
          {byAlign.start.map((group) =>
            group.items.map((item) => (
              <div key={item.id} className="flex items-center gap-2">
                <span className="font-medium text-slate-600">{item.label}</span>
                {item.formula ? (
                  <span className="font-mono text-blue-600">
                    {renderResultValue(item, tableV2, formulaResults)}
                  </span>
                ) : (
                  <span className="text-slate-400 italic">{EMPTY_VALUE}</span>
                )}
              </div>
            ))
          )}
        </div>
        <div className="flex flex-col gap-1 text-center">
          {byAlign.center.map((group) =>
            group.items.map((item) => (
              <div key={item.id} className="flex items-center gap-2">
                <span className="font-medium text-slate-600">{item.label}</span>
                {item.formula ? (
                  <span className="font-mono text-blue-600">
                    {renderResultValue(item, tableV2, formulaResults)}
                  </span>
                ) : (
                  <span className="text-slate-400 italic">{EMPTY_VALUE}</span>
                )}
              </div>
            ))
          )}
        </div>
        <div className="flex flex-col gap-1 text-right">
          {byAlign.end.map((group) =>
            group.items.map((item) => (
              <div key={item.id} className="flex items-center gap-2">
                <span className="font-medium text-slate-600">{item.label}</span>
                {item.formula ? (
                  <span className="font-mono text-blue-600">
                    {renderResultValue(item, tableV2, formulaResults)}
                  </span>
                ) : (
                  <span className="text-slate-400 italic">{EMPTY_VALUE}</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function renderResultValue(
  item: { id: string; formula?: { expression: { type: string; name?: string; args?: unknown[] } } },
  tableV2: TableV2,
  formulaResults: Map<string, { ok: boolean; value?: number }>,
): string {
  if (!item.formula) return "";
  const key = `result:${item.id}`;
  const result = formulaResults.get(key);
  if (!result) return "#PENDING";
  if (!result.ok) return "#ERROR";
  return String(result.value ?? "");
}

/* ================================================================== */
/*  DefaultDocumentTable                                               */
/* ================================================================== */

function DefaultDocumentTable({ table }: { table: TableContent }) {
  const tableV2 = ensureTableV2(table);
  const boxed = printsWith(usePrintVersion(), 3);
  const formulaResults = useMemo(() => evaluateTableFormulas(tableV2), [tableV2]);
  const presentation = useNumberPresentation();
  const displayColumns = printableColumns(tableV2);
  const columns = displayColumns.length ? displayColumns : [{ id: "__empty", name: "" }];
  const print = tablePrintLayout(tableV2);
  const body = bodyCellHeight(print.rowHeight, false, false);
  const rules = ruleWidth(print.rules);

  return (
    <figure>
      <figcaption className="mb-1 text-[11px] font-bold uppercase text-[var(--caratula-blue)]" style={cellStyleCss(tableCellStyle(tableV2, TITLE_STYLE_KEY))}>
        {tableV2.title.trim() || EMPTY_VALUE}
      </figcaption>
      {boxed ? <ConclusionBoxes tableV2={tableV2} position="top" formulaResults={formulaResults} /> : <SummaryBoxes tableV2={tableV2} position="top" />}
      <div className="overflow-hidden border border-[var(--caratula-blue)]" style={print.frame ? { border: frameBorder(print.frame) } : undefined}>
        <table className="w-full border-collapse table-fixed text-left text-[11px] leading-tight">
          <colgroup>
            {columns.map((column) => (
              <col key={column.id} />
            ))}
          </colgroup>
          {renderSchemaHeader(tableV2, columns, { fixed: true })}
          <tbody>
            {printableRows(tableV2).length ? printableRows(tableV2).map((row) => (
              <tr className="border-t border-slate-300 odd:bg-[var(--doc-zebra,#F8FAFC)]" style={rules === undefined ? undefined : { borderTopWidth: rules }} key={row.id}>
                {columns.map((column) => {
                  const displayValue = getCellPrintedValue(tableV2, row.id, column.id, formulaResults, presentation);
                  return (
                    <td className={cn("border-r border-slate-300 px-1.5 align-top text-wrap break-words last:border-r-0", body.className)} style={{ ...cellStyleCss(tableCellStyle(tableV2, cellStyleKey(row.id, column.id))), ...(body.minHeight ? { height: body.minHeight } : {}) }} key={column.id}>
                      {displayValue || EMPTY_VALUE}
                    </td>
                  );
                })}
              </tr>
            )) : (
              <tr>
                <td className="px-1.5 py-1 italic text-slate-400" colSpan={columns.length}>{EMPTY_VALUE}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {tableV2.schema?.resultGroups && (
        <ResultGroups groups={tableV2.schema.resultGroups} tableV2={tableV2} formulaResults={formulaResults} />
      )}
      {boxed ? <ConclusionBoxes tableV2={tableV2} position="bottom" formulaResults={formulaResults} /> : <SummaryBoxes tableV2={tableV2} position="bottom" />}
    </figure>
  );
}

function ReportDocumentTable({ table, fragment }: { table: TableContent; fragment?: DocumentTableFragment }) {
  const tableV2 = ensureTableV2(table);
  const formulaResults = useMemo(() => evaluateTableFormulas(tableV2), [tableV2]);
  const presentation = useNumberPresentation();
  // A table still named as the editor created it, or one whose schema hides its title, prints no caption.
  const title = tableV2.title.trim();
  const caption = tableV2.schema?.hideCaption || title === DEFAULT_TABLE_TITLE ? "" : title;
  // A grid of labels and marks: printed as written, to the left, without header, rules or shading.
  const plain = tableV2.schema?.plain === true;
  // A long table printed with tight rows, its shaded ones thinner still, to fit its page; or one the appraiser asked to be so.
  const compact = printsTightRows(tableV2);
  const shaded = tableV2.schema?.shadedRows ? new Set(tableV2.schema.shadedRows) : null;
  // A table that breaks across pages prints some of its rows on each: what
  // opens it goes with the first ones, what closes it with the last, and the
  // caption and the header repeat on every page.
  const firstRow = fragment?.from ?? 0;
  const printable = printableRows(tableV2);
  const opens = !fragment?.continuation;
  const closes = fragment?.last ?? true;
  // The columns as the editor shows them, less the ones hidden there: a structured table orders them by its zones.
  const columns = printableColumns(tableV2);
  // Fragments keep the column widths of the whole table, so the columns line up from page to page.
  const columnWidths = !fragment?.halves && fragment?.columnWidths.length === columns.length ? fragment.columnWidths : null;
  // "Formato de la tabla": room before (with what opens it) and after (with what closes it), indent and alignment.
  const print = tablePrintLayout(tableV2);
  // Its heights, frame and lines (video 9.3): only what was chosen; the header follows its own choice.
  const tightHeader = print.headerHeight === undefined && tableV2.schema?.compact === true;
  const rules = ruleWidth(print.rules);
  const tightLines = compact || typeof print.rowHeight === "number";
  const contentWidth = tableV2.schema?.widthMode === "content";
  const many = columns.length > 7;
  // Never wider than the page: a table that does not fit takes its columns by content, then a smaller letter.
  const wrapperRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  // Two halves only for a table with one row of headers that the appraiser did not make as wide as the page.
  // A dictamen concluded before them prints as it did (print rules, entry 2).
  const printVersion = usePrintVersion();
  const halved = printsWith(printVersion, 2);
  // Print rules, entry 3: the boxes as the editor arranges them, and every table closed by a frame around its rows.
  const boxed = printsWith(printVersion, 3);
  const framed = boxed && !plain;
  // The frame chosen in «Formato de la tabla» goes where every table's does: around its rows; with
  // «Encerrar también los títulos», around the titles of its columns too (video 9.2, 20:50).
  // Print rules, entry 5: «Automático» takes the document's «Marco de las tablas», none unless chosen (videos 9.9 and 9.10).
  const documentFrame = usePagePresentation().tableFrame;
  const chosenFrame = print.frame ?? (printsWith(printVersion, 5) ? documentFrame ?? "none" : undefined);
  const frame = frameBorder(chosenFrame) ?? DEFAULT_FRAME;
  const halvable = useContext(TableHalvesContext) && halved && !plain && contentWidth && !getTableHeaderLayout(tableV2).hasGroups;
  const { fit, halves } = usePrintFit({ tableV2, formulaResults, presentation, plain, fragment, wrapperRef, tableRef, halvable, rowCount: printable.length });
  const wholeFrame = framed && !halves && print.frameHeader === true && chosenFrame !== "none";
  // In two halves the rows print by lines, one of each half, and the lines of a page split its rows evenly.
  const lines = halves ? halvedLines(printable, fragment) : (fragment ? printable.slice(fragment.from, fragment.to) : printable).map((row) => ({ row, right: undefined }));
  const fitted = fit.kind === "fit" ? fit : undefined;
  const cellPadding: CSSProperties | undefined = fitted ? { paddingLeft: fitted.paddingPx, paddingRight: fitted.paddingPx } : undefined;
  const fittedWidths = !columnWidths && fitted ? fitted.widths : null;
  const cellsOf = (row: TableV2["rows"][number], first = false, last = false) => columns.map((column, index) => {
    const height = bodyCellHeight(print.rowHeight, compact, Boolean(shaded?.has(row.id)));
    const value = getCellPrintedValue(tableV2, row.id, column.id, formulaResults, presentation);
    return (
      <TableCell
        className={cn(many ? "px-1.5" : "px-2", height.className, cellPresentation(tableV2, column.id, row.id, fitted?.fits === false), !plain && isMarkedCell(value) && MARKED)}
        // Bold, italic, underline and alignment chosen on a selection of cells (video 5.7).
        style={{ ...(framed && halves ? halfFrame(frame, rules, index, columns.length, first, last) : {}), ...cellStyleCss(tableCellStyle(tableV2, cellStyleKey(row.id, column.id))), ...cellPadding, ...(height.minHeight ? { height: height.minHeight } : {}) }}
        key={`${row.id}:${column.id}`}
      >
        {value}
      </TableCell>
    );
  });
  const columnTags = (side: string) => columns.map((column, index) => {
    const width = columnWidths?.[index] ?? fittedWidths?.[index] ?? columnWidthOf(tableV2, column.id);
    return <col key={`${side}${column.id}`} style={width ? { width: `${width}px` } : undefined} />;
  });

  const summary = (position: TableSummaryBox["position"]) => (boxed
    ? <ConclusionBoxes tableV2={tableV2} position={position} formulaResults={formulaResults} />
    : <SummaryBoxes tableV2={tableV2} position={position} />);
  if (boxed && printsOnlyBoxes(tableV2)) {
    return (
      <div
        className="w-full"
        style={{ paddingTop: print.spacingBefore || undefined, paddingBottom: print.spacingAfter || undefined, paddingLeft: print.indent || undefined }}
        data-boxes-only=""
      >
        <TableNotes tableV2={tableV2} position="top" />
        {summary("top")}
        {printedBoxLines(arrangeBoxes(tableV2), "top", (row) => boxRowPrintedText(tableV2, row, formulaResults, presentation)).length ? <div className="h-1.5" aria-hidden="true" /> : null}
        <TableNotes tableV2={tableV2} position="table" />
        {summary("bottom")}
        <TableNotes tableV2={tableV2} position="bottom" />
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className="w-full overflow-hidden"
      style={{
        paddingTop: opens && print.spacingBefore ? print.spacingBefore : undefined,
        paddingBottom: closes && print.spacingAfter ? print.spacingAfter : undefined,
        paddingLeft: print.indent || undefined,
      }}
      data-table-align={print.align}
    >
      {opens ? <TableNotes tableV2={tableV2} position="top" /> : null}
      {opens ? summary("top") : null}
      {/* One format for every table, the ones the appraiser configures and the
          ones the calculation writes: the size of the concepts around them,
          whatever the number of columns (video 5.4: one size in every table),
          in dark gray. Column widths follow the content so amounts stay on one
          line; a table of many columns takes less room around each value. */}
      <table
        ref={tableRef}
        className={cn(
          "border-collapse",
          TABLE_TEXT,
          TABLE_TEXT_SIZE,
          // "Ajustar al contenido": as wide as its columns need, no wider than the page.
          plain ? "w-2/3 font-bold" : contentWidth && !fitted ? "w-auto max-w-full" : "w-full",
          // Narrower than the page, it sits where "Alineación" says.
          (plain || (contentWidth && !fitted)) && print.align === "center" && "mx-auto",
          (plain || (contentWidth && !fitted)) && print.align === "right" && "ml-auto",
          (columnWidths || fitted) && "table-fixed",
          tableV2.schema?.keepTogether && "break-inside-avoid",
          framed && !halves && !wholeFrame && chosenFrame === undefined && TABLE_FRAME,
        )}
        // Only this table takes the smaller letter it needs to fit the page.
        style={fitted || wholeFrame ? { ...(fitted ? { fontSize: `${fitted.fontPx}px` } : {}), ...(wholeFrame ? { border: frame } : {}) } : undefined}
        data-table-frame-header={wholeFrame ? "" : undefined}
        data-split-table=""
        data-table-frame={framed ? chosenFrame ?? "" : undefined}
        // Kept whole on one page when it fits: the pagination moves it, and the print engine does not break it either.
        data-keep-together={tableV2.schema?.keepTogether ? "" : undefined}
        data-table-width={tableV2.schema?.widthMode === "content" ? "content" : undefined}
        data-table-fit-step={fitted ? fitted.step : undefined}
        data-table-fits={fitted ? String(fitted.fits) : undefined}
        data-table-halves={halves ? "" : undefined}
      >
        <colgroup>
          {columnTags("")}
          {halves ? <col style={{ width: `${HALVES_GAP_PX}px` }} /> : null}
          {halves ? columnTags("right-") : null}
        </colgroup>
        {caption ? <TableCaption className={cn("mt-0 mb-1", TABLE_TEXT_SIZE)} style={cellStyleCss(tableCellStyle(tableV2, TITLE_STYLE_KEY))}>{caption}{opens ? null : " (continúa)"}</TableCaption> : null}
        {plain ? null : renderSchemaHeader(tableV2, columns, { fit: fitted, compact: tightHeader, halves: Boolean(halves) })}
        <TableBody style={framed && !halves && !wholeFrame && chosenFrame !== undefined ? { border: frame } : undefined}>
          {lines.map(({ row, right }, index) => (
            // Gray and white rows alternate, first one gray, as in the appraiser's own format;
            // by the row's place in the whole table, so a continuation follows on.
            // A table that names its shaded rows (the «calificación» rows of the rate table) shades only those.
            <TableRow className={cn(plain || (framed && halves) ? "border-0" : "border-slate-300", tightLines && "leading-[1.15]", tightLines && shaded?.has(row.id) && "text-[0.86em] leading-[1.1]", !plain && (shaded ? shaded.has(row.id) : (firstRow + index) % 2 === 0) && "bg-[var(--doc-zebra,#F1F5F9)]")} style={rules !== undefined && !(framed && halves) && index < lines.length - 1 ? { borderBottomWidth: rules } : undefined} data-split-table-row="" data-shaded-row={shaded?.has(row.id) ? "" : undefined} key={row.id}>
              {cellsOf(row, index === 0, index === lines.length - 1)}
              {halves ? <td aria-hidden="true" className={framed ? FRAMED_GAP : HALVES_GAP} /> : null}
              {right ? cellsOf(right, index === 0, !lines[index + 1]?.right) : halves ? <td aria-hidden="true" className={framed ? FRAMED_GAP : HALVES_GAP} colSpan={columns.length} /> : null}
            </TableRow>
          ))}
        </TableBody>
      </table>
      {closes && tableV2.schema?.resultGroups && (
        <ResultGroups groups={tableV2.schema.resultGroups} tableV2={tableV2} formulaResults={formulaResults} />
      )}
      {closes ? <TableNotes tableV2={tableV2} position="table" /> : null}
      {closes ? summary("bottom") : null}
      {closes ? <TableNotes tableV2={tableV2} position="bottom" /> : null}
    </div>
  );
}

/** The frame that closes the rows of a table, not its title nor its headers (video 9.2, 19:44; print rules, entry 3). */
const TABLE_FRAME = "[&>tbody]:border-[1.5px] [&>tbody]:border-[var(--doc-rule,#A9BCD6)]";
/** Between two framed halves: white; the rules of the rows are of their cells, so none crosses it. */
const FRAMED_GAP = "border-0 bg-white p-0 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]";
const DEFAULT_FRAME = "1.5px solid var(--doc-rule, #A9BCD6)";
/** The frame of one half, on its outer cells, and the lines between its rows. */
const halfFrame = (frame: string, rules: number | undefined, column: number, columns: number, first: boolean, last: boolean): CSSProperties => ({
  ...(column === 0 ? { borderLeft: frame } : {}),
  ...(column === columns - 1 ? { borderRight: frame } : {}),
  ...(first ? { borderTop: frame } : {}),
  borderBottom: last ? frame : `${rules ?? 1}px solid var(--color-slate-300)`,
});

/** The lines of a table in two halves that a page prints: the row of the left half and, beside it, the one of the right. */
function halvedLines<T>(rows: T[], fragment?: DocumentTableFragment): Array<{ row: T; right: T | undefined }> {
  const { left, right } = halvesRows(rows, fragment?.from ?? 0, fragment?.to ?? halvesLineCount(rows.length));
  return left.map((row, index) => ({ row, right: right[index] }));
}

/** Width of an element's content box in px and its letter, kept up to date; null until laid out. */
function useContentBox(ref: RefObject<HTMLElement | null>): { width: number; fontFamily: string } | null {
  const [box, setBox] = useState<{ width: number; fontFamily: string } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => {
      const style = window.getComputedStyle(element);
      const width = element.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0);
      setBox((current) => (width > 0 && (current?.width !== width || current.fontFamily !== style.fontFamily) ? { width, fontFamily: style.fontFamily } : current));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return box;
}

/** How many times the browser finished bringing letters, while `watch`; 0 otherwise. */
function useLoadedFonts(watch: boolean): number {
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    if (!watch || typeof document === "undefined" || !document.fonts) return;
    const bump = () => setLoaded((current) => current + 1);
    document.fonts.addEventListener("loadingdone", bump);
    return () => document.fonts.removeEventListener("loadingdone", bump);
  }, [watch]);
  return loaded;
}

/**
 * How a printed table fits its page (table-print-fit.ts). Estimated from its
 * text; after layout, a table still wider than the page or a value still out
 * of its cell takes the next step. A fragment of a table split across pages
 * prints with the step the whole table took when measured.
 */
function usePrintFit({
  tableV2,
  formulaResults,
  presentation,
  plain,
  fragment,
  wrapperRef,
  tableRef,
  halvable,
  rowCount,
}: {
  tableV2: TableV2;
  formulaResults: Map<string, FormulaResult>;
  presentation: NumberPresentation;
  plain: boolean;
  fragment?: DocumentTableFragment;
  wrapperRef: RefObject<HTMLDivElement | null>;
  tableRef: RefObject<HTMLTableElement | null>;
  /** The table may print in two halves side by side (table-halves.ts). */
  halvable: boolean;
  rowCount: number;
}): { fit: TablePrintFit; halves: TableHalvesFit | null } {
  const box = useContentBox(wrapperRef);
  const width = box?.width ?? null;
  // Measured with the document's own letter.
  const fontFamily = box?.fontFamily ?? "";
  // A letter the document chose may arrive after the first layout: measured again with it.
  const { typography } = usePagePresentation();
  const fonts = useLoadedFonts(Boolean(typography?.typeface));
  const measure = useMemo(() => (fonts >= 0 ? canvasTextMeasure(fontFamily) : textWidthEm), [fontFamily, fonts]);
  // Print rules, entry 5: a cell in bold is measured in bold, so its word does not break (video 9.15, 01:32).
  const measureBold = printsWith(usePrintVersion(), 5);
  const columns = useMemo(() => printFitColumns(tableV2, formulaResults, presentation, { measureBold }), [tableV2, formulaResults, presentation, measureBold]);
  const textScale = textScaleOf(typography);
  const key = `${width}|${textScale === 1 ? "" : `${textScale}|`}${fonts ? `${fonts}|` : ""}${columns.map((column) => `${column.width ?? ""}:${column.header}:${column.cells.join("|")}:${column.bold?.map(Number).join("") ?? ""}`).join("||")}`;
  // Steps taken after layout, for this content and width only.
  const [overflow, setOverflow] = useState<{ key: string; fromStep: number }>({ key: "", fromStep: 0 });
  const measured = fragment?.fitStep;
  // Its halves first; a half that overflows even at its smallest letter leaves the table in one column.
  const halvesKey = `halves|${key}`;
  const halvesFromStep = measured !== undefined ? measured + 1 : overflow.key === halvesKey ? overflow.fromStep : 1;
  const tryHalves = halvable && (fragment ? fragment.halves === true : overflow.key !== key);
  const halves = useMemo(
    () => (tryHalves && width !== null ? planTableHalves(columns, rowCount, width, { fromStep: halvesFromStep, measure, textScale }) : null),
    [columns, halvesFromStep, measure, rowCount, textScale, tryHalves, width],
  );
  const fromStep = measured !== undefined ? measured + 1 : overflow.key === key ? overflow.fromStep : 0;
  const fit = useMemo<TablePrintFit>(
    () => (plain || width === null ? { kind: "natural" } : halves ? { kind: "fit", fits: true, ...halves } : planTablePrintFit(columns, width, { fromStep, measure, textScale })),
    [columns, fromStep, halves, measure, plain, textScale, width],
  );
  const step = fit.kind === "fit" ? fit.step : -1;
  const squeezed = fit.kind === "fit" && !fit.fits;
  const layoutInvalidation = useLayoutInvalidation();

  useLayoutEffect(() => {
    const grid = tableRef.current;
    if (!grid || width === null || plain || measured !== undefined) return;
    if (squeezed || step >= TABLE_FIT_STEPS.length - 1) return;
    const cells = Array.from(grid.querySelectorAll<HTMLElement>("th, td"));
    const overflows = grid.offsetWidth > width + 1 || cells.some((cell) => cell.scrollWidth > cell.clientWidth + 1);
    // No step left for its halves: one column, as any table, which then takes its own steps.
    const moreHalves = halves && planTableHalves(columns, rowCount, width, { fromStep: step + 2, measure, textScale });
    const next = { key: moreHalves ? halvesKey : key, fromStep: halves && !moreHalves ? 0 : step + 2 };
    if (overflows) setOverflow(next);
  }, [columns, halves, halvesKey, key, measure, measured, plain, rowCount, squeezed, step, tableRef, textScale, width]);

  // The pages are measured again once the table changed its letter.
  useLayoutEffect(() => {
    if (step >= 0) layoutInvalidation?.requestPagination();
  }, [step, halves, layoutInvalidation]);

  return { fit, halves };
}

function CompactDocumentTable({ table }: { table: TableContent }) {
  const tableV2 = ensureTableV2(table);
  const formulaResults = useMemo(() => evaluateTableFormulas(tableV2), [tableV2]);
  const presentation = useNumberPresentation();
  const columns = printableColumns(tableV2);

  return (
    <table className="w-full border-collapse table-fixed text-[11px]">
      <colgroup>
        {columns.map((column) => (
          <col key={column.id} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {columns.map((column) => (
            <th className="border border-slate-300 px-1 py-0.5 text-left text-wrap font-bold break-words" key={column.id}>{column.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {printableRows(tableV2).map((row) => (
          <tr key={row.id}>
            {columns.map((column) => (
              <td className="overflow-hidden break-words border border-slate-300 px-1 py-0.5" key={column.id}>
                {getCellPrintedValue(tableV2, row.id, column.id, formulaResults, presentation)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
