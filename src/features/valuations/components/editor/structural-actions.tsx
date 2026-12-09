"use client";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { IndentOffsetControl } from "./indent-offset-control";
import { cn } from "@/lib/utils";
import { ArrowDownToLine, ChevronDown, ChevronUp, TextAlignStart , Eye, EyeOff, FilePlus2, LayoutList, RectangleHorizontal, RectangleVertical, SeparatorHorizontal, Trash2 } from "lucide-react";
import { COLUMN_GAPS_CHOICES, withColumnGaps, withLabelGuide, type ConceptPresentation } from "@/features/valuations/services/concept-presentation";
import type { ApartadoPresentationMode } from "@/features/valuations/model";
import { PAGE_BREAK_LABELS, PAGE_ORIENTATION_LABELS, type PageBreakMode, type PageOrientation } from "@/features/valuations/services/document-structure";

const PAGE_BREAK_ICONS = { auto: SeparatorHorizontal, "new-page": FilePlus2, continue: ArrowDownToLine } as const;

/**
 * A control that does not apply to this item is shown disabled and says why
 * (the reason is its tooltip), so every toolbar offers the same controls.
 */
export type StructuralActionLocks = Partial<Record<"move" | "visibility" | "pageBreak" | "pageOrientation" | "alignment" | "design" | "delete", string>>;

const PAGE_BREAK_MODES = ["auto", "new-page", "continue"] as const;

const PAGE_BREAK_HINTS: Record<PageBreakMode, string> = {
  auto: "Sigue al anterior; si su título y su primer contenido no caben, pasan juntos a la siguiente página.",
  "new-page": "Siempre empieza en una página nueva.",
  continue: "Empieza justo donde terminó el anterior, sin espacio: su título no se lleva a la página siguiente aunque su contenido continúe ahí.",
};

/**
 * "Orientación de página": the block prints upright, as always, or on pages
 * lying on their side, for its wide tables (2 Nov 2026).
 */
