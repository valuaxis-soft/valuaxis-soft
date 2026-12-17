import type { CSSProperties, ReactNode } from "react";
import { ValuaxisLogo } from "@/components/brand/valuaxis-logo";
import { DOCUMENT_PALETTE_PRESETS, documentPaletteVars, type DocumentPalettePreset } from "@/features/valuations/services/document-palette";
import { cn } from "@/lib/utils";
import { COMPARABLES, HOMOLOGATION } from "./approach-mockups";
import { CoverPage, STRONG_BAR, STRONG_RULE, STRONG_TEXT } from "./hero-covers";

/** One palette for the whole document, as the dictamen prints it. */
const PALETTE = DOCUMENT_PALETTE_PRESETS.find((palette) => palette.key === "vino") as DocumentPalettePreset;

const PASTEL = "bg-[var(--doc-pastel,#BDD7EE)] text-[var(--doc-on-pastel,#00285A)]";
const ZEBRA = "bg-[var(--doc-zebra,#F1F5F9)]";
const RULE = "border-[var(--doc-rule,#A9BCD6)]";
/** Map markers take the palette's strong colour through `style` (an SVG attribute does not read variables). */
const STRONG_FILL: CSSProperties = { fill: "var(--caratula-dark-blue,#00285A)" };

/** Where each page starts when the stack fans out on entry (motion.css, `vx-seq-move`). */
const fanFrom = (transform: string, base: number): CSSProperties =>
  ({ ["--vx-from" as string]: transform, ["--vx-base" as string]: `${base}ms` }) as CSSProperties;

const pageMotion =
  "vx-seq-move absolute aspect-[8.5/11] w-[46%] transition-[translate,rotate] duration-500 ease-(--ease-out-quint)";

/**
 * A letter-size page of the invented dictamen: sizes in `em` of a font size
 * tied to the page's own width (`cqw`), so the page scales like a picture.
 */
function Page({ number, className, style, children }: { number: number; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div
      className={cn("@container overflow-hidden rounded-md bg-white text-[#1a1a1a] shadow-lift ring-1 ring-black/5", className)}
      style={{ ...(documentPaletteVars(PALETTE) as CSSProperties), ...style }}
    >
      <div className="relative flex h-full flex-col px-[3.6em] py-[2.8em] text-[2.05cqw] leading-snug">
        <div className={cn("flex items-end justify-between border-b pb-[0.6em]", STRONG_RULE)}>
          <ValuaxisLogo tone="light" className="h-[2.6em]" />
          <p className="text-right text-[0.72em] leading-tight">
            <b>NOMBRE DEL VALUADOR</b>
            <br />
            Folio: <b className={STRONG_TEXT}>VX-0001</b>
          </p>
        </div>
        {children}
        <p className="absolute right-[3.6em] bottom-[1.4em] text-[0.62em] text-neutral-500">Página {number} de 42</p>
      </div>
    </div>
  );
}

const Bar = ({ children }: { children: ReactNode }) => (
  <p className={cn("mt-[0.9em] py-[0.25em] text-center text-[0.86em] font-bold tracking-wide", STRONG_BAR)}>{children}</p>
);

const Sub = ({ children }: { children: ReactNode }) => (
  <p className={cn("mt-[0.9em] text-[0.74em] font-bold tracking-wide", STRONG_TEXT)}>{children}</p>
);

