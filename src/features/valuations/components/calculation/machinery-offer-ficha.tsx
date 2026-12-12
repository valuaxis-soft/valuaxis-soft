"use client";

import { ChevronDown, ClipboardPaste, Loader2, PencilLine, Plus, Rows3, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAiAssist } from "@/features/ai/ai-assist-context";
import type { ListingReading } from "@/features/ai/listing-prefill";
import { formatComparableId } from "@/features/valuations/calculation/comparable-card";
import type { ComparableCardDto } from "@/features/valuations/calculation/comparable-card.service";
import {
  CARD_FIELD_OF_OFFER,
  cardValuesFromOffer,
  cardWithOffer,
  offerDescriptionFromCard,
  offerPatchFromCard,
  type CardOfferField,
} from "@/features/valuations/calculation/machinery-offer-card";
import { MARKET_LABELS, defaultCharacteristicFields, type ComparableType } from "@/features/valuations/calculation/market-types";
import type { PendingImages } from "@/features/valuations/comparable-search/listing-images";
import { api, SessionExpiredError, type ComparableFormValues } from "@/lib/api-client";
import { ComparableDialog } from "./comparable-dialog";
import { AI_QUOTA_REACHED_HINT, aiQuotaReached, useAiQuota } from "./ai-quota";
import { PasteListingDialog } from "./paste-listing-dialog";

/** A machinery market is of things for sale: its cards are kept in the base as sale offers of the machinery class (as the AI search keeps them). */
const MACHINERY_CARD_TYPE: ComparableType = "INMUEBLE_VENTA";

const errorMessage = (error: unknown) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : "No se pudo guardar la ficha.";

/** The offer as the market's draft holds it: its data as text, with its card. */
export type OfferCardTexts = Partial<Record<CardOfferField | "description" | "comparableId" | "folio", string>>;

/** What a saved card writes in the offer: its data, its number in the base and its id. */
export type OfferCardPatch = Partial<Record<CardOfferField | "description", string>> & { folio: string; comparableId: string };

/** A pasted listing the card opens with. */
export type PastedListing = { reading: ListingReading; listingText: string; images: PendingImages };

/** Today in the appraiser's time zone, as a date field writes it. */
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

/**
 * A new card opens with the offer's data; its «Fecha» is the offer's, or
 * today when the offer has none (video 9.9, 15:30). A date the card cannot
 * read stays the offer's (machinery-offer-card.ts).
 */
const newCardSeed = (offer: OfferCardTexts | null, vehicle: boolean, fromListing = false) => {
  const values = cardValuesFromOffer(offer ?? {}, { vehicle });
  // A pasted listing dates the offer itself: its date, or today when it writes none.
  return offer?.date?.trim() || fromListing ? values : { ...values, offerDate: values.offerDate ?? today() };
};

/** The labels in the order of the offers bar. */
export const ADD_OFFER_OPTIONS = {
  card: "Capturar en la ficha",
  paste: "Pegar anuncio",
  search: "Buscar en la base del despacho",
  row: "Solo un renglón en la tabla",
} as const;

/**
 * «+ Agregar oferta», under the table «Resumen de comparables» where the
 * offers are (video 9.9, 11:50: «bajarlo aquí, porque al final de cuentas
 * estamos dentro de esta tabla»): the card of the offer, empty or filled from
 * a pasted listing (as «Agregar comparable» of real estate), or a row of the
 * table to type in.
 */
