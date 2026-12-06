"use client";

import { Loader2, Search, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useAiAssist } from "@/features/ai/ai-assist-context";
import { formatComparableId } from "@/features/valuations/calculation/comparable-card";
import { offerDescriptionFromCard, offerPatchFromCard } from "@/features/valuations/calculation/machinery-offer-card";
import type { ComparableType } from "@/features/valuations/calculation/market-types";
import type { ComparableBaseItem } from "@/features/valuations/comparable-base/comparable-base.service";
import { api, SessionExpiredError } from "@/lib/api-client";
import { AiComparableSearchPanel, useAiComparableSearch, type MachineryListingChoice } from "./ai-comparable-search";
import { ComparableCardButton } from "./comparable-card-dialog";
import { useExpandableDialog } from "./expandable-dialog";
import type { OfferCardPatch } from "./machinery-offer-ficha";

/** Sale or rent of machinery: the market type its cards are kept under in the firm's base (never land). */
const OPERATIONS: Array<{ type: ComparableType; label: string }> = [
  { type: "INMUEBLE_VENTA", label: "En venta" },
  { type: "INMUEBLE_RENTA", label: "En renta" },
];

/** The two places to search, as the buttons of the dialog say them (the same as the markets of real estate). */
export const MACHINERY_SEARCH_MODES = { base: "En la base del despacho", ai: "Buscar con IA en la web" } as const;
export type MachinerySearchMode = keyof typeof MACHINERY_SEARCH_MODES;

const money = (value: number | null) => (value === null ? "—" : value.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 }));
const errorMessage = (error: unknown, fallback: string) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : fallback;

function SearchFor(props: { valuationId: string; type: ComparableType; readOnly: boolean; open: boolean; onOffers: (chosen: MachineryListingChoice[]) => void; onClose: () => void }) {
  const search = useAiComparableSearch(props.valuationId, props.type, props.open, "machinery");
  return <AiComparableSearchPanel search={search} type={props.type} readOnly={props.readOnly} onMachineryOffers={props.onOffers} onClose={props.onClose} />;
}

type BasePage = { items: ComparableBaseItem[]; total: number; page: number; pageSize: number };

/**
 * «En la base del despacho»: the cards of machinery and vehicles the firm
 * already has, by words (kind, brand, model, place or ID «C-00123») and
 * operation; the ones chosen come in as offers with their card.
 */
