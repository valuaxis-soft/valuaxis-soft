"use client";

import { Loader2, Search, Sparkles } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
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
import { isOtherKind, kindOptions } from "@/features/valuations/calculation/comparable-kinds";
import type { ComparableBaseItem } from "@/features/valuations/comparable-base/comparable-base.service";
import { ComparableBaseMap } from "@/features/valuations/comparable-base/components/comparable-base-map";
import { machineryMapQuery } from "@/features/valuations/comparable-search/map-query";
import { MACHINERY_QUICK_LAYER_GROUPS } from "@/features/maps/base-map/layers";
import { api, SessionExpiredError, type MachineryBaseFilters } from "@/lib/api-client";
import { AiComparableSearchPanel, useAiComparableSearch, type MachineryListingChoice } from "./ai-comparable-search";
import { ComparableCardButton } from "./comparable-card-dialog";
import { useFirmComparableKinds } from "./comparable-kind-field";
import { useExpandableDialog } from "./expandable-dialog";
import type { OfferCardPatch } from "./machinery-offer-ficha";
import { useMachineryMaps } from "./machinery-maps-context";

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

const EMPTY_FILTERS: MachineryBaseFilters = { q: "", operation: "", kind: "", brand: "", yearMin: "", yearMax: "" };

/** A card of the base as an offer of this approach: its data, its description, its ID and its card. */
async function offerFromBase(id: string, vehicle: boolean): Promise<OfferCardPatch> {
  const card = await api.market.card(id);
  const patch = offerPatchFromCard(card.comparable, {}, { vehicle });
  return { ...patch, description: offerDescriptionFromCard(card.comparable), folio: card.comparable.folio ? String(card.comparable.folio) : "", comparableId: id };
}

/**
 * «En la base del despacho»: the cards of machinery and vehicles the firm
 * already has, with the quick filters of a machine (words, kind, brand, year
 * and operation) and the same map as a property market (QA of 6 dic 2026:
 * «uniformarlo»), whose pins come in as offers too; the ones chosen come in
 * as offers with their card.
 */
