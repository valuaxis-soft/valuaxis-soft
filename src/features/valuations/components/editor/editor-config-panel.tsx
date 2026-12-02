"use client";

import { ChevronDown, CircleHelp, Settings, TriangleAlert } from "lucide-react";
import { useId, useSyncExternalStore, type ReactNode } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * What the appraiser sets and the dictamen does not print, set apart from the
 * content that prints: a dashed border, its own background, a gear and the
 * label "Configuración — no se imprime".
 */
export function EditorConfigPanel({
  title,
  description,
  badge = "Configuración — no se imprime",
  fold,
  actions,
  children,
  className,
}: {
  title: string;
  /** It folds: remembered in this browser by its id, open until it is folded; folded, what it holds in one line. */
  fold?: { id: string; summary: ReactNode };
  /** On its header, in sight also while it is folded. */
  actions?: ReactNode;
  /** What the panel says of itself; the carátula's holds the header of the pages, which does print. */
  badge?: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const contentId = useId();
  const open = useSyncExternalStore(subscribeFold, () => (fold ? readFold(fold.id) : null), () => null) !== "0";
  return (
    <section
      className={cn("grid grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border-2 border-dashed border-muted-foreground/30 bg-muted/60 p-3 dark:bg-muted/40", className)}
      data-editor-config=""
      aria-label={title}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        {fold ? (
          <h3 className="min-w-0 flex-1 basis-60">
            <button
              type="button"
              className="flex w-full min-w-0 items-center gap-2 rounded-md text-left text-sm font-semibold outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
              aria-expanded={open}
              aria-controls={contentId}
              onClick={() => writeFold(fold.id, !open)}
              data-config-panel-fold={fold.id}
            >
              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden="true" />
              <Settings className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="shrink-0">{title}</span>
              <span className={cn("min-w-0 flex-1 truncate text-xs font-normal text-muted-foreground", open && "invisible")}>{fold.summary}</span>
            </button>
          </h3>
        ) : (
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Settings className="size-4 text-muted-foreground" aria-hidden="true" />
          {title}
        </h3>
        )}
        {actions}
        <span className="rounded-full border border-dashed border-muted-foreground/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {badge}
        </span>
      </header>
      {description ? <p className="-mt-1 text-xs text-muted-foreground">{description}</p> : null}
      {fold ? <div id={contentId} className="grid grid-cols-[minmax(0,1fr)] gap-2" hidden={!open}>{children}</div> : children}
    </section>
  );
}

/** The long explanation of a choice, behind a «?» reached with the mouse or the keyboard, so the panel stays short. */
export function ConfigHint({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="inline-flex shrink-0 rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
            aria-label={label}
            title={label}
          />
        }
      >
        <CircleHelp className="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3 text-xs text-muted-foreground" data-config-hint="">{children}</PopoverContent>
    </Popover>
  );
}

const FOLD_KEY = "valuaxis:config-abierta:";
const FOLD_EVENT = "valuaxis:config-abierta";

function readFold(id: string): string | null {
  try {
    return window.localStorage.getItem(FOLD_KEY + id);
  } catch {
    return null;
  }
}

function writeFold(id: string, open: boolean) {
  try {
    window.localStorage.setItem(FOLD_KEY + id, open ? "1" : "0");
  } catch {
    // Without storage it stays as it is.
  }
  window.dispatchEvent(new Event(FOLD_EVENT));
}

function subscribeFold(onChange: () => void) {
  window.addEventListener(FOLD_EVENT, onChange);
  return () => window.removeEventListener(FOLD_EVENT, onChange);
}

/**
 * A part of the panel that folds, with what it holds in one line while it is
 * folded; whether it is open is remembered in this browser. What is wrong
 * inside (`problems`) shows on its header, folded or not.
 */
export function ConfigFold({
  id,
  title,
  summary,
  problems = [],
  children,
}: {
  id: string;
  title: string;
  summary: ReactNode;
  problems?: string[];
  children: ReactNode;
}) {
  const contentId = useId();
  const open = useSyncExternalStore(subscribeFold, () => readFold(id), () => null) === "1";
  const toggle = () => writeFold(id, !open);
  return (
    <section className="min-w-0 rounded-md border bg-background" data-config-fold={id}>
      <button
        type="button"
        className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-3 py-2 text-left outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={toggle}
      >
        <span className="text-sm font-medium">{title}</span>
        <span className={cn("min-w-0 flex-1 truncate text-xs text-muted-foreground", open && "invisible")}>{summary}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" />
      </button>
      {problems.length ? (
        <p className="flex items-start gap-1.5 px-3 pb-2 text-xs text-destructive" role="alert" data-config-problems={id}>
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          <span>{problems.join(" ")}</span>
        </p>
      ) : null}
      <div id={contentId} className="border-t p-3" hidden={!open}>{children}</div>
    </section>
  );
}

/** An on/off switch with its label beside it. */
export function ConfigSwitch({
  checked,
  disabled,
  label,
  description,
  compact = false,
  onCheckedChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  description?: string;
  /** Its description behind a «?», in one line. */
  compact?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label className={cn("flex gap-3", compact ? "items-center" : "items-start", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          checked ? "border-primary bg-primary" : "border-input bg-input/60",
        )}
      >
        <span className={cn("inline-block size-4 rounded-full bg-background shadow transition-transform", checked ? "translate-x-4" : "translate-x-0.5")} />
      </button>
      <span className="grid gap-0.5 text-sm">
        <span className="font-medium">{label}</span>
        {description && !compact ? <span className="text-xs text-muted-foreground">{description}</span> : null}
      </span>
      {description && compact ? <ConfigHint label={`Qué hace «${label}»`}>{description}</ConfigHint> : null}
    </label>
  );
}