function PageOrientationControl({
  disabled = false,
  itemLabel = "bloque",
  lock,
  onChange,
  value,
}: {
  disabled?: boolean;
  itemLabel?: string;
  lock?: string;
  onChange: (value: PageOrientation) => void;
  value: PageOrientation;
}) {
  const Icon = value === "landscape" ? RectangleHorizontal : RectangleVertical;
  const label = `Orientación de página del ${itemLabel}: ${PAGE_ORIENTATION_LABELS[value].toLowerCase()}`;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label={label}
            title={lock ?? label}
            disabled={disabled || Boolean(lock)}
            className={cn(value === "landscape" && "border-primary/50 bg-primary/10 text-primary")}
            data-page-orientation={value}
          >
            <Icon />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-72 p-3">
        <div className="space-y-2" role="radiogroup" aria-label={`Orientación de página del ${itemLabel}`}>
          <p className="text-xs font-medium text-muted-foreground">Orientación de página</p>
          {(["portrait", "landscape"] as const).map((orientation) => {
            const ModeIcon = orientation === "landscape" ? RectangleHorizontal : RectangleVertical;
            return (
              <Button
                key={orientation}
                type="button"
                size="sm"
                variant={value === orientation ? "secondary" : "ghost"}
                role="radio"
                aria-checked={value === orientation}
                className="w-full justify-start"
                onClick={() => onChange(orientation)}
              >
                <ModeIcon data-icon="inline-start" />
                {PAGE_ORIENTATION_LABELS[orientation]}
              </Button>
            );
          })}
          <p className="text-xs text-muted-foreground">
            {value === "landscape"
              ? "El bloque se imprime en páginas horizontales, con más ancho para sus tablas."
              : "Horizontal imprime el bloque en páginas acostadas: sus tablas anchas caben sin recortarse."}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Where the block or apartado starts on the printed pages: three choices, the
 * current one marked. A table offers the same control with the choices that
 * apply to it (`modes`, `hints`), so it is found where a block's is.
 */
export function PageBreakControl({
  disabled = false,
  itemLabel = "sección",
  ofItem = `del ${itemLabel}`,
  lock,
  modes = PAGE_BREAK_MODES,
  hints = PAGE_BREAK_HINTS,
  size = "icon-sm",
  onChange,
  value,
}: {
  disabled?: boolean;
  itemLabel?: string;
  /** How the label names what it belongs to: «del bloque», «de la tabla». */
  ofItem?: string;
  lock?: string;
  modes?: readonly PageBreakMode[];
  hints?: Partial<Record<PageBreakMode, string>>;
  size?: "icon-sm" | "icon";
  onChange: (value: PageBreakMode) => void;
  value: PageBreakMode;
}) {
  const label = `Salto de página ${ofItem}: ${PAGE_BREAK_LABELS[value].toLowerCase()}`;
  return (
    <Popover>
      <PopoverTrigger
        render={
          // One icon for the control whatever its value (the stacked pages read as "copy"); the value tints it.
          <Button
            type="button"
            size={size}
            variant="outline"
            aria-label={label}
            title={lock ?? label}
            disabled={disabled || Boolean(lock)}
            className={cn(value !== "auto" && "border-primary/50 bg-primary/10 text-primary")}
            data-page-break={value}
            data-structural-action="pageBreak"
          >
            <SeparatorHorizontal />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-72 p-3">
        <div className="space-y-2" role="radiogroup" aria-label={`Salto de página ${ofItem}`}>
          <p className="text-xs font-medium text-muted-foreground">Salto de página</p>
          {modes.map((mode) => {
            const ModeIcon = PAGE_BREAK_ICONS[mode];
            return (
              <Button
                key={mode}
                type="button"
                size="sm"
                role="radio"
                aria-checked={value === mode}
                variant={value === mode ? "default" : "outline"}
                className="h-auto w-full flex-col items-start gap-0.5 py-1.5 text-left text-xs whitespace-normal"
                disabled={disabled}
                onClick={() => onChange(mode)}
              >
                <span className="flex items-center gap-1.5 font-medium"><ModeIcon className="size-3.5" />{PAGE_BREAK_LABELS[mode]}</span>
                <span className="font-normal opacity-80">{hints[mode] ?? PAGE_BREAK_HINTS[mode]}</span>
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function VisibilityToggle({
  disabled = false,
  itemLabel = "elemento",
  lock,
  onChange,
  visible,
}: {
  disabled?: boolean;
  itemLabel?: string;
  lock?: string;
  onChange: (visible: boolean) => void;
  visible: boolean;
}) {
  const action = visible ? "Ocultar" : "Mostrar";
  const label = `${action} ${itemLabel}`;

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      aria-label={label}
      title={lock ?? label}
      disabled={disabled || Boolean(lock)}
      data-structural-action="visibility"
      onClick={() => onChange(!visible)}
    >
      {visible ? <EyeOff /> : <Eye />}
      {action}
    </Button>
  );
}

function MoveControls({
  canMoveDown,
  canMoveUp,
  disabled = false,
  itemLabel = "elemento",
  lock,
  onMoveDown,
  onMoveUp,
}: {
  canMoveDown: boolean;
  canMoveUp: boolean;
  disabled?: boolean;
  itemLabel?: string;
  lock?: string;
  onMoveDown: () => void;
  onMoveUp: () => void;
}) {
  return (
    <>
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        aria-label={`Mover ${itemLabel} arriba`}
        title={lock ?? `Mover ${itemLabel} arriba`}
        disabled={disabled || Boolean(lock) || !canMoveUp}
        data-structural-action="move-up"
        onClick={onMoveUp}
      >
        <ChevronUp />
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        aria-label={`Mover ${itemLabel} abajo`}
        title={lock ?? `Mover ${itemLabel} abajo`}
        disabled={disabled || Boolean(lock) || !canMoveDown}
        data-structural-action="move-down"
        onClick={onMoveDown}
      >
        <ChevronDown />
      </Button>
    </>
  );
}

function DeleteAction({
  disabled = false,
  itemLabel = "elemento",
  lock,
  onDelete,
  size = "icon-sm",
}: {
  disabled?: boolean;
  itemLabel?: string;
  lock?: string;
  onDelete: () => void;
  size?: "icon" | "icon-sm";
}) {
  const label = `Eliminar ${itemLabel}`;

  return (
    <Button
      type="button"
      size={size}
      variant="ghost"
      aria-label={label}
      title={lock ?? label}
      disabled={disabled || Boolean(lock)}
      data-structural-action="delete"
      onClick={onDelete}
    >
      <Trash2 />
    </Button>
  );
}

/**
 * «Sangría de conceptos» of a block or subbloque (video 9.8, 04:48: «esta
 * opción es sangría, cámbienlo en todos»; it said «Alineación») and, under
 * it, «Quitar huecos por columna» (video 9.7, 13:59: «eliminar los espacios
 * por columna»).
 */
function ConceptPresentationControl({
  conceptPresentation,
  disabled = false,
  lock,
  onChange,
}: {
  conceptPresentation?: ConceptPresentation;
  disabled?: boolean;
  lock?: string;
  onChange: (next: ConceptPresentation | undefined) => void;
  onResetAll?: () => void;
}) {
  const isCustom = conceptPresentation?.mode === "custom";
  const currentOffset = conceptPresentation?.labelGuideOffsetPx ?? 0;
  const gaps = conceptPresentation?.columnGaps;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Sangría de conceptos"
            title={lock ?? "Sangría de conceptos y huecos por columna"}
            disabled={disabled || Boolean(lock)}
            className={cn(gaps && "border-primary/50 bg-primary/10 text-primary")}
            data-structural-action="alignment"
          >
            <TextAlignStart/>
          </Button>
        }
      />
      <PopoverContent align="end" className="w-72 p-3">
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Sangría de conceptos</p>
          <Button
            type="button"
            size="sm"
            variant={isCustom ? "outline" : "default"}
            className="w-full justify-start text-xs"
            disabled={disabled}
            onClick={() => onChange(withLabelGuide(conceptPresentation, undefined))}
          >
            Predeterminada
          </Button>
          <Button
            type="button"
            size="sm"
            variant={isCustom ? "default" : "outline"}
            className="w-full justify-start text-xs"
            disabled={disabled}
            onClick={() => onChange(withLabelGuide(conceptPresentation, { mode: "custom", labelGuideOffsetPx: 0 }))}
          >
            Personalizada
          </Button>
          {isCustom && (
            <IndentOffsetControl
              value={currentOffset}
              disabled={disabled}
              onChange={(offset) => onChange(withLabelGuide(conceptPresentation, { mode: "custom", labelGuideOffsetPx: offset }))}
            />
          )}
          <div className="space-y-1 border-t pt-2" role="radiogroup" aria-label="Quitar huecos por columna" data-column-gaps={gaps ?? "off"}>
            <p className="text-xs font-medium text-muted-foreground">Quitar huecos por columna</p>
            {COLUMN_GAPS_CHOICES.map((choice) => (
              <Button
                key={choice.label}
                type="button"
                size="sm"
                role="radio"
                aria-checked={gaps === choice.value}
                variant={gaps === choice.value ? "default" : "outline"}
                className="w-full justify-start text-xs"
                disabled={disabled}
                onClick={() => onChange(withColumnGaps(conceptPresentation, choice.value))}
              >
                {choice.label}
              </Button>
            ))}
            <p className="text-[11px] leading-snug text-muted-foreground">
              Los conceptos de esa columna van uno tras otro, cada uno con su espacio y su sangría: un concepto de dos renglones ya no deja un renglón vacío en la otra columna, y el «Espacio antes» solo mueve su columna.
            </p>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A small drawing of how the subbloque prints: its concepts in two columns, or one under another with the names lined up. */
function DesignSketch({ columns = false }: { columns?: boolean }) {
  const line = (key: number) => (
    <span key={key} className="flex items-center gap-1">
      <span className={cn("h-1.5 rounded-full bg-current opacity-60", columns ? "w-6" : "ml-auto w-8")} />
      <span className="h-1.5 w-10 rounded-full bg-current opacity-30" />
    </span>
  );
  return (
    <span className={cn("grid w-full gap-1", columns ? "grid-cols-2" : "grid-cols-1 pr-16")} aria-hidden="true">
      {[0, 1, 2, 3].map(line)}
    </span>
  );
}

function ApartadoPresentationModeControl({
  presentationMode,
  disabled = false,
  lock,
  onChange,
}: {
  presentationMode?: ApartadoPresentationMode;
  disabled?: boolean;
  lock?: string;
  onChange: (next: ApartadoPresentationMode | undefined) => void;
}) {
  const isTechnical = presentationMode === "technical-list";

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="outline"
            aria-label="Diseño del subbloque"
            title={lock ?? "Diseño del subbloque"}
            disabled={disabled || Boolean(lock)}
          >
            <LayoutList />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-80 p-3" data-subblock-design="">
        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Diseño del subbloque</p>
          <Button
            type="button"
            size="sm"
            variant={!isTechnical ? "default" : "outline"}
            className="h-auto w-full flex-col items-start gap-1 py-2 text-left text-xs whitespace-normal"
            disabled={disabled}
            onClick={() => onChange(undefined)}
          >
            <span>Normal: como lo acomodas aquí</span>
            <DesignSketch columns />
          </Button>
          <Button
            type="button"
            size="sm"
            variant={isTechnical ? "default" : "outline"}
            className="h-auto w-full flex-col items-start gap-1 py-2 text-left text-xs whitespace-normal"
            disabled={disabled}
            onClick={() => onChange("technical-list")}
          >
            <span>Lista de una columna (ficha técnica)</span>
            <DesignSketch />
          </Button>
          {/* Video 9.7, 07:39: «o me explican en qué casos, o me lo quitan». */}
          <p className="text-[11px] leading-snug text-muted-foreground" data-subblock-design-help="">
            Con «Normal» el dictamen imprime los conceptos en las columnas en que los acomodas aquí. Con «Lista», aunque aquí estén en dos o tres
            columnas, el dictamen los imprime uno debajo de otro, con los nombres alineados y los datos empezando a la misma altura. Sirve para la
            ficha técnica de una máquina o un vehículo (Marca, Modelo, Serie, Motor…), que se lee de corrido, sin tener que reacomodar los conceptos.
            No cambia el tamaño de la letra ni lo que se ve aquí.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function StructuralActions({
  conceptPresentation,
  deleteAction,
  disabled = false,
  itemLabel,
  locks = {},
  move,
  onConceptPresentationChange,
  onPresentationModeChange,
  onResetConceptPresentations,
  pageBreak,
  pageOrientation,
  presentationMode,
  visibility,
}: {
  conceptPresentation?: ConceptPresentation;
  deleteAction?: {
    onDelete: () => void;
    size?: "icon" | "icon-sm";
  };
  disabled?: boolean;
  itemLabel: string;
  /** The controls that do not apply here, each with the reason shown in its tooltip. */
  locks?: StructuralActionLocks;
  move?: {
    canMoveDown: boolean;
    canMoveUp: boolean;
    onMoveDown: () => void;
    onMoveUp: () => void;
  };
  onConceptPresentationChange?: (next: ConceptPresentation | undefined) => void;
  onPresentationModeChange?: (next: ApartadoPresentationMode | undefined) => void;
  onResetConceptPresentations?: () => void;
  pageBreak?: {
    onChange: (value: PageBreakMode) => void;
    value: PageBreakMode;
  };
  pageOrientation?: {
    onChange: (value: PageOrientation) => void;
    value: PageOrientation;
  };
  presentationMode?: ApartadoPresentationMode;
  visibility?: {
    onChange: (visible: boolean) => void;
    visible: boolean;
  };
}) {
  return (
    <>
      {move ? (
        <MoveControls
          canMoveUp={move.canMoveUp}
          canMoveDown={move.canMoveDown}
          disabled={disabled}
          itemLabel={itemLabel}
          lock={locks.move}
          onMoveUp={move.onMoveUp}
          onMoveDown={move.onMoveDown}
        />
      ) : null}
      {visibility ? (
        <VisibilityToggle
          visible={visibility.visible}
          disabled={disabled}
          itemLabel={itemLabel}
          lock={locks.visibility}
          onChange={visibility.onChange}
        />
      ) : null}
      {pageBreak ? (
        <PageBreakControl
          value={pageBreak.value}
          disabled={disabled}
          itemLabel={itemLabel}
          lock={locks.pageBreak}
          onChange={pageBreak.onChange}
        />
      ) : null}
      {pageOrientation ? (
        <PageOrientationControl
          value={pageOrientation.value}
          disabled={disabled}
          itemLabel={itemLabel}
          lock={locks.pageOrientation}
          onChange={pageOrientation.onChange}
        />
      ) : null}
      {onConceptPresentationChange ? (
        <ConceptPresentationControl
          conceptPresentation={conceptPresentation}
          disabled={disabled}
          lock={locks.alignment}
          onChange={onConceptPresentationChange}
          onResetAll={onResetConceptPresentations}
        />
      ) : null}
      {/* Only on a subbloque that prints as a technical list, to go back; it is chosen in the ⋯ (video 9.17, 10:37). */}
      {onPresentationModeChange && presentationMode === "technical-list" ? (
        <ApartadoPresentationModeControl
          presentationMode={presentationMode}
          disabled={disabled}
          lock={locks.design}
          onChange={onPresentationModeChange}
        />
      ) : null}
      {deleteAction ? (
        <DeleteAction
          disabled={disabled}
          itemLabel={itemLabel}
          lock={locks.delete}
          size={deleteAction.size}
          onDelete={deleteAction.onDelete}
        />
      ) : null}
    </>
  );
}