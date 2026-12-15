"use client";

import { AlertTriangle, ArrowDown, ArrowUp, ExternalLink, ImagePlus, Loader2, RotateCcw, Sparkles } from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, SessionExpiredError } from "@/lib/api-client";
import { formatComparableId } from "@/features/valuations/calculation/comparable-card";
import {
  COMPARABLE_TYPE_LABELS, isLandComparableType, isRentComparableType, type ComparableType, type MarketCalculationDto,
} from "@/features/valuations/calculation/market-types";
import { imageCount, NO_IMAGES, uploadListingImages, type PendingImages } from "@/features/valuations/comparable-search/listing-images";
import {
  AI_COMPARABLES_PER_VALUATION,
  WEB_LISTING_DETAIL_LABELS,
  WEB_SEARCH_BATCH,
  WEB_SEARCH_FEW_RESULTS,
  WEB_SEARCH_MAX_KNOWN,
  WEB_SEARCH_MAX_PREVIOUS,
  WEB_SEARCH_TEXT_MAX,
  WEB_SEARCH_TEXT_MIN,
  candidateInputOf,
  publishedDetails,
  searchedKindWords,
  suggestedWebSearchText,
  type WebSearchSubject,
  type WebListingDetails,
} from "@/features/valuations/comparable-search/web-listings";
import type {
  AiComparableQuota, MachineryListingOutcome, WebSearchCandidateDto, WebSearchPhase, WebSearchRoundDto, WebSearchStatusDto,
} from "@/features/valuations/comparable-search/web-search.service";
import type { WebSearchTarget } from "@/features/valuations/comparable-search/web-search-history";
import { aiQuotaText, publishAiQuota } from "./ai-quota";
import { ListingImagesPicker } from "./listing-images-picker";
import { ComparableKindField } from "./comparable-kind-field";
import { MARKET_ACCENT } from "./market-accent";
import { AiResultReviewNotice } from "../legal-notice";
import { comparableClassOfType } from "@/features/valuations/calculation/comparable-classes";
import type { ComparableKind } from "@/features/valuations/calculation/comparable-kinds";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

const POLL_MS = 2500;
const number = (value: number) => value.toLocaleString("es-MX", { maximumFractionDigits: 2 });
const pesos = (value: number) => value.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 });
const errorMessage = (error: unknown) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : "No se pudo buscar.";

type Setup = {
  enabled: boolean; disabledReason: string | null; suggestion: string; maxSearches: number; batch: number; quota: AiComparableQuota;
  subject: WebSearchSubject; kind: ComparableKind | null; history: WebSearchRoundDto[];
};

/**
 * «3 de 25 comparables con IA» (V8.8, 00:26; «n de 25», AI annex 1.1): the
 * listings found, used or not, and those read with «Pegar anuncio», of the 25
 * of the valuation.
 */
export const quotaText = (quota: Pick<AiComparableQuota, "used" | "cap">) => `${aiQuotaText(quota)} comparables con IA`;

/** What the box says of the count (V8.8: «no es que se cobre, más bien se contabiliza»). */
export const QUOTA_NOTE = (cap: number, batch: number) =>
  `El avalúo puede tener hasta ${cap} comparables obtenidos con IA, sumando «Pegar anuncio», la búsqueda y todos sus mercados. Cada búsqueda propone hasta ${batch} anuncios y `
  + "se contabilizan aunque no uses ninguno: elige bien dónde buscar. Lo que ya encontraste queda abajo, por búsqueda, para usarlo cuando quieras sin volver a buscar. "
  + "Si te faltan comparables, captúralos o búscalos a mano.";

/** The listings of every search, each once, in the order they were found. */
export function candidatesOfRounds(rounds: readonly Pick<WebSearchRoundDto, "candidates">[]): WebSearchCandidateDto[] {
  const seen = new Set<string>();
  return rounds.flatMap((round) => round.candidates.filter((candidate) => (seen.has(candidate.key) ? false : (seen.add(candidate.key), true))));
}

/** A listing chosen in the machinery panel, with its card of the firm's base: the panel adds it as an offer. */
export type MachineryListingChoice = { candidate: WebSearchCandidateDto; item: MachineryListingOutcome };
type Running = { searches: number; maxSearches: number; fetches: number; phase: WebSearchPhase; query: string | null; elapsedSeconds: number };
type Round = Pick<Extract<WebSearchStatusDto, { status: "done" }>, "discarded" | "discards" | "marketNote" | "searches" | "elapsedSeconds" | "count"> & { found: number };

/** What the search is doing, in the appraiser's words, so a long wait does not look frozen. */
function phaseText(running: Running) {
  if (running.phase === "reading") return "Revisando los datos contra la página de cada anuncio…";
  if (running.phase === "reporting") return "Escribiendo los datos de cada anuncio…";
  if (running.phase === "fetching") return `Abriendo la página de cada anuncio para confirmar que sigue publicado (${running.fetches})…`;
  return running.searches ? `Buscando anuncios en la web: ${running.searches} de hasta ${running.maxSearches} búsquedas…` : "Preparando las búsquedas…";
}

/** How far the search has gone, roughly: searching is most of it, then the pages, then the answer. */
function progressOf(running: Running) {
  if (running.phase === "reading") return 95;
  if (running.phase === "reporting") return 85;
  const searched = Math.min(1, running.searches / Math.max(1, running.maxSearches));
  return Math.min(80, Math.round(searched * 60 + (running.phase === "fetching" ? 15 : 0)));
}

/** «3 descartados por ser un listado y no la página del anuncio; 1 porque ya no está publicado». */
function discardsText(round: Round) {
  const parts = [
    round.discards.listingPage ? `${round.discards.listingPage} por traer la liga de un listado o una búsqueda y no la del anuncio` : null,
    round.discards.unpublished ? `${round.discards.unpublished} porque su página dice que ya no está publicado o que se vendió` : null,
    round.discards.gone ? `${round.discards.gone} porque su página ya no existe o lleva a un listado` : null,
    round.discards.stale ? `${round.discards.stale} por ser ${round.discards.stale === 1 ? "un anuncio viejo" : "anuncios viejos"} que no se pudo abrir: probablemente ya no está publicado` : null,
    round.discards.outOfRange ? `${round.discards.outOfRange} por tener una superficie fuera del rango que pediste` : null,
    round.discards.foreign ? `${round.discards.foreign} por ser refacciones o accesorios y no el bien que buscas` : null,
    round.discards.other ? `${round.discards.other} por no traer una liga válida, ser de otra operación o estar repetido` : null,
  ].filter(Boolean);
  return parts.length ? ` · Descartados: ${parts.join("; ")}` : "";
}
type SortKey = "area" | "price" | "unitValue" | "zone" | "portal" | "year" | "meter";
type Sort = { key: SortKey; direction: "asc" | "desc" };

