"use client";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VALUE_CHART_WIDTH, type ValueChartStyle } from "@/features/valuations/model";
import { ValueChart, type ChartRow } from "../conclusion-preview-modules";

const STYLES: Array<{ value: ValueChartStyle; label: string }> = [
  { value: "bars", label: "Barras verticales" },
  { value: "bars-3d", label: "Barras en relieve (3D)" },
  { value: "horizontal", label: "Barras horizontales" },
  { value: "pie", label: "Pastel" },
];

/**
 * The conclusion's subbloque of the chart of the values: its style (video
 * 8.15, 3:10: «la grafiquita, con alguna personalización, estilo… en 3D»).
 * The chart draws the values of the resumen de valores; the subbloque is
 * moved, hidden and titled as any other.
 */
export function ValueChartStyleControl({ style, width, beside, rows, readOnly, onChange, onWidthChange }: {
  style: ValueChartStyle;
  /** Its size in % of the page; absent, the usual one. */
  width?: number;
  /** Beside the values: it shares the width of the page with them. */
  beside: boolean;
  /** What it draws, as it prints. */
  rows: ChartRow[];
  readOnly: boolean;
  onChange: (style: ValueChartStyle) => void;
  onWidthChange: (width: number) => void;
}) {
  const max = beside ? VALUE_CHART_WIDTH.besideMax : VALUE_CHART_WIDTH.max;
  const size = Math.min(max, width ?? (beside ? VALUE_CHART_WIDTH.beside : VALUE_CHART_WIDTH.alone));
  const resize = (step: number) => onWidthChange(Math.min(max, Math.max(VALUE_CHART_WIDTH.min, size + step)));
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-xs" data-value-chart-style>
      <label htmlFor="value-chart-style" className="font-medium">Estilo de la gráfica</label>
      <NativeSelect
        id="value-chart-style"
        size="sm"
        className="w-56 max-w-full"
        disabled={readOnly}
        value={style}
        onChange={(event) => onChange(event.target.value as ValueChartStyle)}
      >
        {STYLES.map((option) => <NativeSelectOption key={option.value} value={option.value}>{option.label}</NativeSelectOption>)}
      </NativeSelect>
      <span className="flex items-center gap-1" data-value-chart-size={size}>
        <span className="font-medium">Tamaño</span>
        <Button type="button" size="icon-xs" variant="outline" aria-label="Hacer más chica la gráfica" disabled={readOnly || size <= VALUE_CHART_WIDTH.min} onClick={() => resize(-4)}><Minus /></Button>
        <span className="min-w-10 text-center tabular-nums">{size} %</span>
        <Button type="button" size="icon-xs" variant="outline" aria-label="Hacer más grande la gráfica" disabled={readOnly || size >= max} onClick={() => resize(4)}><Plus /></Button>
      </span>
      <span className="text-muted-foreground">Dibuja los valores del subbloque «Resumen de valores», con los colores del avalúo. {beside ? "Junto a los valores ocupa hasta la mitad de la página; se mueve arrastrando su subbloque." : "Arrastra su subbloque a un lado del resumen para imprimirla junto a los valores."}</span>
    </div>
    {rows.length ? (
      <div className="mx-auto w-full max-w-sm rounded-md border bg-white p-2 text-slate-900" data-value-chart-preview=""><ValueChart rows={rows} style={style} caption={false} /></div>
    ) : (
      <p className="text-xs text-muted-foreground">La gráfica aparece cuando el resumen de valores tiene importes.</p>
    )}
    </div>
  );
}