function BaseSearch(props: {
  valuationId: string;
  vehicle: boolean;
  readOnly: boolean;
  /** The cards the market already has, by their id in the base. */
  inMarket: ReadonlySet<string>;
  onOffers: (patches: OfferCardPatch[]) => void;
}) {
  const [text, setText] = useState("");
  const [operation, setOperation] = useState<"" | "VENTA" | "RENTA">("");
  const [found, setFound] = useState<BasePage | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<"search" | "add" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = async (page = 1, event?: FormEvent) => {
    event?.preventDefault();
    setBusy("search");
    setError(null);
    try {
      setFound(await api.machinery.searchBase(props.valuationId, { q: text.trim(), operation, page }));
      if (page === 1) setSelected(new Set());
    } catch (failure) {
      setError(errorMessage(failure, "No se pudo buscar en la base del despacho."));
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    if (!found) return;
    setBusy("add");
    try {
      const chosen = found.items.filter((item) => selected.has(item.id));
      const patches: OfferCardPatch[] = [];
      // One at a time: a few cards, each with the data the tables take.
      for (const item of chosen) {
        const card = await api.market.card(item.id);
        const patch = offerPatchFromCard(card.comparable, {}, { vehicle: props.vehicle });
        patches.push({ ...patch, description: offerDescriptionFromCard(card.comparable), folio: card.comparable.folio ? String(card.comparable.folio) : "", comparableId: item.id });
      }
      props.onOffers(patches);
      setSelected(new Set());
      toast.success(`${patches.length === 1 ? "Se agregó 1 oferta" : `Se agregaron ${patches.length} ofertas`} de la base del despacho. Captura edad, V.U.T. y calificación.`);
    } catch (failure) {
      toast.error(errorMessage(failure, "No se pudieron agregar las ofertas."));
    } finally {
      setBusy(null);
    }
  };

  const pages = found ? Math.max(1, Math.ceil(found.total / found.pageSize)) : 1;
  const toggle = (id: string, on: boolean) => setSelected((current) => {
    const next = new Set(current);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  });

  return (
    <div className="grid gap-3" data-machinery-base-search="">
      <form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_auto] sm:items-end" onSubmit={(event) => void search(1, event)} noValidate>
        <Field>
          <FieldLabel htmlFor="machinery-base-text">Tipo de bien, marca, modelo, lugar o ID</FieldLabel>
          <Input
            id="machinery-base-text"
            type="search"
            autoFocus
            autoComplete="off"
            maxLength={200}
            placeholder={props.vehicle ? "Por ejemplo: Suzuki Jimny" : "Por ejemplo: retroexcavadora Caterpillar"}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="machinery-base-operation">Operación</FieldLabel>
          <NativeSelect id="machinery-base-operation" className="w-full" value={operation} onChange={(event) => setOperation(event.target.value as typeof operation)}>
            <NativeSelectOption value="">Venta y renta</NativeSelectOption>
            <NativeSelectOption value="VENTA">En venta</NativeSelectOption>
            <NativeSelectOption value="RENTA">En renta</NativeSelectOption>
          </NativeSelect>
        </Field>
        <Button type="submit" disabled={busy !== null}>
          {busy === "search" ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Search data-icon="inline-start" />}
          Buscar
        </Button>
      </form>
      <p className={error ? "text-sm text-destructive" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
        {error ?? "Deja el texto vacío para ver todas las fichas de maquinaria y vehículos del despacho, las más recientes primero. Los inmuebles no salen aquí."}
      </p>

      {found ? (
        found.items.length ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              <span className="tabular-nums">{found.total}</span> ficha{found.total === 1 ? "" : "s"} de maquinaria y vehículos en la base del despacho
              {pages > 1 ? <> · página <span className="tabular-nums">{found.page}</span> de <span className="tabular-nums">{pages}</span></> : null}
            </p>
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="w-10 px-2 py-1.5"><span className="sr-only">Elegir</span></th>
                    <th className="px-2 py-1.5">ID</th>
                    <th className="px-2 py-1.5">Bien</th>
                    <th className="px-2 py-1.5 text-right">Año</th>
                    <th className="px-2 py-1.5 text-right">Precio</th>
                    <th className="px-2 py-1.5">Ubicación</th>
                    <th className="px-2 py-1.5">Fuente</th>
                    <th className="px-2 py-1.5"><span className="sr-only">Ficha</span></th>
                  </tr>
                </thead>
                <tbody>
                  {found.items.map((item) => {
                    const already = props.inMarket.has(item.id);
                    const name = [item.kind?.label, item.constructionType].filter(Boolean)[0] ?? "Sin tipo";
                    return (
                      <tr key={item.id} className="border-t" data-machinery-base-row={item.id}>
                        <td className="px-2 py-1.5">
                          <Checkbox
                            aria-label={`Elegir ${formatComparableId(item.folio) ?? name}`}
                            disabled={props.readOnly || already || busy !== null}
                            checked={selected.has(item.id)}
                            onCheckedChange={(on) => toggle(item.id, on === true)}
                          />
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">{formatComparableId(item.folio) ?? "—"}</td>
                        <td className="px-2 py-1.5">
                          {name}
                          {item.brandModel ? <span className="block text-xs text-muted-foreground">{item.brandModel}</span> : null}
                          {already ? <span className="block text-xs text-muted-foreground">Ya es oferta de este enfoque</span> : null}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{item.year ?? "—"}</td>
                        <td className="px-2 py-1.5 text-right tabular-nums">{money(item.price)}</td>
                        <td className="px-2 py-1.5">{item.location || "—"}</td>
                        <td className="px-2 py-1.5">{item.sourceName ?? "—"}</td>
                        <td className="px-2 py-1.5"><ComparableCardButton compact comparableId={item.id} label={`Ver ficha ${formatComparableId(item.folio) ?? ""}`.trim()} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pages > 1 ? (
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="outline" disabled={busy !== null || found.page <= 1} onClick={() => void search(found.page - 1)}>Anterior</Button>
                <Button type="button" size="sm" variant="outline" disabled={busy !== null || found.page >= pages} onClick={() => void search(found.page + 1)}>Siguiente</Button>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground" data-machinery-base-empty="">
            {text.trim() ? `Sin fichas de maquinaria o vehículos que digan «${text.trim()}».` : "La base del despacho todavía no tiene fichas de maquinaria ni de vehículos."}
            {" "}Agrégalas con «Agregar oferta» (se guardan en la base) o búscalas con IA en la web.
          </p>
        )
      ) : null}

      {!props.readOnly ? (
        <DialogFooter>
          <Button type="button" disabled={!selected.size || busy !== null} onClick={() => void add()} data-machinery-base-add="">
            {busy === "add" ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            {selected.size ? `Agregar ${selected.size === 1 ? "1 oferta" : `${selected.size} ofertas`}` : "Agregar como ofertas"}
          </Button>
        </DialogFooter>
      ) : null}
    </div>
  );
}

/**
 * «Buscar comparables» of the machinery panel, the same window as the markets
 * of real estate (video 9.17, 04:23–06:11: «¿cómo encuentro los de mi
 * despacho?… nada más uniformizar, de favor… me gusta más como aquí»): «En la
 * base del despacho» brings the firm's machinery and vehicle cards as offers;
 * «Buscar con IA en la web» (audio of 26 nov 2026) searches listings for sale
 * or for rent, which become cards of the base and offers of this approach.
 */
export function MachinerySearchComparables(props: {
  valuationId: string;
  readOnly: boolean;
  vehicle: boolean;
  open: boolean;
  mode: MachinerySearchMode;
  onOpenChange: (open: boolean) => void;
  onModeChange: (mode: MachinerySearchMode) => void;
  /** The cards the market already has, by their id in the base. */
  inMarket: ReadonlySet<string>;
  onOffers: (chosen: MachineryListingChoice[]) => void;
  onBaseOffers: (patches: OfferCardPatch[]) => void;
}) {
  const ai = useAiAssist();
  const [type, setType] = useState<ComparableType>("INMUEBLE_VENTA");
  const expandable = useExpandableDialog();
  const mode = ai.enabled ? props.mode : "base";
  return (
    <>
      <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => props.onOpenChange(true)} data-machinery-search-comparables="">
        <Search data-icon="inline-start" /> Buscar comparables
      </Button>
      <Dialog open={props.open} onOpenChange={props.onOpenChange}>
        <DialogContent className={expandable.className("max-h-[90vh] overflow-y-auto sm:max-w-5xl")} data-machinery-search-dialog="">
          {expandable.button}
          <DialogHeader>
            <DialogTitle>Buscar comparables: {props.vehicle ? "vehículos" : "maquinaria y equipo"}</DialogTitle>
            <DialogDescription>
              {mode === "base"
                ? "Busca en las fichas de maquinaria y vehículos que ya tiene tu despacho y marca las que quieras agregar como ofertas de este enfoque; entran con su ID y su ficha. Edad, V.U.T. y calificación se capturan después."
                : "Describe la máquina o el vehículo que buscas. La IA busca anuncios en la web y te los presenta en una tabla; los que elijas se guardan como fichas en la base del despacho y se agregan como ofertas de este enfoque. Son anuncios sin verificar."}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Dónde buscar">
            <Button type="button" size="sm" variant={mode === "base" ? "default" : "outline"} aria-pressed={mode === "base"} onClick={() => props.onModeChange("base")}>
              <Search data-icon="inline-start" /> {MACHINERY_SEARCH_MODES.base}
            </Button>
            {ai.enabled ? (
              <Button type="button" size="sm" variant={mode === "ai" ? "default" : "outline"} aria-pressed={mode === "ai"} onClick={() => props.onModeChange("ai")}>
                <Sparkles data-icon="inline-start" /> {MACHINERY_SEARCH_MODES.ai}
              </Button>
            ) : null}
          </div>
          {mode === "base" ? (
            <BaseSearch valuationId={props.valuationId} vehicle={props.vehicle} readOnly={props.readOnly} inMarket={props.inMarket} onOffers={props.onBaseOffers} />
          ) : (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Operación">
                {OPERATIONS.map((operation) => (
                  <Button
                    key={operation.type}
                    type="button"
                    size="sm"
                    variant={type === operation.type ? "secondary" : "ghost"}
                    aria-pressed={type === operation.type}
                    onClick={() => setType(operation.type)}
                  >
                    {operation.label}
                  </Button>
                ))}
              </div>
              <SearchFor key={type} valuationId={props.valuationId} type={type} readOnly={props.readOnly} open={props.open} onOffers={props.onOffers} onClose={() => props.onOpenChange(false)} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