function BaseSearch(props: {
  valuationId: string;
  vehicle: boolean;
  readOnly: boolean;
  /** The cards the market already has, by their id in the base. */
  inMarket: ReadonlySet<string>;
  onOffers: (patches: OfferCardPatch[]) => void;
  onClose: () => void;
  /** «Ver mapa grande»: the window grows with the map. */
  onBigChange: (big: boolean) => void;
}) {
  const googleMaps = useMachineryMaps();
  const { kinds: firmKinds } = useFirmComparableKinds();
  const kindChoices = useMemo(() => kindOptions("MAQUINARIA", firmKinds).map((kind) => ({ key: kind.key, label: isOtherKind(kind.key) ? "Otro (tipo escrito en la ficha)" : kind.label })), [firmKinds]);
  const [filters, setFilters] = useState<MachineryBaseFilters>(EMPTY_FILTERS);
  /** The filters of the last search, which the map shows; before one, all the firm's machinery. */
  const [searched, setSearched] = useState<MachineryBaseFilters | null>(null);
  const [found, setFound] = useState<BasePage | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  /** What went in from this window, list or map: marked at once. */
  const [addedHere, setAddedHere] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<"search" | "add" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const has = (id: string) => props.inMarket.has(id) || addedHere.has(id);
  const field = (key: keyof MachineryBaseFilters) => ({
    value: filters[key],
    onChange: (event: { target: { value: string } }) => setFilters((current) => ({ ...current, [key]: event.target.value })),
  });

  const search = async (page = 1, event?: FormEvent, form = searched ?? filters) => {
    event?.preventDefault();
    const years = [form.yearMin, form.yearMax].filter((value) => value.trim());
    if (years.some((value) => !/^\d{4}$/.test(value.trim()))) {
      setError("El año va con cuatro cifras, por ejemplo 2018.");
      return;
    }
    setBusy("search");
    setError(null);
    try {
      const trimmed = { ...form, q: form.q.trim(), brand: form.brand.trim(), yearMin: form.yearMin.trim(), yearMax: form.yearMax.trim() };
      setFound(await api.machinery.searchBase(props.valuationId, { ...trimmed, page }));
      setSearched(trimmed);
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
      for (const item of chosen) patches.push(await offerFromBase(item.id, props.vehicle));
      props.onOffers(patches);
      setAddedHere((current) => new Set([...current, ...chosen.map((item) => item.id)]));
      setSelected(new Set());
      toast.success(`${patches.length === 1 ? "Se agregó 1 oferta" : `Se agregaron ${patches.length} ofertas`} de la base del despacho. Captura edad, V.U.T. y calificación.`, {
        description: "La ventana sigue abierta para que agregues más.",
      });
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
  const mapQuery = machineryMapQuery(searched);

  return (
    <div className="grid gap-3" data-machinery-base-search="">
      {/* The quick search of a machine, in one row as a property market's (video 9.17, 06:10: «me gusta más como aquí»). */}
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,0.55fr)_minmax(0,0.55fr)_minmax(0,0.8fr)_auto] lg:items-end"
        onSubmit={(event) => void search(1, event, filters)}
        noValidate
        data-machinery-base-form=""
      >
        <Field className="sm:col-span-2 lg:col-span-1">
          <FieldLabel htmlFor="machinery-base-text">Modelo, lugar o ID</FieldLabel>
          <Input
            id="machinery-base-text"
            type="search"
            autoFocus
            autoComplete="off"
            maxLength={200}
            placeholder={props.vehicle ? "Por ejemplo: Jimny o Zapopan" : "Por ejemplo: 420F o Zapopan"}
            {...field("q")}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="machinery-base-kind">Tipo de bien</FieldLabel>
          <NativeSelect id="machinery-base-kind" className="w-full" {...field("kind")}>
            <NativeSelectOption value="">Cualquiera</NativeSelectOption>
            {kindChoices.map((kind) => <NativeSelectOption key={kind.key} value={kind.key}>{kind.label}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel htmlFor="machinery-base-brand">Marca</FieldLabel>
          <Input id="machinery-base-brand" autoComplete="off" maxLength={80} placeholder={props.vehicle ? "Suzuki" : "Caterpillar"} {...field("brand")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="machinery-base-year-min">Año desde</FieldLabel>
          <Input id="machinery-base-year-min" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="2015" className="tabular-nums" {...field("yearMin")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="machinery-base-year-max">Año hasta</FieldLabel>
          <Input id="machinery-base-year-max" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="2024" className="tabular-nums" {...field("yearMax")} />
        </Field>
        <Field>
          <FieldLabel htmlFor="machinery-base-operation">Operación</FieldLabel>
          <NativeSelect id="machinery-base-operation" className="w-full" value={filters.operation} onChange={(event) => setFilters((current) => ({ ...current, operation: event.target.value as MachineryBaseFilters["operation"] }))}>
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
        {error ?? "Sin filtros ves todas las fichas de maquinaria y vehículos del despacho, las más recientes primero. Los inmuebles no salen aquí."}
      </p>

      {found ? (
        found.items.length ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground" aria-live="polite" data-machinery-base-count="">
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
                    const already = has(item.id);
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
            <div className="flex flex-wrap items-center gap-2">
              {pages > 1 ? (
                <>
                  <Button type="button" size="sm" variant="outline" disabled={busy !== null || found.page <= 1} onClick={() => void search(found.page - 1)}>Anterior</Button>
                  <Button type="button" size="sm" variant="outline" disabled={busy !== null || found.page >= pages} onClick={() => void search(found.page + 1)}>Siguiente</Button>
                </>
              ) : null}
              {!props.readOnly ? (
                <Button type="button" className="ml-auto" disabled={!selected.size || busy !== null} onClick={() => void add()} data-machinery-base-add="">
                  {busy === "add" ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
                  {selected.size ? `Agregar ${selected.size === 1 ? "1 oferta" : `${selected.size} ofertas`}` : "Agregar como ofertas"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground" data-machinery-base-empty="">
            {searched && Object.values(searched).some(Boolean) ? "Sin fichas de maquinaria o vehículos con esos filtros." : "La base del despacho todavía no tiene fichas de maquinaria ni de vehículos."}
            {" "}Agrégalas con «Agregar oferta» (se guardan en la base) o búscalas con IA en la web.
          </p>
        )
      ) : null}

      {/* The same map as a property market's search: the firm's machinery with a place, with the filters of the last search. */}
      {googleMaps?.apiKey ? (
        <section className="grid gap-2 border-t pt-3" aria-label="Maquinaria y vehículos en el mapa" data-machinery-base-map="">
          <div>
            <h3 className="text-sm font-semibold">En el mapa</h3>
            <p className="text-xs text-muted-foreground">
              {searched
                ? "Las fichas de maquinaria y vehículos de tu base con los filtros de la búsqueda que tienen ubicación. Pasa el cursor por un pin para ver su ficha; tócalo para agregarlo como oferta."
                : "La maquinaria y los vehículos de tu base que tienen ubicación. Al buscar, el mapa toma los mismos filtros que la lista; con Venta y Renta cambias lo que muestra."}
            </p>
          </div>
          <ComparableBaseMap
            googleMaps={googleMaps}
            query={mapQuery}
            quickGroups={MACHINERY_QUICK_LAYER_GROUPS}
            pinAction={{
              label: "Agregar como oferta",
              readOnly: props.readOnly,
              has: (pin) => has(pin.id),
              takenText: "Ya es oferta de este enfoque.",
              onPick: async (pin) => {
                props.onOffers([await offerFromBase(pin.id, props.vehicle)]);
                setAddedHere((current) => new Set([...current, pin.id]));
                toast.success(`${formatComparableId(pin.folio) ?? "La ficha"} se agregó como oferta. Captura edad, V.U.T. y calificación.`);
              },
            }}
            stacked
            locateByAddress={!props.readOnly}
            onBigChange={props.onBigChange}
          />
        </section>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={props.onClose} data-machinery-search-close="">Cerrar</Button>
      </DialogFooter>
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
  const maps = useMachineryMaps();
  const mode = ai.enabled ? props.mode : "base";
  return (
    <>
      <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => props.onOpenChange(true)} data-machinery-search-comparables="">
        <Search data-icon="inline-start" /> Buscar comparables
      </Button>
      <Dialog open={props.open} onOpenChange={props.onOpenChange}>
        <DialogContent className={expandable.className(maps?.apiKey ? "max-h-[90vh] overflow-y-auto sm:max-w-6xl" : "max-h-[90vh] overflow-y-auto sm:max-w-5xl")} data-machinery-search-dialog="">
          {expandable.button}
          <DialogHeader>
            <DialogTitle>Buscar comparables: {props.vehicle ? "vehículos" : "maquinaria y equipo"}</DialogTitle>
            <DialogDescription>
              {mode === "base"
                ? "Busca por modelo, lugar o ID, elige el tipo de bien, la marca, los años y la operación, y marca las fichas de maquinaria y vehículos de tu despacho que quieras agregar como ofertas de este enfoque; entran con su ID y su ficha. Edad, V.U.T. y calificación se capturan después."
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
            <BaseSearch valuationId={props.valuationId} vehicle={props.vehicle} readOnly={props.readOnly} inMarket={props.inMarket} onOffers={props.onBaseOffers} onClose={() => props.onOpenChange(false)} onBigChange={expandable.setExpanded} />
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