/** «Recámaras 3», «Frente 12 m», «Edad 10 años»: a detail the listing published, as the table lists it. */
function detailText(candidate: WebListingDetails, key: keyof WebListingDetails) {
  const value = candidate[key];
  const shown = typeof value === "number" ? number(value) : value ?? "";
  // A year is not a quantity: «2021», never «2,021».
  if (key === "year") return `${WEB_LISTING_DETAIL_LABELS[key]} ${value ?? ""}`;
  const unit = key === "frontage" || key === "depth" ? " m" : key === "age" ? ` año${value === 1 ? "" : "s"}` : key === "mileage" ? " km" : key === "hours" ? " h" : "";
  return `${WEB_LISTING_DETAIL_LABELS[key]} ${shown}${unit}`;
}

/** «94,900 km» or «3,200 h»: what a vehicle or a machine has been used, as the listing published it. */
const meterOf = (candidate: Pick<WebListingDetails, "mileage" | "hours">) =>
  candidate.mileage != null ? `${number(candidate.mileage)} km` : candidate.hours != null ? `${number(candidate.hours)} h` : null;

/**
 * «Casas habitación en venta»: what a search of the history was for, as its
 * heading says it (video 9.5: «no solo búsqueda 1, búsqueda 2… qué se buscó:
 * terrenos, casas, oficinas, venta y renta»).
 */
export function roundSubject(round: Pick<WebSearchRoundDto, "type" | "kind" | "target">) {
  const words = round.target === "machinery" && !round.kind
    ? `maquinaria y equipo en ${isRentComparableType(round.type) ? "renta" : "venta"}`
    : searchedKindWords(round.type, round.kind);
  return words.charAt(0).toLocaleUpperCase("es-MX") + words.slice(1);
}

/** The listing is already a comparable of this market: there it is not added twice; in any other market it is. */
export const inThisMarket = (candidate: Pick<WebSearchCandidateDto, "existing">, type: ComparableType) => Boolean(candidate.existing?.markets.includes(type));

/**
 * Whether a search was made for this market's operation. A search of any
 * market of the valuation serves any other (video 9.5: the houses searched
 * from «Terrenos en venta» are for «Inmuebles en venta»; audio of 15 Dec 2026:
 * the same house may be for sale and for rent); from the other operation the
 * heading says so, because the card is created without that price. The
 * machinery panel still takes only the offers of its own operation.
 */
export const sameOperation = (round: Pick<WebSearchRoundDto, "type">, type: ComparableType) => isRentComparableType(round.type) === isRentComparableType(type);

/**
 * Whether a listing must be opened and confirmed by the appraiser before it
 * can become a card or an offer: nobody could read its page in the search, so
 * it may be sold, expired, a 404 or lead to a list (video 9.10: the three cars
 * proposed were all three). Only a page read that shows it published spares it.
 */
export const needsLiveConfirmation = (candidate: Pick<WebSearchCandidateDto, "pageRead">) => !candidate.pageRead;

const zoneOf = (candidate: WebSearchCandidateDto) =>
  [candidate.neighborhood, candidate.reference].filter(Boolean).join(" · ") || [candidate.municipality, candidate.state].filter(Boolean).join(", ");

/**
 * The state of «Buscar con IA» for one market. It lives in the component that
 * owns the dialog, not in the dialog: closing it by accident does not throw
 * away results that cost a search, and a search in course keeps going.
 */
