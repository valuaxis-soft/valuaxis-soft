import { useEffect, useState } from "react";

/** Texts longer than this keep the width the table gives them (a description, an address): they are read scrolling in their field. */
const MEASURED_CHARS = 32;
/** The cell's own margins around what it holds. */
const CELL_MARGIN_PX = 12;
/** The handle of the row, before what the capture puts at its end. */
const ROW_HANDLE_PX = 32;
/** The place of the actions at the end of the rows, among the widths. */
export const ROW_ACTIONS_COLUMN = -1;

let canvas: CanvasRenderingContext2D | null | undefined;

function textWidth(text: string, element: Element, limit: number): number {
  if (!text || text.length > limit) return 0;
  canvas ??= document.createElement("canvas").getContext("2d");
  if (!canvas) return 0;
  const style = window.getComputedStyle(element);
  canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return Math.ceil(canvas.measureText(text).width);
}

function chrome(element: Element): number {
  const style = window.getComputedStyle(element);
  return [style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth].reduce((sum, side) => sum + (Number.parseFloat(side) || 0), 0);
}

/** What a part of a capture field needs to show whole: its text, its arrow, its sign. Texts longer than `limit` ask for nothing. */
function needOf(element: Element, limit = MEASURED_CHARS): number {
  const style = window.getComputedStyle(element);
  // What floats over another part (the arrow over its list) takes no room of its own.
  if (style.display === "none" || style.position === "absolute" || style.position === "fixed") return 0;
  const least = Number.parseFloat(style.minWidth) || 0;
  if (element instanceof HTMLInputElement) {
    if (element.type === "checkbox" || element.type === "radio") return element.offsetWidth;
    // A formula being looked at is read in the bar: entering a cell does not widen its column and move the ones beside it.
    const text = element.value.startsWith("=") ? element.placeholder || element.dataset.result || "" : element.value || element.placeholder;
    return Math.max(least, textWidth(text, element, limit) + chrome(element) + 4);
  }
  if (element instanceof HTMLSelectElement) return Math.max(least, textWidth(element.selectedOptions[0]?.textContent?.trim() ?? "", element, limit) + chrome(element) + 24);
  if (element instanceof SVGElement) return element.getBoundingClientRect().width;
  const children = [...element.children];
  if (!children.length) return textWidth(element.textContent?.trim() ?? "", element, limit) + chrome(element);
  const gap = Number.parseFloat(style.columnGap) || 0;
  const needs = children.map((child) => needOf(child, limit));
  const inRow = style.display === "contents" || (style.display.includes("flex") && style.flexDirection.startsWith("row"));
  const inner = inRow ? needs.reduce((sum, need) => sum + need, 0) + gap * Math.max(0, needs.filter((need) => need > 0).length - 1) : Math.max(0, ...needs);
  // A list with its arrow over it is as wide as it was drawn.
  return Math.max(inner + chrome(element), element.hasAttribute("data-conservation-list") ? (element as HTMLElement).offsetWidth : 0);
}

export type CaptureColumnWidths = {
  /** The least each column takes, by its place (and `ROW_ACTIONS_COLUMN`): its fields with their lists and signs. */
  least: Readonly<Record<number, number>>;
  /**
   * What the cells of a column measure with their whole texts, however long,
   * when every one of its cells is a field of the capture: the fields have
   * their own type size, so the width is measured and not guessed by the
   * count of characters (video obs1, 14 Dec 2026: «Ubicación» was a third
   * wider than its text).
   */
  content: Readonly<Record<number, number>>;
};

const NO_WIDTHS: CaptureColumnWidths = { least: {}, content: {} };

/**
 * The room the fields of a calculation's capture need in each column of its
 * table, by the place of the column: a list, its arrow or a sign beside a
 * value never sits over the value of the next column (video 8.16, 03:55:
 * «está encimado… si ocupan más espacio, tómenlo»). Only the editor widens;
 * the dictamen keeps its own widths.
 */
export function useCaptureColumnWidths(tableId: string, enabled: boolean): CaptureColumnWidths {
  const [widths, setWidths] = useState<CaptureColumnWidths>(NO_WIDTHS);
  useEffect(() => {
    if (!enabled) return;
    const body = document.querySelector(`[data-table-editor="${window.CSS.escape(tableId)}"] tbody`);
    if (!body) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const next: Record<number, number> = {};
      const whole: Record<number, number> = {};
      const fields: Record<number, number> = {};
      for (const slot of body.querySelectorAll<HTMLElement>("td[data-grid-col] [data-capture-slot]")) {
        const column = Number((slot.closest("td") as HTMLElement).dataset.gridCol);
        next[column] = Math.max(next[column] ?? 0, Math.ceil(needOf(slot)) + CELL_MARGIN_PX);
        // A slot still without its field says nothing of what the column holds.
        if (!slot.childElementCount) continue;
        whole[column] = Math.max(whole[column] ?? 0, Math.ceil(needOf(slot, Infinity)) + CELL_MARGIN_PX);
        fields[column] = (fields[column] ?? 0) + 1;
      }
      const rows = body.querySelectorAll(":scope > tr").length;
      const content = Object.fromEntries(Object.entries(whole).filter(([column]) => fields[Number(column)] === rows));
      // What the capture puts at the end of each row (a trash, a link) takes what it measures.
      for (const slot of body.querySelectorAll<HTMLElement>("td:last-child [data-capture-slot]")) {
        next[ROW_ACTIONS_COLUMN] = Math.max(next[ROW_ACTIONS_COLUMN] ?? 0, slot.scrollWidth + ROW_HANDLE_PX);
      }
      const measured: CaptureColumnWidths = { least: next, content };
      setWidths((current) => (JSON.stringify(current) === JSON.stringify(measured) ? current : measured));
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(body, { childList: true, subtree: true, attributes: true, attributeFilter: ["value", "placeholder", "data-grid-col"] });
    body.addEventListener("input", schedule);
    body.addEventListener("change", schedule);
    schedule();
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      body.removeEventListener("input", schedule);
      body.removeEventListener("change", schedule);
    };
  }, [enabled, tableId]);
  return widths;
}
