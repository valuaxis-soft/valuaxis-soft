"use client";

import { CheckCircle2, Crosshair, MapPinned, Minus, Plus, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  COMPARABLE_MARKETS,
  DEFAULT_SUBJECT_LEGEND,
  MAX_SUBJECT_LEGEND,
  croquisKind,
  pinsByMarketText,
  tickedMarkets,
  withComparablesIncluded,
  withMarketTicked,
  type ComparablePin,
  type ComparablesChoice,
  type CroquisKind,
  type PrintedLabel,
} from "../croquis";
import { pendingText, type PendingItem } from "../croquis-pending";
import { SATELLITE_NOTICE, ZOOM_STEP, formatZoom, isScreenOnlyMapType, type CroquisFrame, type MapType } from "../map-styles";

/**
 * The frame a croquis is generated with (video 8.5, 11:03): the one the map
 * frames is exactly what the screen shows when «Generar» is pressed, even
 * if the map has not stopped yet; the others keep the frame they were left with.
 */
export function generationFrame(kind: CroquisKind, active: CroquisKind, onScreen: CroquisFrame | null, stored: CroquisFrame): CroquisFrame {
  return kind === active && onScreen ? onScreen : stored;
}

/** One croquis of the opening, as «Encuadres» lists it. */
export interface FrameRow {
  kind: CroquisKind;
  zoom: number;
  /** FAL-10: the comparables this croquis carries that its frame leaves out. */
  outside: readonly ComparablePin[];
  /** Video 8.16: how many comparables this croquis carries; the ones of the markets left out do not count. */
  included: number;
}

/**
 * «Encuadres» (video 8.5, 7:00: «Ver encuadre» and «Tomar del mapa» did not
 * say what they did). The map frames one croquis at a time and the dashed
 * box over it is that croquis' image: moving or zooming the map moves its
 * frame. The other croquis of the opening has «Encuadrar en el mapa», which
 * takes the map to its frame and makes it the one the map moves.
 */
