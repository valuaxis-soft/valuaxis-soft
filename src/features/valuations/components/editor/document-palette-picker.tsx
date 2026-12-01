"use client";

import { TriangleAlert } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import {
  DOCUMENT_PALETTE_PRESETS,
  documentPalettePreset,
  documentPaletteSample,
  documentPaletteSchema,
  documentPaletteWarnings,
  type DocumentPalette,
} from "@/features/valuations/services/document-palette";

/** The option of the appraiser's own two colours. */
const OWN_PALETTE = "personalizada";
const OWN_PALETTE_NAME = "Personalizada";

/** The two colours of a palette side by side: the swatch of its option. The colours are the document's, not the interface's. */
function Swatch({ palette }: { palette: DocumentPalette }) {
  return (
    <span className="flex h-5 w-9 shrink-0 overflow-hidden rounded-sm border border-border" aria-hidden="true">
      <span className="flex-1" style={{ backgroundColor: palette.strong }} />
      <span className="flex-1" style={{ backgroundColor: palette.pastel }} />
    </span>
  );
}

/** One colour of a palette of the appraiser's own: the system's colour picker and its "#RRGGBB" to type or paste. */
function ColorField({
  label,
  description,
  value,
  disabled,
  onChange,
}: {
  label: string;
  description: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  // What is being typed; it follows the colour whenever it changes from outside (the picker, a preset).
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }
  const typed = documentPaletteSchema.shape.strong.safeParse(draft);
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label}: elegir`}
          className="h-8 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-background p-0.5 disabled:cursor-not-allowed disabled:opacity-50"
          value={value.toLowerCase()}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
        />
        <Input
          id={id}
          className="w-28 font-mono uppercase"
          autoComplete="off"
          spellCheck={false}
          maxLength={7}
          value={draft}
          disabled={disabled}
          aria-invalid={!typed.success}
          onChange={(event) => {
            const next = event.target.value.trim();
            setDraft(next);
            const parsed = documentPaletteSchema.shape.strong.safeParse(next);
            if (parsed.success && parsed.data !== value) onChange(parsed.data);
          }}
          onBlur={() => setDraft(value)}
        />
      </div>
      <p className="text-xs text-muted-foreground">{typed.success ? description : "Escribe el color como #RRGGBB, por ejemplo #1E5631."}</p>
    </div>
  );
}

/** How the palette prints: a title bar, the header of a table and the box of the concluded value. */
function Sample({ palette }: { palette: DocumentPalette }) {
  const colors = documentPaletteSample(palette);
  return (
    <div className="grid gap-1 rounded-md border bg-white p-2 text-[10px] leading-tight text-[#333333]" data-palette-sample="" aria-label="Muestra de los colores en el dictamen">
      <div className="px-2 py-0.5 text-center font-bold uppercase" style={{ backgroundColor: colors.strong, color: colors.onStrong }}>Título de sección</div>
      <div className="w-1/2 border-b-2 pb-0.5 font-bold uppercase" style={{ color: colors.strong, borderColor: colors.strong }}>Título de subbloque</div>
      <div className="grid grid-cols-3 text-center">
        {["Concepto", "Superficie", "Valor"].map((heading) => (
          <span key={heading} className="border-r-2 border-white px-1 py-0.5 font-bold last:border-r-0" style={{ backgroundColor: colors.pastel, color: colors.onPastel }}>{heading}</span>
        ))}
        {["Terreno", "300.00", "$1,230,000.00"].map((cell) => (
          <span key={cell} className="bg-slate-100 px-1 py-0.5 tabular-nums">{cell}</span>
        ))}
      </div>
      <div className="mx-auto flex w-4/5 border font-bold" style={{ borderColor: colors.strong }}>
        <span className="flex-1 px-2 py-0.5 text-right uppercase" style={{ backgroundColor: colors.strong, color: colors.onStrong }}>Valor concluido:</span>
        <span className="bg-slate-200 px-2 py-0.5 tabular-nums text-slate-900">$2,610,000.00</span>
      </div>
    </div>
  );
}

/**
 * The colours of the dictamen in one row: a list of the palettes offered,
 * beside how the chosen one prints and what it colours (video 9.1, 01:45: the
 * eleven cards took too much room). Or two colours of the
 * appraiser's own. A palette that reads poorly is told, never refused: the
 * system warns, the appraiser decides.
 */
export function DocumentPalettePicker({
  value,
  disabled = false,
  heading,
  onChange,
}: {
  value: DocumentPalette;
  disabled?: boolean;
  /** What names the list, over it: the row keeps one line of height. */
  heading?: ReactNode;
  onChange: (palette: DocumentPalette) => void;
}) {
  const preset = documentPalettePreset(value);
  // «Personalizada» stays open while its colours happen to match a preset.
  const [customOpen, setCustomOpen] = useState(false);
  const custom = customOpen || !preset;
  const warnings = documentPaletteWarnings(value);
  const choose = (key: string | null) => {
    const item = DOCUMENT_PALETTE_PRESETS.find((candidate) => candidate.key === key);
    setCustomOpen(!item);
    if (item) onChange({ strong: item.strong, pastel: item.pastel });
  };
  const chosen = custom ? OWN_PALETTE : preset.key;
  return (
    <div className="@container grid gap-2" data-document-palette={chosen}>
      <div className="grid items-center gap-3 @xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="grid min-w-0 gap-1.5">
          {heading}
          <Select value={chosen} disabled={disabled} onValueChange={(key) => choose(key as string | null)}>
            <SelectTrigger className="w-full max-w-72" aria-label="Paleta de colores del dictamen" data-palette-select="">
              <span className="flex min-w-0 items-center gap-2">
                <Swatch palette={value} />
                <span className="truncate">{custom ? OWN_PALETTE_NAME : preset.name}</span>
              </span>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} align="start">
              {DOCUMENT_PALETTE_PRESETS.map((item) => (
                <SelectItem key={item.key} value={item.key} data-palette-option={item.key}>
                  <Swatch palette={item} />
                  <span>{item.name}</span>
                </SelectItem>
              ))}
              <SelectItem value={OWN_PALETTE} data-palette-option={OWN_PALETTE}>
                <Swatch palette={value} />
                <span>{OWN_PALETTE_NAME}</span>
              </SelectItem>
            </SelectContent>
          </Select>
          {custom ? (
            <div className="grid gap-3 @md:grid-cols-2" data-palette-custom="">
              <ColorField
                label="Color fuerte"
                description="Títulos, barras, marcos y el recuadro del valor."
                value={value.strong}
                disabled={disabled}
                onChange={(strong) => onChange({ ...value, strong })}
              />
              <ColorField
                label="Color pastel"
                description="Encabezados y renglones sombreados de las tablas."
                value={value.pastel}
                disabled={disabled}
                onChange={(pastel) => onChange({ ...value, pastel })}
              />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              El color fuerte va en títulos, barras y marcos; el pastel, en las tablas. Con «Personalizada» eliges los tuyos.
            </p>
          )}
        </div>
        <Sample palette={value} />
      </div>
      {warnings.length ? (
        <ul className="grid gap-1 rounded-md border border-highlight/40 bg-highlight/10 p-2 text-xs text-highlight-strong" role="status" data-palette-warnings="">
          {warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-1.5">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
