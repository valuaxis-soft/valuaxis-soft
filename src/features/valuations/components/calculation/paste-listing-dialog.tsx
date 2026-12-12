"use client";

import { Loader2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AI_NOTICE } from "@/features/ai/ai-assist-context";
import { LISTING_TEXT_MAX, LISTING_TEXT_MIN, type ListingColumn } from "@/features/ai/listing-extraction";
import { listingPrefill, type ListingReading } from "@/features/ai/listing-prefill";
import { todayInMexico } from "@/features/valuations/calculation/comparable-card";
import type { ComparableType } from "@/features/valuations/calculation/market-types";
import { imageCount, NO_IMAGES, type PendingImages } from "@/features/valuations/comparable-search/listing-images";
import { api, SessionExpiredError } from "@/lib/api-client";
import { PasteListingNotice } from "../legal-notice";
import { AI_QUOTA_REACHED_HINT, aiQuotaReached, aiQuotaText, publishAiQuota, useAiQuota } from "./ai-quota";
import { ListingImagesPicker } from "./listing-images-picker";

const errorMessage = (error: unknown) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : "No se pudieron leer los datos del anuncio.";

/** The button that reads the listing: reading it is to create its card (V8.12, 11:40). */
export const PASTE_LISTING_SUBMIT = "Extraer datos y crear ficha";

/**
 * "Pegar anuncio", inside «Agregar comparable» (V8.12): the appraiser pastes
 * the text of a listing and its link, and «Extraer datos y crear ficha» opens
 * the comparable's card already filled, with the look of every card (Oferta,
 * Ubicación, Fuente de información, Terreno, Construcción…) and, under each
 * value, the fragment of the listing it was read from. Nothing is saved here:
 * the card is saved with «Guardar comparable».
 *
 * With only the link (R6, 6 dic 2026), the AI provider opens the page and its
 * listing is read the same way; that reading counts as one of the listings
 * with AI of the valuation. The same for a property, a vehicle or a machine
 * (`machinery`): each goes to the fields of its card, and what the card has a
 * column of its own for (`columns`, A7: «jardín», «crédito») goes there too.
 *
 * Each reading counts against the 25 comparables with AI of the valuation,
 * summed with «Buscar con IA» (AI annex 1.1, point 3): the dialog shows the
 * count, and with the 25 used it reads nothing more and offers the capture by
 * hand. What is sent to the provider is the pasted text and its link, never
 * the images (AI annex 2.2).
 */
