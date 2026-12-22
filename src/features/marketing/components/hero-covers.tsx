import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { Photo } from "@/components/brand/photo";
import { ValuaxisLogo } from "@/components/brand/valuaxis-logo";
import { DOCUMENT_PALETTE_PRESETS, documentPaletteVars, type DocumentPalettePreset } from "@/features/valuations/services/document-palette";
import { cn } from "@/lib/utils";

const preset = (key: string) => DOCUMENT_PALETTE_PRESETS.find((palette) => palette.key === key) as DocumentPalettePreset;

/** The palette the front cover wears; the two behind show that the whole document follows the choice. */
const CHOSEN = preset("marino");
const BEHIND_LEFT = preset("vino");
const BEHIND_RIGHT = preset("bosque");

/** Where each page starts when the stack fans out (motion.css, `vx-seq-move`). */
const fanFrom = (transform: string, base: number): CSSProperties =>
  ({ ["--vx-from" as string]: transform, ["--vx-base" as string]: `${base}ms` }) as CSSProperties;

// The document's brand colours, read like the printed dictamen reads them:
// the palette's variable with the colour of always as its fallback.
export const STRONG_BAR = "bg-[var(--caratula-dark-blue,#00285A)] text-[var(--doc-on-strong,#fff)]";
export const STRONG_TEXT = "text-[var(--caratula-dark-blue,#00285A)]";
export const STRONG_RULE = "border-[var(--caratula-dark-blue,#00285A)]";

const PROPERTY = [
  ["Calle:", "Calle Ejemplo"],
  ["Número exterior:", "123"],
  ["Colonia:", "Jardines"],
  ["Código Postal:", "44100"],
  ["Municipio:", "Guadalajara"],
  ["Entidad federativa:", "Jalisco"],
] as const;

const APPLICANT = [
  ["Solicitante:", "Solicitante de ejemplo"],
  ["Propietario:", "Propietario de ejemplo"],
  ["Lugar y fecha de solicitud:", "Guadalajara, Jalisco, a 10 de diciembre de 2026"],
] as const;

const FEATURES = [
  ["Superficie total de terreno:", "240.00 m²"],
  ["Superficie total de construcción:", "215.00 m²"],
  ["Uso actual del inmueble:", "Habitacional"],
  ["Número de niveles:", "2 niveles"],
] as const;

const APPRAISAL = [
  ["Fecha del avalúo:", "21 de diciembre de 2026"],
  ["Fecha de vigencia:", "21 de junio de 2027"],
  ["Uso del avalúo:", "Compraventa"],
  ["Propósito del avalúo:", "Estimar el valor comercial"],
] as const;