export function AddOfferMenu(props: {
  valuationId: string;
  onCard: () => void;
  onListing: (listing: PastedListing) => void;
  onRow: () => void;
  /** «Buscar comparables» in the firm's base (video 9.17, 04:23: «¿cómo encuentro los de mi despacho?»). */
  onSearch?: () => void;
}) {
  const ai = useAiAssist();
  const [pasting, setPasting] = useState(false);
  const capReached = aiQuotaReached(useAiQuota(props.valuationId, ai.enabled));
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={(
            <Button type="button" size="sm" variant="outline" data-add-offer-menu="">
              <Plus data-icon="inline-start" /> Agregar oferta <ChevronDown data-icon="inline-end" />
            </Button>
          )}
        />
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuItem className="min-h-11 items-start" onClick={props.onCard}>
            <PencilLine className="mt-0.5" />
            <span className="grid">
              <span className="font-medium">{ADD_OFFER_OPTIONS.card}</span>
              <span className="text-xs text-muted-foreground">Abre la ficha de la oferta, la misma de inmuebles, con sus fotos y su pantalla de referencia.</span>
            </span>
          </DropdownMenuItem>
          {ai.enabled ? (
            <DropdownMenuItem className="min-h-11 items-start" disabled={capReached} onClick={() => setPasting(true)} data-paste-listing-option={capReached ? "off" : ""}>
              <ClipboardPaste className="mt-0.5" />
              <span className="grid">
                <span className="font-medium">{ADD_OFFER_OPTIONS.paste}</span>
                <span className="text-xs text-muted-foreground">
                  {capReached ? AI_QUOTA_REACHED_HINT : "Pega el texto del anuncio o solo su liga; la ficha se abre con sus datos."}
                </span>
              </span>
            </DropdownMenuItem>
          ) : null}
          {props.onSearch ? (
            <DropdownMenuItem className="min-h-11 items-start" onClick={props.onSearch}>
              <Search className="mt-0.5" />
              <span className="grid">
                <span className="font-medium">{ADD_OFFER_OPTIONS.search}</span>
                <span className="text-xs text-muted-foreground">Trae una ficha de maquinaria o de vehículo que tu despacho ya tiene{ai.enabled ? ", o búscala con IA en la web" : ""}.</span>
              </span>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem className="min-h-11 items-start" onClick={props.onRow}>
            <Rows3 className="mt-0.5" />
            <span className="grid">
              <span className="font-medium">{ADD_OFFER_OPTIONS.row}</span>
              <span className="text-xs text-muted-foreground">Escribes sus datos en las tablas; su ficha la creas después con «Ver ficha».</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PasteListingDialog
        open={pasting}
        onOpenChange={setPasting}
        valuationId={props.valuationId}
        type={MACHINERY_CARD_TYPE}
        priceLabel={MARKET_LABELS[MACHINERY_CARD_TYPE].price}
        machinery
        onUse={(reading, listingText, images) => props.onListing({ reading, listingText, images })}
        onByHand={props.onCard}
      />
    </>
  );
}

/**
 * The card of an offer of the machinery market: the real estate card in its
 * machinery class (video 9.9, 14:10: «en realidad es lo mismo… no tienen ni
 * que trabajar doble»), kept in the firm's base. A new offer (`offer` null),
 * an offer without a card yet (it opens with the offer's data and is saved as
 * a new card) or one with its card (it opens with what the tables say:
 * machinery-offer-card.ts). Saved, the offer takes the card's data, its number
 * and its id.
 */
export function MachineryOfferFicha(props: {
  valuationId: string;
  /** The offer, or null for a new one. */
  offer: OfferCardTexts | null;
  vehicle: boolean;
  readOnly: boolean;
  listing?: PastedListing | null;
  /** The names the market gives the offer's data, by the offer's key. */
  fieldLabel: (key: CardOfferField) => string;
  onRename?: (key: CardOfferField, label: string) => void;
  onSaved: (patch: OfferCardPatch) => void;
  onClose: () => void;
}) {
  const { offer, vehicle } = props;
  const comparableId = offer?.comparableId?.trim() || null;
  const [card, setCard] = useState<ComparableCardDto | null>(null);
  const [loading, setLoading] = useState(Boolean(comparableId));

  useEffect(() => {
    if (!comparableId) return;
    let active = true;
    api.market.card(comparableId)
      .then((loaded) => { if (active) setCard(loaded); })
      // A card that is no longer in the base: the offer opens as a new one with its data.
      .catch(() => { if (active) toast.info("La ficha de esta oferta ya no está en la base del despacho: se abre con los datos de la oferta para guardarla otra vez."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [comparableId]);

  const run = async <T,>(action: () => Promise<T>, success?: string): Promise<T | null> => {
    try {
      const result = await action();
      if (success) toast.success(success);
      return result;
    } catch (error) {
      toast.error(errorMessage(error));
      return null;
    }
  };

  /** The offer takes the saved card: its data, its number and its id. */
  const take = async (id: string, values: ComparableFormValues) => {
    const loaded = await api.market.card(id).catch(() => null);
    const saved = loaded?.comparable ?? values;
    const patch = offerPatchFromCard(saved, offer ?? {}, { vehicle });
    const description = offer?.description?.trim() ? {} : { description: offerDescriptionFromCard(saved) };
    props.onSaved({ ...patch, ...description, folio: loaded?.comparable.folio ? String(loaded.comparable.folio) : offer?.folio ?? "", comparableId: id });
    if (loaded) setCard(loaded);
    return loaded;
  };

  const type = card?.type ?? MACHINERY_CARD_TYPE;
  const comparable = card ? cardWithOffer(card.comparable, offer ?? {}, { vehicle }) : null;

  const submit = async (values: ComparableFormValues, pending: PendingImages, mergeInto?: string) => {
    if (card) {
      const saved = await run(() => api.comparableBase.update(card.comparable.id, type, values));
      if (!saved) return false;
      await take(saved.id, values);
      toast.success(saved.created ? "Ficha guardada como una captura más reciente; la oferta tomó sus datos." : "Ficha guardada; la oferta tomó sus datos.");
      return true;
    }
    const created = await run(() => api.comparableBase.create(type, values, mergeInto));
    if (!created) return false;
    if (pending.screenshot) await run(() => api.comparableBase.uploadScreenshot(created.id, pending.screenshot as File));
    // The photos chosen before saving, in their order.
    for (const photo of pending.photos) await run(() => api.comparableBase.uploadPhoto(created.id, photo));
    const loaded = await take(created.id, values);
    const folio = formatComparableId(loaded?.comparable.folio ?? null);
    toast.success(`${offer ? "Oferta" : "Oferta nueva"} con su ficha ${folio ?? ""} en la base del despacho.`.replace(/\s+/g, " "));
    return true;
  };

  const refresh = async (action: () => Promise<ComparableCardDto>, success?: string) => {
    const next = await run(action, success);
    if (next) setCard(next);
  };

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-black/20" role="status">
        <span className="flex items-center gap-2 rounded-md bg-background px-4 py-3 text-sm shadow"><Loader2 className="size-4 animate-spin" /> Abriendo la ficha…</span>
      </div>
    );
  }

  // The names of the card's data the market names too, as the columns of its tables (video 8.9).
  const fieldLabels = Object.fromEntries(Object.entries(CARD_FIELD_OF_OFFER).map(([key, field]) => [key, props.fieldLabel(field as CardOfferField)]));
  return (
    <ComparableDialog
      open
      onOpenChange={(open) => { if (!open) props.onClose(); }}
      comparable={comparable}
      card={card}
      // A new card: the offer's data, or at least its class and kind (a vehicle, an equipment), under what a pasted listing gives.
      seed={card ? undefined : newCardSeed(offer, vehicle, Boolean(props.listing))}
      prefill={props.listing?.reading.values}
      listingEvidence={props.listing?.reading}
      listingText={props.listing?.listingText}
      initialImages={props.listing?.images}
      characteristicFields={defaultCharacteristicFields(type)}
      fieldLabels={fieldLabels}
      onRenameField={props.onRename && !props.readOnly ? (key, label) => {
        const field = CARD_FIELD_OF_OFFER[key];
        if (field) props.onRename?.(field, label);
      } : undefined}
      comparableType={type}
      comparableClass="MAQUINARIA"
      machinery
      offerCard
      unitLabel={MARKET_LABELS[type].price}
      readOnly={props.readOnly}
      onSubmit={submit}
      onUploadPhoto={async (file) => { if (card) await refresh(() => api.comparableBase.uploadPhoto(card.comparable.id, file), "Fotografía agregada"); }}
      onRemovePhoto={async (photoId) => { if (card) await refresh(() => api.comparableBase.deletePhoto(card.comparable.id, photoId)); }}
      onUploadScreenshot={async (file) => { if (card) await refresh(() => api.comparableBase.uploadScreenshot(card.comparable.id, file), "Pantalla de referencia guardada"); }}
      onRemoveScreenshot={async () => { if (card) await refresh(() => api.comparableBase.deleteScreenshot(card.comparable.id)); }}
      onCheckDuplicates={(probe) => api.comparableBase.duplicates(probe)}
      // «Usar el existente»: the offer takes that card of the base.
      onReuse={async (id) => {
        const loaded = await run(() => api.market.card(id));
        if (!loaded) return false;
        await take(id, loaded.comparable);
        toast.success("La oferta tomó la ficha que ya estaba en la base.");
        return true;
      }}
      attributesHint="Lo que agregues aquí queda en la ficha de la base del despacho para buscarla y filtrarla; el cálculo no lo usa."
    />
  );
}
