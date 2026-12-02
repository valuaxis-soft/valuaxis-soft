"use client";

import { AlertTriangle, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

/**
 * What a cell has to say (a formula that waits, one that reads a column that
 * is gone, letters in a figure), whole and readable in any table (video 9.3,
 * 06:00: «no sé qué dice la leyenda… una ventanita emergente»): a mark in the
 * cell and, over the page, a notice that opens while the pointer or the caret
 * is in the cell and is closed with its X or Escape. It never takes room in
 * the table nor covers its cell.
 */
export function CellNotice(props: {
  /** What the notice says; null when the cell has nothing to say. */
  text: string | null | undefined;
  tone?: "warning" | "error";
  /** The mark in the cell; without it the cell shows its state on its own. */
  mark?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { text, tone = "warning" } = props;
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const leaving = useRef<number | null>(null);
  const id = useId();

  const open = () => {
    if (leaving.current !== null) window.clearTimeout(leaving.current);
    leaving.current = null;
    const box = anchorRef.current?.getBoundingClientRect();
    if (!box || !text) return;
    const left = Math.max(8, Math.min(box.left, window.innerWidth - NOTICE_WIDTH - 8));
    // Under the cell, or over it near the bottom of the window (where the formula bar is).
    setPlace(box.bottom + 170 > window.innerHeight ? { left, bottom: window.innerHeight - box.top + 4 } : { left, top: box.bottom + 4 });
  };
  const leave = () => {
    if (leaving.current !== null) window.clearTimeout(leaving.current);
    leaving.current = window.setTimeout(() => {
      leaving.current = null;
      // The caret still in the cell keeps it; left, it opens again the next time.
      if (anchorRef.current?.contains(document.activeElement)) return;
      setPlace(null);
      setClosed(null);
    }, 160);
  };
  const close = () => setClosed(text ?? null);
  const shown = Boolean(text && place && closed !== text);

  // The notice follows its cell out of the way: the page that scrolls under it closes it.
  useEffect(() => {
    if (!shown) return undefined;
    const onScroll = () => setPlace(null);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setPlace(null); };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [shown]);

  return (
    <span
      ref={anchorRef}
      className={cn("relative flex w-full min-w-0 items-center", props.className)}
      data-cell-notice={text ?? undefined}
      aria-describedby={text ? id : undefined}
      onMouseEnter={open}
      // What it says may come while the pointer is already there.
      onMouseMove={() => { if (text && !place) open(); }}
      onMouseLeave={leave}
      onFocus={open}
      onBlur={leave}
    >
      {props.children}
      {text && props.mark !== false ? (
        <AlertTriangle
          aria-hidden
          className={cn("pointer-events-none absolute top-1/2 left-0.5 size-3 -translate-y-1/2", tone === "error" ? "text-destructive" : "text-amber-600 dark:text-amber-400")}
          data-formula-warning-mark=""
        />
      ) : null}
      {text ? <span id={id} className="sr-only">{text}</span> : null}
      {shown && place ? createPortal(
        <div
          role="status"
          className={cn(
            "fixed z-[70] flex items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm leading-snug font-normal whitespace-normal shadow-lg",
            tone === "error"
              ? "border-destructive/40 bg-card text-destructive"
              : "border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
          )}
          style={{ left: place.left, top: place.top, bottom: place.bottom, width: NOTICE_WIDTH, maxWidth: "calc(100vw - 1rem)" }}
          data-cell-notice-open=""
          onMouseEnter={open}
          onMouseLeave={leave}
          // The cell keeps the focus: the notice is only read and closed.
          onMouseDown={(event) => event.preventDefault()}
        >
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 flex-1">{text}</span>
          <button type="button" className="shrink-0 rounded-sm p-0.5 hover:bg-foreground/10" aria-label="Cerrar el aviso" onClick={close}>
            <X className="size-3.5" aria-hidden />
          </button>
        </div>,
        document.body,
      ) : null}
    </span>
  );
}

const NOTICE_WIDTH = 360;
