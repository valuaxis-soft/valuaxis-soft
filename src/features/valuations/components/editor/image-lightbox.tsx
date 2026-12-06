"use client";

import { useState, type CSSProperties } from "react";
import { ImageOff } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * A thumbnail of the editor that opens the image enlarged on a click (video
 * 8.5, 12:05: to see how a croquis came out the appraiser had to go to the
 * preview). The window shows the whole picture as stored, as large as the
 * screen allows, with its description; Esc or a click outside closes it.
 *
 * A file the storage no longer has shows why instead of the browser's broken
 * icon with the file's name (video 9.17, 12:16: «no cargan… las
 * fotografías»), so the appraiser knows to upload it again.
 */
export const MISSING_IMAGE_FILE_TEXT = "El archivo de esta imagen ya no está disponible. Reemplázala o súbela de nuevo.";

export function ImageThumbnail({
  src,
  title,
  className,
  buttonClassName,
  style,
}: {
  src: string;
  /** The image's description: the window's title and the thumbnail's alternative text. */
  title: string;
  className?: string;
  /** The button around the thumbnail, when it must fill its place. */
  buttonClassName?: string;
  style?: CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  // The source that failed: a new one (replaced, signed again) is tried.
  const [failed, setFailed] = useState<string | null>(null);
  const name = title.trim() || "Imagen";
  if (src && failed === src) {
    return (
      <div
        role="img"
        aria-label={`${name}: ${MISSING_IMAGE_FILE_TEXT}`}
        className={cn("flex min-h-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-destructive/50 bg-destructive/5 p-2 text-center text-xs text-destructive", buttonClassName)}
        data-image-missing-file=""
      >
        <ImageOff className="size-5" aria-hidden="true" />
        <span className="font-medium">{name}</span>
        <span>{MISSING_IMAGE_FILE_TEXT}</span>
      </div>
    );
  }
  return (
    <>
      <button
        type="button"
        className={cn("shrink-0 cursor-zoom-in rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring", buttonClassName)}
        title="Ver la imagen en grande"
        aria-label={`Ver en grande: ${name}`}
        onClick={() => setOpen(true)}
        data-image-zoom=""
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={className} style={style} src={src} alt={name} onError={() => setFailed(src)} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="grid max-h-[calc(100dvh-2rem)] w-auto max-w-[calc(100vw-2rem)] gap-3 p-4 sm:max-w-[calc(100vw-2rem)]" data-image-lightbox="">
          <DialogTitle className="pr-8 text-base">{name}</DialogTitle>
          <DialogDescription className="sr-only">La imagen como se guardó en el avalúo.</DialogDescription>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="mx-auto block max-h-[calc(100dvh-8rem)] max-w-full rounded-md border object-contain" src={src} alt={name} />
        </DialogContent>
      </Dialog>
    </>
  );
}
