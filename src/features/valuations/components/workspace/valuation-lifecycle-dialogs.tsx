"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { api } from "@/lib/api-client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ArrowDownToLine, CalendarCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { adoptedValueConcludeError, machineryAdoptedValueOutside, marketsWithAdoptedValueOutside } from "@/features/valuations/calculation/adopted-value-check";
import type { MachineryMarketDto } from "@/features/valuations/calculation/machinery-types";
import { COMPARABLE_TYPES } from "@/features/valuations/calculation/market-types";
import type { ReportApproach } from "@/features/valuations/services/report-approaches";
import { MissingImagesList } from "@/features/valuations/components/dictamen/missing-images-choice";
import { unavailableImages, type DocumentImageRef } from "@/features/valuations/services/document-images";
import type { MissingImage } from "@/features/valuations/services/missing-images";
import { CONCLUDED_VALUATIONS_CAN_BE_REOPENED } from "@/features/valuations/lifecycle-rules";
import { PhoneConclusionNotice, usePhoneConclusionBlock } from "@/features/account/components/phone-conclusion-notice";
import { formatDateValue } from "@/features/valuations/services/concept-value-format";

/** Text the user accepts when reopening; it is stored with the reopening record. */
export const REOPEN_ACCEPTANCE_TEXT =
  "Entiendo que se creará una nueva versión editable del avalúo y que la versión concluida se conserva sin cambios.";

/**
 * Comparables of the valuation still "por revisar", read when the dialog
 * opens; null while unknown. A warning only: concluding is never blocked.
 */
