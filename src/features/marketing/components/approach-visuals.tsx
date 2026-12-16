import type { CSSProperties } from "react";

/**
 * The drawing of the alternative methods band. Decorative; it builds itself
 * when it scrolls into view (sequence classes in motion.css).
 */

/** Delay variables for one element of a sequence. */
const at = (base: number, index = 0, stagger?: number): CSSProperties =>
  ({
    ["--vx-base" as string]: `${base}ms`,
    ["--vx-i" as string]: index,
    ...(stagger === undefined ? {} : { ["--vx-stagger" as string]: `${stagger}ms` }),
  }) as CSSProperties;

/** A scatter of comparables with the fitted regression line drawn on entry. */
export function RegressionVisual() {
  const dots = [
    [30, 150], [52, 138], [70, 142], [92, 118], [108, 124], [130, 100], [148, 106], [170, 84], [186, 90], [206, 70], [226, 74], [244, 52],
  ];
  return (
    <svg viewBox="0 0 270 180" className="h-auto w-full" aria-hidden="true">
      <path d="M18 168h240M18 12v156" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
      {[48, 88, 128].map((y) => (
        <path key={y} d={`M18 ${y}h240`} stroke="currentColor" strokeOpacity="0.08" />
      ))}
      {dots.map(([x, y], index) => (
        <circle key={index} cx={x} cy={y} r="4.5" className="vx-seq-pop fill-ink-foreground/85" style={at(100, index, 60)} />
      ))}
      <path d="M22 158 252 46" className="vx-draw stroke-brand" strokeWidth="3" strokeLinecap="round" style={{ ["--vx-draw-length" as string]: 260 }} />
      <circle cx="196" cy="73" r="7" className="vx-seq-pop fill-highlight stroke-ink" strokeWidth="2.5" style={at(1300)} />
    </svg>
  );
}