function DataBlock({ title, rows }: { title: string; rows: ReadonlyArray<readonly [string, string]> }) {
  return (
    <div>
      <p className={cn("border-b pb-[0.2em] text-[0.8em] font-bold tracking-wide", STRONG_TEXT, STRONG_RULE)}>{title}</p>
      <dl className="mt-[0.5em] grid grid-cols-[45%_1fr] gap-x-[0.8em] gap-y-[0.25em] text-[0.72em] leading-tight">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-right font-semibold">{label}</dt>
            <dd className="text-neutral-600">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/**
 * The cover of an invented dictamen in one palette. Every size is in `em` of
 * a font size tied to the page's own width (`cqw`), so the page scales like
 * a picture. The dictamen section shows it again, first of its three pages.
 */
export function CoverPage({ palette, className, style }: { palette: DocumentPalettePreset; className?: string; style?: CSSProperties }) {
  return (
    <div
      className={cn("@container aspect-[8.5/11] overflow-hidden rounded-md bg-white text-[#1a1a1a] ring-1 ring-black/5", className)}
      style={{ ...(documentPaletteVars(palette) as CSSProperties), ...style }}
    >
      <div className="flex h-full flex-col px-[3.6em] py-[2.8em] text-[2.05cqw] leading-snug">
        <div className="flex items-start gap-[2em]">
          <ValuaxisLogo tone="light" className="h-[4em]" />
          <div className="min-w-0 flex-1 text-[0.85em] leading-[1.35]">
            <p className="font-bold">NOMBRE DEL VALUADOR</p>
            <p>RFC XXXX000000XX0</p>
            <p>Domicilio del despacho, Col. Centro</p>
            <p>Teléfono y correo del despacho</p>
            <div className="mt-[0.6em] flex items-end justify-between gap-[1em] text-[0.82em]">
              <p>
                <b>Fecha del avalúo:</b> 21 de diciembre de 2026
                <br />
                <b>Vigencia del avalúo:</b> 21 de junio de 2027
              </p>
              <p className="flex items-center gap-[0.5em] font-bold">
                Folio:
                <span className={cn("border px-[1em] py-[0.15em] font-semibold", STRONG_RULE, STRONG_TEXT)}>VX-0001</span>
              </p>
            </div>
          </div>
        </div>

        <p className={cn("mt-[0.8em] py-[0.25em] text-center text-[1em] font-bold tracking-wide", STRONG_BAR)}>DICTAMEN VALUATORIO</p>
        <p className="mt-[0.7em] text-center text-[0.95em] font-bold">CASA HABITACIÓN</p>
        <p className="text-center text-[0.78em]">Calle Ejemplo No. 123, Col. Jardines, Guadalajara, Jalisco</p>

        <Photo
          src="/marketing/dictamen-portada.webp"
          width={640}
          height={373}
          sizes="(min-width: 1024px) 400px, 60vw"
          className="mt-[0.6em] aspect-[640/280] w-full object-cover"
        />

        <div className="mt-[1em] grid grid-cols-2 gap-x-[1.6em] gap-y-[0.9em]">
          <DataBlock title="DATOS DEL INMUEBLE" rows={PROPERTY} />
          <DataBlock title="DATOS DEL SOLICITANTE" rows={APPLICANT} />
          <DataBlock title="CARACTERÍSTICAS" rows={FEATURES} />
          <DataBlock title="DATOS DEL AVALÚO" rows={APPRAISAL} />
        </div>

        <div className="mt-auto pt-[1em]">
          <p className={cn("py-[0.2em] text-center text-[0.72em] font-bold tracking-wide", STRONG_BAR)}>CONCLUSIÓN</p>
          <div className={cn("mt-[0.3em] border bg-[var(--doc-zebra,#F1F5F9)] px-[1em] py-[0.8em] text-center", STRONG_RULE)}>
            <p className={cn("text-[0.78em] font-bold", STRONG_TEXT)}>VALOR COMERCIAL DEL INMUEBLE</p>
            <p className={cn("text-[1.7em] leading-tight font-bold tabular-nums", STRONG_TEXT)}>$3,870,000.00 M.N.</p>
            <p className="text-[0.62em]">(TRES MILLONES OCHOCIENTOS SETENTA MIL PESOS 00/100 M.N.)</p>
          </div>
          <div className="mx-auto mt-[1.6em] w-[30%] border-t border-neutral-500 pt-[0.3em] text-center">
            <p className="text-[0.72em] font-bold">VALUADOR</p>
            <p className="text-[0.66em]">Cédula profesional 0000000</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The hero's picture: the same cover in three of the dictamen's palettes,
 * fanned, and the list of palettes the appraiser chooses from (the real
 * ones, `DOCUMENT_PALETTE_PRESETS`). Decorative: one description for all.
 * On a phone the list is compact and the fan is tighter, so the side covers
 * stay inside the screen instead of being cut by its edges.
 */
export function HeroCovers() {
  return (
    <div
      role="img"
      aria-label={`Portada de un dictamen en tres colores (${BEHIND_LEFT.name}, ${CHOSEN.name} y ${BEHIND_RIGHT.name}) y la lista «Colores del dictamen», que se aplican a todo el documento: ${DOCUMENT_PALETTE_PRESETS.map((palette) => palette.name).join(", ")}.`}
      data-vx="in"
      className="relative mx-auto w-full max-w-xl lg:max-w-none"
    >
      <div className="relative z-10 mx-auto mb-6 w-full max-w-[19rem] rounded-2xl bg-card p-3 sm:p-4 shadow-float ring-1 ring-border sm:absolute sm:top-0 sm:right-0 sm:mb-0 lg:-top-4 lg:-right-6">
        <p className="font-semibold text-primary">Colores del dictamen</p>
        <p className="text-xs text-muted-foreground">Se aplican a todo el documento</p>
        <ul className="mt-2 grid grid-cols-2 gap-1 text-[11px] sm:mt-3 sm:gap-1.5 sm:text-xs">
          {DOCUMENT_PALETTE_PRESETS.map((palette) => {
            const chosen = palette.key === CHOSEN.key;
            return (
              <li
                key={palette.key}
                className={cn(
                  "flex min-w-0 items-center gap-1.5 rounded-md bg-card px-1.5 py-1 ring-1 sm:gap-2 sm:px-2 sm:py-1.5",
                  chosen ? "font-semibold text-primary ring-2 ring-brand" : "text-foreground/80 ring-border",
                )}
              >
                <span className="flex h-3.5 w-5 shrink-0 sm:h-4 sm:w-6 overflow-hidden rounded-[3px] ring-1 ring-black/10">
                  <span className="flex-1" style={{ backgroundColor: palette.strong }} />
                  <span className="flex-1" style={{ backgroundColor: palette.pastel }} />
                </span>
                <span className="truncate">{palette.name}</span>
                {chosen ? <Check className="ml-auto size-3.5 shrink-0 text-brand" /> : null}
              </li>
            );
          })}
        </ul>
      </div>

      <div data-hero-fan="" className="relative mx-auto aspect-[10/8.6] w-full sm:mt-24 sm:aspect-[10/9] lg:mt-28">
        <CoverPage
          palette={BEHIND_LEFT}
          className="vx-seq-move absolute top-[9%] left-[3%] w-[50%] -rotate-[5deg] shadow-lift sm:left-0 sm:w-[56%] sm:-rotate-[9deg]"
          style={fanFrom("translate(34%, -4%) rotate(9deg)", 120)}
        />
        <CoverPage
          palette={BEHIND_RIGHT}
          className="vx-seq-move absolute top-[9%] right-[3%] w-[50%] rotate-[5deg] shadow-lift sm:right-0 sm:w-[56%] sm:rotate-[9deg]"
          style={fanFrom("translate(-34%, -4%) rotate(-9deg)", 240)}
        />
        <CoverPage palette={CHOSEN} className="absolute top-0 left-1/2 w-[56%] -translate-x-1/2 shadow-float sm:left-[42%] sm:w-[60%]" />
      </div>
    </div>
  );
}
