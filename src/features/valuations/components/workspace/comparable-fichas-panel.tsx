"use client";

import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { type Block, type PhotoGridSettings } from "@/features/valuations/model";
import { printedImageCaptions } from "@/features/valuations/services/image-captions";
import { fichasInOrder, movedTo, photoGridOf, withFichasOrder } from "@/features/valuations/services/photo-layout";
import { cn } from "@/lib/utils";
import { useStructureTransfer } from "./structure-transfer-context";

/** The sizes of a ficha in its cell, as the size of any image (video 9.6, 19:01: «no tengo las opciones de imágenes»). */
const FICHA_SIZES = [
  { value: 100, title: "Completa (100 %)" },
  { value: 85, title: "Mediana (85 %)" },
  { value: 70, title: "Chica (70 %)" },
  { value: 50, title: "Mínima (50 %)" },
] as const;

const PER_ROW = [
  { value: 1, title: "1 ficha (a todo lo ancho)" },
  { value: 2, title: "2 fichas" },
  { value: 3, title: "3 fichas" },
] as const;

const FITS = [
  { value: "cover", title: "Llenar el marco" },
  { value: "contain", title: "Imagen completa" },
] as const;

/**
 * The fichas of one market's comparables, inside their block of «Croquis y
 * fotografías de comparables» (video 9.6, 18:06: the editor showed them in a
 * panel above the croquis while the dictamen prints them after: «no está
 * coherente»). Each ficha shows the photo and the data it prints under it.
 * Their order (drag them, or ↑ ↓), 1, 2 or 3 a row, their size and how the
 * photo sits in its frame. Every change is a step of the editor's history:
 * Ctrl+Z, or «Deshacer» on its notice, undoes it.
 */
export function ComparableFichas({
  block,
  readOnly,
  onUpdateBlock,
  unprinted,
}: {
  block: Block;
  readOnly: boolean;
  onUpdateBlock: (patch: Partial<Block>) => void;
  /** Why the fichas do not print (their market is out of the dictamen), or null. */
  unprinted: string | null;
}) {
  const undo = useStructureTransfer()?.undo;
  const fichas = fichasInOrder(block);
  const grid = photoGridOf(block);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const change = (patch: Partial<Block>, message: string) => {
    onUpdateBlock(patch);
    toast.success(message, { id: `fichas-${block.id}`, ...(undo ? { action: { label: "Deshacer", onClick: undo } } : {}), duration: 6_000 });
  };
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= fichas.length) return;
    const ids = movedTo(fichas.map((image) => image.id), from, to);
    change({ contentLayout: withFichasOrder(block, ids).contentLayout }, "Orden de las fichas cambiado");
  };
  const setGrid = (patch: Partial<PhotoGridSettings>, message: string) =>
    change({ photoGrid: { ...photoGridOf(block), ...patch } as PhotoGridSettings }, message);
  return (
    <div className="grid gap-2" data-comparable-fichas={block.id}>
      {unprinted ? (
        <p className="rounded-md border border-highlight/60 bg-highlight/15 px-2.5 py-1.5 text-xs" data-fichas-unprinted="">
          {unprinted}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="inline-flex items-center gap-1.5">
          <Label htmlFor={`${block.id}-per-row`} className="text-xs text-muted-foreground">
            Por renglón
          </Label>
          <NativeSelect
            id={`${block.id}-per-row`}
            size="sm"
            value={String(grid.perRow)}
            disabled={readOnly}
            onChange={(event) => {
              const perRow = Number(event.target.value) as PhotoGridSettings["perRow"];
              setGrid({ perRow }, `Fichas: ${perRow} por renglón`);
            }}
          >
            {PER_ROW.map((option) => (
              <NativeSelectOption key={option.value} value={String(option.value)}>
                {option.title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Label htmlFor={`${block.id}-size`} className="text-xs text-muted-foreground">
            Tamaño
          </Label>
          <NativeSelect
            id={`${block.id}-size`}
            size="sm"
            value={String(grid.size)}
            disabled={readOnly}
            onChange={(event) => setGrid({ size: Number(event.target.value) }, "Tamaño de las fichas cambiado")}
          >
            {/* A size saved before these options (between them) is still shown. */}
            {FICHA_SIZES.some((size) => size.value === grid.size) ? null : <NativeSelectOption value={String(grid.size)}>{grid.size} %</NativeSelectOption>}
            {FICHA_SIZES.map((size) => (
              <NativeSelectOption key={size.value} value={String(size.value)}>
                {size.title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Label htmlFor={`${block.id}-fit`} className="text-xs text-muted-foreground">
            Foto
          </Label>
          <NativeSelect
            id={`${block.id}-fit`}
            size="sm"
            value={grid.fit}
            disabled={readOnly}
            onChange={(event) => setGrid({ fit: event.target.value === "contain" ? "contain" : "cover" }, "Ajuste de las fotos cambiado")}
          >
            {FITS.map((fit) => (
              <NativeSelectOption key={fit.value} value={fit.value}>
                {fit.title}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Cada comparable con foto sale como ficha: su foto principal (se elige en su ficha del cálculo, «Foto principal») y abajo sus datos. Un comparable sin foto no lleva ficha. Arrastra las fichas para ordenarlas.
      </p>
      {/* Cards in the columns of the print (1, 2 or 3), so the order reads as it will print. */}
      <ol
        className={cn("grid max-w-4xl gap-2", grid.perRow === 3 ? "grid-cols-3" : grid.perRow === 2 ? "grid-cols-2" : "max-w-xl grid-cols-1")}
        aria-label={`Orden de las fichas: ${block.title}`}
      >
        {fichas.map((image, index) => {
          const lines = [...printedImageCaptions(image, "top"), ...printedImageCaptions(image, "bottom")].map((caption) => caption.text.trim()).filter(Boolean);
          const [heading, ...data] = lines.length ? lines : [image.title];
          return (
            <li
              key={image.id}
              draggable={!readOnly}
              onDragStart={(event) => {
                setDragging(index);
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(event) => {
                if (dragging === null) return;
                event.preventDefault();
                setOver(index);
              }}
              onDragLeave={() => setOver((current) => (current === index ? null : current))}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging !== null) move(dragging, index);
                setDragging(null);
                setOver(null);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
              className={cn(
                "grid content-start gap-1 rounded-md border bg-background p-1.5 text-xs",
                !readOnly && "cursor-grab active:cursor-grabbing",
                over === index && dragging !== index && "border-primary ring-2 ring-primary/40",
                dragging === index && "opacity-60",
              )}
              data-ficha={image.id}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.src} alt={image.title} className={cn("aspect-[4/3] w-full rounded-sm bg-muted", grid.fit === "contain" ? "object-contain" : "object-cover")} />
              <div className="flex items-start gap-1">
                <GripVertical className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="font-medium"><span className="tabular-nums">{index + 1}.</span> {heading}</span>
                  {data.map((line) => (
                    <span key={line} className="block text-muted-foreground" data-ficha-line="">{line}</span>
                  ))}
                </span>
                <span className="inline-flex shrink-0 gap-0.5">
                  <Button type="button" size="icon-xs" variant="ghost" disabled={readOnly || index === 0} aria-label={`Subir la ficha ${index + 1}`} onClick={() => move(index, index - 1)}>
                    <ArrowUp />
                  </Button>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    disabled={readOnly || index === fichas.length - 1}
                    aria-label={`Bajar la ficha ${index + 1}`}
                    onClick={() => move(index, index + 1)}
                  >
                    <ArrowDown />
                  </Button>
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