function usePendingReviews(valuationId: string | undefined, open: boolean) {
  const [pending, setPending] = useState<{ valuationId: string; count: number } | null>(null);
  useEffect(() => {
    if (!open || !valuationId) return;
    let active = true;
    api.market.review(valuationId)
      .then((rows) => {
        if (active) setPending({ valuationId, count: rows.filter((row) => (row.comparable.review?.status ?? "POR_REVISAR") === "POR_REVISAR").length });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [open, valuationId]);
  return pending && pending.valuationId === valuationId ? pending.count : null;
}

/**
 * Why the valuation cannot conclude yet: a market of the dictamen with its
 * adopted value outside the ±30 %, read when the dialog opens; null while
 * unknown or when nothing holds it back. The server checks it again.
 */
function useAdoptedValueBlock(valuationId: string | undefined, open: boolean, excluded: ReadonlySet<ReportApproach>) {
  type Read = { valuationId: string; list: Awaited<ReturnType<typeof api.market.get>>[]; machinery: MachineryMarketDto | null };
  const [markets, setMarkets] = useState<Read | null>(null);
  useEffect(() => {
    if (!open || !valuationId) return;
    let active = true;
    Promise.all([
      Promise.all(COMPARABLE_TYPES.map((type) => api.market.get(valuationId, type))),
      // The equipment market of a machinery valuation holds it back as well (4 Dec 2026).
      api.machinery.get(valuationId).then((calculation) => (calculation.applies && calculation.configured.market ? calculation.market : null)).catch(() => null),
    ])
      .then(([list, machinery]) => { if (active) setMarkets({ valuationId, list, machinery }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [open, valuationId]);
  if (!markets || markets.valuationId !== valuationId) return null;
  return adoptedValueConcludeError(marketsWithAdoptedValueOutside(markets.list, excluded), machineryAdoptedValueOutside(markets.machinery, excluded));
}

const NO_EXCLUSIONS: ReadonlySet<ReportApproach> = new Set();

/** Concluding without a principal image printed «Imagen principal pendiente» and nothing said so (30 Nov 2026): it warns, it does not block. */
export function CoverImagePendingNotice({ pending }: { pending: boolean }) {
  if (!pending) return null;
  return (
    <p className="text-sm text-highlight-strong" role="status" data-cover-image-pending>
      La carátula no tiene imagen principal: el dictamen se imprimirá con «Imagen principal pendiente». Puedes concluir de todos modos.
    </p>
  );
}

/** Whether the browser can show the image; tried twice, a moment apart. */
async function imageLoads(src: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 1_200));
    const loaded = await new Promise<boolean>((resolve) => {
      const image = new Image();
      const timer = setTimeout(() => resolve(false), 20_000);
      image.onload = () => { clearTimeout(timer); resolve(image.naturalWidth > 0); };
      image.onerror = () => { clearTimeout(timer); resolve(false); };
      image.src = src;
    });
    if (loaded) return true;
  }
  return false;
}

/** The images of the dictamen that cannot be loaded, read when the dialog opens; null while they are being checked. */
function useUnavailableImages(images: () => DocumentImageRef[], open: boolean) {
  const [found, setFound] = useState<MissingImage[] | null>(null);
  const check = useEffectEvent(() => unavailableImages(images(), imageLoads));
  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      setFound(null);
      check().then((missing) => { if (active) setFound(missing); }).catch(() => { if (active) setFound([]); });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open]);
  return found;
}

/** Concluded, the valuation is not edited any more: the images that cannot be loaded are said before. It warns, it does not block. */
export function UnavailableImagesNotice({ images }: { images: MissingImage[] | null }) {
  if (images === null) return <p className="text-sm text-muted-foreground" role="status" data-checking-images="">Revisando que las imágenes del dictamen se puedan cargar…</p>;
  if (!images.length) return null;
  return (
    <div className="grid gap-1 text-sm text-highlight-strong" role="status" data-unavailable-images={images.length}>
      <p>
        {images.length === 1 ? "Una imagen del dictamen no se pudo cargar" : `${images.length} imágenes del dictamen no se pudieron cargar`}. Concluido el avalúo ya no
        se {images.length === 1 ? "podrá cambiar: revísala o vuelve a subirla" : "podrán cambiar: revísalas o vuelve a subirlas"} antes. Puedes concluir de todos modos.
      </p>
      <MissingImagesList images={images} />
    </div>
  );
}

const NO_IMAGES = () => [];

/**
 * The header's date is earlier than today: the valuation does not conclude
 * with it, and the dialog says which date it is and moves it to today with
 * one click (audio of 4 Dec 2026, 21:07: «¿te interesa cambiarlo al día de
 * hoy para poder concluir el avalúo?»).
 */
export function PastValuationDateNotice({ pastDate }: { pastDate: PastValuationDate | null | undefined }) {
  if (!pastDate) return null;
  return (
    <div className="grid gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm" role="alert" data-past-valuation-date={pastDate.date}>
      <p className="font-medium text-destructive">
        El avalúo tiene fecha anterior a hoy ({formatDateValue(pastDate.date, "long")}); no es posible concluirlo con esa fecha. ¿Cambiarla al día de
        hoy ({formatDateValue(pastDate.today, "long")}) para concluir?
      </p>
      <p className="text-xs text-muted-foreground">Es la «Fecha del avalúo» del encabezado (Configuración del avalúo › Encabezado del documento); la vigencia se recorre con ella.</p>
      <div>
        <Button type="button" size="sm" onClick={pastDate.onUseToday} data-use-today="">
          <CalendarCheck data-icon="inline-start" />
          Cambiar la fecha a hoy
        </Button>
      </div>
    </div>
  );
}

type PastValuationDate = { date: string; today: string; onUseToday: () => void };

/**
 * An annex left among the chapters prints there, and a concluded valuation
 * is not reopened (audio of 4 Dec 2026, 21:11): the dialog says so and sends
 * the annexes to the end with one click. A warning: he may conclude anyway.
 */
export function MisplacedAnnexesNotice({ misplaced }: { misplaced: { onMoveToEnd: () => void } | null | undefined }) {
  if (!misplaced) return null;
  return (
    <div className="grid gap-2 rounded-md border border-highlight/50 bg-highlight/10 p-3 text-sm" role="status" data-misplaced-annexes="">
      <p className="font-medium text-highlight-strong">
        Tienes anexos entre los capítulos: el dictamen los imprimiría ahí y, concluido, ya no se puede cambiar. ¿Enviarlos al final, después de los capítulos?
      </p>
      <div>
        <Button type="button" size="sm" variant="outline" onClick={misplaced.onMoveToEnd} data-annexes-to-end="">
          <ArrowDownToLine data-icon="inline-start" />
          Enviar los anexos al final
        </Button>
      </div>
    </div>
  );
}

export function ConcludeValuationDialog({
  open,
  onOpenChange,
  onConfirm,
  pending,
  hasUnsavedChanges,
  valuationId,
  excluded = NO_EXCLUSIONS,
  coverImagePending = false,
  images = NO_IMAGES,
  warnings,
  pastDate,
  annexesMisplaced,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  pending: boolean;
  hasUnsavedChanges: boolean;
  /** To warn about comparables not reviewed yet, and to hold back a value adopted outside its range. */
  valuationId?: string;
  /** The approaches left out of the dictamen: their markets do not hold the conclusion back. */
  excluded?: ReadonlySet<ReportApproach>;
  /** The carátula has no principal image, so the dictamen prints «Imagen principal pendiente»: a warning, never a block. */
  coverImagePending?: boolean;
  /** The images the dictamen prints, checked when the dialog opens. */
  images?: () => DocumentImageRef[];
  /** What does not match the calculation, listed: a warning, never a block. */
  warnings?: ReactNode;
  /** The header's date is earlier than today: the server refuses it, so it is changed here first. */
  pastDate?: PastValuationDate | null;
  /** An annex is among the chapters: offered to send them to the end before concluding. */
  annexesMisplaced?: { onMoveToEnd: () => void } | null;
}) {
  const unreviewed = usePendingReviews(valuationId, open);
  const unavailable = useUnavailableImages(images, open);
  const blocked = useAdoptedValueBlock(valuationId, open, excluded);
  const phoneBlocked = usePhoneConclusionBlock(open);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Concluir el avalúo?</AlertDialogTitle>
          <AlertDialogDescription>
            {CONCLUDED_VALUATIONS_CAN_BE_REOPENED
              ? "La versión actual queda cerrada y ya no se podrá editar. Para corregirla después habrá que reabrirla, lo que crea una versión nueva."
              : "El avalúo queda cerrado tal como está: ya no se podrá editar ni reabrir. Revisa la vista previa antes de concluir. Al concluir se descargan el informe y su memoria de cálculo."}
            {hasUnsavedChanges ? " Antes de concluir se guardarán los cambios pendientes." : ""}
          </AlertDialogDescription>
          {unreviewed ? (
            <p className="text-sm text-highlight-strong" role="status" data-unreviewed-comparables>
              {unreviewed === 1 ? "Hay 1 comparable" : `Hay ${unreviewed} comparables`} por revisar en «Revisión de comparables». Puedes concluir de
              todos modos.
            </p>
          ) : null}
          <CoverImagePendingNotice pending={coverImagePending} />
          <UnavailableImagesNotice images={unavailable} />
          {warnings}
          <PastValuationDateNotice pastDate={pastDate} />
          <MisplacedAnnexesNotice misplaced={annexesMisplaced} />
          {blocked ? (
            <p className="text-sm font-medium text-destructive" role="alert" data-adopted-outside>
              {blocked}
            </p>
          ) : null}
          <PhoneConclusionNotice blocked={phoneBlocked} />
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={onConfirm} disabled={pending || Boolean(blocked) || phoneBlocked || Boolean(pastDate)}>
            {pending ? "Concluyendo..." : "Concluir avalúo"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ReopenValuationDialog({
  open,
  onOpenChange,
  onConfirm,
  pending,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => void;
  pending: boolean;
}) {
  const [reason, setReason] = useState("");
  const [accepted, setAccepted] = useState(false);
  const canConfirm = reason.trim().length > 0 && accepted && !pending;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setReason("");
          setAccepted(false);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reabrir el avalúo</AlertDialogTitle>
          <AlertDialogDescription>
            Se creará una versión nueva para editar. La versión concluida se conserva tal como está.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-4">
          <Field>
            <FieldLabel htmlFor="reopen-reason">Motivo de la reapertura</FieldLabel>
            <Textarea
              id="reopen-reason"
              value={reason}
              maxLength={1000}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Por ejemplo: corrección de la superficie de terreno."
              disabled={pending}
            />
          </Field>
          <Field orientation="horizontal">
            <Checkbox
              id="reopen-accept"
              checked={accepted}
              onCheckedChange={(checked) => setAccepted(checked === true)}
              disabled={pending}
            />
            <FieldLabel htmlFor="reopen-accept">{REOPEN_ACCEPTANCE_TEXT}</FieldLabel>
          </Field>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={() => onConfirm(reason.trim())} disabled={!canConfirm}>
            {pending ? "Reabriendo..." : "Reabrir avalúo"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
