"use client";

/**
 * What «Dictamen valuatorio», the first block of the carátula, holds (video
 * 9.1): the title, the location and the postal code of the property as
 * concepts, and the principal image as any image of the dictamen: its
 * thumbnail, its name and its icons, with the framing in a popover. The data
 * live where they always did (the carátula and the valuation); this block is
 * where they are captured.
 */
import { useId, useState, type ChangeEvent } from "react";
import { Crop, EllipsisVertical, ImageIcon, ImageUp, Trash2 } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { filesAsChangeEvent } from "@/features/files/clipboard-image";
import { PasteImageButton } from "@/features/files/components/paste-image-button";
import type { CaratulaFormData, ImageCaption, PrincipalCoverImage, ValuationMeta } from "@/features/valuations/model";
import { sanitizePostalCode, validateCaratula } from "@/features/valuations/services/caratula-validation";
import {
  COVER_BOX_RATIO,
  COVER_IMAGE_FOCUS_CENTER,
  DEFAULT_COVER_IMAGE_SIZE,
  coverImagePannableAxes,
  coverImageStyle,
  isDefaultCoverImageSize,
  normalizeCoverImageFocus,
  normalizeCoverImageSize,
} from "@/features/valuations/services/cover-image-focus";
import { cn } from "@/lib/utils";
import { ConfigHint } from "./editor-config-panel";
import { deleteConfirmation, useConfirmDelete } from "./delete-confirm";
import { CaptionControls } from "./image-editor";
import { ImageFramingControl } from "./image-framing-control";
import { ImageThumbnail } from "./image-lightbox";
import { ImageRightsNotice } from "../legal-notice";

/**
 * The name of the document as the block's title edits it: the automatic one
 * («DICTAMEN VALUATORIO») until the appraiser writes his own, and again when
 * he leaves it empty. While it is being written the field keeps what is typed.
 */