export function PasteListingDialog({
  open,
  onOpenChange,
  valuationId,
  type,
  priceLabel,
  machinery = false,
  columns,
  onUse,
  onByHand,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  valuationId: string;
  type: ComparableType;
  priceLabel: string;
  /** The listing is of a vehicle or a machine: its card is the machinery one, in the machinery panel. */
  machinery?: boolean;
  /** The appraiser's own columns of the card (characteristics added to the market). */
  columns?: ListingColumn[];
  /**
   * Opens the comparable's card with what was read (each value with its
   * fragment), the pasted text (kept as evidence) and the screenshot and
   * photos pasted for the listing, which go up when the card is saved.
   */
  onUse: (reading: ListingReading, listingText: string, images: PendingImages) => void;
  /** «Capturar a mano»: offered instead once the 25 comparables with AI are used. */
  onByHand?: () => void;
}) {
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [images, setImages] = useState<PendingImages>(NO_IMAGES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only the answer to the last request is used.
  const lastRequest = useRef(0);
  const quota = useAiQuota(valuationId, open);
  const capReached = aiQuotaReached(quota);

  const reset = () => {
    lastRequest.current += 1;
    setText("");
    setUrl("");
    setImages(NO_IMAGES);
    setBusy(false);
    setError(null);
  };
  const close = () => {
    onOpenChange(false);
    reset();
  };

  // Only the link: the provider opens it (R6).
  const linkOnly = !text.trim() && Boolean(url.trim());
  const extract = async (event: FormEvent) => {
    event.preventDefault();
    const link = url.trim();
    if (link && !/^https?:\/\/\S+\.\S+/i.test(link)) {
      setError("La liga debe empezar con http:// o https://.");
      return;
    }
    if (!link && text.trim().length < LISTING_TEXT_MIN) {
      setError(`Pega el texto completo del anuncio (al menos ${LISTING_TEXT_MIN} caracteres) o su liga.`);
      return;
    }
    if (!linkOnly && text.trim().length < LISTING_TEXT_MIN) {
      setError(`El texto es muy corto para ser un anuncio: pega al menos ${LISTING_TEXT_MIN} caracteres, o bórralo y deja solo la liga.`);
      return;
    }
    if (capReached) return;
    const current = ++lastRequest.current;
    setError(null);
    setBusy(true);
    try {
      const options = { machinery, columns };
      const target = machinery ? "machinery" as const : "market" as const;
      const reading = linkOnly
        ? await api.ai.readListingLink(valuationId, { url: link, type, target, columns })
        : { ...await api.ai.extractListing(valuationId, { text, url: link || null, type, target, columns }), listingText: text.trim() };
      publishAiQuota(valuationId, reading.quota);
      if (current !== lastRequest.current) return;
      // Without a date in the listing, the offer is dated the day it is captured (V8.12, 06:37).
      onUse(listingPrefill(reading.proposal, type, priceLabel, todayInMexico(), options), reading.listingText, images);
      close();
    } catch (failure) {
      if (current === lastRequest.current) setError(errorMessage(failure));
    } finally {
      if (current === lastRequest.current) setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); else onOpenChange(true); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Pegar anuncio</DialogTitle>
          <DialogDescription>
            Pega el texto de un anuncio y su liga, o solo su liga. Se leen todos los datos que trae escritos y se abre la ficha {machinery ? "de la oferta" : "del comparable"} con
            ellos, para que la revises y la guardes. No se estima ni se completa nada que el anuncio no diga, ni se toman el nombre ni el teléfono del anunciante.
          </DialogDescription>
          {quota ? (
            <p className="text-xs text-muted-foreground" data-paste-listing-quota>
              Comparables con IA en este avalúo: <span className="font-medium tabular-nums text-foreground">{aiQuotaText(quota)}</span>
            </p>
          ) : null}
        </DialogHeader>

        <form id="paste-listing-form" className="grid gap-3" onSubmit={(event) => void extract(event)} noValidate>
          <Field>
            <FieldLabel htmlFor="paste-listing-text">Texto del anuncio {url.trim() ? "(opcional con la liga)" : null}</FieldLabel>
            <Textarea
              id="paste-listing-text"
              className="max-h-72 min-h-48"
              autoFocus
              maxLength={LISTING_TEXT_MAX}
              placeholder="Copia el anuncio completo del portal y pégalo aquí, o deja esto vacío y pega abajo solo su liga."
              disabled={busy || capReached}
              value={text}
              aria-describedby="paste-listing-text-notice"
              onChange={(event) => setText(event.target.value)}
            />
            {/* Matrix 1.5: fixed beside the box, no dialog. */}
            <PasteListingNotice id="paste-listing-text-notice" />
          </Field>
          <Field>
            <FieldLabel htmlFor="paste-listing-url">Liga del anuncio {text.trim() ? "(opcional)" : null}</FieldLabel>
            <Input
              id="paste-listing-url"
              type="url"
              placeholder="https://"
              maxLength={1000}
              autoComplete="off"
              disabled={busy || capReached}
              value={url}
              aria-describedby="paste-listing-url-hint"
              onChange={(event) => setUrl(event.target.value)}
            />
            <p id="paste-listing-url-hint" className="text-xs text-muted-foreground" data-paste-listing-link-hint>
              {linkOnly
                ? "Solo con la liga, la IA abre la página y lee el anuncio. Si el portal no deja abrirla, pega su texto arriba."
                : "Con el texto pegado, la liga se guarda en la ficha y la IA no abre la página. Cada anuncio leído cuenta como uno de los 25 comparables con IA del avalúo."}
            </p>
          </Field>
          <Field>
            <FieldLabel>Captura del anuncio y fotos (opcional)</FieldLabel>
            <ListingImagesPicker
              images={images}
              onChange={setImages}
              label="Captura del anuncio y fotos"
              baseName="anuncio"
              disabled={busy}
              hint={imageCount(images) ? "Se guardan con el comparable al guardarlo." : "Ábrelo en tu navegador y toma la captura; Valuaxis no descarga nada del portal."}
            />
          </Field>
          {capReached ? <p className="text-sm text-highlight-strong" role="status" data-paste-listing-cap>{AI_QUOTA_REACHED_HINT}</p> : null}
          {error ? <p className="text-sm text-destructive" role="alert" data-paste-listing-error>{error}</p> : null}
        </form>

        <p className="text-xs text-muted-foreground">{AI_NOTICE}</p>

        <DialogFooter>
          <Button type="button" variant="ghost" disabled={busy} onClick={close}>Cancelar</Button>
          {capReached && onByHand ? (
            <Button type="button" onClick={() => { close(); onByHand?.(); }} data-paste-listing-by-hand>Capturar a mano</Button>
          ) : null}
          <Button type="submit" form="paste-listing-form" disabled={busy || capReached}>
            {busy ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            {busy ? (linkOnly ? "Abriendo la liga y leyendo el anuncio…" : "Leyendo el anuncio…") : PASTE_LISTING_SUBMIT}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