export function CroquisFramesSection({
  rows,
  active,
  placed,
  mapReady,
  canEdit,
  alikeZoom,
  withComparables = false,
  onFrameOnMap,
  onFitComparables,
  onNudgeZoom,
  onPropose,
  chosen,
  onChoose,
}: {
  rows: readonly FrameRow[];
  active: CroquisKind;
  /** The subject is on the map. */
  placed: boolean;
  /** The interactive map is showing. */
  mapReady: boolean;
  canEdit: boolean;
  /** V5.7-06: the zoom macro and micro share when they would come out the same; null when they differ. */
  alikeZoom: number | null;
  /** The valuation has comparables with a pin: each croquis says whether its own fit, always in the same space (the controls below never move). */
  withComparables?: boolean;
  onFrameOnMap: (kind: CroquisKind) => void;
  onFitComparables: (kind: CroquisKind) => void;
  /** Video 8.14: a quarter of a zoom closer (+) or farther (−). */
  onNudgeZoom?: (kind: CroquisKind, delta: number) => void;
  /** Video 9.6, 14:28: macro at 13.25 and micro at 15, both on the subject, in one click. */
  onPropose?: () => void;
  /** Video 10.2, 00:40: with both proposals shown, the ones «Generar» makes; undefined when the opening has one croquis. */
  chosen?: readonly CroquisKind[];
  /** Marks or unmarks one proposal. */
  onChoose?: (kind: CroquisKind, on: boolean) => void;
}) {
  const proposes = onPropose && rows.some((row) => row.kind === "macro" || row.kind === "micro");
  return (
    <div className="grid gap-2" data-croquis-frames="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">Encuadres</span>
        {proposes ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-[13px]"
            disabled={!placed || !canEdit}
            title="Propone los dos encuadres centrados en el inmueble: macrolocalización con zoom 13.25 y microlocalización con zoom 15. Después ajusta el zoom de cada uno y marca cuál generar."
            onClick={onPropose}
            data-croquis-propose=""
          >
            <MapPinned data-icon="inline-start" />
            Proponer macro y micro
          </Button>
        ) : null}
      </div>
      {chosen ? (
        <p className="text-xs text-foreground" data-croquis-choose-note="">
          Marca el croquis que quieres generar, macro, micro o los dos: cada uno se guarda como su propia imagen.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {placed
          ? `El recuadro punteado del mapa es la imagen de ${croquisKind(active).title.toLowerCase()}: lo que queda dentro es exactamente lo que sale en el croquis. Acerca, aleja o mueve el mapa y el encuadre lo sigue; con − y + el zoom cambia de a un cuarto.`
          : "Ubica el inmueble para encuadrar los croquis."}
      </p>
      {rows.map(({ kind, zoom, outside, included }) => (
        <div key={kind} className="grid gap-1.5" data-croquis-frame={kind}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {chosen ? (
              <Label className="min-w-36 font-medium" data-croquis-choose={kind}>
                <Checkbox
                  checked={chosen.includes(kind)}
                  // The only one marked stays: «Generar» always makes at least one.
                  disabled={!onChoose || (chosen.length === 1 && chosen.includes(kind))}
                  aria-label={`Generar ${croquisKind(kind).title.toLowerCase()}`}
                  onCheckedChange={(on) => onChoose?.(kind, on === true)}
                />
                {croquisKind(kind).title}
              </Label>
            ) : (
              <span className="min-w-36 font-medium">{croquisKind(kind).title}</span>
            )}
            <span className="text-[13px] font-medium text-muted-foreground tabular-nums">zoom {formatZoom(zoom)}</span>
            {onNudgeZoom ? (
              <span className="inline-flex items-center gap-0.5">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="size-8"
                  disabled={!placed || !canEdit}
                  aria-label={`Alejar un cuarto de zoom (${croquisKind(kind).title})`}
                  title="Alejar un cuarto de zoom"
                  onClick={() => onNudgeZoom(kind, -ZOOM_STEP)}
                >
                  <Minus />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="size-8"
                  disabled={!placed || !canEdit}
                  aria-label={`Acercar un cuarto de zoom (${croquisKind(kind).title})`}
                  title="Acercar un cuarto de zoom"
                  onClick={() => onNudgeZoom(kind, ZOOM_STEP)}
                >
                  <Plus />
                </Button>
              </span>
            ) : null}
          </div>
          {/* A line of its own, the same height whichever croquis is on the map: the note read in three lines beside the zoom (QA of video 9.6). */}
          <div className="flex h-8 items-center" data-croquis-frame-place="">
            {kind === active ? (
              <span className="inline-flex h-8 items-center gap-1.5 text-[13px] whitespace-nowrap font-medium text-primary" role="status" data-croquis-frame-active="">
                <Crosshair className="size-4 shrink-0" aria-hidden="true" />
                En el mapa: muévelo para encuadrarlo
              </span>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-[13px]"
                disabled={!placed || !mapReady}
                title="Lleva el mapa a este croquis; desde ahí, mover o acercar el mapa cambia su encuadre"
                onClick={() => onFrameOnMap(kind)}
              >
                <Crosshair data-icon="inline-start" />
                Encuadrar en el mapa
              </Button>
            )}
          </div>
          {outside.length ? (
            <div className="flex h-13 items-center gap-2 overflow-y-auto rounded-md border border-highlight/45 bg-highlight/15 px-2 text-xs text-foreground" role="status" data-comparables-outside={kind}>
              <span className="my-auto min-w-0 flex-1 py-1">
                {outside.length === included
                  ? `Ningún comparable cabe en este encuadre (zoom ${formatZoom(zoom)}); la imagen saldría sin ellos.`
                  : `${outside.length} de ${included} comparables quedan fuera de este encuadre: ${pinsByMarketText(outside)}.`}
              </span>
              <Button type="button" size="sm" variant="outline" className="h-8 text-[13px]" disabled={!canEdit} onClick={() => onFitComparables(kind)}>
                Encuadrar los comparables
              </Button>
            </div>
          ) : withComparables ? (
            <p className="flex h-13 items-center rounded-md border border-dashed px-2 text-xs text-muted-foreground" data-comparables-fit={kind}>
              {included === 0 ? "Este croquis no lleva comparables." : included === 1 ? "El comparable que lleva cabe en este encuadre." : `Los ${included} comparables que lleva caben en este encuadre.`}
            </p>
          ) : null}
        </div>
      ))}
      {alikeZoom !== null ? (
        <p className="h-13 overflow-y-auto rounded-md border border-highlight/45 bg-highlight/15 px-2 py-1.5 text-xs text-foreground" role="status" data-croquis-alike="">
          Los dos croquis tienen el mismo encuadre (zoom {formatZoom(alikeZoom)}) y saldrán iguales. Si los quieres distintos, pulsa «Encuadrar en el mapa» en uno y
          acerca o aleja el mapa.
        </p>
      ) : rows.length > 1 && placed ? (
        <p className="h-13 text-xs text-muted-foreground">Para ajustar el otro croquis, pulsa su «Encuadrar en el mapa»; cada uno guarda su encuadre.</p>
      ) : null}
    </div>
  );
}

/**
 * Videos 8.14 and 8.16: which comparables each croquis carries. «Incluir
 * comparables» and the markets («Terrenos en venta», «Inmuebles en venta»…)
 * are each map's own, and the map on screen shows exactly them; a map per
 * market is «Generar otro croquis» with another choice. And the subject's
 * name in the legend («Bien sujeto», «Bien valuado»…). Only the markets the
 * valuation has are offered.
 */
export function ComparableMarketsChoice({
  kinds,
  comparables,
  choiceOf,
  subjectLegend,
  disabled,
  onChoiceChange,
  onSubjectLegendChange,
}: {
  kinds: readonly CroquisKind[];
  comparables: readonly ComparablePin[];
  choiceOf: (kind: CroquisKind) => ComparablesChoice;
  subjectLegend: string;
  disabled: boolean;
  onChoiceChange: (kind: CroquisKind, choice: ComparablesChoice) => void;
  onSubjectLegendChange: (value: string) => void;
}) {
  const present = COMPARABLE_MARKETS.map((market) => ({ ...market, count: comparables.filter((pin) => pin.type === market.type).length })).filter((market) => market.count);
  const types = present.map((market) => market.type);
  return (
    <div className="grid w-full gap-2 rounded-md border bg-background/70 p-2" data-comparable-markets="">
      <span className="text-xs font-semibold text-muted-foreground">Comparables en cada mapa</span>
      {kinds.map((kind) => {
        const choice = choiceOf(kind);
        const ticked = tickedMarkets(choice, types);
        return (
          <fieldset key={kind} className="grid gap-1" data-comparable-markets-kind={kind}>
            <legend className="text-[13px] font-medium">{croquisKind(kind).title}</legend>
            <Label className="text-[13px] font-normal">
              <Checkbox checked={choice.on} disabled={disabled} onCheckedChange={(on) => onChoiceChange(kind, withComparablesIncluded(choice, types, on === true))} />
              Incluir comparables
            </Label>
            {present.length ? (
              <div className="flex flex-wrap gap-x-4 gap-y-1 pl-6">
                {present.map((market) => (
                  <Label key={market.type} className="text-[13px] font-normal">
                    <Checkbox
                      checked={ticked.includes(market.type)}
                      disabled={disabled}
                      onCheckedChange={(on) => onChoiceChange(kind, withMarketTicked(choice, types, market.type, on === true))}
                    />
                    {market.title} <span className="text-muted-foreground tabular-nums">({market.count})</span>
                  </Label>
                ))}
              </div>
            ) : null}
          </fieldset>
        );
      })}
      <div className="grid gap-1">
        <Label htmlFor="croquis-subject-legend" className="text-xs text-muted-foreground">
          Nombre del inmueble en la simbología
        </Label>
        <Input
          id="croquis-subject-legend"
          className="h-8 text-[13px]"
          maxLength={MAX_SUBJECT_LEGEND}
          placeholder={DEFAULT_SUBJECT_LEGEND}
          autoComplete="off"
          value={subjectLegend}
          disabled={disabled}
          onChange={(event) => onSubjectLegendChange(event.target.value)}
        />
      </div>
    </div>
  );
}

/**
 * Video 8.16, 3:14: the names are moved and turned on the map itself; here
 * only how, and the button that returns all of them to their street.
 */
export function CroquisLabelsSection({
  title,
  labels,
  placed,
  disabled,
  onFollowAll,
}: {
  /** The croquis the map frames, whose names show on it. */
  title: string;
  labels: readonly PrintedLabel[];
  /** How many names of this croquis were placed by hand. */
  placed: number;
  disabled: boolean;
  onFollowAll: () => void;
}) {
  const outside = labels.filter((label) => !label.inside);
  return (
    <div className="grid gap-1.5" data-croquis-labels-section="">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted-foreground">Letreros · {title}</span>
        <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" disabled={disabled || !placed} onClick={onFollowAll}>
          <RotateCcw data-icon="inline-start" />
          Todos siguen su calle
        </Button>
      </div>
      {/* One space for both, so the notice moves nothing. */}
      {outside.length ? (
        <p className="h-13 overflow-y-auto rounded-md border border-highlight/45 bg-highlight/15 px-2 py-1.5 text-xs text-foreground" role="status" data-labels-outside="">
          Fuera del recuadro, no se imprime: {outside.map((label) => label.name).join(", ")}. Arrástralo adentro o pulsa «Todos siguen su calle».
        </p>
      ) : (
        <p className="h-13 text-xs text-muted-foreground">
          {labels.length
            ? "Los letreros del mapa son los que se imprimen: arrastra uno para moverlo y su bolita para girarlo. Cada croquis guarda los suyos."
            : "Este croquis no lleva letreros: resalta calles con «Mostrar nombres» activado, o ponle nombre a un trazo libre."}
        </p>
      )}
    </div>
  );
}

/**
 * The name selected on the map (video 8.16): its angle typed, the way back
 * to its street and, from the keyboard, the arrows that move it and [ ] that
 * turn it, what the small «Letreros» window used to do.
 */
export function CroquisLabelToolbar({
  label,
  focusKey,
  placed,
  onAngle,
  onNudge,
  onFollowStreet,
  onClose,
}: {
  label: PrintedLabel;
  /** Changes with each click, move or turn on the map: the focus comes back here. */
  focusKey: number;
  placed: boolean;
  onAngle: (angle: number) => void;
  /** Screen pixels to move it. */
  onNudge: (dx: number, dy: number) => void;
  onFollowStreet: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  // The arrows work right after the click on the name, or after moving or turning it.
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [label.name, focusKey]);
  const onKeyDown = (event: React.KeyboardEvent) => {
    const typing = (event.target as HTMLElement).tagName === "INPUT";
    const step = event.shiftKey ? 10 : 2;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!typing && moves[event.key]) {
      event.preventDefault();
      onNudge(...moves[event.key]);
    } else if (!typing && (event.key === "[" || event.key === "]")) {
      event.preventDefault();
      onAngle(label.angle + (event.key === "]" ? 5 : -5));
    }
  };
  return (
    <div
      ref={ref}
      role="group"
      tabIndex={-1}
      aria-label={`Letrero ${label.name}: las flechas lo mueven y los corchetes lo giran`}
      className="absolute top-2.5 left-1/2 z-[2] flex max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-md border bg-background/95 px-2.5 py-1.5 text-[13px] shadow-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onKeyDown={onKeyDown}
      data-croquis-label-toolbar={label.name}
    >
      <span className="max-w-56 truncate font-medium">{label.name}</span>
      <Label htmlFor="croquis-label-angle" className="text-xs text-muted-foreground">
        Ángulo
      </Label>
      <Input
        id="croquis-label-angle"
        type="number"
        className="h-7 w-20 text-xs tabular-nums"
        step={5}
        min={-90}
        max={90}
        autoComplete="off"
        value={typed ?? String(Math.round(label.angle))}
        onChange={(event) => {
          setTyped(event.target.value);
          const value = Number(event.target.value);
          if (event.target.value.trim() && Number.isFinite(value)) onAngle(value);
        }}
        onBlur={() => setTyped(null)}
      />
      <Button type="button" size="sm" variant="outline" className="h-7 text-xs" disabled={!placed} onClick={onFollowStreet}>
        Seguir la calle
      </Button>
      <Button type="button" size="icon" variant="ghost" className="size-7" aria-label="Dejar de editar el letrero" onClick={onClose}>
        <X />
      </Button>
    </div>
  );
}