export function useDocumentTitleEdit({ stored, automatic, onChange }: {
  stored: string | undefined;
  automatic: string;
  onChange: (title: string | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  // A change from outside (Deshacer) wins over what was being typed.
  const writing = draft !== null && documentTitleOf(draft, automatic) === stored;
  return {
    value: writing ? draft : stored ?? automatic,
    placeholder: automatic,
    onFocus: () => setDraft(stored ?? automatic),
    onBlur: () => setDraft(null),
    onChange: (typed: string) => {
      setDraft(typed);
      onChange(documentTitleOf(typed, automatic));
    },
  };
}

/** What is stored for what is typed: nothing when it is empty or the automatic name. */
export function documentTitleOf(typed: string, automatic: string): string | undefined {
  const text = typed.trim();
  return text && text !== automatic ? typed : undefined;
}

/** A fixed datum of the block, with the look of a concept: its name and its value. */
function CoverField({ label, value, error, hint, inputMode, readOnly, onChange }: {
  label: string;
  value: string;
  error?: string;
  hint?: string;
  inputMode?: "numeric";
  readOnly: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid grid-cols-1 items-start gap-2 @sm:grid-cols-[minmax(0,min(220px,40cqw))_minmax(0,1fr)]" data-cover-field={label}>
      <div className="flex h-10 min-w-0 items-center justify-between gap-1.5 rounded-lg border border-input bg-muted/60 px-2.5 text-sm font-semibold text-foreground/85">
        <label className="truncate" htmlFor={id}>{label}</label>
        {hint ? <ConfigHint label={`Sobre «${label}»`}>{hint}</ConfigHint> : null}
      </div>
      <div className="grid min-w-0 gap-1">
        <Input
          id={id}
          autoComplete="off"
          className="h-10 min-w-0"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          disabled={readOnly}
          inputMode={inputMode}
          placeholder="Dato"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
      </div>
    </div>
  );
}

export function CoverFields({ caratula, meta, readOnly, onUpdate, onUpdateMeta }: {
  caratula: CaratulaFormData;
  meta: ValuationMeta;
  readOnly: boolean;
  onUpdate: (patch: Partial<CaratulaFormData>) => void;
  onUpdateMeta: (patch: Partial<ValuationMeta>) => void;
}) {
  const errors = validateCaratula(caratula, meta);
  return (
    <div className="@container" data-cover-fields="">
      {/* Level with the concepts below, whose handle and menu are on their sides. */}
      <div className="grid gap-2 @md:pr-9 @md:pl-10">
        <CoverField
          label="Título del bien"
          value={caratula.tituloInmueble}
          error={errors.tituloInmueble}
          readOnly={readOnly}
          onChange={(tituloInmueble) => onUpdate({ tituloInmueble })}
        />
        <CoverField
          label="Ubicación del bien"
          value={meta.location}
          error={errors.location}
          readOnly={readOnly}
          onChange={(location) => onUpdateMeta({ location })}
        />
        <CoverField
          label="Código postal"
          hint="Se guarda con el avalúo y no se imprime en este bloque; si debe leerse en la carátula, escríbelo en la ubicación o agrega un concepto."
          value={meta.postalCode}
          error={errors.postalCode}
          inputMode="numeric"
          readOnly={readOnly}
          onChange={(postalCode) => onUpdateMeta({ postalCode: sanitizePostalCode(postalCode) })}
        />
      </div>
    </div>
  );
}

/** What the row says while there is no image. A template has none of its own in the editor: its valuations take the one it was saved with. */
const noImageText = (template: boolean, uploadAvailable: boolean) =>
  template ? "Se pone en cada avalúo; la plantilla solo lleva la del avalúo con que se guardó «con imágenes»."
    : uploadAvailable ? "Sin imagen." : "Guarda primero el avalúo para subirla.";

/** The principal image in one compact row, as any image of the dictamen. */
export function CoverImageRow({ caratula, image, captions, template, readOnly, uploadAvailable, uploading, onUpdate, onUpload, onRemove, onCaptionsChange }: {
  caratula: CaratulaFormData;
  image: PrincipalCoverImage | null;
  captions: ImageCaption[];
  /** The editor is on a template. */
  template: boolean;
  readOnly: boolean;
  uploadAvailable: boolean;
  uploading: boolean;
  onUpdate: (patch: Partial<CaratulaFormData>) => void;
  onUpload?: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Takes the image out of the carátula: its file stays with the valuation, and «Deshacer» brings it back. */
  onRemove: () => void;
  onCaptionsChange: (captions: ImageCaption[]) => void;
}) {
  const confirmDelete = useConfirmDelete();
  const focus = normalizeCoverImageFocus(caratula.enfoqueImagenPrincipal);
  const size = normalizeCoverImageSize(caratula.tamanoImagenPrincipal);
  const uploadLock = readOnly || !uploadAvailable || uploading || !onUpload;
  const centered = focus.x === COVER_IMAGE_FOCUS_CENTER.x && focus.y === COVER_IMAGE_FOCUS_CENTER.y;
  const framed = !centered || !isDefaultCoverImageSize(size);
  const uploadLabel = uploading ? "Subiendo…" : image ? "Reemplazar imagen" : "Subir imagen principal";
  return (
    <section className="rounded-lg border bg-muted/20 p-3" data-cover-image="" aria-label="Imagen principal">
      <div className="flex flex-wrap items-center gap-3">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-background text-muted-foreground/50">
        {image?.url ? (
          <ImageThumbnail buttonClassName="size-full" className="size-full object-cover" style={coverImageStyle(focus, size)} src={image.url} title="Imagen principal del bien" />
        ) : (
          <ImageIcon className="size-6" aria-hidden="true" />
        )}
      </div>
      <div className="min-w-0 flex-1 basis-28">
        <p className="text-sm font-medium">Imagen principal</p>
        <p className="truncate text-xs text-muted-foreground" title={image?.filename}>
          {image ? image.filename : noImageText(template, uploadAvailable)}
        </p>
        {uploadLock ? null : <ImageRightsNotice className="mt-1" />}
      </div>
      <div className="flex items-center gap-1">
        <label
          className={cn(
            buttonVariants({ variant: image ? "ghost" : "outline", size: image ? "icon-sm" : "sm" }),
            "focus-within:ring-3 focus-within:ring-ring/50",
            uploadLock ? "pointer-events-none opacity-50" : "cursor-pointer",
          )}
          aria-disabled={uploadLock}
          title={uploadLabel}
        >
          <ImageUp aria-hidden="true" />
          <span className={image ? "sr-only" : undefined}>{uploadLabel}</span>
          <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadLock} onChange={onUpload} data-cover-image-upload="" />
        </label>
        {onUpload ? (
          <PasteImageButton baseName="imagen-principal" iconOnly label="Pegar imagen del portapapeles" disabled={uploadLock} onFiles={(files) => onUpload(filesAsChangeEvent(files))} />
        ) : null}
        <Popover>
          <PopoverTrigger
            render={
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label="Encuadre de la imagen principal"
                title="Encuadre y zoom: acercar, alejar y mover la imagen en la carátula"
                className={cn(framed && "text-primary")}
                disabled={!image?.url}
              >
                <Crop />
              </Button>
            }
          />
          <PopoverContent align="end" className="w-[22rem] p-3" data-cover-image-framing="">
            {image?.url ? (
              <>
                <div className="relative mx-auto mb-3 w-full overflow-hidden border-2 border-border bg-white" style={{ aspectRatio: COVER_BOX_RATIO }} aria-hidden="true">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="block h-full w-full" style={coverImageStyle(focus, size)} src={image.url} alt="" />
                </div>
                <ImageFramingControl
                  idPrefix="caratula-imagen"
                  title="Encuadre en la carátula"
                  description="Mueve la imagen dentro del recuadro de la portada."
                  focus={focus}
                  size={size}
                  defaultSize={DEFAULT_COVER_IMAGE_SIZE}
                  imageUrl={image.url}
                  pannableFor={coverImagePannableAxes}
                  readOnly={readOnly}
                  onFocusChange={(enfoqueImagenPrincipal) => onUpdate({ enfoqueImagenPrincipal })}
                  onSizeChange={(tamanoImagenPrincipal) => onUpdate({ tamanoImagenPrincipal })}
                />
              </>
            ) : null}
          </PopoverContent>
        </Popover>
        <Popover>
          <PopoverTrigger
            render={
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Opciones de la imagen principal" title="Opciones de la imagen" disabled={!image?.url}>
                <EllipsisVertical />
              </Button>
            }
          />
          <PopoverContent align="end" className="flex w-52 flex-col gap-1 p-2">
            {([
              ["cover", "Llenar el recuadro"],
              ["contain", "Imagen completa"],
            ] as const).map(([fit, label]) => (
              <Button
                key={fit}
                type="button"
                size="sm"
                variant="ghost"
                aria-pressed={size.fit === fit}
                className={cn("justify-start", size.fit === fit && "bg-muted")}
                disabled={readOnly}
                onClick={() => onUpdate({ tamanoImagenPrincipal: { ...size, fit } })}
              >
                {label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="mt-1 justify-start border-t"
              disabled={readOnly || !framed}
              onClick={() => onUpdate({ enfoqueImagenPrincipal: COVER_IMAGE_FOCUS_CENTER, tamanoImagenPrincipal: DEFAULT_COVER_IMAGE_SIZE })}
            >
              Quitar el encuadre
            </Button>
          </PopoverContent>
        </Popover>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="Quitar la imagen principal"
          title="Quitar la imagen de la carátula"
          disabled={readOnly || !image}
          onClick={() => confirmDelete({ ...deleteConfirmation("image", "Imagen principal"), onConfirm: onRemove })}
        >
          <Trash2 />
        </Button>
      </div>
      </div>
      {image ? (
        <CaptionControls
          image={{ id: image.id, captions }}
          readOnly={readOnly}
          onUpdate={(_imageId, patch) => onCaptionsChange(patch.captions ?? [])}
        />
      ) : null}
    </section>
  );
}
