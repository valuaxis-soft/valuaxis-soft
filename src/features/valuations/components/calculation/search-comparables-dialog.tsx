"use client";

import { AlertTriangle, ExternalLink, Loader2, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api, SessionExpiredError, type ComparableSearchFilters } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { STREET_TYPES, STREET_TYPE_LABEL, STREET_TYPE_LABELS, formatComparableId, formatDay } from "@/features/valuations/calculation/comparable-card";
import { isOtherKind, kindOptions } from "@/features/valuations/calculation/comparable-kinds";
import { VALIDITY_STATUSES, VALIDITY_STATUS_LABELS } from "@/features/valuations/calculation/comparable-validity";
import { REVIEW_STATUSES, REVIEW_STATUS_LABELS } from "@/features/valuations/calculation/comparable-review";
import {
  COMPARABLE_TYPES,
  COMPARABLE_TYPE_LABELS,
  MARKET_LABELS,
  isRentComparableType,
  type ComparableType,
  type MarketCalculationDto,
} from "@/features/valuations/calculation/market-types";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ComparableCardButton } from "./comparable-card-dialog";
import { SEARCH_TEXT_MIN } from "@/features/valuations/comparable-search/normalize";
import {
  KIND_ANY, KIND_BUILT, KIND_LAND, OPERATION_LABELS, activeFilterTexts, advancedFilterCount, emptySearchDraft, foundCountText, searchFiltersOf, searchedTypesOf,
  withoutFilters, type SearchDraft,
} from "@/features/valuations/comparable-search/search-form";
import type { ComparableSearchHit, ComparableSearchResponse } from "@/features/valuations/comparable-search/types";
import type { GoogleMapsPageConfig } from "@/features/maps/components/location-panel";
import { ComparableBaseMap } from "@/features/valuations/comparable-base/components/comparable-base-map";
import { searchMapQuery } from "@/features/valuations/comparable-search/map-query";
import { AiComparableSearchPanel, useAiComparableSearch } from "./ai-comparable-search";
import { useExpandableDialog } from "./expandable-dialog";
import { useFirmComparableKinds } from "./comparable-kind-field";
import { REVIEW_TONE_STYLES } from "./review-status-style";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

const number = (value: number | null) => (value === null ? "—" : value.toLocaleString("es-MX", { maximumFractionDigits: 2 }));
const money = (value: number | null) => (value === null ? "—" : value.toLocaleString("es-MX", { style: "currency", currency: "MXN" }));
/** "2026-10-07" → "07/10/2026". */
const day = (value: string | null) => (value ? value.split("-").reverse().join("/") : "—");
const errorMessage = (error: unknown) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : "No se pudo buscar.";
/** «en venta» / «en renta» after a kind. */
const operationWords = (type: ComparableType) => (isRentComparableType(type) ? "en renta" : "en venta");

/**
 * Searches comparables in the available sources and adds the chosen ones to
 * the valuation. Factors are rated afterwards, as with the Excel import.
 * With `onChoose` the chosen results go to the caller instead (the
 * statistical methods take them as rows of their own, not of the market).
 * With `googleMaps`, the firm's base shows on a map below the results, always
 * open and with the same filters as the last search (V7.3-10/11, 16 nov
 * 2026: «Ver en mapa» hid it and ignored the filters); a pin is added with
 * "Usar el existente" (etapa 3 of the maps).
 *
 * The window stays open after adding, from the list or from a pin, and the
 * list marks what each market of the valuation already has (video 9.4, 00:37:
 * «yo quiero seguir agregando… no se actualizó»). Given `open`, its owner
 * keeps it open: the panel renders it outside the table it sits over, so a
 * table written again does not close it nor lose its list (video 9.4, 09:44).
 */
