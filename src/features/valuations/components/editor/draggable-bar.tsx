"use client";

/**
 * A floating bar the appraiser drags out of the way by its handle (video
 * 9.16, 13:18: «una manita para arrastrarla, moverla por si estorba»): the
 * formula bar and the bar of the cells selected cover what they are about.
 * Where it was left is kept while the page is open, for every bar of its
 * kind; a double click on the handle puts it back.
 */
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from "react";
import { GripVertical } from "lucide-react";

import { cn } from "@/lib/utils";

export type BarOffset = { x: number; y: number };

const ORIGIN: BarOffset = { x: 0, y: 0 };

/** Where each kind of bar was left, while the page is open. */
const offsets = new Map<string, BarOffset>();

/**
 * The offset moved by `delta`, kept so the bar never leaves the window:
 * `box` is where the bar is now, `view` the window's size.
 */
export function clampedOffset(
  start: BarOffset,
  delta: BarOffset,
  box: { left: number; top: number; width: number; height: number },
  view: { width: number; height: number },
  margin = 8,
): BarOffset {
  const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
  // The bar's place with no offset; the new offset keeps it inside the window.
  const baseLeft = box.left - start.x;
  const baseTop = box.top - start.y;
  return {
    x: clamp(start.x + delta.x, margin - baseLeft, view.width - margin - box.width - baseLeft),
    y: clamp(start.y + delta.y, margin - baseTop, view.height - margin - box.height - baseTop),
  };
}

/** The offset of the bar of `kind` held by `barRef`, and the handle that drags it. */
export function useDraggableBar(kind: string, barRef: RefObject<HTMLElement | null>) {
  const [offset, setOffset] = useState<BarOffset>(() => offsets.get(kind) ?? ORIGIN);
  const drag = useRef<{ pointer: BarOffset; start: BarOffset; box: DOMRect } | null>(null);
  useEffect(() => {
    if (offset.x || offset.y) offsets.set(kind, offset);
    else offsets.delete(kind);
  }, [kind, offset]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !barRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: { x: event.clientX, y: event.clientY }, start: offset, box: barRef.current.getBoundingClientRect() };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current) return;
    const delta = { x: event.clientX - current.pointer.x, y: event.clientY - current.pointer.y };
    setOffset(clampedOffset(current.start, delta, current.box, { width: window.innerWidth, height: window.innerHeight }));
  };
  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const style: CSSProperties | undefined = offset.x || offset.y ? { translate: `${offset.x}px ${offset.y}px` } : undefined;
  return {
    style,
    moved: Boolean(offset.x || offset.y),
    handle: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onDoubleClick: () => setOffset(ORIGIN),
    },
  };
}

/** The handle: a grip the bar is dragged by; a double click puts the bar back. */
export function BarHandle({ handle, label, className }: { handle: ReturnType<typeof useDraggableBar>["handle"]; label: string; className?: string }) {
  return (
    <span
      role="button"
      tabIndex={-1}
      aria-label={`Mover ${label}`}
      title={`Arrastra para mover ${label}; doble clic la regresa a su lugar`}
      className={cn("inline-flex shrink-0 cursor-grab touch-none items-center justify-center rounded-sm opacity-70 hover:bg-foreground/5 hover:opacity-100 active:cursor-grabbing", className)}
      data-bar-handle=""
      {...handle}
    >
      <GripVertical className="size-4" aria-hidden />
    </span>
  );
}