export function useAiComparableSearch(valuationId: string, type: ComparableType, active: boolean, target: WebSearchTarget = "market") {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [text, setText] = useState("");
  /** «Tipo de inmueble» searched for (24 Nov 2026): the request and the cards take it. */
  const [kind, setKind] = useState<ComparableKind | null>(null);
  /** What was asked so far in this search, oldest first. */
  const [asked, setAsked] = useState<string[]>([]);
  /** Every search of this market kept with the valuation, with its listings (V8.8): shown by search, oldest first. */
  const [rounds, setRounds] = useState<WebSearchRoundDto[]>([]);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  /** Listings not confirmed by the search that the appraiser opened and marked «Lo abrí y sigue publicado». */
  const [liveConfirmed, setLiveConfirmed] = useState<ReadonlySet<string>>(new Set());
  const [running, setRunning] = useState<Running | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  /** Listings the next search asks for: five, or fewer for «Buscar N más». */
  const [count, setCount] = useState(WEB_SEARCH_BATCH);
  /** Listings found with AI in the valuation, across its markets, and how many it may have. */
  const [quota, setQuota] = useState<AiComparableQuota | null>(null);
  // The count is the valuation's, «Pegar anuncio» included: the counter of the screen follows it.
  useEffect(() => {
    if (quota) publishAiQuota(valuationId, quota);
  }, [quota, valuationId]);
  // The appraiser's own screenshot and photos of each listing, by its key, until its comparable is created.
  const [images, setImages] = useState<Record<string, PendingImages>>({});
  const requested = useRef(false);
  // Bumped on unmount and on «Nueva búsqueda»: an answer of before is not applied.
  const generation = useRef(0);
  const candidates = useMemo(() => candidatesOfRounds(rounds), [rounds]);
  /** The search each listing was first found in: its operation says where it can be used, its kind what the card is. */
  const roundOf = useMemo(() => {
    const map = new Map<string, WebSearchRoundDto>();
    for (const item of rounds) for (const candidate of item.candidates) if (!map.has(candidate.key)) map.set(candidate.key, item);
    return map;
  }, [rounds]);
  /**
   * A listing of any search of the valuation is used in a market, also one
   * found for the other operation (its card is created without that price);
   * in the machinery panel, only those of its operation. One whose page nobody
   * could read is used once the appraiser confirmed it.
   */
  const usableHere = useCallback((candidate: WebSearchCandidateDto) => {
    const found = roundOf.get(candidate.key);
    return (target !== "machinery" || !found || sameOperation(found, type)) && (!needsLiveConfirmation(candidate) || liveConfirmed.has(candidate.key));
  }, [liveConfirmed, roundOf, target, type]);
  /** «Lo abrí y sigue publicado»: unmarking it also takes the listing out of the chosen ones. */
  const confirmLive = useCallback((key: string, confirmed: boolean) => {
    setLiveConfirmed((current) => {
      const next = new Set(current);
      if (confirmed) next.add(key);
      else next.delete(key);
      return next;
    });
    setSelected((current) => {
      const next = new Set(current);
      if (confirmed) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  /**
   * The kind the cards take: that of the searches the chosen listings came
   * from when they agree (a house found from the land market is a house),
   * else none and each card takes the one its listing says.
   */
  const kindOfChosen = useCallback((chosen: WebSearchCandidateDto[]) => {
    const kinds = new Set(chosen.map((candidate) => roundOf.get(candidate.key)?.kind?.key ?? kind?.key ?? ""));
    if (kinds.size !== 1) return null;
    const only = chosen[0] ? roundOf.get(chosen[0].key)?.kind ?? kind : kind;
    return only ?? null;
  }, [kind, roundOf]);

  // Read again every time the dialog opens: the subject's address may have changed, and so the request it starts with (V8.8).
  useEffect(() => {
    if (!active) {
      requested.current = false;
      return;
    }
    if (requested.current) return;
    requested.current = true;
    api.ai.webSearchSetup(valuationId, type, target)
      .then((loaded) => {
        setSetup(loaded);
        setSetupError(null);
        setQuota(loaded.quota);
        setKind((current) => current ?? loaded.kind);
        setRounds((current) => {
          // A search finished in this page and not yet in the history read stays.
          const known = new Set(loaded.history.map((item) => item.id));
          return [...loaded.history, ...current.filter((item) => !known.has(item.id))];
        });
        setText((current) => current || loaded.suggestion);
      })
      .catch((failure) => {
        requested.current = false;
        setSetupError(errorMessage(failure));
      });
  }, [active, valuationId, type, target]);

  useEffect(() => () => { generation.current += 1; }, []);

  const search = useCallback(async () => {
    // «Buscar N más» without new words asks again for what was asked last.
    const request = text.trim() || asked[asked.length - 1] || "";
    if (request.length < WEB_SEARCH_TEXT_MIN) {
      setError(`Describe lo que buscas con al menos ${WEB_SEARCH_TEXT_MIN} letras: tipo de inmueble, municipio y rango de superficie.`);
      return;
    }
    const current = ++generation.current;
    setError(null);
    setRunning({ searches: 0, maxSearches: setup?.maxSearches ?? 9, fetches: 0, phase: "searching", query: null, elapsedSeconds: 0 });
    try {
      const { jobId } = await api.ai.startWebSearch(valuationId, type, {
        text: request,
        previous: asked.slice(-WEB_SEARCH_MAX_PREVIOUS),
        knownUrls: candidates.slice(-WEB_SEARCH_MAX_KNOWN).map((candidate) => candidate.url),
        count,
        kind,
        target,
      });
      let missed = 0;
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        if (current !== generation.current) return;
        let status: WebSearchStatusDto;
        try {
          status = await api.ai.webSearchStatus(valuationId, jobId);
          missed = 0;
        } catch (failure) {
          // A question that got lost does not throw away a search that is still running.
          if (failure instanceof ApiError || failure instanceof SessionExpiredError || ++missed >= 3) throw failure;
          continue;
        }
        if (current !== generation.current) return;
        if (status.status === "running") {
          setRunning({
            searches: status.searches, maxSearches: status.maxSearches, fetches: status.fetches, phase: status.phase, query: status.query, elapsedSeconds: status.elapsedSeconds,
          });
          continue;
        }
        if (status.status === "failed") throw new Error(status.error);
        // Each search is kept apart, with what was asked; a listing found again is not listed twice.
        const kept: WebSearchRoundDto = status.round ?? {
          id: jobId, type, target, request, kind, searchedAt: new Date().toISOString(), count: status.count, found: status.candidates.length,
          marketNote: status.marketNote, candidates: status.candidates,
        };
        setRounds((previous) => [...previous, kept]);
        setRound({
          found: status.candidates.length, discarded: status.discarded, discards: status.discards, marketNote: status.marketNote,
          searches: status.searches, elapsedSeconds: status.elapsedSeconds, count: status.count,
        });
        setQuota(status.quota);
        setAsked((previous) => [...previous, request]);
        setText("");
        return;
      }
    } catch (failure) {
      if (current === generation.current) setError(errorMessage(failure));
    } finally {
      if (current === generation.current) setRunning(null);
    }
  }, [asked, candidates, count, kind, setup, target, text, type, valuationId]);

  /**
   * Another kind: the request the box starts with is written again for it,
   * unless the appraiser already wrote one of their own.
   */
  const chooseKind = useCallback((next: ComparableKind | null) => {
    setKind(next);
    if (!setup) return;
    const before = suggestedWebSearchText(type, setup.subject, kind);
    setText((current) => (!current.trim() || current === before || current === setup.suggestion ? suggestedWebSearchText(type, setup.subject, next) : current));
  }, [kind, setup, type]);

  /**
   * «Nueva búsqueda» (V8.8, 03:20): a search apart from the last one, which
   * starts with the last request written, to edit it. What was found before
   * stays below, by search.
   */
  const restart = useCallback(() => {
    generation.current += 1;
    const last = asked[asked.length - 1] ?? rounds[rounds.length - 1]?.request ?? setup?.suggestion ?? "";
    setAsked([]);
    setSelected(new Set());
    setRunning(null);
    setRound(null);
    setError(null);
    setText(last);
  }, [asked, rounds, setup]);

  /** The screenshot and photos the appraiser pasted for a listing; adding some chooses it. */
  const setImagesFor = useCallback((key: string, next: PendingImages) => {
    setImages((current) => ({ ...current, [key]: next }));
    if (imageCount(next)) setSelected((current) => (current.has(key) ? current : new Set([...current, key])));
  }, []);

  /** The listings chosen are marked as used: in the valuation, or in the firm's base. */
  const markUsed = useCallback((keys: ReadonlySet<string>, existing: (candidate: WebSearchCandidateDto) => WebSearchCandidateDto["existing"]) => {
    setRounds((previous) => previous.map((item) => ({
      ...item,
      candidates: item.candidates.map((candidate) => (keys.has(candidate.key) ? { ...candidate, existing: existing(candidate) } : candidate)),
    })));
  }, []);

  const create = useCallback(async (): Promise<MarketCalculationDto | null> => {
    const chosen = candidates.filter((candidate) => selected.has(candidate.key) && !inThisMarket(candidate, type) && usableHere(candidate));
    if (!chosen.length) return null;
    setCreating(true);
    try {
      const result = await api.ai.addWebListings(valuationId, type, chosen.map(candidateInputOf), kindOfChosen(chosen));
      setQuota(result.quota);
      const keys = new Set(chosen.map((candidate) => candidate.key));
      // They are in this market now: shown as such, and not offered again here.
      markUsed(keys, (candidate) => ({
        comparableId: candidate.existing?.comparableId ?? "", folio: candidate.existing?.folio ?? null, inValuation: true,
        markets: [...new Set([...(candidate.existing?.markets ?? []), type])],
      }));
      setSelected(new Set());
      // The images pasted for each listing go to the comparable it became, through the routes of the form.
      let calculation = result.calculation;
      let uploaded = 0;
      let failed = 0;
      let firstError: unknown = null;
      let notAttached = 0;
      for (const [index, candidate] of chosen.entries()) {
        const pending = images[candidate.key];
        const item = result.items[index];
        if (!imageCount(pending) || !pending || !item) continue;
        // One brought from the base keeps the evidence it has there; one skipped is not new.
        if (item.outcome !== "CREATED" || !item.comparableId) {
          notAttached += imageCount(pending);
          continue;
        }
        const comparableId = item.comparableId;
        const outcome = await uploadListingImages(pending, {
          screenshot: (file) => api.market.uploadScreenshot(valuationId, type, comparableId, file),
          photo: (file) => api.market.uploadPhoto(valuationId, type, comparableId, file),
        });
        uploaded += outcome.uploaded;
        failed += outcome.failed;
        firstError ??= outcome.firstError;
        if (outcome.latest) calculation = outcome.latest;
      }
      setImages((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !keys.has(key))));
      const made = result.created + result.reused;
      const parts = [
        `${made} ficha${made === 1 ? "" : "s"} en el mercado`,
        ...(result.reused ? [`${result.reused} ya estaba${result.reused === 1 ? "" : "n"} en tu base y se usó la existente`] : []),
        ...(result.skipped ? [`${result.skipped} ya estaba${result.skipped === 1 ? "" : "n"} en el avalúo`] : []),
        ...(uploaded ? [`${uploaded} imagen${uploaded === 1 ? "" : "es"} adjunta${uploaded === 1 ? "" : "s"}`] : []),
      ];
      toast.success(`${parts.join("; ")}. Quedan «Sin revisar» y en la base del despacho: verifica cada una contra su anuncio${uploaded ? "" : " y agrega fotos y pantalla de referencia"}.`);
      if (failed) toast.error(`${failed === 1 ? "Una imagen no se pudo" : `${failed} imágenes no se pudieron`} guardar: ${errorMessage(firstError)} Agrégala${failed === 1 ? "" : "s"} desde la ficha.`);
      if (notAttached) toast.info(`${notAttached === 1 ? "Una imagen no se adjuntó" : `${notAttached} imágenes no se adjuntaron`}: su anuncio ya estaba en tu base y se usó esa ficha con su evidencia.`);
      return calculation;
    } catch (failure) {
      toast.error(errorMessage(failure));
      return null;
    } finally {
      setCreating(false);
    }
  }, [candidates, images, kindOfChosen, markUsed, selected, type, usableHere, valuationId]);

  /**
   * «Crear ofertas» of the machinery panel: the chosen listings become cards
   * of the firm's base and the panel adds them as offers. Images pasted for
   * them go to their card in the base.
   */
  const createMachinery = useCallback(async (): Promise<MachineryListingChoice[] | null> => {
    const chosen = candidates.filter((candidate) => selected.has(candidate.key) && usableHere(candidate));
    if (!chosen.length) return null;
    setCreating(true);
    try {
      const result = await api.ai.addMachineryListings(valuationId, type, chosen.map(candidateInputOf), kindOfChosen(chosen));
      setQuota(result.quota);
      const keys = new Set(chosen.map((candidate) => candidate.key));
      const byUrl = new Map(result.items.map((item) => [item.url, item]));
      markUsed(keys, (candidate) => {
        const item = byUrl.get(candidate.url);
        return item ? { comparableId: item.comparableId, folio: item.folio, inValuation: false, markets: candidate.existing?.markets ?? [] } : candidate.existing;
      });
      setSelected(new Set());
      for (const candidate of chosen) {
        const pending = images[candidate.key];
        const item = byUrl.get(candidate.url);
        if (!imageCount(pending) || !pending || item?.outcome !== "CREATED") continue;
        await uploadListingImages(pending, {
          screenshot: (file) => api.comparableBase.uploadScreenshot(item.comparableId, file).then(() => null),
          photo: (file) => api.comparableBase.uploadPhoto(item.comparableId, file).then(() => null),
        });
      }
      setImages((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !keys.has(key))));
      return chosen.flatMap((candidate) => {
        const item = byUrl.get(candidate.url);
        return item ? [{ candidate, item }] : [];
      });
    } catch (failure) {
      toast.error(errorMessage(failure));
      return null;
    } finally {
      setCreating(false);
    }
  }, [candidates, images, kindOfChosen, markUsed, selected, type, usableHere, valuationId]);

  return {
    setup, setupError, text, setText, asked, rounds, candidates, selected, setSelected, images, setImagesFor, running, round, error, creating, search, restart, create,
    createMachinery, count, setCount, quota, kind, chooseKind, target, usableHere, liveConfirmed, confirmLive,
  };
}

type AiSearch = ReturnType<typeof useAiComparableSearch>;

function SortHeader({ label, column, sort, onSort, align }: { label: string; column: SortKey; sort: Sort | null; onSort: (key: SortKey) => void; align?: "right" }) {
  const direction = sort?.key === column ? sort.direction : null;
  return (
    <th className={align === "right" ? "px-2 py-1.5 text-right" : "px-2 py-1.5"} aria-sort={direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none"}>
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
        onClick={() => onSort(column)}
        title={`Ordenar por ${label}`}
      >
        {label}
        {direction === "asc" ? <ArrowUp className="size-3" aria-hidden /> : direction === "desc" ? <ArrowDown className="size-3" aria-hidden /> : null}
      </button>
    </th>
  );
}

/** «26/11/2026 10:42»: when a search was made, as the history lists it. */
const searchedAt = (iso: string) => new Date(iso).toLocaleString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * «Buscar con IA»: a request in the appraiser's words, already written from
 * the subject, and the listings the web search found, in a table to choose
 * from, by search (V8.8: «de la búsqueda 1 se encontró uno; de la búsqueda 2,
 * cuatro»). Every search of the market stays, so its listings are turned into
 * cards later without searching again. Every result is unverified: the table
 * says so and links the listing.
 *
 * From the machinery panel (`onMachineryOffers`) the chosen listings become
 * cards of the firm's base and offers of the panel («Crear ofertas»).
 */
export function AiComparableSearchPanel({
  search,
  type,
  readOnly,
  onCreated,
  onMachineryOffers,
  onClose,
}: {
  search: AiSearch;
  type: ComparableType;
  readOnly: boolean;
  onCreated?: (calculation: MarketCalculationDto) => void;
  onMachineryOffers?: (chosen: MachineryListingChoice[]) => void;
  onClose: () => void;
}) {
  const { setup, candidates, selected, setSelected, running, round, rounds } = search;
  const machinery = search.target === "machinery";
  const land = isLandComparableType(type) && !machinery;
  const rent = isRentComparableType(type);
  const [sort, setSort] = useState<Sort | null>(null);
  // The listing whose screenshot and photos are being pasted, under its row.
  const [openImages, setOpenImages] = useState<string | null>(null);
  const areaOf = useCallback((candidate: WebSearchCandidateDto) => (land ? candidate.landArea : candidate.builtArea), [land]);

  const sortRows = useCallback((items: WebSearchCandidateDto[]) => {
    if (!sort) return items;
    const value = (candidate: WebSearchCandidateDto): number | string | null =>
      sort.key === "area" ? areaOf(candidate)
        : sort.key === "year" ? candidate.year ?? null
          : sort.key === "meter" ? candidate.mileage ?? candidate.hours ?? null
        : sort.key === "price" ? candidate.price
          : sort.key === "unitValue" ? candidate.unitValue
            : sort.key === "zone" ? zoneOf(candidate).toLowerCase() || null
              : candidate.portal.toLowerCase();
    const sign = sort.direction === "asc" ? 1 : -1;
    return [...items].sort((a, b) => {
      const left = value(a);
      const right = value(b);
      // Listings without the datum go last in both directions.
      if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
      return sign * (typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), "es"));
    });
  }, [areaOf, sort]);
  // Each search with its listings, the newest first; a listing found again is listed once, in its first search.
  const groups = useMemo(() => {
    const seen = new Set<string>();
    return rounds.map((item, index) => ({
      round: item,
      number: index + 1,
      rows: sortRows(item.candidates.filter((candidate) => (seen.has(candidate.key) ? false : (seen.add(candidate.key), true)))),
    })).reverse();
  }, [rounds, sortRows]);

  const onSort = (key: SortKey) =>
    setSort((current) => (current?.key !== key ? { key, direction: "asc" } : current.direction === "asc" ? { key, direction: "desc" } : null));

  // In the machinery panel a listing already in the base can be added again as an offer; in a market, not twice.
  // One another market of the valuation has is chosen here too (audio of 15 Dec 2026): only this market's own are taken.
  const usable = (candidate: WebSearchCandidateDto) => search.usableHere(candidate) && (machinery ? true : !inThisMarket(candidate, type));
  const selectable = candidates.filter(usable);
  const chosen = selectable.filter((candidate) => selected.has(candidate.key));
  const toggle = (key: string, checked: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(key);
      else next.delete(key);
      return next;
    });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void search.search();
  };
  const create = async () => {
    if (machinery) {
      const offers = await search.createMachinery();
      if (offers) {
        onMachineryOffers?.(offers);
        onClose();
      }
      return;
    }
    const calculation = await search.create();
    if (calculation) {
      onCreated?.(calculation);
      onClose();
    }
  };

  if (!setup) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role={search.setupError ? "alert" : undefined}>
        {search.setupError ?? <><Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> Preparando la búsqueda…</>}
      </p>
    );
  }
  if (!setup.enabled) {
    return <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">{setup.disabledReason}</p>;
  }

  const refining = search.asked.length > 0;
  const busy = running !== null || search.creating;
  const quota = search.quota ?? setup.quota;
  const left = Math.max(0, quota.cap - quota.used);
  // «Buscar N más» never asks for more than the places left.
  const counts = Array.from({ length: Math.min(setup.batch, left) }, (_, index) => index + 1);
  const asking = Math.min(search.count, left);
  // One another market of the valuation already has is the same comparable with AI, not one more of the 25.
  const tooMany = !machinery && chosen.filter((candidate) => !candidate.existing?.markets.length).length > Math.max(0, quota.cap - quota.cards);
  return (
    <>
      <div className="grid gap-1 rounded-md border bg-muted/40 p-3 text-xs" data-ai-quota>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={left ? "secondary" : "outline"} className="tabular-nums" data-ai-quota-count>{quotaText(quota)}</Badge>
          <span className="text-muted-foreground">en este avalúo, sumando todos sus mercados{quota.cards ? ` · ${quota.cards} ya son comparables` : ""}</span>
        </p>
        <p className="text-muted-foreground">{QUOTA_NOTE(AI_COMPARABLES_PER_VALUATION, setup.batch)}</p>
      </div>
      <form className="grid gap-2" onSubmit={submit} noValidate>
        {refining ? (
          <ol className="grid gap-1 text-xs text-muted-foreground" aria-label="Lo que ya buscaste">
            {search.asked.map((request, index) => <li key={index}><span className="font-medium">Búsqueda {rounds.length - search.asked.length + index + 1}:</span> {request}</li>)}
          </ol>
        ) : null}
        {/* What is searched for: the default request is written for it, and the cards take it. Real estate in a market, machinery in its panel. */}
        <Field className="max-w-sm">
          <FieldLabel htmlFor="ai-search-kind">{machinery ? "Tipo de bien" : "Tipo de inmueble"}</FieldLabel>
          <ComparableKindField
            id="ai-search-kind"
            kindClass={machinery ? "MAQUINARIA" : comparableClassOfType(type)}
            disabled={busy}
            emptyLabel={machinery ? "Maquinaria y equipo" : "El del mercado"}
            value={{ key: search.kind?.key ?? "", label: search.kind?.label ?? "" }}
            onChange={(next) => search.chooseKind(next.key ? { key: next.key, label: next.label || "Otro", class: machinery ? "MAQUINARIA" : comparableClassOfType(type) } : null)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="ai-search-text">{refining ? "Afina la búsqueda o pide más" : "Describe lo que buscas"}</FieldLabel>
          <Textarea
            id="ai-search-text"
            rows={refining ? 2 : 4}
            autoComplete="off"
            maxLength={WEB_SEARCH_TEXT_MAX}
            value={search.text}
            disabled={busy}
            placeholder={refining
              ? machinery
                ? "Opcional: también de 2018, o en Michoacán y Guanajuato. Vacío, busca más de lo mismo."
                : "Opcional: también los libramientos norte y sur, hasta 9,000 m². Vacío, busca más de lo mismo."
              : machinery ? "Por ejemplo: retroexcavadoras Caterpillar 416F de 2015 a 2020 en venta en Jalisco" : "Por ejemplo: terrenos en venta de 5,000 a 7,000 m² cerca del centro de la ciudad"}
            aria-describedby="ai-search-hint"
            onChange={(event) => search.setText(event.target.value)}
          />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          {left ? (
            <>
              <Button type="submit" disabled={busy}>
                {running ? <Loader2 data-icon="inline-start" className="animate-spin motion-reduce:animate-none" /> : <Sparkles data-icon="inline-start" />}
                {refining ? `Buscar ${asking} más` : `Buscar ${asking} anuncio${asking === 1 ? "" : "s"}`}
              </Button>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {refining ? "¿Cuántos más?" : "¿Cuántos?"}
                <NativeSelect size="sm" value={asking} disabled={busy} onChange={(event) => search.setCount(Number(event.target.value))} aria-label="Anuncios que propone la búsqueda" data-ai-count>
                  {counts.map((value) => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
                </NativeSelect>
              </label>
            </>
          ) : (
            <p className="text-sm text-highlight-strong" role="status">
              Este avalúo ya tiene sus {quota.cap} comparables obtenidos con IA. Usa los de abajo y agrega los demás con «Capturar a mano», sin costo, o desde la base del despacho.
            </p>
          )}
          {refining || rounds.length ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={search.restart} title="Empieza otra búsqueda con la última descripción, para que la cambies">
              <RotateCcw data-icon="inline-start" /> Nueva búsqueda
            </Button>
          ) : null}
        </div>
        <p id="ai-search-hint" className={search.error ? "text-sm text-destructive" : "text-xs text-muted-foreground"} role={search.error ? "alert" : undefined}>
          {search.error ?? (refining
            ? "Los resultados anteriores se conservan y no se vuelven a proponer; lo nuevo se agrega abajo como otra búsqueda. «Nueva búsqueda» empieza con tu última descripción para que la cambies."
            : "La descripción se arma con los datos y la ubicación del avalúo; edítala a tu gusto. Se envía a un servicio de IA que busca anuncios en la web. No incluyas datos del cliente.")}
        </p>
      </form>

      <div className="grid gap-2" aria-live="polite" aria-busy={running !== null}>
        {running ? (
          <div className="grid gap-1.5 rounded-md border p-3 text-sm">
            <p className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
              <span data-ai-phase={running.phase}>
                {phaseText(running)}{" · "}<span className="tabular-nums">{running.elapsedSeconds}</span> s
              </span>
            </p>
            <Progress value={progressOf(running)} aria-label="Avance de la búsqueda" />
            <p className="text-xs text-muted-foreground">
              {running.query && running.phase === "searching" ? <>Última consulta: «{running.query}». </> : null}
              Suele tardar de 40 segundos a 2 minutos. Puedes cerrar esta ventana: la búsqueda sigue.
            </p>
          </div>
        ) : null}

        {round && !running ? (
          <p className="text-sm">
            <span className="font-medium">{round.found} anuncio{round.found === 1 ? "" : "s"} encontrado{round.found === 1 ? "" : "s"} en la última búsqueda</span>
            <span className="text-muted-foreground">
              {round.found < round.count ? ` de ${round.count} pedidos` : ""}
              {" · "}{round.searches} búsqueda{round.searches === 1 ? "" : "s"} en la web en {round.elapsedSeconds} s
              {discardsText(round)}
            </span>
          </p>
        ) : null}

        {round && !running && round.found < Math.min(round.count, WEB_SEARCH_FEW_RESULTS) ? (
          <p className="flex items-start gap-1.5 rounded-md border border-dashed p-3 text-sm text-highlight-strong">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {round?.found ? "Se encontraron pocos anuncios." : "No se encontraron anuncios nuevos."}{" "}
              {machinery
                ? "Lo publicado en la web puede ser poco: amplía los años, los modelos parecidos o la zona («también en estados vecinos») y vuelve a buscar."
                : "El mercado publicado en la web para esa zona puede ser reducido: amplía el rango de superficie o la zona («también las colonias vecinas», «también los libramientos») y vuelve a buscar."}
            </span>
          </p>
        ) : null}

        {round?.marketNote && !running ? (
          <p className="text-xs text-muted-foreground"><span className="font-medium">Nota de la búsqueda (escrita por la IA):</span> {round.marketNote}</p>
        ) : null}

        {candidates.length ? (
          <>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-highlight-strong" />
              <span>
                Son anuncios encontrados en internet, <span className="font-medium text-foreground">sin verificar</span>. Abre cada anuncio y confirma
                {machinery ? " precio, año, kilometraje u horas de uso y ubicación" : " precio, superficie y ubicación"} antes de usarlo; lo que el anuncio no publica queda vacío.
                {" "}Los que dicen «No se pudo confirmar que siga publicado» se eligen solo después de abrirlos y marcar «Lo abrí y sigue publicado».
              </span>
            </p>
            {/* Matrix 1.5: the same review notice as «Pegar anuncio», next to the results. */}
            <AiResultReviewNotice />
            <p className="text-sm font-medium" data-ai-history>
              Historial de búsquedas {machinery ? "de maquinaria y equipo" : "del avalúo (todos sus mercados)"}: {rounds.length} búsqueda{rounds.length === 1 ? "" : "s"}, {candidates.length} anuncio{candidates.length === 1 ? "" : "s"}
            </p>
            <div className="max-h-[28rem] overflow-auto rounded-md border">
              <table className="w-full min-w-[760px] text-xs">
                <thead className="sticky top-0 z-10 bg-muted">
                  <tr className="text-left">
                    {!readOnly ? (
                      <th className="w-8 px-2 py-1.5">
                        <Checkbox
                          aria-label="Elegir todos los anuncios"
                          checked={selectable.length > 0 && chosen.length === selectable.length}
                          disabled={!selectable.length}
                          onCheckedChange={(checked) => setSelected(checked ? new Set(selectable.map((candidate) => candidate.key)) : new Set())}
                        />
                      </th>
                    ) : null}
                    <th className="px-2 py-1.5">Anuncio</th>
                    {/* A vehicle or a machine is compared by its year and its use, not by m² (video 9.10). */}
                    {machinery ? (
                      <>
                        <SortHeader label="Año" column="year" sort={sort} onSort={onSort} align="right" />
                        <SortHeader label="Kms / horas" column="meter" sort={sort} onSort={onSort} align="right" />
                        <SortHeader label={rent ? "Renta mensual" : "Precio"} column="price" sort={sort} onSort={onSort} align="right" />
                      </>
                    ) : (
                      <>
                        <SortHeader label={land ? "Superficie" : "Sup. construida"} column="area" sort={sort} onSort={onSort} align="right" />
                        <SortHeader label={rent ? "Renta mensual" : "Precio"} column="price" sort={sort} onSort={onSort} align="right" />
                        <SortHeader label={rent ? "$/m²/mes" : "$/m²"} column="unitValue" sort={sort} onSort={onSort} align="right" />
                      </>
                    )}
                    <SortHeader label={machinery ? "Ubicación" : "Zona"} column="zone" sort={sort} onSort={onSort} />
                    <SortHeader label="Fuente" column="portal" sort={sort} onSort={onSort} />
                  </tr>
                </thead>
                {groups.map((group) => (
                  <tbody key={group.round.id} data-ai-round={group.number}>
                    {/* The heading of each search stands apart from its listings: what was searched, where from, when and how many (video 9.5). */}
                    <tr className="border-t-2 border-border bg-secondary" data-ai-round-heading>
                      <td colSpan={7} className={`border-l-4 px-3 py-2 ${MARKET_ACCENT[group.round.type].border}`}>
                        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm font-semibold">Búsqueda {group.number}: {roundSubject(group.round)}</span>
                          {!machinery ? (
                            <span className="text-muted-foreground" data-ai-round-market>
                              · hecha desde {COMPARABLE_TYPE_LABELS[group.round.type]}{group.round.type === type ? " (este mercado)" : ""}
                            </span>
                          ) : null}
                          <span className="text-muted-foreground tabular-nums">· {searchedAt(group.round.searchedAt)} · {group.round.found} de {group.round.count} anuncio{group.round.count === 1 ? "" : "s"}</span>
                        </span>
                        <span className="mt-0.5 block text-muted-foreground">Lo que se pidió: «{group.round.request}»</span>
                        {sameOperation(group.round, type) ? null : machinery ? (
                          <span className="mt-0.5 block text-highlight-strong">Son anuncios en {isRentComparableType(group.round.type) ? "renta" : "venta"}: úsalos desde un mercado {isRentComparableType(group.round.type) ? "de rentas" : "de venta"}.</span>
                        ) : (
                          <span className="mt-0.5 block text-highlight-strong" data-ai-other-operation>
                            Son anuncios en {isRentComparableType(group.round.type) ? "renta" : "venta"}: puedes usarlos aquí, pero su ficha se crea sin precio.
                            {" "}Captura {isRentComparableType(type) ? "la renta mensual" : "el precio de venta"} si el anuncio {isRentComparableType(type) ? "la" : "lo"} publica.
                          </span>
                        )}
                      </td>
                    </tr>
                    {!group.rows.length ? (
                      <tr className="border-t"><td colSpan={7} className="px-2 py-1.5 text-muted-foreground">Sin anuncios nuevos en esta búsqueda.</td></tr>
                    ) : null}
                    {group.rows.map((candidate, index) => {
                      const area = areaOf(candidate);
                      const meter = meterOf(candidate);
                      const folio = formatComparableId(candidate.existing?.folio);
                      const details = publishedDetails(candidate);
                      const pending = search.images[candidate.key] ?? NO_IMAGES;
                      // Images go to a card created from this listing: not to one already in the valuation or brought from the base.
                      const takesImages = !readOnly && !candidate.existing;
                      const imagesOpen = openImages === candidate.key;
                      const unconfirmed = needsLiveConfirmation(candidate);
                      return (
                        <Fragment key={candidate.key}>
                        {/* Alternate bands, so each listing reads apart from the next (video 9.5: «colores alternados»). */}
                        <tr
                          className={`border-t align-top ${index % 2 ? "bg-muted/50" : "bg-background"}`}
                          data-selected={selected.has(candidate.key) || undefined}
                          data-ai-row-band={index % 2 ? "alterna" : "base"}
                          data-unconfirmed={unconfirmed || undefined}
                        >
                          {!readOnly ? (
                            <td className="px-2 py-1.5">
                              <Checkbox
                                aria-label={`Elegir ${candidate.title}`}
                                checked={selected.has(candidate.key) && usable(candidate)}
                                disabled={!usable(candidate)}
                                title={unconfirmed && !usable(candidate) ? "Ábrelo y marca «Lo abrí y sigue publicado» para elegirlo" : undefined}
                                onCheckedChange={(checked) => toggle(candidate.key, checked)}
                              />
                            </td>
                          ) : null}
                          <td className="px-2 py-1.5">
                            <span className="block text-sm">{candidate.title}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1 text-muted-foreground">
                              <Badge variant="outline">Sin verificar</Badge>
                              {!candidate.existing ? null : !machinery && inThisMarket(candidate, type) ? (
                                <Badge variant="secondary" data-ai-in-market>Ya está en este mercado{folio ? ` (${folio})` : ""}</Badge>
                              ) : !machinery && candidate.existing.markets.length ? (
                                // A notice, never a block: the same listing serves another market (a sale and a rent of one house).
                                <Badge variant="outline" data-ai-in-other-market>
                                  También está en: {candidate.existing.markets.map((market) => COMPARABLE_TYPE_LABELS[market].toLowerCase()).join(", ")}{folio ? ` (${folio})` : ""}
                                </Badge>
                              ) : candidate.existing.inValuation ? <Badge variant="secondary">Ya está en este avalúo{folio ? ` (${folio})` : ""}</Badge>
                                : <Badge variant="secondary">Ya está en tu base{folio ? ` (${folio})` : ""}: se usará esa ficha</Badge>}
                              {candidate.pageRead ? (
                                <Badge variant="secondary" data-page-read>
                                  Página abierta: sigue publicado{candidate.verifiedFields.length ? ` · ${candidate.verifiedFields.length} datos confirmados en ella` : ""}
                                </Badge>
                              ) : candidate.listedInPage ? (
                                <Badge variant="secondary" data-page-listed>Aparece hoy en el listado del portal: abre el anuncio y confírmalo</Badge>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-medium text-highlight-strong" data-page-unread>
                                  <AlertTriangle className="size-3" /> No se pudo confirmar que siga publicado: puede estar vendido, vencido o llevar a un listado
                                </span>
                              )}
                              {!candidate.urlConfirmed ? (
                                <span className="inline-flex items-center gap-1 text-highlight-strong">
                                  <AlertTriangle className="size-3" /> La liga no salió tal cual en el buscador: ábrela antes de elegirlo
                                </span>
                              ) : null}
                              {!land && candidate.landArea && !machinery ? <span>· Terreno {number(candidate.landArea)} m²</span> : null}
                              {candidate.listingDate ? <span>· Publicado {candidate.listingDate.split("-").reverse().join("/")}</span> : null}
                            </span>
                            {unconfirmed && !readOnly && search.usableHere({ ...candidate, pageRead: true }) && (machinery || !inThisMarket(candidate, type)) ? (
                              // Video 9.10: a listing nobody could read is never chosen by accident; the appraiser opens it and says it is still published.
                              <label className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-md border border-highlight bg-background px-2 py-1 text-xs font-medium" data-confirm-live>
                                <Checkbox
                                  checked={search.liveConfirmed.has(candidate.key)}
                                  onCheckedChange={(checked) => search.confirmLive(candidate.key, checked === true)}
                                  aria-label={`Abrí «${candidate.title}» y sigue publicado`}
                                />
                                Lo abrí y sigue publicado
                              </label>
                            ) : null}
                            {candidate.notes ? <span className="mt-0.5 block text-muted-foreground">{candidate.notes}</span> : null}
                            {details.length ? (
                              <span className="mt-0.5 block" data-listing-details>
                                <span className="font-medium">Datos del anuncio ({details.length}):</span>{" "}
                                <span className="text-muted-foreground">{details.map((key) => detailText(candidate, key)).join(" · ")}</span>
                              </span>
                            ) : null}
                            {takesImages ? (
                              <Button
                                type="button" size="xs" variant={imageCount(pending) ? "secondary" : "ghost"} className="mt-1"
                                aria-expanded={imagesOpen}
                                onClick={() => setOpenImages(imagesOpen ? null : candidate.key)}
                                data-listing-images-toggle
                              >
                                <DisclosureChevron open={imagesOpen} />
                                <ImagePlus data-icon="inline-start" />
                                {imageCount(pending)
                                  ? `Captura y fotos (${imageCount(pending)})`
                                  : "Pegar captura y fotos"}
                              </Button>
                            ) : null}
                          </td>
                          {machinery ? (
                            <>
                              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap" data-ai-year>
                                {candidate.year ?? <span className="text-muted-foreground">No publicado</span>}
                              </td>
                              <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap" data-ai-meter>
                                {meter ?? <span className="text-muted-foreground">No publicado</span>}
                              </td>
                            </>
                          ) : (
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                              {area ? `${number(area)} m²` : <span className="text-muted-foreground">Superficie no publicada</span>}
                            </td>
                          )}
                          <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                            {candidate.price === null ? <span className="text-muted-foreground">Precio no publicado</span>
                              : candidate.currency === "USD" ? <>USD {number(candidate.price)}<span className="block text-muted-foreground">en dólares, sin convertir</span></>
                                : pesos(candidate.price)}
                          </td>
                          {!machinery ? (
                            <td className="px-2 py-1.5 text-right tabular-nums whitespace-nowrap">{candidate.unitValue === null ? "—" : pesos(candidate.unitValue)}</td>
                          ) : null}
                          <td className="px-2 py-1.5">
                            <span className="block">{zoneOf(candidate) || <span className="text-muted-foreground">{machinery ? "Ubicación no publicada" : "Zona no publicada"}</span>}</span>
                            {candidate.neighborhood || candidate.reference
                              ? <span className="block text-muted-foreground">{[candidate.municipality, candidate.state].filter(Boolean).join(", ")}</span> : null}
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap">
                            <span className="block">{candidate.portal}</span>
                            <a
                              className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
                              href={candidate.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Abrir el anuncio «${candidate.title}» en otra pestaña`}
                            >
                              <ExternalLink className="size-3.5" /> Abrir anuncio
                            </a>
                          </td>
                        </tr>
                        {takesImages && imagesOpen ? (
                          <tr className="bg-muted/30" data-listing-images-row>
                            <td colSpan={7} className="px-2 py-2">
                              <ListingImagesPicker
                                images={pending}
                                onChange={(next) => search.setImagesFor(candidate.key, next)}
                                label={`Captura y fotos de «${candidate.title}»`}
                                baseName="anuncio"
                                disabled={busy}
                                autoFocus
                                hint="Abre el anuncio, toma la captura y pégala. Se guardan con la ficha al crearla."
                              />
                            </td>
                          </tr>
                        ) : null}
                        </Fragment>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
            {readOnly ? (
              <p className="text-xs text-muted-foreground">El avalúo es de solo lectura: puedes buscar y abrir los anuncios, pero no crear fichas.</p>
            ) : machinery ? (
              <p className="text-xs text-muted-foreground">
                «Crear ofertas» guarda cada anuncio elegido como ficha de maquinaria en la base del despacho («Sin revisar», con su liga y su fuente) y lo agrega como oferta
                de este enfoque de mercado. Las fichas se quedan en la base aunque después quites la oferta.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                «Crear fichas» agrega los anuncios elegidos a este mercado y a la base del despacho, con su liga, su fuente y los datos que publica, como «Sin revisar»;
                se quedan en la base aunque después los quites del avalúo. La fecha de la oferta es la de consulta si el anuncio no dice otra, y la vigencia, de 6 meses.
                Con «Pegar captura y fotos» pegas la captura del anuncio que abriste y sus fotos: se guardan como pantalla de referencia y fotografías de la ficha.
              </p>
            )}
          </>
        ) : null}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" disabled={search.creating} onClick={onClose}>Cerrar</Button>
        {!readOnly && tooMany ? (
          <p className="text-xs text-destructive" role="alert">Solo puedes agregar {Math.max(0, quota.cap - quota.cards)} comparables más con IA en este avalúo: elige menos anuncios.</p>
        ) : null}
        {!readOnly ? (
          <Button type="button" disabled={busy || !chosen.length || tooMany} onClick={() => void create()}>
            {search.creating ? <Loader2 data-icon="inline-start" className="animate-spin motion-reduce:animate-none" /> : null}
            {machinery ? `Crear ofertas (${chosen.length})` : `Crear fichas (${chosen.length})`}
          </Button>
        ) : null}
      </DialogFooter>
    </>
  );
}
