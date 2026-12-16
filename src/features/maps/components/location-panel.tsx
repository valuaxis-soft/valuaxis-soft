"use client";

/// <reference types="google.maps" />

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { COMPARABLE_TYPE_LABELS } from "@/features/valuations/calculation/market-types";
import type { ImageContent } from "@/features/valuations/model";
import { api, SessionExpiredError } from "@/lib/api-client";
import type { SubjectLocationDto } from "@/features/maps/server/subject-location.service";
import type { GeocodingResult } from "@/features/maps/server/geocoding.service";

import {
  COMPARABLES_FRAME,
  COMPARABLE_PIN_COLORS,
  CROQUIS_KINDS,
  DEFAULT_CROQUIS_SETTINGS,
  comparablesChoice,
  comparablesFitFrame,
  croquisKind,
  croquisLegendPlacement,
  legendOverlaySvg,
  pinsInFrame,
  pinsOfChoice,
  pinsByMarketText,
  pinsOutsideFrame,
  printedLabels,
  proposedFrames,
  withComparablesChoice,
  withDraft,
  type CroquisDraft,
  type ComparablePin,
  type ComparablesChoice,
  type PrintedLabel,
  type CroquisKind,
  type CroquisLabelPlacements,
  type CroquisSettings,
} from "../croquis";
import { LOCATION_CROQUIS, isLocationOpening, type GeneratedCroquis } from "../croquis-document";
import { drawnParts, isOwnItem, pendingItems, pendingText, type CroquisState } from "../croquis-pending";
import type { CroquisImageMarker } from "../croquis-marker";
import { croquisStreets } from "../croquis-streets";
import { toast } from "../croquis-toast";
import {
  DEFAULT_FREE_LINE_STYLE,
  addDraftPoint,
  finishFreeLine,
  newFreeLineId,
  undoDraftPoint,
  withLineName,
  withLinePoints,
  withLineStyle,
  withoutLine,
  type FreeLine,
  type FreeLineStyle,
} from "../free-lines";
import { loadGoogleMaps } from "../google-maps-loader";
import {
  HIGHLIGHT_TITLES,
  MAX_LABEL_PLACEMENTS,
  highlightedWays,
  paintFromStreets,
  paintStreet,
  reseededHighlights,
  streetClickHint,
  streetsFromPaint,
  withPlacedLabel,
  type CategoryKey,
  type CroquisLabelPlacement,
  type StreetHighlights,
} from "../highlights";
import {
  MAP_CORNERS,
  MAP_TYPES,
  NORTH_ARROW_STYLES,
  SATELLITE_NOTICE,
  frameCenter,
  formatZoom,
  frameFromView,
  isScreenOnlyMapType,
  sameFraming,
  snapZoom,
  type CroquisFrame,
  type MapCorner,
  type MapType,
  type NorthArrowStyle,
} from "../map-styles";
import { NORTH_ARROW_HEIGHT, northArrowBox, northArrowSvg } from "../north-arrow-symbols";
import { attributionSvg } from "../osm-base-map";
import { STATIC_MAP_SIZE, imagePixel, pointAtPixel } from "../static-map";
import { frontStreet, metersPerPixel, type StreetWay } from "../streets";
import { OSM_ATTRIBUTION, boxContains, mergedStreetWays, viewStreetMaxRank, viewStreetsBox, type ViewBounds } from "../streets-osm";
import { preferredStreetName, renamedHighlights, renamedWays, unifiedHighlights } from "../street-names";
import { foundStreet } from "../subject-location";
import type { LatLon } from "../types";
import {
  ComparableMarketsChoice,
  CroquisDoneNotice,
  CroquisFramesSection,
  CroquisLabelToolbar,
  CroquisLabelsSection,
  CroquisStatusStrip,
  PendingCroquisNotice,
  ScreenOnlyMapNotice,
  generationFrame,
  type PendingCroquis,
} from "./croquis-generator-parts";
import { CroquisLabelEditor, croquisBaseUrl } from "./croquis-label-editor";
import { FreeLinesPanel } from "./free-lines-panel";
import { NorthArrow } from "./north-arrow";
import { StreetHighlightsPanel } from "./street-highlights";
import type { MapView } from "./subject-map";

const mapLoading = () => <Skeleton className="h-full min-h-[45vh] w-full rounded-none" />;
const SubjectMap = dynamic(() => import("./subject-map").then((module) => module.SubjectMap), { ssr: false, loading: mapLoading });

/** Where the map opens before the subject is placed: Mexico as a whole. */
const MEXICO_VIEW: MapView = { center: [23.6, -102.5], zoom: 5 };
const NO_STREETS: readonly StreetWay[] = [];
/** The names placed by hand save this long after the last move, not on every step of a drag. */
const LABELS_SAVE_DELAY_MS = 600;
/** The dashed box over the satellite photo: a light ring at both sides of its dark dashes, which alone do not show on it. */
const FRAME_HALO = "0 0 0 2px var(--background), inset 0 0 0 2px var(--background), ";
/** Two clicks closer than this many screen pixels are one vertex (a double click's two clicks). */
const SAME_VERTEX_PIXELS = 4;
/** The frame the map shows saves this long after the map stops, not on every step of a pan. */
const FRAME_SAVE_DELAY_MS = 800;
/** Read only from the map's events and the handlers, never while rendering. */
const clock = () => Date.now();
/**
 * The saves of the generator, one after another across its openings: one
 * opened right after closing reads what the one before was still saving.
 */
let saveQueue: Promise<unknown> = Promise.resolve();

/** The frame a croquis opens with: its own, else the valuation's; the untouched map of comparables fits them all (FAL-10). */
function openingFrame(kind: CroquisKind, own: CroquisFrame | undefined, settings: CroquisSettings, subject: LatLon | null, comparables: readonly ComparablePin[]): CroquisFrame {
  if (own) return own;
  const stored = settings[kind];
  const untouched = stored.zoom === COMPARABLES_FRAME.zoom && stored.offset[0] === 0 && stored.offset[1] === 0;
  return kind === "comparables" && untouched && subject && comparables.length ? comparablesFitFrame(subject, comparables) : stored;
}

/** What this opening started from, or was left with by the last «Generar»: what «Descartar cambios» returns to. */
interface Session {
  settings: CroquisSettings;
  location: SubjectLocationDto["location"];
  states: Partial<Record<CroquisKind, CroquisState>>;
}

/** The zooms a croquis frame goes between with − and + (a state to a block). */
const MIN_FRAME_ZOOM = 3;
const MAX_FRAME_ZOOM = 20;
/** The streets of the view load this long after the map stops. */
const VIEW_STREETS_DELAY_MS = 350;
/** A free line's name saves this long after the last key. */
const LINE_NAME_SAVE_DELAY_MS = 600;

/** Two frames the same but for the rounding of a map's report. */
const sameFrame = (a: CroquisFrame, b: CroquisFrame) => a.zoom === b.zoom && Math.abs(a.offset[0] - b.offset[0]) < 1e-7 && Math.abs(a.offset[1] - b.offset[1]) < 1e-7;

type MapMode = "loading" | "google" | "failed";

export interface GoogleMapsPageConfig {
  /** The browser key; null when maps are not configured on this server. */
  apiKey: string | null;
  /** The request's CSP nonce: only a fallback, the loader takes the document's (google-maps-loader.ts). */
  nonce?: string;
}

/**
 * What «Agregar → Croquis de localización» lets the appraiser choose: the
 * croquis of the location (which of macro and micro, he marks in
 * «Encuadres», video 10.2) or the map of comparables.
 */
const CROQUIS_CHOICES: readonly { key: string; title: string; kinds: readonly CroquisKind[] }[] = [
  { key: "location", title: "Croquis de localización (macro y micro)", kinds: LOCATION_CROQUIS },
  { key: "comparables", title: "Mapa de comparables", kinds: ["comparables"] },
];

/** «Generar …», naming the croquis it generates (video 10.2, 00:40: which one comes out must be clear). */
export function generateCroquisLabel(kinds: readonly CroquisKind[]) {
  if (kinds.length === 1 && kinds[0] === "comparables") return "Generar mapa de comparables";
  if (kinds.length === 1 && kinds[0] === "macro") return "Generar croquis de macrolocalización";
  if (kinds.length === 1 && kinds[0] === "micro") return "Generar croquis de microlocalización";
  return "Generar croquis de localización";
}

export interface CroquisGeneratorBodyProps {
  valuationId: string;
  readOnly: boolean;
  googleMaps: GoogleMapsPageConfig;
  /** The carátula's address, the default search. */
  address: string;
  /** The croquis this opening generates. */
  captures: readonly CroquisKind[];
  /** The appraiser chooses which croquis «Generar» makes: macro, micro or both (video 10.2), and from «Agregar», the map of comparables instead. */
  onCapturesChange?: (kinds: readonly CroquisKind[]) => void;
  /** «Agregar → Croquis», before the first one: the map of comparables can be chosen instead of the location croquis. */
  offersComparables?: boolean;
  /** The markers of the croquis being generated again: their frame and street names. */
  markers: Partial<Record<CroquisKind, CroquisImageMarker>>;
  /** The images of the document those markers are of: each keeps the boxes of its comparables. */
  imageIds: Partial<Record<CroquisKind, string>>;
  /** Where the images go, as the appraiser reads it ("Terreno › Información del terreno"). */
  destination: string;
  /** Puts the stored images in the document in one step of its history; returns the kinds that could not be placed. `asNew`: beside the image it was opened from, not in its place. */
  onGenerated: (generated: readonly GeneratedCroquis[], replacements: Partial<Record<CroquisKind, ImageContent>>, options?: { asNew?: boolean }) => CroquisKind[];
  /** Opened from one croquis: «Agregar como croquis nuevo» keeps it and puts the new one beside it. */
  canAddAsNew?: boolean;
  /** MAP-11, the section's own access: the images uploaded by hand that each croquis would replace the first time. */
  replacementsFor?: (kinds: readonly CroquisKind[]) => Partial<Record<CroquisKind, ImageContent>>;
  /** The editor's «Deshacer». */
  onUndo: () => void;
  /** Closes the generator. */
  onDone: () => void;
  /** Asked before the window closes; false keeps it open. */
  registerCloseGuard: (guard: (() => boolean) | null) => void;
  /** The saved settings changed from outside this opening («Descartar cambios» or its «Deshacer»): it reads them again. */
  onRestored: () => void;
}

