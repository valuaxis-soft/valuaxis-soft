import { MapPin } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A tab of the bar: its name, the dot and the border of its colour, and a mark after the name (a hidden block…). */
export type HereTab<K extends string> = { key: K; label: string; dot: string; border: string; mark?: ReactNode };

/**
 * «Estás en: [tabs]» (V7.2-02, V8.3): the bar over a calculation that says
 * which part is in front and changes it, filled with the pastel of the one
 * open (`here`) and its border on the left. Each tab carries the dot of its
 * colour; the one open, its border too. The markets' tabs (terrenos e
 * inmuebles en venta, rentas) and the alternative methods' (regresión lineal
 * múltiple, programación por metas, audio of 7 Dec 2026) are this one bar.
 * `children` go after the tabs (the «?», notices, «+ Agregar»).
 */
export function HereTabs<K extends string>(props: {
  tabs: ReadonlyArray<HereTab<K>>;
  active: K;
  onSelect: (key: K) => void;
  /** The pastel and the text colour of the bar, and its border, of the tab open. */
  here: string;
  border: string;
  label: string;
  /** Tabs even with one (a market among others that may be added); by default, with more than one. */
  asTabs?: boolean;
  children?: ReactNode;
} & { [data: `data-${string}`]: string | undefined }) {
  const { tabs, active, onSelect, here, border, label, asTabs = tabs.length > 1, children, ...data } = props;
  const current = tabs.find((tab) => tab.key === active);
  // It sticks over the section while it scrolls: on a solid card, so no table header shows through its pastel.
  return (
    <div className="rounded-md bg-card" data-here-bar="">
      <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-l-4 px-2 py-1 text-sm shadow-sm", border, here)} {...data}>
        <MapPin className="size-4 shrink-0" aria-hidden />
        <span>Estás en:</span>
        {asTabs ? (
          <div role="tablist" aria-label={label} className="inline-flex flex-wrap gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={tab.key === active}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-sm",
                  tab.key === active ? cn("bg-background font-semibold shadow-sm", tab.border) : "border-transparent font-medium text-foreground/75 hover:bg-background/60 hover:text-foreground",
                )}
                onClick={() => onSelect(tab.key)}
              >
                <span className={cn("size-2 shrink-0 rounded-full", tab.dot)} aria-hidden />
                {tab.label}
                {tab.mark}
              </button>
            ))}
          </div>
        ) : <strong className="font-semibold">{current?.label}</strong>}
        {children}
      </div>
    </div>
  );
}