/** A croquis with changes its stored image does not have yet. */
export interface PendingCroquis {
  kind: CroquisKind;
  items: readonly PendingItem[];
}

/**
 * The strip over «Generar» (1 Dec 2026): what to know about the croquis is
 * said here, always in the same space and out of the part that scrolls, so a
 * notice that comes or goes while he clicks moves no control.
 */
export function CroquisStatusStrip({ children }: { children: ReactNode }) {
  return (
    <div className="h-30 overflow-y-auto" data-croquis-status="">
      {children}
    </div>
  );
}

/**
 * On opening and while working: which croquis has changes its image does not
 * show. They are saved; generating puts them in the image.
 */
export function PendingCroquisNotice({
  pending,
  disabled,
  onDiscard,
}: {
  pending: readonly PendingCroquis[];
  disabled: boolean;
  /** Absent: nothing to return to (the changes are the whole valuation's, from another time). */
  onDiscard?: () => void;
}) {
  if (!pending.length) return null;
  return (
    <div className="flex h-full flex-col gap-2 rounded-md border border-highlight/45 bg-highlight/15 px-3 py-2 text-[13px] text-foreground" role="status" data-croquis-pending="">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="font-medium">Hay cambios que aún no están en la imagen</p>
        <ul className="text-xs">
          {pending.map(({ kind, items }) => (
            <li key={kind} data-croquis-pending-kind={kind}>
              <span className="font-medium">{croquisKind(kind).title}:</span> {pendingText(items)}.
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Ya están guardados; el botón de abajo los pone en la imagen.</p>
      </div>
      {onDiscard ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" disabled={disabled} onClick={onDiscard}>
            Descartar cambios
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Video 8.7, 0:00: with the satellite photo on screen, what the stored croquis is drawn with. */
export function ScreenOnlyMapNotice({ mapType }: { mapType: MapType }) {
  if (!isScreenOnlyMapType(mapType)) return null;
  return (
    // Over the map it speaks of, not in the panel: there it moved the controls under the mouse.
    <p
      className="pointer-events-none absolute bottom-8 left-1/2 z-[2] w-max max-w-[min(32rem,calc(100%-9rem))] -translate-x-1/2 rounded-md border border-highlight/45 bg-background/95 px-2.5 py-1.5 text-xs text-foreground shadow-md"
      role="status"
      data-satellite-notice=""
    >
      {SATELLITE_NOTICE}
    </p>
  );
}

/**
 * After «Generar» (video 8.5, 7:35: the generator closed and he could not
 * make another view from the same setup): what went where, said plainly
 * (video 9.6, 13:25: «Generar otro croquis» seemed to do nothing). The
 * generator stays open; its buttons below make another, and the ✕ closes it.
 */
export function CroquisDoneNotice({ message }: { message: string }) {
  return (
    <div className="flex h-full flex-col gap-1 rounded-md border border-success/40 bg-success/10 px-3 py-2 text-[13px]" role="status" data-croquis-done="">
      <p className="flex min-h-0 flex-1 items-start gap-1.5 overflow-y-auto">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
        <span>
          <span className="font-medium">Listo.</span> {message}
        </span>
      </p>
      <p className="text-xs text-muted-foreground">
        Guarda el avalúo para conservarlo. Puedes seguir ajustando y reemplazarlo, agregar otro junto a él, o cerrar con la ✕.
      </p>
    </div>
  );
}