function MiniTable({ head, rows, wide }: { head: string[]; rows: ReactNode[][]; wide?: number }) {
  return (
    <table className={cn("mt-[0.4em] w-full border-collapse border text-[0.72em] leading-tight tabular-nums", RULE)}>
      <thead>
        <tr>
          {head.map((label, index) => (
            <th key={index} className={cn("border px-[0.4em] py-[0.3em] text-center font-bold", PASTEL, RULE)}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex} className={rowIndex % 2 === 1 ? ZEBRA : undefined}>
            {row.map((cell, index) => (
              <td
                key={index}
                className={cn(
                  "border-x px-[0.4em] py-[0.4em] whitespace-nowrap",
                  RULE,
                  index === 0 ? cn("text-center font-bold", STRONG_TEXT) : index === wide ? "text-left" : "text-right",
                  index === row.length - 1 && "font-bold",
                )}
              >
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Page 2: the market approach, with the same comparables and figures as the approaches section. */
function MarketPage({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <Page number={23} className={className} style={style}>
      <Bar>X. ENFOQUE DE MERCADO</Bar>
      <Sub>X.1 COMPARABLES · INMUEBLES EN VENTA</Sub>
      <MiniTable
        head={["Ref.", "Ubicación", "Oferta", "m²", "$/m²"]}
        wide={1}
        rows={COMPARABLES.map((row) => [row.ref, row.colonia, row.offer, row.area, row.unit])}
      />
      <Sub>X.2 HOMOLOGACIÓN</Sub>
      <MiniTable
        head={["Ref.", "Sup.", "Ubic.", "Edad", "Cons.", "Neg.", "FRe", "Homologado"]}
        rows={HOMOLOGATION.map((row) => [row[0], ...row.slice(2)])}
      />
      <div className="mt-[0.8em] grid grid-cols-3 gap-[0.5em] text-[0.72em] tabular-nums">
        {[
          ["Promedio", "$17,794.27"],
          ["Mediana", "$17,914.28"],
          ["Adoptado", "$18,000.00"],
        ].map(([label, value], index) => (
          <div key={label} className={cn("border px-[0.5em] py-[0.35em]", RULE, index === 2 && ZEBRA)}>
            <p className={index === 2 ? STRONG_TEXT : "text-neutral-600"}>{label} /m²</p>
            <p className={cn("font-bold", index === 2 && STRONG_TEXT)}>{value}</p>
          </div>
        ))}
      </div>
      <p className="mt-[0.7em] text-[0.68em] text-neutral-600">
        Superficie construida del sujeto: 215.00 m² × $18,000.00 /m² = $3,870,000.00
      </p>
      <Sub>X.3 JUSTIFICACIÓN DE FACTORES</Sub>
      <p className="mt-[0.4em] text-justify text-[0.7em] leading-snug text-neutral-600">
        Superficie: se compara la del comparable con la del sujeto. Ubicación: frente a calle o avenida y cercanía a servicios.
        Edad y conservación: según la inspección y las fotografías de cada anuncio. Negociación: descuento usual de la oferta
        en la zona.
      </p>
      <div className="mt-auto mb-[1.8em]">
        <p className={cn("py-[0.2em] text-center text-[0.66em] font-bold tracking-wide", STRONG_BAR)}>CONCLUSIÓN</p>
        <div className={cn("mt-[0.3em] border px-[1em] py-[0.6em] text-center", ZEBRA, STRONG_RULE)}>
          <p className={cn("text-[0.66em] font-bold", STRONG_TEXT)}>VALOR COMPARATIVO DE MERCADO</p>
          <p className={cn("text-[1.3em] leading-tight font-bold tabular-nums", STRONG_TEXT)}>$3,870,000.00 M.N.</p>
        </div>
      </div>
    </Page>
  );
}

/** The comparables on the micro-location croquis, in the same order as the tables. */
const PINS = [
  { x: 44, y: 34 },
  { x: 160, y: 30 },
  { x: 30, y: 118 },
  { x: 170, y: 116 },
  { x: 128, y: 150 },
];

const STREETS = [
  { d: "M0 56h200", label: "Calle Fresno", x: 6, y: 58 },
  { d: "M0 100h200", label: "Av. de los Pinos", x: 8, y: 102 },
  { d: "M70 0v170", label: "Calle Cedro", x: 73, y: 164, vertical: true },
  { d: "M140 0v170", label: "Av. Santa Fe", x: 143, y: 40, vertical: true },
];

/** Page 3: the annexed croquis, saved as an image of the valuation (north arrow, subject and comparables). */
function CroquisPage({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <Page number={41} className={className} style={style}>
      <Bar>ANEXO 2 · CROQUIS DE UBICACIÓN</Bar>
      <Sub>MICROLOCALIZACIÓN</Sub>
      <svg viewBox="0 0 200 170" className={cn("mt-[0.4em] w-full border", RULE)} aria-hidden="true">
        <rect width="200" height="170" fill="oklch(0.965 0.008 95)" />
        {/* Blocks between the streets, and a park */}
        <g fill="oklch(0.93 0.008 85)">
          {[
            [6, 6, 58, 44],
            [76, 6, 58, 44],
            [146, 6, 48, 44],
            [6, 62, 58, 32],
            [146, 62, 48, 32],
            [6, 106, 58, 58],
            [146, 106, 48, 58],
          ].map(([x, y, width, height]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width={width} height={height} rx="2" />
          ))}
        </g>
        <rect x="76" y="106" width="58" height="58" rx="2" fill="oklch(0.9 0.06 150)" />
        {STREETS.map((street) => (
          <g key={street.label}>
            <path d={street.d} stroke="white" strokeWidth="9" />
            <path d={street.d} stroke="oklch(0.85 0.01 90)" strokeWidth="0.5" strokeDasharray="3 3" />
          </g>
        ))}
        {/* Names over every street, so a crossing street does not cut them. */}
        {STREETS.map((street) => (
          <g key={street.label}>
            <text
              x={street.x}
              y={street.y}
              fontSize="5"
              fill="oklch(0.45 0.01 90)"
              transform={street.vertical ? `rotate(-90 ${street.x} ${street.y})` : undefined}
            >
              {street.label}
            </text>
          </g>
        ))}
        {/* Subject: the lot inside the middle block */}
        <rect x="80" y="64" width="50" height="28" rx="2" fill="oklch(0.58 0.2 27 / 0.15)" stroke="oklch(0.58 0.2 27)" strokeWidth="0.8" />
        <path d="M105 84l-7-9a7 7 0 1 1 14 0z" fill="oklch(0.58 0.2 27)" stroke="white" strokeWidth="1" />
        <text x="105" y="75" textAnchor="middle" fontSize="5.5" fontWeight="700" fill="white">
          S
        </text>
        {PINS.map((pin, index) => (
          <g key={index} transform={`translate(${pin.x} ${pin.y})`}>
            <circle r="5.5" style={STRONG_FILL} stroke="white" strokeWidth="1" />
            <text y="2" textAnchor="middle" fontSize="5.5" fontWeight="700" fill="white">
              {index + 1}
            </text>
          </g>
        ))}
        {/* North arrow */}
        <g transform="translate(186 150)">
          <path d="M0-12l5 13-5-3-5 3z" style={STRONG_FILL} />
          <text y="9" textAnchor="middle" fontSize="6" fontWeight="700" style={STRONG_FILL}>
            N
          </text>
        </g>
        {/* Scale */}
        <g transform="translate(8 160)" fontSize="4.5" fill="oklch(0.35 0.01 90)">
          <path d="M0 0h40" stroke="oklch(0.35 0.01 90)" strokeWidth="1.2" />
          <path d="M0-2v4M20-2v4M40-2v4" stroke="oklch(0.35 0.01 90)" strokeWidth="0.8" />
          <text x="44" y="1.6">200 m</text>
        </g>
      </svg>
      <div className="mt-[0.6em] flex flex-wrap gap-x-[1.4em] gap-y-[0.3em] text-[0.62em]">
        <span className="flex items-center gap-[0.4em]">
          <span className="size-[0.9em] rounded-full bg-[oklch(0.58_0.2_27)]" /> Inmueble sujeto
        </span>
        <span className="flex items-center gap-[0.4em]">
          <span className="size-[0.9em] rounded-full bg-[var(--caratula-dark-blue,#00285A)]" /> Comparables 1 a 5
        </span>
      </div>
      <MiniTable
        head={["Ref.", "Ubicación", "Distancia"]}
        wide={1}
        rows={COMPARABLES.map((row) => [row.ref, `${row.street}, ${row.colonia}`, row.distance])}
      />
      <p className="mt-[0.6em] text-[0.58em] text-neutral-500">Croquis guardado como imagen del avalúo.</p>
    </Page>
  );
}

/**
 * Three letter-size pages of the invented dictamen in one palette (Vino): the
 * cover, the market approach's tables and the croquis annex. They fan out from
 * one stack when the section scrolls into view and spread a little more on
 * hover.
 */
export function DictamenMockup() {
  return (
    <div
      role="img"
      aria-label="Maqueta de un dictamen en PDF en la paleta Vino: portada con fotografía, datos del inmueble y conclusión; tablas del enfoque de mercado con comparables y homologación; y croquis de microlocalización con norte, inmueble sujeto y cinco comparables."
      className="relative mx-auto aspect-[100/77] w-full max-w-2xl"
    >
      <CroquisPage
        className={cn(pageMotion, "top-0 right-0 rotate-[5deg] group-hover/dictamen:translate-x-4 group-hover/dictamen:rotate-[8deg]")}
        style={fanFrom("translate(-60%, 14%) rotate(-5deg)", 260)}
      />
      <CoverPage
        palette={PALETTE}
        className={cn(pageMotion, "bottom-0 left-0 -rotate-[5deg] shadow-lift group-hover/dictamen:-translate-x-4 group-hover/dictamen:-rotate-[8deg]")}
        style={fanFrom("translate(60%, -14%) rotate(5deg)", 0)}
      />
      <MarketPage
        className={cn(pageMotion, "top-[9%] left-[27%] shadow-float group-hover/dictamen:-translate-y-3")}
        style={fanFrom("translateY(6%)", 130)}
      />
    </div>
  );
}