/**
 * The croquis generator, inside its window (V5.7-03, nov 2026): the map to
 * place the subject (address search or dragging the pin), the street map or
 * the satellite photo, the clean map, the north arrow, whether the
 * comparables show, the highlighted streets (etapa 2: the streets around the
 * pin come from OpenStreetMap through the server, the front street is
 * detected when the pin moves, and the appraiser paints every other one by
 * category: none is proposed), the frame of each croquis, its street
 * names (they follow their street and are moved and turned on the map) and «Generar croquis de localización», which stores each croquis as an
 * image of the valuation and puts it where it was asked for. The pin and the
 * settings save on every change; the frame and the names of each croquis go
 * with its image, saved with the document.
 */
export function CroquisGeneratorBody({
  valuationId,
  readOnly,
  googleMaps,
  address,
  captures,
  onCapturesChange,
  offersComparables = false,
  markers,
  imageIds,
  destination,
  onGenerated,
  replacementsFor,
  canAddAsNew = false,
  onUndo,
  onDone,
  registerCloseGuard,
  onRestored,
}: CroquisGeneratorBodyProps) {
  const [data, setData] = useState<SubjectLocationDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<MapMode>("loading");
  const [mapProblem, setMapProblem] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [applying, setApplying] = useState(false);
  const [view, setView] = useState<MapView & { key: number }>({ ...MEXICO_VIEW, key: 0 });
  const liveView = useRef<MapView>(MEXICO_VIEW);
  const canEdit = !readOnly && !(data?.locked ?? false);
  /** The streets around the pin, with the cell of the pin they were fetched for; loading while the cell differs. `failed`: the server could not get them. */
  const [loaded, setLoaded] = useState<{ key: string; ways: readonly StreetWay[]; problem: string | null; failed: boolean }>({ key: "", ways: [], problem: null, failed: false });
  /** «Reintentar» bumps it to ask for the same streets again. */
  const [streetsAttempt, setStreetsAttempt] = useState(0);
  /** MAP-11: the croquis about to be generated would replace images uploaded by hand; the appraiser decides. */
  const [pendingReplace, setPendingReplace] = useState<Partial<Record<CroquisKind, ImageContent>> | null>(null);
  /** FAL-35: the croquis about to be generated would replace one generated before; the appraiser confirms. */
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [category, setCategory] = useState<CategoryKey>("principal");
  /**
   * After the pin moves, the next streets that arrive detect its front street
   * again, and only that one (15 dic 2026: no street is proposed). The ones
   * the appraiser painted or took away stay (video 9.6, 9:55).
   */
  const reseed = useRef(false);
  /** The frame and the names of each croquis of this opening, as the appraiser leaves them; they go with its image. */
  const [frames, setFrames] = useState<Partial<Record<CroquisKind, CroquisFrame>>>(() =>
    Object.fromEntries(Object.entries(markers).flatMap(([kind, marker]) => (marker?.frame ? [[kind, marker.frame]] : []))),
  );
  // The names of a croquis generated again are its own; the others start from the valuation's (FAL-35), once they load.
  const [placements, setPlacements] = useState<CroquisLabelPlacements>(() =>
    Object.fromEntries(Object.entries(markers).map(([kind, marker]) => [kind, marker?.labels ?? []])),
  );
  /**
   * The croquis the map is framing (video 8.5, 11:03: the image must be what
   * the screen shows). The dashed box over the map is its image; moving or
   * zooming the map moves its frame. With macro and micro, «Encuadrar en el
   * mapa» on the other one switches to it.
   */
  const [activeKind, setActiveKind] = useState<CroquisKind>(captures[0]);
  /**
   * Video 10.2, 00:40: the croquis of the location always shows both
   * proposals, macro and micro, each with its frame; the appraiser marks
   * which «Generar» makes. `captures` are the ones marked.
   */
  const shown = onCapturesChange && isLocationOpening(captures) ? LOCATION_CROQUIS : captures;
  const active = shown.includes(activeKind) ? activeKind : captures[0];
  /** A move of the map the generator asked for: its report is not the appraiser framing. */
  const pendingMove = useRef<{ center: LatLon; zoom: number; at: number } | null>(null);
  /** The first frame was shown: from then on the map's moves are the active croquis' frame. */
  const framing = useRef(false);
  const placementsRef = useRef(placements);
  const settingsRef = useRef<CroquisSettings>(DEFAULT_CROQUIS_SETTINGS);
  const [session, setSession] = useState<Session | null>(null);
  /** How each croquis opened: what an image of before its marker said it was drawn with. */
  const firstStates = useRef<Session["states"]>({});
  /** «Hay cambios que aún no están en la imagen», asked when closing. */
  const [askClose, setAskClose] = useState(false);
  /** After «Generar», what went where; the generator stays open for another (video 8.5, 7:35). */
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    saveQueue
      .then(() => api.valuations.location.get(valuationId))
      .then((dto) => {
        if (cancelled) return;
        // As he left each croquis the last time, newer than the image it was generated with.
        const draftOf = (kind: CroquisKind): CroquisDraft => dto.croquis.drafts[imageIds[kind] ?? ""] ?? {};
        const opened: Partial<Record<CroquisKind, CroquisFrame>> = {};
        const names: CroquisLabelPlacements = {};
        const states: Session["states"] = {};
        for (const { kind } of CROQUIS_KINDS) {
          const draft = draftOf(kind);
          const own = draft.frame ?? markers[kind]?.frame;
          if (own) opened[kind] = own;
          names[kind] = draft.labels ?? (markers[kind] ? (markers[kind]?.labels ?? []) : (dto.croquis.labels[kind] ?? []));
          const choice = comparablesChoice(kind, dto.croquis, { id: imageIds[kind], generated: markers[kind]?.comparables });
          states[kind] = {
            frame: openingFrame(kind, own, dto.croquis, dto.location?.point ?? null, dto.comparables),
            labels: names[kind] ?? [],
            parts: drawnParts({ ...dto.croquis, pins: pinsOfChoice(dto.comparables, choice), subject: dto.location?.point ?? null }),
          };
        }
        setData(dto);
        setFrames(opened);
        placementsRef.current = names;
        setPlacements(names);
        settingsRef.current = dto.croquis;
        const start: Session = { settings: dto.croquis, location: dto.location, states };
        firstStates.current = states;
        setSession(start);
        setSearch((current) => current || address || dto.address);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "No se pudo cargar la ubicación.");
      });
    return () => {
      cancelled = true;
    };
    // The address only seeds the search box the first time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuationId]);

  useEffect(() => {
    if (!googleMaps.apiKey) return;
    const fail = (problem: string) => {
      setMapProblem(problem);
      setMode("failed");
    };
    loadGoogleMaps(googleMaps.apiKey, googleMaps.nonce, () => fail("Google rechazó la llave del navegador")).then(
      () => setMode((current) => (current === "loading" ? "google" : current)),
      () => fail("no se pudo cargar Google Maps"),
    );
  }, [googleMaps.apiKey, googleMaps.nonce]);

  const subject = data?.location?.point ?? null;
  const settings = data?.croquis ?? DEFAULT_CROQUIS_SETTINGS;
  /** The settings as last changed, so changes made one right after another (or from a toast's «Deshacer») build on each other. */
  useEffect(() => {
    if (data) settingsRef.current = settings;
  }, [data, settings]);
  /** The images, markers and their way to a draft, as they are now, for what saves a moment later. */
  const imagesRef = useRef({ imageIds, markers });
  useEffect(() => {
    imagesRef.current = { imageIds, markers };
  });
  // V7.1-22: the map of comparables has its streets too, as the croquis.
  const withStreets = captures.length > 0;
  const comparables = useMemo<readonly ComparablePin[]>(() => data?.comparables ?? [], [data]);
  /** The comparables each croquis of this opening carries, as its boxes were left (video 8.16). */
  const choiceOf = (kind: CroquisKind, from = settings): ComparablesChoice => comparablesChoice(kind, from, { id: imageIds[kind], generated: markers[kind]?.comparables });
  const pinsOf = (kind: CroquisKind) => pinsOfChoice(comparables, choiceOf(kind));
  // The map shows the pins of the croquis it frames, exactly the ones it will print.
  const activeChoice = choiceOf(active);
  const activeChoiceKey = activeChoice.on ? `on:${activeChoice.markets.join()}` : "off";
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the choice by its content: it is a new object on every render
  const shownPins = useMemo(() => pinsOfChoice(comparables, activeChoice), [comparables, activeChoiceKey]);
  /**
   * The frame of each croquis: the one it was generated with, else the
   * valuation's. FAL-10: the map of comparables still on its default frame
   * takes the one that shows every comparable.
   */
  const frameOf = (kind: CroquisKind) => {
    return openingFrame(kind, frames[kind], settings, subject, comparables);
  };

  const report = (error: unknown, fallback: string) => {
    if (error instanceof SessionExpiredError) toast.error("Tu sesión expiró. Inicia sesión en otra pestaña y vuelve a intentarlo.");
    else toast.error(error instanceof Error && error.message ? error.message : fallback);
  };

  // MAP-01: the pin and the settings used to save in two requests at once, and the second could carry the old pin.
  // They now go one after the other, and only the last answer replaces what the panel shows: an earlier one would undo a change still on its way.
  const pendingSaves = useRef(0);
  const save = useCallback(
    (input: Parameters<typeof api.valuations.location.save>[1]) => {
      pendingSaves.current += 1;
      const saving = saveQueue.then(async () => {
        try {
          const saved = await api.valuations.location.save(valuationId, input);
          // The croquis settings stay as they are on screen: the answer is what was sent, and a name or a letrero still being typed or dragged is newer.
          if (pendingSaves.current === 1) setData({ ...saved, croquis: settingsRef.current });
        } catch (error) {
          report(error, "No se pudo guardar la ubicación.");
        } finally {
          pendingSaves.current -= 1;
        }
      });
      saveQueue = saving;
      return saving;
    },
    [valuationId],
  );

  const placeSubject = (point: LatLon, source: "busqueda" | "pin", foundAddress: string | null, recenter: boolean, approximate = false, street?: string) => {
    const place = { point, address: foundAddress, source, ...(approximate ? { approximate } : {}), ...(street ? { street } : {}) };
    setData((current) => (current ? { ...current, location: { ...place, updatedAt: new Date().toISOString() } } : current));
    if (recenter) {
      // A new place: every croquis of this opening centers on it, at the zoom it had, and the map shows the one it frames.
      const centered = Object.fromEntries(shown.map((kind) => [kind, { offset: [0, 0] as LatLon, zoom: frameOf(kind).zoom }])) as Partial<Record<CroquisKind, CroquisFrame>>;
      setFrames((current) => ({ ...current, ...centered }));
      // Another place: the streets highlighted were the other one's. Its front street comes when its streets arrive, and no other.
      const clean = reseededHighlights({ front: null, paint: new Map() }, null, "elsewhere");
      updateSettings(withFrames({ ...settingsRef.current, streets: { ...settingsRef.current.streets, front: clean.front, streets: streetsFromPaint(clean.paint) } }, centered));
      framing.current = true;
      moveMapTo(centered[active] ?? frameOf(active), point);
    } else if (framing.current && mode === "google") {
      // The pin moved under the box: the box stays where it is on the map, so the frame keeps what the screen shows.
      changeFrame(active, frameFromView(liveView.current, point));
    }
    reseed.current = true;
    void save({ location: { ...place, point: [point[0], point[1]] } });
  };

  /** The pin on an address the search found. The streets he had highlighted were the other place's: they go, and its notice brings them back. */
  const placeFound = (found: GeocodingResult) => {
    const before = settingsRef.current.streets.streets;
    placeSubject(found.point, "busqueda", found.address, true, found.approximate, found.street);
    toast.success(`Pin colocado en ${found.address}`, {
      id: "croquis-pin-found",
      ...(before.length
        ? {
            description: before.length === 1 ? "Se quitó la calle resaltada del lugar anterior." : `Se quitaron las ${before.length} calles resaltadas del lugar anterior.`,
            duration: 10_000,
            action: { label: "Deshacer", onClick: () => updateSettings({ streets: { ...settingsRef.current.streets, streets: before } }) },
          }
        : {}),
    });
  };

  /** The pin dragged on the map; a drag he did not mean is undone from its notice (video 9.6, 10:00 and 11:41). */
  const moveSubjectPin = (point: LatLon) => {
    const before = data?.location ?? null;
    placeSubject(point, "pin", null, false);
    if (!before) return;
    toast("Pin del inmueble movido", {
      id: "croquis-pin-moved",
      description: "Las calles que resaltaste se quedan como estaban.",
      duration: 10_000,
      action: { label: "Deshacer", onClick: () => placeSubject(before.point, before.source, before.address ?? null, false, before.approximate, before.street) },
    });
  };

  /** The settings with these frames: each kind's, where the next croquis of it starts, and the drafts of the croquis already in the document. */
  const withFrames = (from: CroquisSettings, changed: Partial<Record<CroquisKind, CroquisFrame>>): CroquisSettings => {
    let next = { ...from, ...changed };
    for (const [kind, frame] of Object.entries(changed) as [CroquisKind, CroquisFrame][]) {
      const id = imagesRef.current.imageIds[kind];
      if (id) next = { ...next, ...withDraft(next, id, { frame: { offset: [frame.offset[0], frame.offset[1]], zoom: frame.zoom } }) };
    }
    return next;
  };
  /** The same with the names of the croquis whose names changed. */
  const withLabels = (from: CroquisSettings, kinds: Iterable<CroquisKind>): CroquisSettings => {
    let next = from;
    for (const kind of kinds) {
      const labels = placementsRef.current[kind] ?? [];
      next = { ...next, labels: { ...next.labels, [kind]: labels } };
      const id = imagesRef.current.imageIds[kind];
      if (id) next = { ...next, ...withDraft(next, id, { labels }) };
    }
    return next;
  };
  /** An image of before this date does not say what it was drawn with: it is how the croquis opened, kept the first time something changes. */
  const withBases = (from: CroquisSettings): CroquisSettings => {
    let next = from;
    for (const { kind } of CROQUIS_KINDS) {
      const { imageIds: ids, markers: marks } = imagesRef.current;
      const id = ids[kind];
      const opened = firstStates.current[kind];
      if (!id || !opened || marks[kind]?.drawn || next.drafts[id]?.base) continue;
      next = { ...next, ...withDraft(next, id, { base: { frame: marks[kind]?.frame ?? opened.frame, parts: opened.parts } }) };
    }
    return next;
  };
  const updateSettings = (patch: Partial<CroquisSettings>) => {
    const next = withBases({ ...settingsRef.current, ...patch });
    settingsRef.current = next;
    setData((current) => (current ? { ...current, croquis: next } : current));
    void save({ croquis: next });
  };

  // The streets around the pin, through the server; cached there by rounded coordinates, so only a move beyond the cell asks again.
  const subjectKey = subject ? `${subject[0].toFixed(3)},${subject[1].toFixed(3)}` : "";
  useEffect(() => {
    if (!subject || !withStreets) return;
    let cancelled = false;
    api.maps
      .streets(subject)
      .then((dto) => {
        if (!cancelled) setLoaded({ key: subjectKey, ways: dto.ways, problem: dto.ways.length ? null : "OpenStreetMap no tiene calles con nombre en esta zona.", failed: false });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoaded({ key: subjectKey, ways: [], problem: error instanceof Error && error.message ? error.message : "No se pudieron obtener las calles.", failed: true });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjectKey, withStreets, streetsAttempt]);
  /* The streets of what the map shows (video 8.5, 4:01): an avenue far from the pin can be painted too. */
  const [viewStreets, setViewStreets] = useState<{ box: ViewBounds; rank: number; names: string; ways: readonly StreetWay[] } | null>(null);
  const viewStreetsRef = useRef(viewStreets);
  const viewRequest = useRef("");
  const viewTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (viewTimer.current !== null) window.clearTimeout(viewTimer.current);
  }, []);
  /** The highlighted streets come whole in the view's answer, whatever their class, so the map shows them as the croquis prints them. */
  const highlightedNamesRef = useRef<string[]>([]);
  const loadViewStreets = (bounds: ViewBounds, zoom: number) => {
    if (!withStreets) return;
    if (viewTimer.current !== null) window.clearTimeout(viewTimer.current);
    viewTimer.current = window.setTimeout(() => {
      viewTimer.current = null;
      const rank = viewStreetMaxRank(zoom);
      const highlighted = highlightedNamesRef.current;
      const names = highlighted.join("|");
      const current = viewStreetsRef.current;
      if (current && current.rank >= rank && current.names === names && boxContains(current.box, bounds)) return;
      const box = viewStreetsBox(bounds);
      const key = `${box.flat().join(",")}|${rank}|${names}`;
      if (viewRequest.current === key) return;
      viewRequest.current = key;
      api.maps.streetsInView(bounds, zoom, highlighted).then(
        (dto) => {
          if (viewRequest.current !== key) return;
          viewStreetsRef.current = { box, rank, names, ways: dto.ways };
          setViewStreets(viewStreetsRef.current);
        },
        // The streets around the pin are still there; the next move of the map asks again.
        () => {
          if (viewRequest.current === key) viewRequest.current = "";
        },
      );
    }, VIEW_STREETS_DELAY_MS);
  };
  const aroundStreets = loaded.key === subjectKey ? loaded.ways : NO_STREETS;
  const osmStreets = useMemo(() => (viewStreets ? mergedStreetWays(aroundStreets, viewStreets.ways) : aroundStreets), [aroundStreets, viewStreets]);
  // FAL-35: the subject's street with the address's spelling, everywhere the generator shows it, as the server draws it.
  const savedAddress = data?.address ?? "";
  const streetRename = useMemo(() => preferredStreetName(new Set(osmStreets.map((way) => way.n)), savedAddress), [osmStreets, savedAddress]);
  const streets = useMemo(() => renamedWays(osmStreets, streetRename), [osmStreets, streetRename]);
  const highlights = useMemo(() => renamedHighlights(unifiedHighlights(settings.streets, osmStreets), streetRename), [settings.streets, osmStreets, streetRename]);
  const updateHighlights = (patch: Partial<StreetHighlights>) => updateSettings({ streets: { ...highlights, ...patch } });
  // A street painted (or the pin's front street) loads whole in the view the next time the map stops, or now.
  const highlightedNames = useMemo(() => [...new Set([...(highlights.front ? [highlights.front] : []), ...highlights.streets.map((street) => street.name)])].sort(), [highlights]);
  const highlightedKey = highlightedNames.join("|");
  useEffect(() => {
    highlightedNamesRef.current = highlightedNames;
    const view = liveView.current as MapView & { bounds?: ViewBounds };
    if (view.bounds) loadViewStreets(view.bounds, view.zoom);
    // The names, not the list's identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightedKey]);
  const streetsLoading = Boolean(subject) && loaded.key !== subjectKey;
  const streetsStatus = !subject ? null : streetsLoading ? "Buscando las calles alrededor del inmueble…" : loaded.problem;
  const streetsFailed = !streetsLoading && loaded.failed;
  const retryStreets = () => {
    setLoaded({ key: "", ways: [], problem: null, failed: false });
    setStreetsAttempt((attempt) => attempt + 1);
  };

  // MAP-04: without streets loaded a click on a street did nothing at all; now it says why.
  const onMapClick = () => {
    if (draftRef.current) return;
    if (!canEdit || !withStreets || !subject || streets.length) return;
    if (streetsLoading) toast("Las calles todavía se están cargando; espera unos segundos para marcarlas.");
    else if (streetsFailed) toast.warning("No hay calles cargadas para marcar.", { description: loaded.problem ?? undefined, action: { label: "Reintentar", onClick: retryStreets } });
    else toast("No hay calles con nombre alrededor de este punto para marcar.");
  };

  // The pin moved (or was never detected): its front street comes from the streets around it, once they arrived. No other street is proposed.
  useEffect(() => {
    if (!subject || !streets.length || !canEdit || loaded.key !== subjectKey) return;
    if (!reseed.current && highlights.front !== null) return;
    reseed.current = false;
    const next = reseededHighlights({ front: highlights.front, paint: paintFromStreets(highlights.streets) }, frontStreet(subject, streets, data?.location?.approximate, foundStreet(data?.location)), "moved");
    // Nothing to say (a city searched has no front street): no save on every opening.
    if (next.front === highlights.front && next.paint.size === highlights.streets.length) return;
    updateHighlights({ front: next.front, streets: streetsFromPaint(next.paint) });
    // Runs when the streets arrive or the pin moves within the streets already loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streets, subject]);

  const highlightedItems = useMemo(
    () => (withStreets ? highlightedWays({ front: highlights.front, paint: paintFromStreets(highlights.streets) }, highlights.styles, streets) : []),
    [withStreets, highlights, streets],
  );
  /** What each croquis prints of the streets and the free lines' names, at its frame: the same pure function the server draws with. */
  const croquisOf = (kind: CroquisKind, around: LatLon, frame = frameOf(kind)) => {
    const center = frameCenter(frame, around);
    const pins = pinsOf(kind);
    const legend = croquisLegendPlacement(center, frame.zoom, pins, settings.northArrow.corner, around, settings.subjectLegend);
    const drawn = croquisStreets(kind, center, frame.zoom, highlights, withStreets ? streets : NO_STREETS, around, {
      placements: placements[kind],
      pins: pinsInFrame(center, frame.zoom, pins).map((pin) => pin.point),
      legend: legend?.box ?? null,
      lines: settings.lines,
      corner: settings.northArrow.corner,
    });
    return { frame, center, streets: drawn, legend };
  };
  // The names on the map are the ones the framed croquis prints: there, at that size and that angle (video 8.16).
  const framed = subject ? croquisOf(active, subject) : null;
  const labels = framed ? printedLabels(framed.center, framed.frame.zoom, framed.streets.labels) : [];
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  /** Every selection counts, also of the same name: after each one the arrows are the name's, not the map's. */
  const [labelSelections, setLabelSelections] = useState(0);
  const selected = labels.find((label) => label.name === selectedLabel) ?? null;
  /** «Ver como se imprime»: the OpenStreetMap base of the frame on the map, with the legend, the credit and the north where the image has them. */
  const [asPrinted, setAsPrinted] = useState(false);

  // FAL-35: the names placed by hand save with the valuation's settings, a moment after the last move.
  const labelsSaveTimer = useRef<number | null>(null);
  const changedLabels = useRef(new Set<CroquisKind>());
  const changePlacements = (patch: CroquisLabelPlacements) => {
    for (const kind of Object.keys(patch) as CroquisKind[]) changedLabels.current.add(kind);
    const next = { ...placementsRef.current, ...patch };
    placementsRef.current = next;
    setPlacements(next);
    if (!canEdit) return;
    if (labelsSaveTimer.current !== null) window.clearTimeout(labelsSaveTimer.current);
    labelsSaveTimer.current = window.setTimeout(() => {
      labelsSaveTimer.current = null;
      const changed = [...changedLabels.current];
      changedLabels.current.clear();
      updateSettings(withLabels(settingsRef.current, changed));
    }, LABELS_SAVE_DELAY_MS);
  };
  /** A name moved or turned on the map, in the croquis the map frames; the other croquis of the opening keeps its own. */
  const placeLabel = (label: PrintedLabel, patch: { point?: LatLon; angle?: number }) => changePlacements({ [active]: withPlacedLabel(placementsRef.current[active] ?? [], label, patch) });
  const nudgeLabel = (label: PrintedLabel, dx: number, dy: number) => {
    if (!framed) return;
    const at = imagePixel(framed.center, framed.frame.zoom, label.at);
    placeLabel(label, { point: pointAtPixel(framed.center, framed.frame.zoom, at.x + dx, at.y + dy) });
  };
  const followStreet = (name: string) => changePlacements({ [active]: (placementsRef.current[active] ?? []).filter((item) => item.name !== name) });
  const followAll = () => {
    const kind = active;
    const before = placementsRef.current[kind] ?? [];
    changePlacements({ [kind]: [] });
    toast(`Los letreros de ${croquisKind(kind).title.toLowerCase()} siguen su calle`, { action: { label: "Deshacer", onClick: () => changePlacements({ [kind]: before }) } });
  };
  const placedNames = new Set((placements[active] ?? []).map((item) => item.name));

  const onStreetClick = (name: string) => {
    if (!canEdit) return;
    if (name === highlights.front) {
      toast(`${name} es la calle de frente: siempre se resalta`);
      return;
    }
    const before = highlights.streets;
    const next = paintStreet(paintFromStreets(before), name, category, highlights.front);
    updateHighlights({ streets: streetsFromPaint(next) });
    const painted = next.get(name);
    // One toast at a time, with the way back: a click he did not mean is undone in one more (video 9.6, 10:00).
    toast(painted ? `${name}: ${HIGHLIGHT_TITLES[painted].toLowerCase()}` : `${name}: ya no se resalta`, {
      id: "croquis-street-paint",
      action: { label: "Deshacer", onClick: () => updateSettings({ streets: { ...settingsRef.current.streets, streets: before } }) },
    });
  };
  const streetHint = (name: string) => (canEdit ? streetClickHint(name, { front: highlights.front, paint: paintFromStreets(highlights.streets) }, category) : null);

  /* «Trazo libre»: the line being drawn lives here until it is finished; the finished lines save with the settings. */
  const [draft, setDraftState] = useState<LatLon[] | null>(null);
  /** The same line, read by the map's double click right after its two clicks, before the panel renders again. */
  const draftRef = useRef<LatLon[] | null>(null);
  const setDraft = (next: LatLon[] | null) => {
    draftRef.current = next;
    setDraftState(next);
  };
  const [selectedLine, setSelectedLine] = useState<string | null>(null);
  const [lineStyle, setLineStyle] = useState<FreeLineStyle>(DEFAULT_FREE_LINE_STYLE);
  const freeLines = settings.lines;
  const updateLines = (next: FreeLine[]) => updateSettings({ lines: next });
  const sameVertexMeters = () => metersPerPixel(liveView.current.zoom, liveView.current.center[0]) * SAME_VERTEX_PIXELS;

  const startLine = () => {
    if (!canEdit) return;
    setSelectedLine(null);
    setDraft([]);
  };
  const addLinePoint = (point: LatLon) => {
    if (draftRef.current) setDraft(addDraftPoint(draftRef.current, point, sameVertexMeters()));
  };
  const undoLinePoint = () => {
    if (draftRef.current) setDraft(undoDraftPoint(draftRef.current));
  };
  const cancelLine = () => setDraft(null);
  const finishLine = () => {
    const current = draftRef.current;
    if (!current) return;
    const lines = settingsRef.current.lines;
    const id = newFreeLineId(lines);
    const next = finishFreeLine(lines, current, lineStyle, id, sameVertexMeters());
    if (!next) {
      toast("Un trazo necesita al menos dos puntos distintos; sigue tocando el mapa o pulsa «Cancelar».");
      return;
    }
    updateLines(next);
    setDraft(null);
    setSelectedLine(id);
    toast.success(`Trazo ${next.length} agregado`, { description: "Arrastra sus puntos para ajustarlo, o cambia su color y grosor." });
  };
  const removeLine = (id: string) => {
    const lines = settingsRef.current.lines;
    const index = lines.findIndex((line) => line.id === id);
    if (index < 0) return;
    const removed = lines[index];
    updateLines(withoutLine(lines, id));
    if (selectedLine === id) setSelectedLine(null);
    toast(`Trazo ${index + 1} quitado`, {
      action: {
        label: "Deshacer",
        onClick: () => {
          const current = settingsRef.current.lines.filter((line) => line.id !== removed.id);
          updateLines([...current.slice(0, index), removed, ...current.slice(index)]);
        },
      },
    });
  };

  /** The name of a line shows at once on the map; it saves a moment after the last key. */
  const lineNameTimer = useRef<number | null>(null);
  const renameLine = (id: string, name: string) => {
    const next = withLineName(settingsRef.current.lines, id, name);
    settingsRef.current = { ...settingsRef.current, lines: next };
    setData((current) => (current ? { ...current, croquis: settingsRef.current } : current));
    if (lineNameTimer.current !== null) window.clearTimeout(lineNameTimer.current);
    lineNameTimer.current = window.setTimeout(() => {
      lineNameTimer.current = null;
      void save({ croquis: settingsRef.current });
    }, LINE_NAME_SAVE_DELAY_MS);
  };

  // Enter finishes the line being drawn, Esc cancels it (and not the window), Retroceso takes its last vertex back.
  const drawing = draft !== null;
  const keyActions = useRef({ finishLine, cancelLine, undoLinePoint });
  useEffect(() => {
    keyActions.current = { finishLine, cancelLine, undoLinePoint };
  });
  useEffect(() => {
    if (!drawing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target?.closest("input, textarea, select, [contenteditable='true']"));
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        keyActions.current.cancelLine();
      } else if (event.key === "Enter" && !typing && !target?.closest("button")) {
        event.preventDefault();
        keyActions.current.finishLine();
      } else if (event.key === "Backspace" && !typing) {
        event.preventDefault();
        keyActions.current.undoLinePoint();
      }
    };
    // Capture on the window runs before the dialog's own Esc, which would close the generator.
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [drawing]);

  const removeStreet = (name: string) => updateHighlights({ streets: highlights.streets.filter((street) => street.name !== name) });
  /** «Quitar todas»: a croquis of before 15 dic 2026 opens with the streets that were proposed then; one click leaves the front street alone. */
  const removeAllStreets = () => {
    const before = highlights.streets;
    updateHighlights({ streets: [] });
    toast(`Se quitaron las ${before.length} calles pintadas`, {
      id: "croquis-street-paint",
      action: { label: "Deshacer", onClick: () => updateSettings({ streets: { ...settingsRef.current.streets, streets: before } }) },
    });
  };

  const onSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    const query = search.trim();
    if (!query || searching) return;
    setSearching(true);
    setResults([]);
    try {
      const found = await api.maps.geocode(query);
      if (!found.length) toast("No se encontró esa dirección. Prueba con la colonia y el municipio, o arrastra el pin.");
      else if (found.length === 1) {
        placeFound(found[0]);
      } else setResults(found);
    } catch (error) {
      report(error, "No se pudo buscar la dirección.");
    } finally {
      setSearching(false);
    }
  };

  /** Moves the map to a frame around this point; the map's report of that move is not taken as the appraiser framing. */
  const moveMapTo = (frame: CroquisFrame, around: LatLon) => {
    const center = frameCenter(frame, around);
    pendingMove.current = { center, zoom: frame.zoom, at: clock() };
    setView((v) => ({ center, zoom: frame.zoom, key: v.key + 1 }));
  };

  // The map opens on the frame of the croquis it frames, not on a zoom of its own (video 8.5, 11:03).
  useEffect(() => {
    if (framing.current || !data || !subject) return;
    framing.current = true;
    moveMapTo(frameOf(active), subject);
    // Once, when the pin first arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, subject]);

  /** «Encuadrar en el mapa»: the map shows this croquis' frame and from then on moves it. */
  const frameOnMap = (kind: CroquisKind) => {
    setActiveKind(kind);
    if (subject) moveMapTo(frameOf(kind), subject);
  };

  /** The frame of a croquis changes on the screen at once and saves a moment after the map stops: the next croquis of this kind starts from it. */
  const frameSaveTimer = useRef<number | null>(null);
  const pendingFrame = useRef<Partial<Record<CroquisKind, CroquisFrame>>>({});
  // Closing the generator right after a change (a name moved, a frame, a line's name) saves what was waiting for its moment.
  /** Stops what was waiting; the settings with it, or null when nothing was. */
  const takeWaiting = () => {
    const waiting = [labelsSaveTimer, frameSaveTimer, lineNameTimer].filter((timer) => timer.current !== null);
    for (const timer of waiting) {
      window.clearTimeout(timer.current!);
      timer.current = null;
    }
    if (!waiting.length) return null;
    const next = withBases(withLabels(withFrames(settingsRef.current, pendingFrame.current), changedLabels.current));
    pendingFrame.current = {};
    changedLabels.current.clear();
    settingsRef.current = next;
    return next;
  };
  const takeWaitingRef = useRef(takeWaiting);
  useEffect(() => {
    takeWaitingRef.current = takeWaiting;
  });
  useEffect(
    () => () => {
      const waiting = takeWaitingRef.current();
      if (waiting) void save({ croquis: waiting });
    },
    [save],
  );
  const changeFrame = (kind: CroquisKind, frame: CroquisFrame) => {
    setFrames((current) => ({ ...current, [kind]: frame }));
    if (!canEdit) return;
    if (frameSaveTimer.current !== null) window.clearTimeout(frameSaveTimer.current);
    pendingFrame.current = { ...pendingFrame.current, [kind]: frame };
    frameSaveTimer.current = window.setTimeout(() => {
      frameSaveTimer.current = null;
      const waiting = pendingFrame.current;
      pendingFrame.current = {};
      updateSettings(withFrames(settingsRef.current, waiting));
    }, FRAME_SAVE_DELAY_MS);
  };

  /** The map stopped: its box loads its streets, and where the appraiser left it is the frame of the croquis it frames. */
  const onViewChange = (next: MapView & { bounds?: ViewBounds }) => {
    liveView.current = next;
    if (next.bounds) loadViewStreets(next.bounds, next.zoom);
    const pending = pendingMove.current;
    if (pending) {
      // One map pixel at that zoom, in degrees: the map reports the center it was given within that.
      const pixel = 360 / (256 * 2 ** pending.zoom);
      const arrived = snapZoom(next.zoom) === pending.zoom && Math.abs(next.center[0] - pending.center[0]) <= pixel && Math.abs(next.center[1] - pending.center[1]) <= pixel;
      if (arrived || clock() - pending.at > 2000) pendingMove.current = null;
      if (arrived) return;
    }
    if (!framing.current || !subject || !canEdit) return;
    const frame = frameFromView(next, subject);
    if (!sameFrame(frame, frameOf(active))) changeFrame(active, frame);
    // Video 8.14: the wheel stops between steps; the map settles on the quarter the croquis is generated with, so the box shows exactly the image.
    if (Math.abs(next.zoom - frame.zoom) > 0.001) moveMapTo(frame, subject);
  };

  /** Video 8.14: a quarter of a zoom closer or farther for this croquis, without leaving its center; the map follows. */
  const nudgeZoom = (kind: CroquisKind, delta: number) => {
    if (!subject) return;
    const current = frameOf(kind);
    const frame = { ...current, zoom: Math.min(MAX_FRAME_ZOOM, Math.max(MIN_FRAME_ZOOM, snapZoom(current.zoom + delta))) };
    setActiveKind(kind);
    changeFrame(kind, frame);
    moveMapTo(frame, subject);
  };

  /** Video 9.6, 14:28: macro at 13.25 and micro at 15 on the subject, from where he adjusts; «Deshacer» returns the frames he had. */
  const proposeFrames = () => {
    if (!subject || !canEdit) return;
    const proposal = proposedFrames(shown);
    const kinds = Object.keys(proposal) as CroquisKind[];
    if (!kinds.length) return;
    const before = Object.fromEntries(kinds.map((kind) => [kind, frameOf(kind)])) as Partial<Record<CroquisKind, CroquisFrame>>;
    const apply = (frames: Partial<Record<CroquisKind, CroquisFrame>>) => {
      setFrames((current) => ({ ...current, ...frames }));
      updateSettings(withFrames(settingsRef.current, frames));
      const shown = frames[active] ?? frames[kinds[0]];
      if (!frames[active]) setActiveKind(kinds[0]);
      if (shown) moveMapTo(shown, subject);
    };
    apply(proposal);
    toast(`Encuadres propuestos: ${kinds.map((kind) => `${croquisKind(kind).title.toLowerCase()} zoom ${formatZoom(proposal[kind]!.zoom)}`).join(", ")}`, {
      description: "Ajusta el zoom de cada uno con − y + o moviendo el mapa.",
      action: { label: "Deshacer", onClick: () => apply(before) },
    });
  };

  /** FAL-10: the frame that shows the subject and every comparable, for this croquis; the map moves to it. */
  const fitComparables = (kind: CroquisKind) => {
    const pins = pinsOf(kind);
    if (!subject || !pins.length) return;
    const frame = comparablesFitFrame(subject, pins);
    setActiveKind(kind);
    setFrames((current) => ({ ...current, [kind]: frame }));
    updateSettings(withFrames(settingsRef.current, { [kind]: frame }));
    moveMapTo(frame, subject);
    toast(`Encuadre de ${croquisKind(kind).title.toLowerCase()} ajustado a ${pins.length === 1 ? "su comparable" : `los ${pins.length} comparables que lleva`} (zoom ${formatZoom(frame.zoom)})`);
  };

  const framesAlike = captures.includes("macro") && captures.includes("micro") && subject !== null && sameFraming(frameOf("macro"), frameOf("micro"), subject[0]);

  /** The croquis of this opening already generated, which the new ones replace. */
  const regenerated = captures.filter((kind) => markers[kind]);
  const applyToCroquis = () => {
    if (!subject || applying) return;
    const replacements = replacementsFor?.(captures) ?? {};
    if (Object.keys(replacements).length) setPendingReplace(replacements);
    else if (regenerated.length) setConfirmRegenerate(true);
    else void generateCroquis({});
  };

  /**
   * The names as the map shows them when «Generar» is pressed, the ones that
   * follow their street included: what is on the map is what prints (video 8.16).
   */
  const labelsAsShown = (kind: CroquisKind, frame: CroquisFrame): CroquisLabelPlacement[] => {
    const own = placements[kind] ?? [];
    if (!subject) return own;
    const shown = croquisOf(kind, subject, frame).streets.labels;
    const names = new Set(shown.map((label) => label.name));
    return [...shown.map(({ name, point, angle }) => ({ name, point, angle })), ...own.filter((item) => !names.has(item.name))].slice(0, MAX_LABEL_PLACEMENTS);
  };
  /** The next croquis (a new one, or «Generar otro croquis») starts with the comparables of this one. */
  const keepChoicesForNext = () => {
    if (!canEdit) return;
    updateSettings(captures.reduce((current, kind) => ({ ...current, ...withComparablesChoice(current, kind, choiceOf(kind, current)) }), settingsRef.current));
  };
  const changeChoice = (kind: CroquisKind, choice: ComparablesChoice) => updateSettings(withComparablesChoice(settingsRef.current, kind, choice, imageIds[kind]));

  const generateCroquis = async (replacements: Partial<Record<CroquisKind, ImageContent>>, options: { asNew?: boolean; kinds?: readonly CroquisKind[] } = {}) => {
    if (!subject || applying) return false;
    const kinds = options.kinds ?? captures;
    setApplying(true);
    setDone(null);
    // The croquis the map frames is exactly what the screen shows now, even if the map has not stopped yet (video 8.5, 11:03).
    const onScreen = framing.current && mode === "google" && !pendingMove.current ? frameFromView(liveView.current, subject) : null;
    try {
      // The server draws with the pin as it is saved.
      await saveQueue;
      const generated: GeneratedCroquis[] = [];
      const states: Session["states"] = {};
      const omitted: string[] = [];
      const outside: string[] = [];
      for (const kind of kinds) {
        const frame = generationFrame(kind, active, onScreen, frameOf(kind));
        const labelPlacements = placements[kind] ?? [];
        const choice = choiceOf(kind);
        const included = pinsOfChoice(comparables, choice);
        const { image, omittedStreets, omittedPins } = await api.valuations.croquis(valuationId, {
          kind,
          center: [...frameCenter(frame, subject)] as [number, number],
          zoom: frame.zoom,
          clean: settings.clean,
          northArrow: settings.northArrow,
          includeComparables: choice.on,
          streets: highlights,
          mapType: settings.mapType,
          labels: labelsAsShown(kind, frame),
          lines: settings.lines,
          markets: choice.markets,
          subjectLegend: settings.subjectLegend,
        });
        const parts = drawnParts({ ...settings, pins: included, subject });
        states[kind] = { frame, labels: labelPlacements, parts };
        generated.push({ kind, src: image.url, marker: { kind, frame, ...(labelPlacements.length ? { labels: labelPlacements } : {}), comparables: choice, drawn: parts } });
        if (omittedStreets.length) omitted.push(`${croquisKind(kind).title}: ${omittedStreets.join(", ")}`);
        // The same pins the server left out, named with their market: each market numbers its own from C-1.
        if (omittedPins.length) outside.push(`${croquisKind(kind).title}: ${omittedPins.length} de ${included.length} (${pinsByMarketText(pinsOutsideFrame(frameCenter(frame, subject), frame.zoom, included))})`);
      }
      keepChoicesForNext();
      const missing = onGenerated(generated, replacements, options);
      // The drafts of the images that take the new picture are what it was drawn with: until the document is saved they are the newer ones.
      if (!options.asNew) {
        updateSettings(
          generated.reduce((current, { kind, marker }) => {
            const id = imageIds[kind];
            return id ? { ...current, ...withDraft(current, id, { frame: marker.frame && { offset: [marker.frame.offset[0], marker.frame.offset[1]], zoom: marker.frame.zoom }, labels: marker.labels ?? [], comparables: marker.comparables }) } : current;
          }, settingsRef.current),
        );
      }
      setSession((current) => ({ settings: settingsRef.current, location: data?.location ?? null, states: { ...current?.states, ...states } }));
      const placed = generated.filter((item) => !missing.includes(item.kind));
      const replaced = placed.filter((item) => replacements[item.kind]);
      const titles = (items: readonly { kind: CroquisKind }[]) => items.map((item) => croquisKind(item.kind).title).join(" y ");
      if (onScreen) changeFrame(active, onScreen);
      if (placed.length) {
        const how = replaced.length || (regenerated.length && !options.asNew) ? "reemplazó al anterior en" : options.asNew ? "agregado junto al anterior en" : "colocado en";
        setDone(`${titles(placed)}: ${how} ${destination}.`);
      }
      if (replaced.length) {
        toast.success(`${titles(replaced)}: reemplazó la imagen que estaba en la sección`, {
          description: "Guarda el avalúo para conservarlo. «Deshacer» (o Ctrl+Z) devuelve la imagen anterior.",
          action: { label: "Deshacer", onClick: onUndo },
          duration: 12_000,
        });
      } else if (placed.length && regenerated.length && !options.asNew) {
        toast.success(`${titles(placed)}: reemplazó al que estaba en ${destination}`, {
          description: "Guarda el avalúo para conservarlo. «Deshacer» (o Ctrl+Z) devuelve el anterior.",
          action: { label: "Deshacer", onClick: onUndo },
          duration: 12_000,
        });
      } else if (placed.length) toast.success(`Croquis listo en ${destination}: ${titles(placed)}`, { description: "Guarda el avalúo para conservarlo en el documento." });
      if (missing.length) toast.warning(`${titles(missing.map((kind) => ({ kind })))}: su lugar ya no está en el documento, así que la imagen no se colocó.`);
      if (omitted.length) toast.warning("Algunas calles no cupieron en el croquis; quita las más lejanas o acerca el encuadre.", { description: omitted.join(" · ") });
      if (outside.length) {
        toast.warning("Algunos comparables quedaron fuera del encuadre y no salen en la imagen.", {
          description: `${outside.join(" · ")}. Pulsa «Encuadrar los comparables» o aleja el mapa hasta que queden dentro del recuadro.`,
          duration: 12_000,
        });
      }
      if (placed.length && isScreenOnlyMapType(settings.mapType)) toast.info("El croquis se guardó con el mapa de calles", { description: SATELLITE_NOTICE, duration: 12_000 });
      return placed.length === generated.length;
    } catch (error) {
      report(error, "No se pudo generar el croquis.");
      return false;
    } finally {
      setApplying(false);
    }
  };

  /* What each croquis of this opening has that its image does not (30 nov 2026). */
  const stateOf = (kind: CroquisKind): CroquisState => ({
    frame: frameOf(kind),
    labels: placements[kind] ?? [],
    parts: drawnParts({ ...settings, pins: pinsOf(kind), subject }),
  });
  /** What its image was drawn with; null when it has none. */
  const imageStateOf = (kind: CroquisKind): CroquisState | null => {
    const marker = markers[kind];
    const id = imageIds[kind];
    const opened = session?.states[kind];
    if (!marker || !id || !opened) return null;
    const base = settings.drafts[id]?.base;
    return { frame: marker.frame ?? base?.frame ?? opened.frame, labels: marker.labels ?? [], parts: marker.drawn ?? base?.parts ?? opened.parts };
  };
  const pending: PendingCroquis[] = canEdit && subject
    ? captures.flatMap((kind) => {
        const image = imageStateOf(kind);
        const items = image ? pendingItems(stateOf(kind), image) : [];
        return items.length ? [{ kind, items }] : [];
      })
    : [];
  const pendingKinds = pending.map((item) => item.kind);
  /** The ones changed since it opened (or since the last «Generar»): closing asks about those; what was already pending only shows. */
  const changedNow = pending.filter(({ kind }) => {
    const opened = session?.states[kind];
    return opened && pendingItems(stateOf(kind), opened).length > 0;
  });
  const canDiscard = changedNow.length > 0 || pending.some(({ items }) => items.some(isOwnItem));

  useEffect(() => {
    registerCloseGuard(() => {
      if (applying) {
        toast("El croquis se está generando; espera un momento para cerrar.");
        return false;
      }
      if (!changedNow.length) return true;
      setAskClose(true);
      return false;
    });
    return () => registerCloseGuard(null);
  });
  /** «Generar ahora» of the question on closing: the croquis with changes, then the window closes. */
  const generatePendingAndClose = async () => {
    if (await generateCroquis({}, { kinds: pendingKinds })) onDone();
  };

  /**
   * «Descartar cambios»: the frame, the names and the comparables of the
   * pending croquis go back to their image's; what they share with the rest
   * of the valuation (streets, lines, north, pin), to how it was on opening.
   * «Deshacer» brings the changes back.
   */
  const discardChanges = (close: boolean) => {
    if (!session || !data) return;
    takeWaiting();
    const before = settingsRef.current;
    const beforeLocation = data.location;
    let next: CroquisSettings = { ...session.settings, clean: before.clean, mapType: before.mapType, drafts: before.drafts };
    for (const kind of pendingKinds) {
      const image = imageStateOf(kind);
      const id = imageIds[kind];
      if (!image || !id) continue;
      const comparables = markers[kind]?.comparables ?? comparablesChoice(kind, session.settings, {});
      next = { ...next, ...withDraft(next, id, { frame: { offset: [image.frame.offset[0], image.frame.offset[1]], zoom: image.frame.zoom }, labels: [...image.labels], comparables }) };
    }
    const locationInput = (location: SubjectLocationDto["location"]) => location && { point: [location.point[0], location.point[1]] as [number, number], address: location.address, source: location.source, ...(location.approximate ? { approximate: true } : {}), ...(location.street ? { street: location.street } : {}) };
    const movedPin = JSON.stringify(session.location?.point) !== JSON.stringify(beforeLocation?.point);
    const saved = save({ croquis: next, ...(movedPin ? { location: locationInput(session.location) } : {}) });
    if (close) onDone();
    else void saved.then(onRestored);
    toast("Cambios descartados", {
      description: `${pendingKinds.map((kind) => croquisKind(kind).title).join(" y ")} queda como en su imagen.`,
      action: {
        label: "Deshacer",
        onClick: () => void save({ croquis: before, ...(movedPin ? { location: locationInput(beforeLocation) } : {}) }).then(onRestored),
      },
      duration: 15_000,
    });
  };

  /**
   * Video 9.6, 12:00 to 13:50 («¿cuál es la diferencia entre cada uno?… no
   * hay que ser redundantes»): two ways out, both under the map's controls.
   * «Generar croquis de localización» puts the croquis in its place (asking
   * before replacing one); «Agregar como croquis nuevo», once there is one,
   * puts another beside it and keeps it. The notices only say what happened.
   */
  const addAsNew = canAddAsNew || done !== null;
  /** Marks or unmarks one proposal; the one marked shows on the map. At least one stays marked. */
  const chooseCroquis = (kind: CroquisKind, on: boolean) => {
    const next = on ? [...captures, kind] : captures.filter((item) => item !== kind);
    if (!next.length || !onCapturesChange) return;
    onCapturesChange(next);
    if (on) frameOnMap(kind);
  };

  if (!googleMaps.apiKey) {
    return (
      <div className="grid gap-2 p-6">
        <p className="text-sm text-muted-foreground">
          Los mapas no están configurados en este servidor (falta la llave de Google Maps). Mientras tanto, los croquis se agregan como imágenes, como
          cualquier otra.
        </p>
      </div>
    );
  }

  const replaceTitles = pendingReplace
    ? (Object.entries(pendingReplace) as [CroquisKind, ImageContent][]).map(([kind, image]) => `${croquisKind(kind).title} en lugar de «${image.title?.trim() || "la imagen subida"}»`)
    : [];
  const choice = isLocationOpening(captures) ? "location" : "comparables";

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row" data-croquis-generator="">
      <div className="relative isolate min-h-[45vh] flex-1 overflow-hidden bg-muted lg:min-h-0">
        {mode === "google" ? (
          <SubjectMap
            subject={subject}
            onSubjectMove={canEdit ? moveSubjectPin : undefined}
            clean={settings.clean}
            mapType={settings.mapType}
            pins={shownPins}
            streets={canEdit && withStreets && !drawing ? streets : NO_STREETS}
            highlights={highlightedItems}
            labels={labels}
            onLabelMove={canEdit && !drawing ? (label, point) => placeLabel(label, { point }) : undefined}
            onLabelTurn={(label, angle) => placeLabel(label, { angle })}
            onLabelSelect={(name) => {
              setSelectedLabel(name);
              setLabelSelections((count) => count + 1);
            }}
            selectedLabel={selectedLabel}
            base={
              asPrinted && framed
                ? {
                    url: croquisBaseUrl(framed.center, framed.frame.zoom),
                    bounds: [pointAtPixel(framed.center, framed.frame.zoom, 0, STATIC_MAP_SIZE.height), pointAtPixel(framed.center, framed.frame.zoom, STATIC_MAP_SIZE.width, 0)],
                  }
                : null
            }
            onStreetClick={onStreetClick}
            streetHint={streetHint}
            onMapClick={onMapClick}
            freeLines={freeLines}
            draft={draft}
            draftStyle={lineStyle}
            selectedLineId={selectedLine}
            onDrawPoint={addLinePoint}
            onDrawFinish={finishLine}
            onLineSelect={setSelectedLine}
            onLinePointsChange={canEdit ? (id, points) => updateLines(withLinePoints(settingsRef.current.lines, id, points)) : undefined}
            view={view}
            onViewChange={onViewChange}
            className="absolute inset-0 h-full w-full"
          />
        ) : mode === "loading" ? (
          mapLoading()
        ) : (
          <div className="flex h-full min-h-[45vh] items-center justify-center p-6 text-center" role="status">
            <p className="max-w-md text-sm text-muted-foreground">
              El mapa no se pudo mostrar ({mapProblem}). Revisa la llave y sus restricciones en Google Cloud (docs/OPERACION.md, sección 7). Los letreros y la
              configuración de la derecha siguen disponibles.
            </p>
          </div>
        )}
        {mode === "google" ? <ScreenOnlyMapNotice mapType={settings.mapType} /> : null}
        {mode === "google" && !(asPrinted && subject) ? <NorthArrow {...settings.northArrow} size={56} /> : null}
        {mode === "google" && selected && canEdit && !drawing ? (
          <CroquisLabelToolbar
            label={selected}
            focusKey={labelSelections}
            placed={placedNames.has(selected.name)}
            onAngle={(angle) => placeLabel(selected, { angle })}
            onNudge={(dx, dy) => nudgeLabel(selected, dx, dy)}
            onFollowStreet={() => followStreet(selected.name)}
            onClose={() => setSelectedLabel(null)}
          />
        ) : null}
        {mode === "google" && subject ? (
          // The image of the croquis the map frames, at its size in map pixels: what is inside is what prints.
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-1/2 z-[1] -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-dashed border-primary"
            style={{ width: STATIC_MAP_SIZE.width, height: STATIC_MAP_SIZE.height, boxShadow: `${isScreenOnlyMapType(settings.mapType) ? FRAME_HALO : ""}0 0 0 200vmax color-mix(in oklab, var(--foreground) 16%, transparent)` }}
            data-croquis-frame-box={active}
          >
            {asPrinted && framed ? (
              <div className="absolute -inset-0.5" data-croquis-as-printed="">
                {/* Our own SVG, the same the server composes over the stored image. */}
                {framed.legend ? (
                  <div className="absolute inset-0" dangerouslySetInnerHTML={{ __html: legendOverlaySvg(framed.legend.entries, framed.legend.corner, 1) }} />
                ) : null}
                <div className="absolute inset-0" dangerouslySetInnerHTML={{ __html: attributionSvg(settings.northArrow.corner, 1) }} />
                <div
                  className="absolute"
                  style={{ left: northArrowBox(settings.northArrow.corner).x, top: northArrowBox(settings.northArrow.corner).y }}
                  dangerouslySetInnerHTML={{ __html: northArrowSvg(settings.northArrow.style, NORTH_ARROW_HEIGHT) }}
                />
              </div>
            ) : null}
            {/* Above the box: inside it covered the names that print there. */}
            <span className="absolute -top-8 -left-0.5 rounded-sm bg-background/90 px-2 py-0.5 text-[13px] font-semibold text-foreground tabular-nums">
              {croquisKind(active).title} · zoom {formatZoom(frameOf(active).zoom)}
            </span>
          </div>
        ) : null}
      </div>

      {/* Only the controls scroll; what is said about the croquis and «Generar» stay below, in a space of fixed height. On a phone everything scrolls. */}
      <div className="flex min-h-0 flex-col overflow-y-auto border-t bg-muted/60 lg:w-[480px] lg:shrink-0 lg:overflow-hidden lg:border-t-0 lg:border-l dark:bg-muted/40">
        <div className="relative grid content-start gap-3 p-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto" data-croquis-controls="">
          <p className="text-xs text-muted-foreground">
            Se coloca en <span className="font-medium text-foreground">{destination}</span>.
          </p>
          {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}

          {onCapturesChange && offersComparables ? (
            <div className="grid gap-1">
              <Label htmlFor={`${valuationId}-croquis-choice`} className="text-xs text-muted-foreground">
                Qué croquis
              </Label>
              <NativeSelect
                id={`${valuationId}-croquis-choice`}
                value={choice}
                disabled={applying}
                onChange={(event) => onCapturesChange(CROQUIS_CHOICES.find((item) => item.key === event.target.value)?.kinds ?? LOCATION_CROQUIS)}
              >
                {CROQUIS_CHOICES.map((item) => (
                  <NativeSelectOption key={item.key} value={item.key}>
                    {item.title}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          ) : null}

          <form className="relative grid gap-1" onSubmit={onSearch}>
            <Label htmlFor={`${valuationId}-address-search`} className="text-xs text-muted-foreground">
              Buscar dirección
            </Label>
            <div className="flex gap-2">
              <Input
                id={`${valuationId}-address-search`}
                placeholder="Calle y número, colonia, municipio"
                value={search}
                disabled={!canEdit}
                onChange={(event) => setSearch(event.target.value)}
              />
              <Button type="submit" variant="outline" disabled={!canEdit || searching || !search.trim()}>
                {searching ? "Buscando…" : "Buscar"}
              </Button>
            </div>
            {results.length ? (
              <ul className="absolute inset-x-0 top-full z-10 mt-1 grid gap-1 rounded-md border bg-background p-1 text-sm shadow-md" aria-label="Direcciones encontradas">
                {results.map((result) => (
                  <li key={`${result.point[0]},${result.point[1]}`}>
                    <button
                      type="button"
                      className="w-full rounded px-2 py-1 text-left hover:bg-muted"
                      onClick={() => {
                        setResults([]);
                        placeFound(result);
                      }}
                    >
                      {result.address}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </form>

          <dl className="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-0.5 text-[13px]">
            <dt className="text-muted-foreground">Coordenadas</dt>
            <dd className="font-mono text-xs tabular-nums">{subject ? `${subject[0].toFixed(6)}, ${subject[1].toFixed(6)}` : data ? "Sin ubicar" : "Cargando…"}</dd>
            <dt className="text-muted-foreground">Encontrado en</dt>
            {/* Two lines, always: the address of a pin just moved arrives later. */}
            <dd className="line-clamp-2 min-h-[2lh] text-xs [overflow-wrap:anywhere]" title={data?.location?.address || undefined}>
              {data?.location?.address || "—"}
            </dd>
          </dl>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
            <span className="inline-flex items-center gap-1.5">
              <Label htmlFor={`${valuationId}-map-type`} className="text-xs text-muted-foreground">
                Vista en pantalla
              </Label>
              <NativeSelect id={`${valuationId}-map-type`} size="sm" value={settings.mapType} disabled={!canEdit} onChange={(event) => updateSettings({ mapType: event.target.value as MapType })}>
                {MAP_TYPES.map((type) => (
                  <NativeSelectOption key={type.key} value={type.key}>
                    {type.title}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </span>
            <Label className="font-normal">
              <Checkbox checked={settings.clean} disabled={!canEdit || settings.mapType !== "roadmap"} onCheckedChange={(on) => updateSettings({ clean: on === true })} /> Mapa limpio
            </Label>
            <Label className="font-normal" title="Muestra en el recuadro el mapa de OpenStreetMap con el que se guarda el croquis">
              <Checkbox checked={asPrinted} disabled={!subject || mode !== "google"} onCheckedChange={(on) => setAsPrinted(on === true)} /> Ver como se imprime
            </Label>
            <ComparableMarketsChoice
              kinds={captures}
              comparables={comparables}
              choiceOf={choiceOf}
              subjectLegend={settings.subjectLegend}
              disabled={!canEdit}
              onChoiceChange={changeChoice}
              onSubjectLegendChange={(subjectLegend) => updateSettings({ subjectLegend })}
            />
            <span className="inline-flex items-center gap-1.5">
              <Label htmlFor={`${valuationId}-north-style`} className="text-xs text-muted-foreground">
                Norte
              </Label>
              <NativeSelect
                id={`${valuationId}-north-style`}
                size="sm"
                value={settings.northArrow.style}
                disabled={!canEdit}
                onChange={(event) => updateSettings({ northArrow: { ...settings.northArrow, style: event.target.value as NorthArrowStyle } })}
              >
                {NORTH_ARROW_STYLES.map((style) => (
                  <NativeSelectOption key={style.key} value={style.key}>
                    {style.title}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <NativeSelect
                aria-label="Esquina del norte"
                size="sm"
                value={settings.northArrow.corner}
                disabled={!canEdit}
                onChange={(event) => updateSettings({ northArrow: { ...settings.northArrow, corner: event.target.value as MapCorner } })}
              >
                {MAP_CORNERS.map((corner) => (
                  <NativeSelectOption key={corner.key} value={corner.key}>
                    {corner.title}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </span>
          </div>

          <CroquisFramesSection
            rows={shown.map((kind) => {
              const frame = frameOf(kind);
              // FAL-10: the comparables this frame leaves out, said before generating.
              const pins = pinsOf(kind);
              return { kind, zoom: frame.zoom, included: pins.length, outside: subject ? pinsOutsideFrame(frameCenter(frame, subject), frame.zoom, pins) : [] };
            })}
            active={active}
            placed={subject !== null}
            mapReady={mode === "google"}
            canEdit={canEdit}
            withComparables={comparables.length > 0}
            alikeZoom={framesAlike ? frameOf("macro").zoom : null}
            onFrameOnMap={frameOnMap}
            onFitComparables={fitComparables}
            onNudgeZoom={nudgeZoom}
            onPropose={proposeFrames}
            chosen={shown.length > 1 ? captures : undefined}
            onChoose={shown.length > 1 && !applying ? chooseCroquis : undefined}
          />

          {withStreets ? (
            <StreetHighlightsPanel
              value={highlights}
              category={category}
              onCategoryChange={setCategory}
              onChange={updateHighlights}
              onRemove={removeStreet}
              onRemoveAll={removeAllStreets}
              status={streetsStatus}
              onRetry={streetsFailed ? retryStreets : undefined}
              disabled={!canEdit || !subject}
              attribution={OSM_ATTRIBUTION}
            />
          ) : null}

          <FreeLinesPanel
            lines={freeLines}
            draft={draft}
            nextStyle={lineStyle}
            selectedId={selectedLine}
            onStart={startLine}
            onUndoPoint={undoLinePoint}
            onFinish={finishLine}
            onCancel={cancelLine}
            onSelect={setSelectedLine}
            onNextStyleChange={(patch) => setLineStyle((current) => ({ ...current, ...patch }))}
            onLineStyleChange={(id, patch) => updateLines(withLineStyle(settingsRef.current.lines, id, patch))}
            onLineNameChange={renameLine}
            onRemove={removeLine}
            disabled={!canEdit || !subject || mode !== "google"}
          />

          {/* Video 8.16: on the map the names are moved and turned right there; the sketch stays only for when Google's map does not load. */}
          {subject && mode !== "failed" ? (
            <CroquisLabelsSection title={croquisKind(active).title} labels={labels} placed={placedNames.size} disabled={!canEdit} onFollowAll={followAll} />
          ) : null}
          {subject && mode === "failed"
            ? captures.map((kind) => {
                const croquis = croquisOf(kind, subject);
                return (
                  <CroquisLabelEditor
                    key={kind}
                    title={croquisKind(kind).title}
                    center={croquis.center}
                    zoom={croquis.frame.zoom}
                    subject={subject}
                    streets={croquis.streets}
                    placements={placements[kind] ?? []}
                    lines={freeLines}
                    disabled={!canEdit}
                    onChange={(next) => changePlacements({ [kind]: next })}
                  />
                );
              })
            : null}

          {shownPins.length ? (
            <ul className="grid gap-0.5 text-xs text-muted-foreground" aria-label="Comparables en el mapa">
              {shownPins.map((pin) => (
                <li key={pin.id} className="inline-flex items-center gap-1.5">
                  <span className="inline-block size-2.5 rounded-full" style={{ background: COMPARABLE_PIN_COLORS[pin.type] }} />
                  <span className="font-semibold text-foreground">{pin.label}</span> {COMPARABLE_TYPE_LABELS[pin.type]} · {pin.location}
                </li>
              ))}
            </ul>
          ) : comparables.length === 0 ? (
            <p className="text-xs text-muted-foreground">Ningún comparable del avalúo tiene coordenadas todavía; captúralas en su ficha para verlos en el mapa.</p>
          ) : null}
        </div>

        <div className="shrink-0 border-t bg-background px-4 pt-3">
          <CroquisStatusStrip>
            {pending.length ? (
              <PendingCroquisNotice pending={pending} disabled={!canEdit || applying} onDiscard={canDiscard ? () => discardChanges(false) : undefined} />
            ) : done ? (
              <CroquisDoneNotice message={done} />
            ) : (
              <p className="text-xs text-muted-foreground">
                {subject
                  ? "Cada croquis se dibuja con el mapa de OpenStreetMap (el de Google solo se ve aquí, en pantalla), se guarda como imagen del avalúo y se coloca en su lugar; después edítalo como cualquier imagen o vuelve a abrir este generador desde ella."
                  : "Ubica el inmueble (busca la dirección o arrastra el pin) para poder generar los croquis."}
              </p>
            )}
          </CroquisStatusStrip>
        </div>
        <div className="sticky bottom-0 grid shrink-0 gap-2 bg-background px-4 pt-2 pb-3 lg:static" data-croquis-actions="">
          <Button type="button" disabled={!canEdit || !subject || applying} onClick={applyToCroquis}>
            {applying ? "Generando…" : generateCroquisLabel(captures)}
          </Button>
          {/* Always in its place, so nothing under the mouse moves; until there is a croquis to keep it says so. */}
          <Button
            type="button"
            variant="outline"
            disabled={!addAsNew || !canEdit || !subject || applying}
            title={addAsNew ? "Genera otro croquis con lo que ves y lo pone junto al anterior, sin reemplazarlo" : "Disponible cuando ya hay un croquis generado aquí"}
            onClick={() => void generateCroquis({}, { asNew: true })}
          >
            Agregar como croquis nuevo
          </Button>
        </div>
      </div>

      <AlertDialog open={askClose} onOpenChange={setAskClose}>
        <AlertDialogContent data-croquis-close-dialog="">
          <AlertDialogHeader>
            <AlertDialogTitle>Hay cambios que aún no están en la imagen</AlertDialogTitle>
            <AlertDialogDescription>
              {changedNow.map(({ kind, items }) => `${croquisKind(kind).title}: ${pendingText(items)}`).join(". ")}. Si los conservas, al abrir otra vez el generador siguen
              como los dejaste. Si los descartas, el encuadre, los letreros y los comparables vuelven a los de la imagen, y las calles, los trazos, el norte y el pin, a como estaban al abrir.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-wrap">
            <AlertDialogCancel>Seguir editando</AlertDialogCancel>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setAskClose(false);
                discardChanges(true);
              }}
            >
              Descartar cambios
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAskClose(false);
                onDone();
              }}
            >
              Cerrar y conservar los cambios
            </Button>
            <AlertDialogAction
              onClick={() => {
                setAskClose(false);
                void generatePendingAndClose();
              }}
            >
              Generar ahora
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRegenerate} onOpenChange={setConfirmRegenerate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{captures[0] === "comparables" ? "¿Reemplazar el mapa de comparables actual?" : "¿Reemplazar el croquis actual?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {regenerated.map((kind) => croquisKind(kind).title).join(" y ")} ya está en {destination}. El nuevo toma su lugar con el mismo pie y tamaño; «Deshacer» (o
              Ctrl+Z) devuelve el anterior antes de guardar.
              {canAddAsNew ? " Si quieres conservarlo, agrega el nuevo junto a él." : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            {canAddAsNew ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setConfirmRegenerate(false);
                  void generateCroquis({}, { asNew: true });
                }}
              >
                Agregar como croquis nuevo
              </Button>
            ) : null}
            <AlertDialogAction
              onClick={() => {
                setConfirmRegenerate(false);
                void generateCroquis({});
              }}
            >
              Reemplazar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendingReplace !== null} onOpenChange={(open) => (open ? null : setPendingReplace(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Reemplazar la imagen actual?</AlertDialogTitle>
            <AlertDialogDescription>
              La sección ya tiene una imagen subida a mano. Puedes poner el mapa generado en su lugar ({replaceTitles.join("; ")}) o agregarlo junto a ella. Si la
              reemplazas, «Deshacer» la devuelve antes de guardar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPendingReplace(null);
                void generateCroquis({});
              }}
            >
              Agregar junto a ella
            </Button>
            <AlertDialogAction
              onClick={() => {
                const replacements = pendingReplace ?? {};
                setPendingReplace(null);
                void generateCroquis(replacements);
              }}
            >
              Reemplazar la imagen actual
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