export function SearchComparablesDialog({
  valuationId,
  type,
  readOnly,
  onAdded,
  onChoose,
  googleMaps,
  label = "Buscar comparables",
  description,
  open: controlledOpen,
  onOpenChange,
  trigger = true,
  marketFolios,
}: {
  valuationId: string;
  type: ComparableType;
  /** A valuation that cannot be edited can search, but not add. */
  readOnly: boolean;
  onAdded?: (calculation: MarketCalculationDto) => void;
  /** Takes the chosen results instead of adding them to the market approach. */
  onChoose?: (chosen: ComparableSearchHit[]) => void;
  /** The browser key of Google Maps: offers "Ver en mapa". Not offered without it, or with `onChoose`. */
  googleMaps?: GoogleMapsPageConfig;
  /** The button that opens the search, and the dialog's title. */
  label?: string;
  description?: string;
  /** Kept by the owner when given, with `onOpenChange`. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** False when the owner renders the button that opens it elsewhere. */
  trigger?: boolean;
  /** The numbers of the base the market already has, as it is now. */
  marketFolios?: readonly (number | null | undefined)[];
}) {
  const labels = MARKET_LABELS[type];
  const perUnit = isRentComparableType(type) ? "$/m²/mes" : "$/m²";
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [draft, setDraft] = useState<SearchDraft>(() => emptySearchDraft(type));
  const [moreOpen, setMoreOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"search" | "add" | null>(null);
  const [found, setFound] = useState<{ text: string; draft: SearchDraft; response: ComparableSearchResponse } | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  /** What went into a market from this window, by result (its id is the capture the map's pin is): the list marks it at once. */
  const [addedHere, setAddedHere] = useState<ReadonlyMap<string, ComparableType[]>>(new Map());
  /** The filters of the last search, which the map shows; before one, the market's types. */
  const [mapFilters, setMapFilters] = useState<ComparableSearchFilters | null>(null);
  const mapOffered = Boolean(googleMaps?.apiKey) && !onChoose;
  // Only the answer to the last search is shown.
  const lastSearch = useRef(0);
  // «Buscar con IA» creates comparables of the market: not offered when the results go to the caller.
  const aiOffered = !onChoose;
  const [mode, setMode] = useState<"base" | "ai">("base");
  // Kept here, outside the dialog's content: closing the dialog does not lose what a search found.
  const ai = useAiComparableSearch(valuationId, type, open && aiOffered);
  const aiDisabled = ai.setup ? !ai.setup.enabled : true;
  const { kinds: firmKinds } = useFirmComparableKinds();
  // V9.4 (05:17): one «Tipo de inmueble», with the land, the buildings and every kind of the card.
  const kindChoices = useMemo(() => [
    { key: KIND_ANY, label: "Cualquiera (terrenos y construcciones)" },
    { key: KIND_LAND, label: "Terreno / Lote" },
    { key: KIND_BUILT, label: "Cualquier construcción (casa, departamento, local…)" },
    ...kindOptions("INMUEBLE", firmKinds)
      .filter((kind) => kind.key !== KIND_LAND)
      .map((kind) => ({ key: kind.key, label: isOtherKind(kind.key) ? "Otro (tipo escrito en la ficha)" : kind.label })),
  ], [firmKinds]);
  const kindLabelOf = (key: string) => kindChoices.find((item) => item.key === key)?.label ?? key;
  const inMarket = useMemo(() => new Set((marketFolios ?? []).filter((folio): folio is number => typeof folio === "number")), [marketFolios]);

  const reset = () => {
    lastSearch.current += 1;
    setMapFilters(null);
    setDraft(emptySearchDraft(type));
    setMoreOpen(false);
    setError(null);
    setFound(null);
    setSelected(new Set());
    setAddedHere(new Map());
    setBusy(null);
  };

  const runSearch = async (form: SearchDraft) => {
    const parsed = searchFiltersOf(form, type);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    const current = ++lastSearch.current;
    setError(null);
    setMapFilters(parsed.filters);
    setBusy("search");
    try {
      const response = await api.market.searchComparables(valuationId, type, parsed.filters);
      if (current !== lastSearch.current) return;
      setFound({ text: parsed.filters.text || "los filtros elegidos", draft: form, response });
      setSelected(new Set());
    } catch (failure) {
      if (current === lastSearch.current) setError(errorMessage(failure));
    } finally {
      if (current === lastSearch.current) setBusy(null);
    }
  };
  const search = (event: FormEvent) => {
    event.preventDefault();
    void runSearch(draft);
  };

  const results = useMemo(() => found?.response.results ?? [], [found]);
  /** The markets of the valuation that have a result: the server's answer, what was added from here, and the market as it is now. */
  const marketsOf = (result: ComparableSearchHit): ComparableType[] => {
    const markets = new Set([...(result.inValuation ?? []), ...(addedHere.get(result.id) ?? [])]);
    if (typeof result.folio === "number" && inMarket.has(result.folio)) markets.add(type);
    return COMPARABLE_TYPES.filter((item) => markets.has(item));
  };
  // Results the market already has are shown, marked, and cannot be chosen for it again; the statistical methods take any.
  const choosable = (result: ComparableSearchHit) => Boolean(onChoose) || !marketsOf(result).includes(type);
  const choosableResults = results.filter(choosable);
  const chosen = choosableResults.filter((result) => selected.has(result.key));
  const failedSources = found?.response.sources.filter((source) => source.error) ?? [];
  const toggle = (key: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });

  const markAdded = (ids: string[], market: ComparableType) =>
    setAddedHere((current) => {
      const next = new Map(current);
      for (const id of ids) next.set(id, [...new Set([...(next.get(id) ?? []), market])]);
      return next;
    });

  const add = async () => {
    if (!chosen.length) return;
    if (onChoose) {
      onChoose(chosen);
      setOpen(false);
      reset();
      return;
    }
    setBusy("add");
    try {
      const result = await api.market.addFoundComparables(valuationId, type, chosen);
      onAdded?.(result.calculation);
      markAdded(chosen.map((item) => item.id), type);
      setSelected(new Set());
      const plural = result.added === 1 ? "" : "s";
      toast.success(`${result.added} comparable${plural} agregado${plural}${result.skipped ? `; ${result.skipped} ya estaba${result.skipped === 1 ? "" : "n"} en el avalúo` : ""}. Califica sus factores.`, {
        description: "La ventana sigue abierta para que agregues más.",
      });
    } catch (failure) {
      toast.error(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  const field = (key: keyof SearchDraft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => setDraft((current) => ({ ...current, [key]: event.target.value })),
  });

  const expandable = useExpandableDialog();
  const advanced = advancedFilterCount(draft);
  // What was found, not what was asked: a house searched with land and found alone is «1 casa en venta».
  // A result of another source says no market: then the count names what was asked.
  const foundTypes = useMemo(() => (
    results.length && results.every((result) => result.status)
      ? [...new Set(results.map((result) => result.status!.type))]
      : found ? searchedTypesOf(found.draft, type) : []
  ), [found, results, type]);
  const foundFilters = found ? activeFilterTexts(found.draft, type, kindLabelOf(found.draft.kindChoice)) : [];
  // The map loads every market of the filters and starts with the ones searched; its quick filters show the others (video 9.4, 09:15).
  const mapQuery = searchMapQuery(type, { ...(mapFilters ?? { text: "", priceMin: null, priceMax: null }), kind: "TODOS", operation: "TODAS" });
  const mapLayers = useMemo(() => searchedTypesOf(found?.draft ?? emptySearchDraft(type), type), [found, type]);

  return (
    <>
      {trigger ? (
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
          <Search data-icon="inline-start" /> {label}
        </Button>
      ) : null}
      <Dialog open={open} onOpenChange={(next) => { if (busy !== "add") { setOpen(next); if (!next) reset(); } }}>
        <DialogContent className={expandable.className(mapOffered ? "max-h-[90vh] overflow-y-auto sm:max-w-6xl" : "max-h-[90vh] overflow-y-auto sm:max-w-5xl")} data-search-comparables="">
          {expandable.button}
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>
              {mode === "ai" && aiOffered ? (
                "Describe lo que buscas, como se lo pedirías a una persona. La IA busca anuncios en la web y te los presenta en una tabla; "
                + "tú eliges cuáles se vuelven fichas de este mercado. Son anuncios sin verificar."
              ) : description ?? (
                "Escribe la zona, colonia, municipio, calle o el ID del comparable (C-00123), elige el tipo de inmueble y la operación, "
                + "y marca las ofertas que quieras agregar al avalúo. Se agregan con sus fotos, su pantalla de referencia y su ID; los factores se califican después."
              )}
            </DialogDescription>
          </DialogHeader>

          {aiOffered ? (
            <div className="grid gap-1.5">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Dónde buscar">
                <Button type="button" size="sm" variant={mode === "base" ? "default" : "outline"} aria-pressed={mode === "base"} onClick={() => setMode("base")}>
                  <Search data-icon="inline-start" /> En la base del despacho
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={mode === "ai" ? "default" : "outline"}
                  aria-pressed={mode === "ai"}
                  disabled={aiDisabled}
                  aria-describedby={aiDisabled && ai.setup ? "ai-search-disabled" : undefined}
                  onClick={() => setMode("ai")}
                >
                  <Sparkles data-icon="inline-start" /> Buscar con IA en la web
                  {ai.candidates.length ? <span className="tabular-nums"> ({ai.candidates.length})</span> : null}
                </Button>
              </div>
              {ai.setup && !ai.setup.enabled ? <p id="ai-search-disabled" className="text-xs text-muted-foreground">{ai.setup.disabledReason}</p> : null}
              {ai.setupError ? <p className="text-xs text-muted-foreground">Buscar con IA: {ai.setupError}</p> : null}
            </div>
          ) : null}

          {mode === "ai" && aiOffered ? (
            <AiComparableSearchPanel
              search={ai}
              type={type}
              readOnly={readOnly}
              onCreated={(calculation) => onAdded?.(calculation)}
              onClose={() => { setOpen(false); reset(); }}
            />
          ) : null}

          <div className={mode === "ai" ? "hidden" : "contents"}>
          <form className="grid gap-3" onSubmit={search} noValidate data-comparable-search-form="">
            {/* The quick search (video 9.5, 10:40): where, what, which operation and its status; the rest under «Más filtros». */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_auto] lg:items-end">
              <Field className="sm:col-span-2 lg:col-span-1">
                <FieldLabel htmlFor="comparable-search-text">Zona, colonia, municipio o calle</FieldLabel>
                <Input
                  id="comparable-search-text"
                  type="search"
                  autoFocus
                  autoComplete="off"
                  maxLength={500}
                  placeholder="Por ejemplo: Guadalajara centro"
                  aria-describedby="comparable-search-hint"
                  {...field("text")}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="comparable-search-kind">Tipo de inmueble</FieldLabel>
                <NativeSelect id="comparable-search-kind" className="w-full" {...field("kindChoice")}>
                  {kindChoices.map((item) => <NativeSelectOption key={item.key} value={item.key}>{item.label}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="comparable-search-operation">Operación</FieldLabel>
                <NativeSelect id="comparable-search-operation" className="w-full" {...field("operation")}>
                  {Object.entries(OPERATION_LABELS).map(([key, name]) => <NativeSelectOption key={key} value={key}>{name}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="comparable-search-validity">Estatus</FieldLabel>
                <NativeSelect id="comparable-search-validity" className="w-full" {...field("validity")}>
                  <NativeSelectOption value="">Cualquiera</NativeSelectOption>
                  {VALIDITY_STATUSES.map((status) => <NativeSelectOption key={status} value={status}>{VALIDITY_STATUS_LABELS[status]}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
              {/* Video 9.5, 10:40: «vigente, vencido… no revisado». The review is apart from the validity, as the list shows both. */}
              <Field>
                <FieldLabel htmlFor="comparable-search-review">Revisión</FieldLabel>
                <NativeSelect id="comparable-search-review" className="w-full" {...field("review")}>
                  <NativeSelectOption value="">Cualquiera</NativeSelectOption>
                  {REVIEW_STATUSES.map((status) => <NativeSelectOption key={status} value={status}>{REVIEW_STATUS_LABELS[status]}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
              <Button type="submit" className="sm:col-span-2 lg:col-span-1" disabled={busy !== null}>
                {busy === "search" ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <Search data-icon="inline-start" />}
                Buscar
              </Button>
            </div>
            <p id="comparable-search-hint" className={error ? "text-sm text-destructive" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
              {error ?? `Escribe al menos ${SEARCH_TEXT_MIN} letras, o deja el texto vacío y usa los filtros; no importan acentos ni mayúsculas.`}
            </p>
            <details className="rounded-md border px-3 py-2" open={moreOpen || advanced > 0} onToggle={(event) => setMoreOpen(event.currentTarget.open)} data-search-more="">
              <summary className="flex cursor-pointer items-center gap-1.5 text-sm font-medium">
                <DisclosureChevron />
                <SlidersHorizontal className="size-4" aria-hidden="true" /> Más filtros
                {advanced ? <span className="text-xs font-normal text-muted-foreground">({advanced} aplicado{advanced === 1 ? "" : "s"})</span> : null}
              </summary>
              <div className="mt-3 grid gap-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field>
                    <FieldLabel htmlFor="comparable-search-state">Estado</FieldLabel>
                    <Input id="comparable-search-state" autoComplete="off" placeholder="Opcional" {...field("state")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-municipality">Municipio</FieldLabel>
                    <Input id="comparable-search-municipality" autoComplete="off" placeholder="Opcional" {...field("municipality")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-neighborhood">Colonia</FieldLabel>
                    <Input id="comparable-search-neighborhood" autoComplete="off" placeholder="Opcional" {...field("neighborhood")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-postal">Código postal</FieldLabel>
                    <Input id="comparable-search-postal" autoComplete="off" inputMode="numeric" maxLength={5} placeholder="Opcional" {...field("postalCode")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-street-type">{STREET_TYPE_LABEL}</FieldLabel>
                    <NativeSelect id="comparable-search-street-type" className="w-full" {...field("streetType")}>
                      <NativeSelectOption value="">Cualquiera</NativeSelectOption>
                      {STREET_TYPES.map((item) => <NativeSelectOption key={item} value={item}>{STREET_TYPE_LABELS[item]}</NativeSelectOption>)}
                    </NativeSelect>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-from">Consultado desde</FieldLabel>
                    <Input id="comparable-search-from" type="date" {...field("consultedFrom")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-to">Consultado hasta</FieldLabel>
                    <Input id="comparable-search-to" type="date" {...field("consultedTo")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-land-use">Uso de suelo</FieldLabel>
                    <Input id="comparable-search-land-use" autoComplete="off" placeholder="Habitacional, H-3…" {...field("landUse")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-construction">Tipo de construcción</FieldLabel>
                    <Input id="comparable-search-construction" autoComplete="off" placeholder="Opcional" {...field("constructionType")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-bedrooms">Recámaras (al menos)</FieldLabel>
                    <Input id="comparable-search-bedrooms" inputMode="numeric" autoComplete="off" placeholder="Opcional" {...field("bedrooms")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-bathrooms">Baños (al menos; acepta 2.5)</FieldLabel>
                    <Input id="comparable-search-bathrooms" inputMode="decimal" autoComplete="off" placeholder="Opcional" {...field("bathrooms")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-price-min">{labels.price} mín. ($)</FieldLabel>
                    <Input id="comparable-search-price-min" inputMode="decimal" autoComplete="off" placeholder="Opcional" {...field("priceMin")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-price-max">{labels.price} máx. ($)</FieldLabel>
                    <Input id="comparable-search-price-max" inputMode="decimal" autoComplete="off" placeholder="Opcional" {...field("priceMax")} />
                  </Field>
                </div>
                {/* The areas last (video 9.5, 11:45); the names of /comparables, so both searches read the same (V7.3-11/12). */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field>
                    <FieldLabel htmlFor="comparable-search-land-min">Sup. de terreno desde (m²)</FieldLabel>
                    <Input id="comparable-search-land-min" inputMode="decimal" autoComplete="off" placeholder="Opcional" {...field("landAreaMin")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-land-max">Sup. de terreno hasta (m²)</FieldLabel>
                    <Input id="comparable-search-land-max" inputMode="decimal" autoComplete="off" placeholder="Opcional" {...field("landAreaMax")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-built-min">Sup. construida o rentable desde (m²)</FieldLabel>
                    <Input id="comparable-search-built-min" inputMode="decimal" autoComplete="off" placeholder="Opcional" {...field("builtAreaMin")} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="comparable-search-built-max">Sup. construida o rentable hasta (m²)</FieldLabel>
                    <Input id="comparable-search-built-max" inputMode="decimal" autoComplete="off" placeholder="Opcional" {...field("builtAreaMax")} />
                  </Field>
                </div>
              </div>
            </details>
          </form>

          <div className="grid gap-2" aria-live="polite" aria-busy={busy === "search"}>
            {busy === "search" ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Buscando comparables…</p>
            ) : null}

            {failedSources.map((source) => (
              <p key={source.id} className="flex items-center gap-1 text-sm text-highlight-strong">
                <AlertTriangle className="size-3.5 shrink-0" /> {source.label}: {source.error} Los demás resultados sí se muestran.
              </p>
            ))}

            {found && busy !== "search" && !results.length ? (
              <div className="grid gap-2 rounded-md border border-dashed p-4 text-sm text-muted-foreground" data-search-empty="">
                <p>
                  Sin resultados para «{found.text}»{foundFilters.length ? <> con estos filtros: <span className="font-medium text-foreground">{foundFilters.join(" · ")}</span></> : null}.
                  {" "}Esta búsqueda consulta los comparables que tu despacho ya capturó
                  {aiOffered && !aiDisabled ? "; para buscar anuncios en internet usa «Buscar con IA en la web»." : "."}
                </p>
                {foundFilters.length && found.draft.text.trim() ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="justify-self-start"
                    onClick={() => {
                      const cleared = withoutFilters(found.draft, type);
                      setDraft(cleared);
                      void runSearch(cleared);
                    }}
                    data-search-clear=""
                  >
                    Quitar los filtros y buscar «{found.draft.text.trim()}»
                  </Button>
                ) : null}
              </div>
            ) : null}

            {results.length ? (
              <>
                <p className="text-sm" data-search-count="">
                  <span className="font-medium">{foundCountText(results.length, foundTypes)}</span>
                  <span className="text-muted-foreground"> para «{found?.text}»</span>
                  {found && found.draft.kindChoice !== KIND_LAND && found.draft.kindChoice !== KIND_BUILT && found.draft.kindChoice !== KIND_ANY
                    ? <span className="text-muted-foreground"> · {kindLabelOf(found.draft.kindChoice)}</span>
                    : null}
                </p>
                <div className="max-h-80 overflow-auto rounded-md border">
                  <table className="w-full min-w-[760px] text-xs">
                    <thead className="sticky top-0 z-10 bg-muted">
                      <tr className="text-left">
                        {!readOnly ? (
                          <th className="w-8 px-2 py-1.5">
                            <Checkbox
                              aria-label="Elegir todos los resultados"
                              checked={choosableResults.length > 0 && chosen.length === choosableResults.length}
                              disabled={!choosableResults.length}
                              onCheckedChange={(checked) => setSelected(checked ? new Set(choosableResults.map((result) => result.key)) : new Set())}
                            />
                          </th>
                        ) : null}
                        <th className="px-2 py-1.5">ID</th>
                        <th className="px-2 py-1.5"><span className="sr-only">Foto</span></th>
                        <th className="px-2 py-1.5">Ubicación</th>
                        <th className="px-2 py-1.5">Tipo y estatus</th>
                        <th className="px-2 py-1.5 text-right">Superficie</th>
                        <th className="px-2 py-1.5 text-right">{labels.price}</th>
                        <th className="px-2 py-1.5 text-right">{perUnit}</th>
                        <th className="px-2 py-1.5">Consulta</th>
                        <th className="px-2 py-1.5"><span className="sr-only">Liga del anuncio</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.map((result, index) => {
                        const { comparable } = result;
                        const unitValue = comparable.area && comparable.price ? comparable.price / comparable.area : null;
                        const markets = marketsOf(result);
                        const canChoose = choosable(result);
                        const status = result.status;
                        return (
                          <tr
                            key={result.key}
                            className={cn("border-t align-top", index % 2 === 1 && "bg-muted/40", !canChoose && "text-muted-foreground")}
                            data-selected={selected.has(result.key) || undefined}
                            data-search-result={result.folio ?? result.id}
                            data-in-market={canChoose ? undefined : ""}
                          >
                            {!readOnly ? (
                              <td className="px-2 py-1.5">
                                <Checkbox
                                  aria-label={canChoose ? `Elegir ${comparable.location}` : `${comparable.location} ya está en este mercado`}
                                  checked={canChoose && selected.has(result.key)}
                                  disabled={!canChoose}
                                  onCheckedChange={(checked) => toggle(result.key, checked)}
                                />
                              </td>
                            ) : null}
                            <td className="px-2 py-1.5 font-mono whitespace-nowrap">{formatComparableId(result.folio) ?? "—"}</td>
                            <td className="px-2 py-1.5">
                              {result.thumbnailUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={result.thumbnailUrl} alt="" className="size-10 rounded object-cover" />
                              ) : <span className="block size-10 rounded bg-muted" />}
                            </td>
                            <td className="px-2 py-1.5">
                              <span className="block text-sm">{comparable.location}</span>
                              <span className="mt-0.5 flex flex-wrap items-center gap-1 text-muted-foreground">
                                <Badge variant="secondary">{result.sourceLabel}</Badge>
                                {result.origin ? <span>{result.origin}</span> : null}
                                {result.photoCount ? <span>· {result.photoCount} foto{result.photoCount === 1 ? "" : "s"}</span> : null}
                              </span>
                            </td>
                            {/* V9.4 (07:40): what it is and its status without opening its card. */}
                            <td className="px-2 py-1.5" data-search-status="">
                              {status ? (
                                <>
                                  <span className="block text-[13px] font-medium text-foreground whitespace-nowrap">
                                    {status.kindLabel ? `${status.kindLabel} ${operationWords(status.type)}` : COMPARABLE_TYPE_LABELS[status.type]}
                                  </span>
                                  <span className="mt-0.5 flex flex-wrap items-center gap-1">
                                    <Badge variant={status.expired ? "destructive" : "secondary"} title={`${status.expired ? "Venció" : "Vigente hasta"} el ${formatDay(status.validUntil)}`}>
                                      {status.expired ? "Vencido" : "Vigente"}
                                    </Badge>
                                    <span className={cn("rounded-sm px-1.5 py-0.5 text-[11px] font-medium", REVIEW_TONE_STYLES[status.review.tone].solid)}>{status.review.label}</span>
                                  </span>
                                </>
                              ) : null}
                              {markets.length ? (
                                <span className="mt-1 block text-[11px] font-medium text-success-strong" data-search-in-valuation="">
                                  Ya en este avalúo: {markets.map((market) => COMPARABLE_TYPE_LABELS[market].toLowerCase()).join(", ")}
                                </span>
                              ) : null}
                            </td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{number(comparable.area)}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{money(comparable.price)}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{money(unitValue)}</td>
                            <td className="px-2 py-1.5 tabular-nums">{day(comparable.consultedOn ?? result.capturedOn)}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap">
                              {result.sourceId === "despacho" ? <ComparableCardButton compact comparableId={result.id} label={`Ver ficha de ${comparable.location}`} /> : null}
                              {comparable.url ? (
                                <a
                                  className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                                  href={comparable.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Abrir el anuncio de ${comparable.location} en otra pestaña`}
                                >
                                  <ExternalLink className="size-3.5" /> Anuncio
                                </a>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {readOnly ? (
                  <p className="text-xs text-muted-foreground">El avalúo es de solo lectura: puedes consultar los comparables, pero no agregarlos.</p>
                ) : (
                  // V8.7 (22:28): «¿cómo se agregan los seleccionados?» — the button lives with the boxes it adds, and counts them.
                  <div className="flex flex-wrap items-center gap-2" data-add-selected>
                    <Button type="button" size="sm" disabled={busy !== null || !chosen.length} onClick={() => void add()}>
                      {busy === "add" ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
                      {onChoose ? "Usar" : "Agregar"} seleccionados ({chosen.length})
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      {chosen.length ? "" : "Marca la casilla de cada resultado que quieras agregar. "}
                      {onChoose ? "" : "En el mapa, toca un pin y usa «Agregar como comparable»; la ventana sigue abierta para agregar más."}
                    </span>
                  </div>
                )}
              </>
            ) : null}
          </div>

          {mapOffered && googleMaps ? (
            <section className="grid gap-2 border-t pt-3" aria-label="Comparables en el mapa">
              <div>
                <h3 className="text-sm font-semibold">En el mapa</h3>
                <p className="text-xs text-muted-foreground">
                  {mapFilters
                    ? "Los comparables de tu base con los filtros de la búsqueda. Pasa el cursor por un pin para ver su ficha; tócalo para agregarlo a este avalúo."
                    : "Tu base de comparables. Al buscar, el mapa toma los mismos filtros que la lista; con Terrenos, Casas, Venta y Renta cambias lo que muestra."}
                </p>
              </div>
              <ComparableBaseMap
                googleMaps={googleMaps}
                query={mapQuery}
                initialLayers={mapLayers}
                valuation={{
                  id: valuationId,
                  type,
                  readOnly,
                  onAdded: (calculation, added) => {
                    onAdded?.(calculation);
                    markAdded([added.id], added.type);
                    // A result added from its pin is no longer chosen to be added again (video 9.4, 01:20: «no se actualizó»).
                    setSelected((current) => new Set([...current].filter((key) => !results.some((result) => result.key === key && result.id === added.id))));
                  },
                  has: (folio, market) => typeof folio === "number" && (
                    (market === type && inMarket.has(folio)) || results.some((result) => result.folio === folio && marketsOf(result).includes(market))
                  ),
                }}
                // V8.13 (11:17): the map as wide as the window; V9.4: what sets it, small, over it.
                stacked
                locateByAddress={!readOnly}
                onBigChange={expandable.setExpanded}
              />
            </section>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy === "add"} onClick={() => { setOpen(false); reset(); }} data-search-close>
              Cerrar
            </Button>
          </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
