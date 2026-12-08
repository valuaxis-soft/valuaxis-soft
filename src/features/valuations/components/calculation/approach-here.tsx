import { MapPin } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The calculations other than the markets that carry their «Estás en» bar.
 * The alternative methods carry theirs with a tab per method, as the markets
 * (`HereTabs`, audio of 7 Dec 2026), in the turquoise they had here.
 */
export type ApproachHereKey = "COSTOS" | "INGRESOS";

/**
 * The colour and the name of each one (video 9.5, 06:10: «agregar a esta
 * misma cintilla los demás cálculos… costos… verde, ingresos amarillo y los
 * métodos alternativos algún otro color»), from the tokens of globals.css.
 */
export const APPROACH_HERE: Record<ApproachHereKey, { label: string; here: string }> = {
  COSTOS: { label: "Enfoque de costos", here: "border-chart-2 bg-approach-cost" },
  INGRESOS: { label: "Enfoque de ingresos", here: "border-chart-3 bg-approach-income" },
};

export const isApproachHereKey = (key: string): key is ApproachHereKey => key in APPROACH_HERE;

/**
 * Where the appraiser is, as a market's bar says it (V7.2-02): in sight over
 * the whole section while it scrolls, in the colour of its calculation.
 */
export function ApproachHere({ approach }: { approach: ApproachHereKey }) {
  const { label, here } = APPROACH_HERE[approach];
  return (
    <div className={cn("flex items-center gap-2 rounded-md border border-l-4 px-2 py-1 text-sm text-foreground shadow-sm", here)} data-approach-here={approach}>
      <MapPin className="size-4 shrink-0" aria-hidden />
      <span>Estás en:</span>
      <span className="font-semibold">{label}</span>
    </div>
  );
}
