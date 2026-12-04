"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

import {
  COVER_IMAGE_FOCUS_CENTER,
  COVER_IMAGE_SCALE,
  coverImagePannableAxes,
  type CoverImageFocus,
  type CoverImageSize,
} from "@/features/valuations/services/cover-image-focus";

/**
 * Moves an image inside its frame, one slider per axis, and sets its zoom
 * ("Zoom", 50–200 %): filling the frame or whole, farther or closer. The cover image,
 * every document image (photo annexes, plans) and the comparables' photos use it, so they behave alike.
 * The preview follows as the controls move.
 *
 * With `pannableFor` the sliders that would move nothing for this image are
 * turned off, with the reason; without it both stay on.
 */
export function ImageFramingControl({
  defaultSize,
  description,
  fitHint,
  focus,
  idPrefix,
  imageUrl,
  onFocusChange,
  onSizeChange,
  pannableFor,
  readOnly,
  size,
  title,
}: {
  /** The size "Zoom original" goes back to. */
  defaultSize: CoverImageSize;
  description: string;
  fitHint?: string;
  focus: CoverImageFocus;
  idPrefix: string;
  imageUrl: string;
  onFocusChange: (focus: CoverImageFocus) => void;
  onSizeChange: (size: CoverImageSize) => void;
  pannableFor?: typeof coverImagePannableAxes;
  readOnly: boolean;
  size: CoverImageSize;
  title: string;
}) {
  const centered = focus.x === COVER_IMAGE_FOCUS_CENTER.x && focus.y === COVER_IMAGE_FOCUS_CENTER.y;
  const imageRatio = useImageRatio(pannableFor ? imageUrl : null);
  const pannable = pannableFor ? pannableFor(imageRatio, size) : { x: true, y: true };
  const atDefaultSize = size.fit === defaultSize.fit && size.scale === defaultSize.scale;
  const note = framingNote(pannable, size);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <FieldTitle>{title}</FieldTitle>
          <FieldDescription>{description}</FieldDescription>
        </div>
        <Button type="button" size="sm" variant="ghost" disabled={readOnly || centered} onClick={() => onFocusChange(COVER_IMAGE_FOCUS_CENTER)}>
          Centrar
        </Button>
      </div>
      {/* The fit and the zoom go first and nothing above them changes height while they move (video 9.7, 00:29):
          a note that came and went over the zoom moved the slider under the pointer, which jumped back and forth. */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-ajuste`}>Ajuste</FieldLabel>
          <NativeSelect
            id={`${idPrefix}-ajuste`}
            className="w-full"
            disabled={readOnly}
            value={size.fit}
            onChange={(event) => onSizeChange({ ...size, fit: event.target.value === "contain" ? "contain" : "cover" })}
          >
            <NativeSelectOption value="cover">Llenar el recuadro (recorta la imagen)</NativeSelectOption>
            <NativeSelectOption value="contain">Imagen completa (sin recortar)</NativeSelectOption>
          </NativeSelect>
          {fitHint ? <FieldDescription>{fitHint}</FieldDescription> : null}
        </Field>
        <Field>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel htmlFor={`${idPrefix}-tamano`}>Zoom</FieldLabel>
            <span className="text-xs tabular-nums text-muted-foreground">{size.scale}%</span>
          </div>
          <input
            id={`${idPrefix}-tamano`}
            className="w-full accent-primary"
            type="range"
            min={COVER_IMAGE_SCALE.min}
            max={COVER_IMAGE_SCALE.max}
            step={COVER_IMAGE_SCALE.step}
            disabled={readOnly}
            value={size.scale}
            aria-valuetext={`${size.scale}%`}
            onChange={(event) => onSizeChange({ ...size, scale: Number(event.target.value) })}
          />
          <div className="flex justify-between text-xs text-muted-foreground" aria-hidden="true">
            <span>Alejar</span>
            <span>Acercar</span>
          </div>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <FramingSlider
          id={`${idPrefix}-horizontal`}
          label="Horizontal"
          startLabel="Izquierda"
          endLabel="Derecha"
          value={focus.x}
          readOnly={readOnly || !pannable.x}
          onChange={(x) => onFocusChange({ ...focus, x })}
        />
        <FramingSlider
          id={`${idPrefix}-vertical`}
          label="Vertical"
          startLabel="Arriba"
          endLabel="Abajo"
          value={focus.y}
          readOnly={readOnly || !pannable.y}
          onChange={(y) => onFocusChange({ ...focus, y })}
        />
      </div>
      {/* Its room is kept when there is nothing to say, so the panel keeps its height and its place. */}
      <div className="flex min-h-10 items-start justify-between gap-2">
        <FieldDescription className="text-xs" data-framing-note="">{note}</FieldDescription>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="shrink-0"
          disabled={readOnly || atDefaultSize}
          onClick={() => onSizeChange(defaultSize)}
        >
          Zoom original
        </Button>
      </div>
    </div>
  );
}

/** Why a slider is off for this image and size, in one line under the sliders; empty when both move. */
export function framingNote(pannable: { x: boolean; y: boolean }, size: CoverImageSize): string {
  if (pannable.x && pannable.y) return "";
  if (size.fit === "contain") return "La imagen completa ya se ve entera; súbele el zoom para acercarla y moverla.";
  if (!pannable.x && !pannable.y) return "La imagen ya llena el recuadro; súbele el zoom para moverla.";
  return pannable.x
    ? "La imagen ya ocupa todo el alto del recuadro: solo se mueve en horizontal."
    : "La imagen ya ocupa todo el ancho del recuadro: solo se mueve en vertical.";
}

/** Width over height of the image at this address once it loads; null while unknown or without an address. */
function useImageRatio(imageUrl: string | null) {
  const [ratio, setRatio] = useState<{ url: string; value: number | null } | null>(null);
  useEffect(() => {
    if (!imageUrl) return;
    let active = true;
    const probe = new Image();
    probe.onload = () => { if (active) setRatio({ url: imageUrl, value: probe.naturalHeight ? probe.naturalWidth / probe.naturalHeight : null }); };
    probe.onerror = () => { if (active) setRatio({ url: imageUrl, value: null }); };
    probe.src = imageUrl;
    return () => { active = false; };
  }, [imageUrl]);
  return ratio && ratio.url === imageUrl ? ratio.value : null;
}

function FramingSlider({
  endLabel,
  id,
  label,
  onChange,
  readOnly,
  startLabel,
  value,
}: {
  endLabel: string;
  id: string;
  label: string;
  onChange: (value: number) => void;
  readOnly: boolean;
  startLabel: string;
  value: number;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <input
        id={id}
        className="w-full accent-primary"
        type="range"
        min={0}
        max={100}
        step={1}
        disabled={readOnly}
        value={value}
        aria-valuetext={`${value}%`}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <div className="flex justify-between text-xs text-muted-foreground" aria-hidden="true">
        <span>{startLabel}</span>
        <span>{endLabel}</span>
      </div>
    </Field>
  );
}
