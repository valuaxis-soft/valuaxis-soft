"use client";

import { AlertTriangle, ImagePlus, Loader2, Trash2 } from "lucide-react";
import type { ClipboardEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { CLIPBOARD_IMAGE_TYPES, pastedImages } from "@/features/files/clipboard-image";
import { PasteImageButton } from "@/features/files/components/paste-image-button";
import { ImageRightsNotice } from "../legal-notice";
import { previewUrl } from "./listing-images-picker";

const BASE_NAME = "pantalla-de-referencia";

/** A local preview of a file not uploaded yet (one per file: see `previewUrl`). */
const usePreview = (file: File | null) => (file ? previewUrl(file) : null);

/**
 * "Pantalla de referencia": the screenshot of the listing as it was when
 * captured, apart from the photos of the property. Pasted with Ctrl+V on the
 * box, or uploaded. Not required: without it the comparable is only flagged.
 */
export function ScreenshotSlot(props: {
  /** The stored screenshot's URL, or null. */
  storedUrl: string | null;
  /** A file chosen before the comparable exists: it is uploaded once it is saved. */
  pending: File | null;
  readOnly: boolean;
  busy?: boolean;
  onChoose: (file: File) => void;
  onRemove: () => void;
}) {
  const preview = usePreview(props.pending);
  const shown = preview ?? props.storedUrl;

  const paste = (event: ClipboardEvent<HTMLDivElement>) => {
    if (props.readOnly) return;
    const [file] = pastedImages(event.clipboardData.items, BASE_NAME);
    if (!file) {
      toast.error("El portapapeles no trae una imagen. Toma la captura del anuncio y vuelve a pegar.");
      return;
    }
    event.preventDefault();
    props.onChoose(file);
  };

  return (
    <section className="grid gap-2" aria-label="Pantalla de referencia">
      <p className="text-xs text-muted-foreground">
        La captura del anuncio tal como estaba al consultarlo. Haz clic en el recuadro y pega con Ctrl+V (⌘V en Mac), o sube la imagen.
      </p>
      <div
        role="button"
        tabIndex={props.readOnly ? -1 : 0}
        aria-label="Pegar la pantalla de referencia con Ctrl+V"
        data-screenshot-zone
        onPaste={paste}
        className="relative flex min-h-32 items-center justify-center overflow-hidden rounded-md border border-dashed bg-muted/40 text-xs text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {props.busy ? <Loader2 className="size-5 animate-spin" /> : shown ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="Pantalla de referencia del anuncio" className="max-h-64 w-full object-contain" />
        ) : (
          <span className="flex items-center gap-1 text-highlight-strong">
            <AlertTriangle className="size-3.5" /> Sin pantalla de referencia. Pega aquí la captura del anuncio.
          </span>
        )}
      </div>
      {props.pending ? <p className="text-xs text-muted-foreground">Se guardará con el comparable.</p> : null}
      {!props.readOnly ? (
        <div className="flex flex-wrap gap-2">
          <PasteImageButton baseName={BASE_NAME} onFiles={([file]) => { if (file) props.onChoose(file); }} />
          <label className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium hover:bg-muted">
            <ImagePlus className="size-3.5" /> Subir captura del anuncio
            <input
              type="file"
              accept={CLIPBOARD_IMAGE_TYPES.join(",")}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) props.onChoose(file);
              }}
            />
          </label>
          {shown ? (
            <Button type="button" size="sm" variant="ghost" onClick={props.onRemove}>
              <Trash2 data-icon="inline-start" /> Quitar
            </Button>
          ) : null}
        </div>
      ) : null}
      {/* Matrix 1.5, «Fotografías y capturas»: fixed beside the upload button, no dialog per image. */}
      {!props.readOnly ? <ImageRightsNotice /> : null}
    </section>
  );
}
