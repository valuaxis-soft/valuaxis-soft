"use client";

/// <reference types="google.maps" />

import { useCallback, useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

import { COMPARABLE_PIN_COLORS, STREET_LABEL_FONT_FAMILY, SUBJECT_PIN_COLOR, type ComparablePin, type PrintedLabel } from "../croquis";
import { FREE_LINE_OPACITY, type FreeLine, type FreeLineStyle } from "../free-lines";
import { detachFromMap } from "../google-maps-loader";
import { touchableRank, uprightAngle, type HighlightedWay } from "../highlights";
import { HANDLE_GAP, HANDLE_HIT, handleOffset, labelHit, type Offset } from "../label-hit";
import { CLEAN_MAP_STYLES, type MapType } from "../map-styles";
import { STATIC_MAP_SIZE, imagePixel, pointAtPixel } from "../static-map";
import type { StreetWay } from "../streets";
import type { ViewBounds } from "../streets-osm";
import type { LatLon } from "../types";

const NO_LINES: readonly FreeLine[] = [];

const toLatLng = (p: LatLon): google.maps.LatLngLiteral => ({ lat: p[0], lng: p[1] });

const SUBJECT_ICON = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="40" viewBox="0 0 30 40"><path d="M15 38C15 38 3 23 3 14a12 12 0 0 1 24 0c0 9-12 24-12 24z" fill="${SUBJECT_PIN_COLOR}" stroke="#fff" stroke-width="3"/><circle cx="15" cy="14" r="4" fill="#fff"/></svg>`,
)}`;

/** The number of a comparable beside its pin: a white chip, readable over any map. */
const PIN_LABEL_CLASS =
  "rounded-sm! border-0! bg-white/95! px-1! py-px! text-[11px]! leading-4! font-bold! text-[#12212f]! whitespace-nowrap! shadow-[0_0_0_1px_rgba(0,0,0,.18)]!";
const HANDLE_RADIUS = 6;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The point of the map some screen pixels away from another, and the pixels between two: the map is flat and north up (no tilt). */
const shifted = (from: LatLon, zoom: number, offset: { x: number; y: number }) => pointAtPixel(from, zoom, STATIC_MAP_SIZE.width / 2 + offset.x, STATIC_MAP_SIZE.height / 2 + offset.y);
const pixelsBetween = (from: LatLon, zoom: number, to: LatLon) => {
  const at = imagePixel(from, zoom, to);
  return { x: at.x - STATIC_MAP_SIZE.width / 2, y: at.y - STATIC_MAP_SIZE.height / 2 };
};

/**
 * A street name next to a highlighted street (or a free line's), as the
 * croquis prints it: the same band, size, place and angle (video 8.16: what
 * is on the map is what prints). Drawn as the marker's own icon so the band
 * can be grabbed and dragged (FAL-35: as a label of an invisible marker,
 * dragging it moved the map). `turning` is where the handle is while it is
 * dragged; the name itself never reads upside down. The handle and its stem
 * are only on the screen.
 */
function streetLabelIcon(label: PrintedLabel, look: { angle: number; turning?: number; handle: boolean; selected: boolean }): google.maps.Icon {
  const { width, height, fontSize } = label;
  const toward = look.turning ?? look.angle;
  const reach = width / 2 + HANDLE_GAP;
  const box = (angle: number, halfWidth: number) => ({
    x: Math.abs(halfWidth * Math.cos(radians(angle))) + Math.abs((height / 2) * Math.sin(radians(angle))),
    y: Math.abs(halfWidth * Math.sin(radians(angle))) + Math.abs((height / 2) * Math.cos(radians(angle))),
  });
  const half = box(look.angle, width / 2);
  const stem = box(toward, reach);
  const boxWidth = Math.ceil(Math.max(half.x, look.handle ? stem.x : 0)) * 2 + 6;
  const boxHeight = Math.ceil(Math.max(half.y, look.handle ? stem.y : 0)) * 2 + 6;
  const color = escapeHtml(label.color);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${boxWidth}" height="${boxHeight}" viewBox="${-boxWidth / 2} ${-boxHeight / 2} ${boxWidth} ${boxHeight}">` +
    `<g opacity="${label.inside ? 1 : 0.5}">` +
    (look.handle ? `<line x1="0" y1="0" x2="${reach}" y2="0" transform="rotate(${toward.toFixed(1)})" stroke="${color}" stroke-width="1.5"/>` : "") +
    `<g transform="rotate(${look.angle.toFixed(1)})">` +
    `<rect x="${-width / 2}" y="${-height / 2}" width="${width}" height="${height}" rx="${height / 2}" fill="#ffffff" fill-opacity="0.93" stroke="${color}" stroke-width="${look.selected ? 2.4 : 1.4}"${label.inside ? "" : ' stroke-dasharray="4 3"'}/>` +
    `<text x="0" y="${(fontSize * 0.36).toFixed(1)}" text-anchor="middle" font-family="${STREET_LABEL_FONT_FAMILY}" font-weight="700" font-size="${fontSize}" letter-spacing="0.2" fill="#1b2733">${escapeHtml(label.name)}</text>` +
    `</g></g></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    size: new google.maps.Size(boxWidth, boxHeight),
    scaledSize: new google.maps.Size(boxWidth, boxHeight),
    anchor: new google.maps.Point(boxWidth / 2, boxHeight / 2),
  };
}

/** Only the band is grabbed, not the square around a turned name. */
function streetLabelShape(label: PrintedLabel, icon: google.maps.Icon, angle: number): google.maps.MarkerShape {
  const cos = Math.cos(radians(angle));
  const sin = Math.sin(radians(angle));
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => [(dx * label.width) / 2, (dy * label.height) / 2]);
  return { type: "poly", coords: corners.flatMap(([x, y]) => [Math.round(icon.anchor!.x + x * cos - y * sin), Math.round(icon.anchor!.y + x * sin + y * cos)]) };
}

function turnHandleIcon(color: string): google.maps.Icon {
  const size = HANDLE_HIT * 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-HANDLE_HIT} ${-HANDLE_HIT} ${size} ${size}">` +
    `<circle r="${HANDLE_RADIUS}" fill="#ffffff" stroke="${escapeHtml(color)}" stroke-width="2.5"/></svg>`;
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    size: new google.maps.Size(size, size),
    scaledSize: new google.maps.Size(size, size),
    anchor: new google.maps.Point(HANDLE_HIT, HANDLE_HIT),
  };
}

/** The invisible, wide line that catches the click on a street. */
const HIT_LINE_COLOR = "#1f7ac2";

/** `styles` is mutable in the API's types; the rules themselves never change. */
const mapStyles = (clean: boolean) => (clean ? CLEAN_MAP_STYLES.map((rule) => ({ ...rule, stylers: [...rule.stylers] })) : null);

export interface MapView {
  center: LatLon;
  zoom: number;
}

export interface SubjectMapProps {
  /** The pin; null until the appraiser places it (the map then shows `view` alone). */
  subject: LatLon | null;
  /** The appraiser dragged the pin. Absent, the pin is fixed (a concluded valuation). */
  onSubjectMove?: (point: LatLon) => void;
  /** Base map without points of interest or businesses. */
  clean: boolean;
  /** Street map or satellite photo (V6.3-08). */
  mapType: MapType;
  /** Numbered pins of the comparables; empty when they are not included. */
  pins: readonly ComparablePin[];
  /** Etapa 2: the streets that can be touched to paint them; empty while they load or when the valuation is concluded. */
  streets: readonly StreetWay[];
  /** Streets to paint, already in drawing order. */
  highlights: readonly HighlightedWay[];
  /** Names next to the highlighted streets, as the croquis prints them; empty when hidden. */
  labels: readonly PrintedLabel[];
  /** FAL-35: a name was dragged to this point. Absent, the names stay put (a concluded valuation, or while drawing). */
  onLabelMove?: (label: PrintedLabel, point: LatLon) => void;
  /** Video 8.16: a name was turned with its round handle. */
  onLabelTurn?: (label: PrintedLabel, angle: number) => void;
  /** A click on a name (or moving or turning it) selects it; a click on the map, null. */
  onLabelSelect?: (name: string | null) => void;
  selectedLabel?: string | null;
  /** «Ver como se imprime»: the image of the base map the croquis is stored with, over this box of the map; null shows Google's alone. */
  base?: { url: string; bounds: ViewBounds } | null;
  onStreetClick?: (name: string) => void;
  /** Video 9.6, 10:38: what a click on this street will do («Clic: quitar»), said under its name in the note beside the mouse. */
  streetHint?: (name: string) => string | null;
  /** A click on the map that hit no street (nor a pin): the panel says why, when the streets did not load. */
  onMapClick?: () => void;
  /** «Trazo libre»: the lines drawn by hand, in the order they were drawn. */
  freeLines?: readonly FreeLine[];
  /** The line being drawn, vertex by vertex; null when not drawing. While drawing, a click on the map adds a vertex. */
  draft?: readonly LatLon[] | null;
  /** The color and width of the line being drawn. */
  draftStyle?: FreeLineStyle;
  /** The line whose vertices can be dragged. */
  selectedLineId?: string | null;
  onDrawPoint?: (point: LatLon) => void;
  /** A double click while drawing: the line is finished. */
  onDrawFinish?: () => void;
  /** A click on a line selects it; a click on the map, null. */
  onLineSelect?: (id: string | null) => void;
  /** A vertex of the selected line was dragged, added or removed. Absent, the lines cannot be changed (a concluded valuation). */
  onLinePointsChange?: (id: string, points: LatLon[]) => void;
  /** A new key moves the map to this center and zoom. */
  view: MapView & { key: number };
  /** The map reports where the user left it (the frame of the croquis it is framing) and the box it shows (the streets to load). */
  onViewChange: (view: MapView & { bounds?: ViewBounds }) => void;
  /** Height of the map; the expanded view fills the screen. */
  className?: string;
}

interface Parts {
  map: google.maps.Map;
  subject: google.maps.Marker;
  hover: HoverNote;
}

/**
 * The note that names the street or the comparable under the mouse (video
 * 9.6, 9:19 to 11:22: Google's bubble with its ✕ covered the street and the
 * pins under it and took their clicks, «el letrero debería ser únicamente
 * informativo, por un costado… que no estorbe»). Small, beside the mouse
 * and transparent to it: every click goes to what is under it.
 */
interface HoverNote {
  show: (name: string, detail?: string | null) => void;
  close: () => void;
}

/** How far from the mouse the note sits, in pixels: beside it, never under it. */
const NOTE_GAP = 14;

/**
 * Whose the mouse is (1 Dec 2026): the streets are hit by pixel, also under
 * the markers, and a marker that changes its look (the name just selected)
 * is a new image in the page, so the street under a name got its bubble and
 * could get its click. Taken from the pointer itself, not from the order of
 * Google's events.
 */
interface PointerGuard {
  /** Where the pointer is, from the center of the map. */
  at: Offset | null;
  /** The last press began on a name, its handle or a pin: its click is not for the streets nor the map. */
  pressOnMarker: boolean;
  /** Where the last press began; a press released farther than STILL from it moved the map and is not a click on a street (video 9.6, 10:00). */
  pressedAt: Offset | null;
  /** The pointer went farther than STILL from where the last press began. */
  dragged: boolean;
  /** Where that press was released: until the pointer really moves from there, no bubble opens. */
  quietFrom: Offset | null;
}

/** What a hand moves without meaning to, in pixels. */
const STILL = 4;

/** A name on the map with its handle (none when it cannot be moved). */
interface LabelMarkers {
  label: PrintedLabel;
  chip: google.maps.Marker;
  handle: google.maps.Marker | null;
  /** While it is dragged the map leaves it to the mouse. */
  dragging: boolean;
  /** The icon it shows: the same one is not set again. */
  drawn: string;
}

/**
 * The interactive map of the croquis panel: the subject's pin, the
 * comparables numbered, the highlighted streets with their names and the
 * clean base. Needs the Maps JavaScript API loaded.
 */
export function SubjectMap(props: SubjectMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const partsRef = useRef<Parts | null>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  const { subject, onSubjectMove, clean, mapType, pins, streets, highlights, labels, selectedLabel = null, base = null, view, freeLines = NO_LINES, draft = null, draftStyle, selectedLineId = null } = props;
  const labelMarkers = useRef(new Map<string, LabelMarkers>());
  const guard = useRef<PointerGuard>({ at: null, pressOnMarker: false, quietFrom: null, pressedAt: null, dragged: false });
  const noteRef = useRef<HTMLDivElement>(null);
  /** The street the note names: after a click it says at once what the next click does. */
  const noteStreet = useRef<string | null>(null);
  const { streetHint } = props;
  useEffect(() => {
    const name = noteStreet.current;
    if (name) partsRef.current?.hover.show(name, streetHint?.(name));
  }, [streetHint]);
  /** Takes away the tint and the bubble of the street under the mouse. */
  const leaveStreet = useRef<(() => void) | null>(null);
  const draggable = Boolean(onSubjectMove);
  const drawing = draft !== null;
  const linesEditable = Boolean(props.onLinePointsChange);
  const labelsMovable = Boolean(props.onLabelMove);

  /** Whether this point of the map is on a name that can be moved or on its handle (while drawing they cannot, and the click is the line's). */
  const overLabel = useCallback((at: Offset | null) => {
    const map = partsRef.current?.map;
    const center = map?.getCenter();
    const zoom = map?.getZoom();
    if (!at || !center || zoom === undefined) return false;
    return [...labelMarkers.current.values()].some(({ chip, handle, label, dragging }) => {
      const position = chip.getPosition();
      if (!handle || !position) return false;
      if (dragging) return true;
      const name = pixelsBetween([center.lat(), center.lng()], zoom, [position.lat(), position.lng()]);
      return labelHit({ x: at.x - name.x, y: at.y - name.y }, label);
    });
  }, []);
  /** A press that begins on this marker is the marker's: neither the streets nor the map answer its click. */
  const holdPress = useCallback((marker: google.maps.Marker) => {
    const hold = () => {
      const state = guard.current;
      state.pressOnMarker = true;
      state.quietFrom = state.at;
      leaveStreet.current?.();
    };
    for (const name of ["mousedown", "dragstart"]) marker.addListener(name, hold);
    // The street the mouse came from does not hear that it is now on the marker.
    marker.addListener("mouseover", () => leaveStreet.current?.());
  }, []);

  // Created once; the effects below run after this one in the same commit.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const pointerAt = (event: PointerEvent): Offset => {
      const rect = container.getBoundingClientRect();
      return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
    };
    // Captured on the container: before Google's own listeners, whatever it gives the press to.
    const onPointerDown = (event: PointerEvent) => {
      const at = pointerAt(event);
      const onLabel = overLabel(at);
      guard.current = { at, pressOnMarker: onLabel, quietFrom: onLabel ? at : null, pressedAt: at, dragged: false };
      if (onLabel) leaveStreet.current?.();
    };
    const onPointerMove = (event: PointerEvent) => {
      const state = guard.current;
      state.at = pointerAt(event);
      if (event.buttons && state.pressedAt && Math.hypot(state.at.x - state.pressedAt.x, state.at.y - state.pressedAt.y) > STILL) state.dragged = true;
      placeNote(container, state.at);
      // While it drags the marker nothing opens; once released, only when the pointer leaves that place.
      if (state.pressOnMarker && event.buttons) state.quietFrom = state.at;
      else if (state.quietFrom && Math.hypot(state.at.x - state.quietFrom.x, state.at.y - state.quietFrom.y) > STILL) state.quietFrom = null;
    };
    container.addEventListener("pointerdown", onPointerDown, { capture: true });
    // On the window: a drag may leave the map.
    window.addEventListener("pointermove", onPointerMove, { capture: true });
    const map = new google.maps.Map(container, {
      center: toLatLng(latest.current.view.center),
      zoom: latest.current.view.zoom,
      mapTypeControl: false,
      streetViewControl: false,
      // The panel's own «Ampliar» keeps the controls beside the map; Google's full screen would hide them.
      fullscreenControl: false,
      clickableIcons: false,
      // Video 8.14: frames between whole zooms; the panel snaps them to quarter steps.
      isFractionalZoomEnabled: true,
      // The satellite photo turns to 45° by itself when it is close: the frame and the names are the flat map's.
      tilt: 0,
      rotateControl: false,
      styles: mapStyles(latest.current.clean),
      mapTypeId: latest.current.mapType,
    });
    const marker = new google.maps.Marker({
      map: latest.current.subject ? map : null,
      position: latest.current.subject ? toLatLng(latest.current.subject) : undefined,
      draggable: Boolean(latest.current.onSubjectMove),
      title: "Inmueble sujeto",
      zIndex: 1000,
      icon: { url: SUBJECT_ICON, scaledSize: new google.maps.Size(30, 40), anchor: new google.maps.Point(15, 38) },
    });
    holdPress(marker);
    marker.addListener("dragend", () => {
      const position = marker.getPosition();
      if (position) latest.current.onSubjectMove?.([position.lat(), position.lng()]);
    });
    map.addListener("click", (event: google.maps.MapMouseEvent) => {
      if (guard.current.pressOnMarker) return;
      if (latest.current.draft) {
        if (event.latLng) latest.current.onDrawPoint?.([event.latLng.lat(), event.latLng.lng()]);
        return;
      }
      latest.current.onLineSelect?.(null);
      latest.current.onLabelSelect?.(null);
      latest.current.onMapClick?.();
    });
    map.addListener("dblclick", (event: google.maps.MapMouseEvent) => {
      if (!latest.current.draft) return;
      event.stop();
      latest.current.onDrawFinish?.();
    });
    map.addListener("idle", () => {
      const center = map.getCenter();
      const zoom = map.getZoom();
      const box = map.getBounds();
      const bounds: ViewBounds | undefined = box
        ? [
            [box.getSouthWest().lat(), box.getSouthWest().lng()],
            [box.getNorthEast().lat(), box.getNorthEast().lng()],
          ]
        : undefined;
      if (center && zoom !== undefined) latest.current.onViewChange({ center: [center.lat(), center.lng()], zoom, bounds });
    });
    const hover: HoverNote = {
      show: (name, detail) => {
        const note = noteRef.current;
        if (!note) return;
        const title = document.createElement("strong");
        title.dataset.croquisTipName = "";
        title.className = "block font-semibold";
        title.textContent = name;
        const parts: Node[] = [title];
        if (detail) {
          const line = document.createElement("span");
          line.className = "block text-muted-foreground";
          line.textContent = detail;
          parts.push(line);
        }
        note.replaceChildren(...parts);
        note.hidden = false;
        if (guard.current.at) placeNote(container, guard.current.at);
      },
      close: () => {
        if (noteRef.current) noteRef.current.hidden = true;
      },
    };
    partsRef.current = { map, subject: marker, hover };
    return () => {
      container.removeEventListener("pointerdown", onPointerDown, { capture: true });
      window.removeEventListener("pointermove", onPointerMove, { capture: true });
      partsRef.current = null;
      detachFromMap(() => {
        google.maps.event.clearInstanceListeners(map);
        google.maps.event.clearInstanceListeners(marker);
        marker.setMap(null);
      });
    };
  }, [holdPress, overLabel]);

  useEffect(() => {
    partsRef.current?.map.setOptions({ styles: mapStyles(clean) });
  }, [clean]);

  useEffect(() => {
    partsRef.current?.map.setMapTypeId(mapType);
  }, [mapType]);

  useEffect(() => {
    const parts = partsRef.current;
    if (!parts) return;
    const marker = parts.subject;
    if (!subject) {
      marker.setMap(null);
      return;
    }
    const position = marker.getPosition();
    if (position?.lat() !== subject[0] || position?.lng() !== subject[1]) marker.setPosition(toLatLng(subject));
    marker.setDraggable(draggable);
    if (!marker.getMap()) marker.setMap(parts.map);
  }, [subject, draggable]);

  useEffect(() => {
    const parts = partsRef.current;
    if (!parts) return;
    const markers = pins.map((pin) => {
      const color = COMPARABLE_PIN_COLORS[pin.type];
      const marker = new google.maps.Marker({
        map: parts.map,
        position: toLatLng(pin.point),
        title: `${pin.label} · ${pin.location}`,
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 8, fillColor: color, fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 2.5, labelOrigin: new google.maps.Point(0, -2.2) },
        label: { text: pin.label, className: PIN_LABEL_CLASS, color: "#12212f", fontSize: "11px", fontWeight: "700" },
        zIndex: 10,
      });
      holdPress(marker);
      marker.addListener("mouseover", () => {
        parts.hover.show(pin.label, pin.location);
      });
      marker.addListener("mouseout", () => parts.hover.close());
      return marker;
    });
    return () => {
      detachFromMap(() => {
        parts.hover.close();
        for (const marker of markers) {
          google.maps.event.clearInstanceListeners(marker);
          marker.setMap(null);
        }
      });
    };
  }, [pins, holdPress]);

  // Etapa 2: every named street can be touched to paint it; further out, only the classes that read there (`touchableRank`).
  useEffect(() => {
    const parts = partsRef.current;
    if (!parts || !streets.length) return;
    const lines = streets
      .filter((way) => way.n)
      .map((way) => {
        const line = new google.maps.Polyline({ map: parts.map, path: way.g.map(toLatLng), strokeOpacity: 0, strokeWeight: 14, strokeColor: HIT_LINE_COLOR, zIndex: 5 });
        let entered = false;
        const leave = () => {
          if (!entered) return;
          entered = false;
          leaveStreet.current = null;
          noteStreet.current = null;
          line.setOptions({ strokeOpacity: 0 });
          parts.hover.close();
        };
        const enter = () => {
          if (guard.current.quietFrom || overLabel(guard.current.at)) return leave();
          if (entered) return;
          leaveStreet.current?.();
          entered = true;
          leaveStreet.current = leave;
          noteStreet.current = way.n;
          line.setOptions({ strokeOpacity: 0.25 });
          parts.hover.show(way.n, latest.current.streetHint?.(way.n));
        };
        line.addListener("mouseover", enter);
        // Out of a name and over the same street, there is no second «mouseover».
        line.addListener("mousemove", enter);
        line.addListener("mouseout", leave);
        line.addListener("click", () => {
          // A press that moved the map is not a click on the street it ended on (video 9.6, 10:00: a street removed came back).
          if (guard.current.pressOnMarker || guard.current.dragged) return;
          latest.current.onStreetClick?.(way.n);
        });
        return { way, line };
      });
    const sync = () => {
      const rank = touchableRank(parts.map.getZoom() ?? 17);
      for (const { way, line } of lines) line.setVisible(way.r <= rank);
    };
    const listener = parts.map.addListener("zoom_changed", sync);
    sync();
    return () => {
      leaveStreet.current = null;
      detachFromMap(() => {
        listener.remove();
        parts.hover.close();
        for (const { line } of lines) {
          google.maps.event.clearInstanceListeners(line);
          line.setMap(null);
        }
      });
    };
  }, [streets, overLabel]);

  useEffect(() => {
    const parts = partsRef.current;
    if (!parts) return;
    const lines = highlights.map(
      ({ way, style }, index) =>
        new google.maps.Polyline({ map: parts.map, path: way.g.map(toLatLng), strokeColor: style.color, strokeWeight: style.weight, strokeOpacity: 0.9, clickable: false, zIndex: 2 + index / 1000 }),
    );
    return () => {
      detachFromMap(() => {
        for (const line of lines) line.setMap(null);
      });
    };
  }, [highlights]);

  /*
   * Each name is a marker drawn as its band (dragging it moves the name, not
   * the map) with a round handle that turns it (video 8.16). They are updated
   * in place: the streets of the view arriving, or the other names making
   * room, never take from the mouse the one it is dragging.
   */
  useEffect(() => {
    const parts = partsRef.current;
    if (!parts) return;
    const shown = labelMarkers.current;
    const remove = ({ chip, handle }: LabelMarkers) => {
      for (const marker of [chip, handle]) {
        if (!marker) continue;
        google.maps.event.clearInstanceListeners(marker);
        marker.setMap(null);
      }
    };
    const zoom = () => parts.map.getZoom() ?? latest.current.view.zoom;
    const pointOf = (marker: google.maps.Marker): LatLon | null => {
      const position = marker.getPosition();
      return position ? [position.lat(), position.lng()] : null;
    };
    const draw = (entry: LabelMarkers, angle: number, turning?: number) => {
      const icon = streetLabelIcon(entry.label, { angle, turning, handle: entry.handle !== null, selected: entry.label.name === latest.current.selectedLabel });
      if (entry.drawn === icon.url) return;
      entry.drawn = icon.url;
      entry.chip.setIcon(icon);
      entry.chip.setShape(streetLabelShape(entry.label, icon, angle));
    };
    const placeHandle = (entry: LabelMarkers) => {
      const at = pointOf(entry.chip);
      if (at) entry.handle?.setPosition(toLatLng(shifted(at, zoom(), handleOffset(entry.label, entry.label.angle))));
    };
    const create = (label: PrintedLabel): LabelMarkers => {
      const chip = new google.maps.Marker({
        map: parts.map,
        position: toLatLng(label.at),
        clickable: labelsMovable,
        draggable: labelsMovable,
        crossOnDrag: false,
        optimized: false,
        cursor: labelsMovable ? "move" : undefined,
        title: labelsMovable ? `${label.name}: arrástralo para acomodarlo y gíralo con su bolita` : label.name,
        zIndex: 8,
      });
      const handle = labelsMovable
        ? new google.maps.Marker({
            map: parts.map,
            draggable: true,
            crossOnDrag: false,
            optimized: false,
            cursor: "grab",
            title: `Girar «${label.name}»`,
            zIndex: 900,
            icon: turnHandleIcon(label.color),
            shape: { type: "circle", coords: [HANDLE_HIT, HANDLE_HIT, HANDLE_HIT] },
          })
        : null;
      const entry: LabelMarkers = { label, chip, handle, dragging: false, drawn: "" };
      if (labelsMovable) holdPress(chip);
      if (handle) holdPress(handle);
      const select = () => latest.current.onLabelSelect?.(entry.label.name);
      chip.addListener("click", select);
      chip.addListener("dragstart", () => {
        entry.dragging = true;
      });
      chip.addListener("drag", () => placeHandle(entry));
      chip.addListener("dragend", () => {
        entry.dragging = false;
        const point = pointOf(chip);
        if (point) latest.current.onLabelMove?.(entry.label, point);
        select();
      });
      if (handle) {
        const turned = () => {
          const at = pointOf(chip);
          const end = pointOf(handle);
          if (!at || !end) return null;
          const offset = pixelsBetween(at, zoom(), end);
          // On the center itself there is no direction to turn to.
          return Math.hypot(offset.x, offset.y) < 2 ? null : (Math.atan2(offset.y, offset.x) * 180) / Math.PI;
        };
        handle.addListener("click", select);
        handle.addListener("dragstart", () => {
          entry.dragging = true;
        });
        handle.addListener("drag", () => {
          const angle = turned();
          if (angle !== null) draw(entry, uprightAngle(angle), angle);
        });
        handle.addListener("dragend", () => {
          entry.dragging = false;
          const angle = uprightAngle(turned() ?? entry.label.angle);
          // Shown at once, and where its handle belongs when the angle did not change.
          draw(entry, angle);
          placeHandle(entry);
          latest.current.onLabelTurn?.(entry.label, angle);
          select();
        });
      }
      return entry;
    };
    const names = new Set(labels.map((label) => label.name));
    for (const [name, entry] of shown) {
      if (names.has(name) && (entry.handle !== null) === labelsMovable) continue;
      remove(entry);
      shown.delete(name);
    }
    for (const label of labels) {
      const entry = shown.get(label.name) ?? create(label);
      shown.set(label.name, entry);
      if (entry.dragging) continue;
      if (entry.label.color !== label.color) entry.handle?.setIcon(turnHandleIcon(label.color));
      entry.label = label;
      const at = pointOf(entry.chip);
      if (at?.[0] !== label.at[0] || at?.[1] !== label.at[1]) entry.chip.setPosition(toLatLng(label.at));
      draw(entry, label.angle);
      placeHandle(entry);
    }
    // A handle keeps its distance in pixels while the zoom changes.
    const listener = parts.map.addListener("zoom_changed", () => {
      for (const entry of shown.values()) if (!entry.dragging) placeHandle(entry);
    });
    return () => listener.remove();
  }, [labels, labelsMovable, selectedLabel, holdPress]);
  useEffect(() => {
    const shown = labelMarkers.current;
    return () => {
      detachFromMap(() => {
        for (const { chip, handle } of shown.values()) {
          for (const marker of [chip, handle]) {
            if (!marker) continue;
            google.maps.event.clearInstanceListeners(marker);
            marker.setMap(null);
          }
        }
      });
      shown.clear();
    };
  }, []);

  // «Ver como se imprime»: the OpenStreetMap base of the frame over Google's map, under the streets, the names and the pins.
  const baseUrl = base?.url ?? null;
  const baseBounds = base?.bounds;
  const baseKey = baseBounds?.flat().join(",");
  useEffect(() => {
    const parts = partsRef.current;
    if (!parts || !baseUrl || !baseBounds) return;
    const image = document.createElement("img");
    image.alt = "";
    image.decoding = "async";
    image.dataset.croquisBase = "";
    Object.assign(image.style, { position: "absolute", maxWidth: "none", pointerEvents: "none" });
    image.src = baseUrl;
    const overlay = new google.maps.OverlayView();
    overlay.onAdd = () => overlay.getPanes()?.mapPane.appendChild(image);
    overlay.draw = () => {
      const projection = overlay.getProjection();
      const [southWest, northEast] = baseBounds;
      const topLeft = projection?.fromLatLngToDivPixel(new google.maps.LatLng(northEast[0], southWest[1]));
      const bottomRight = projection?.fromLatLngToDivPixel(new google.maps.LatLng(southWest[0], northEast[1]));
      if (!topLeft || !bottomRight) return;
      Object.assign(image.style, { left: `${topLeft.x}px`, top: `${topLeft.y}px`, width: `${bottomRight.x - topLeft.x}px`, height: `${bottomRight.y - topLeft.y}px` });
    };
    overlay.onRemove = () => image.remove();
    overlay.setMap(parts.map);
    return () => detachFromMap(() => overlay.setMap(null));
    // The box by its numbers: the panel builds it on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl, baseKey]);

  // «Trazo libre»: while drawing, the cursor is a cross and a double click finishes the line instead of zooming.
  useEffect(() => {
    const map = partsRef.current?.map;
    if (!map) return;
    map.setOptions({ draggableCursor: drawing ? "crosshair" : null });
    if (drawing) {
      map.setOptions({ disableDoubleClickZoom: true });
      return;
    }
    // The double click that finished the line is still being handled: the zoom comes back a moment later, or it would zoom in.
    const timer = window.setTimeout(() => map.setOptions({ disableDoubleClickZoom: false }), 500);
    return () => window.clearTimeout(timer);
  }, [drawing]);

  // The lines drawn by hand, over the highlighted streets and under their names; the selected one shows its vertices to drag them.
  useEffect(() => {
    const parts = partsRef.current;
    if (!parts) return;
    const items = freeLines.map((line, index) => {
      const editable = !drawing && linesEditable && line.id === selectedLineId;
      const polyline = new google.maps.Polyline({
        map: parts.map,
        path: line.points.map(toLatLng),
        strokeColor: line.color,
        strokeWeight: line.weight,
        strokeOpacity: FREE_LINE_OPACITY,
        clickable: !drawing,
        editable,
        zIndex: 3 + index / 1000,
      });
      polyline.addListener("click", () => {
        if (!guard.current.pressOnMarker) latest.current.onLineSelect?.(line.id);
      });
      if (editable) {
        const path = polyline.getPath();
        const report = () => latest.current.onLinePointsChange?.(line.id, path.getArray().map((point) => [point.lat(), point.lng()] as LatLon));
        for (const name of ["set_at", "insert_at", "remove_at"]) path.addListener(name, report);
        // A right click (or a long press) on a vertex removes it, as long as the line keeps two.
        polyline.addListener("contextmenu", (event: google.maps.PolyMouseEvent) => {
          if (event.vertex !== undefined && path.getLength() > 2) path.removeAt(event.vertex);
        });
      }
      return polyline;
    });
    return () => {
      detachFromMap(() => {
        for (const polyline of items) {
          google.maps.event.clearInstanceListeners(polyline);
          google.maps.event.clearInstanceListeners(polyline.getPath());
          polyline.setMap(null);
        }
      });
    };
  }, [freeLines, drawing, selectedLineId, linesEditable]);

  // The line being drawn: its vertices, and a dashed piece from the last one to the cursor (none on a touch screen, which has no cursor).
  useEffect(() => {
    const parts = partsRef.current;
    if (!parts || !draft) return;
    const color = draftStyle?.color ?? HIT_LINE_COLOR;
    const weight = draftStyle?.weight ?? 4;
    const line = new google.maps.Polyline({ map: parts.map, path: draft.map(toLatLng), strokeColor: color, strokeWeight: weight, strokeOpacity: FREE_LINE_OPACITY, clickable: false, zIndex: 6 });
    const vertices = draft.map(
      (point) =>
        new google.maps.Marker({
          map: parts.map,
          position: toLatLng(point),
          clickable: false,
          zIndex: 7,
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: 4.5, fillColor: "#ffffff", fillOpacity: 1, strokeColor: color, strokeWeight: 2 },
        }),
    );
    const rubber = new google.maps.Polyline({
      map: parts.map,
      path: [],
      strokeOpacity: 0,
      clickable: false,
      zIndex: 6,
      icons: [{ icon: { path: "M 0,-1 0,1", strokeOpacity: 0.85, strokeColor: color, strokeWeight: Math.max(2, weight - 1), scale: 3 }, offset: "0", repeat: "14px" }],
    });
    const last = draft[draft.length - 1];
    const listener = parts.map.addListener("mousemove", (event: google.maps.MapMouseEvent) => {
      if (last && event.latLng) rubber.setPath([toLatLng(last), event.latLng]);
    });
    return () => {
      detachFromMap(() => {
        listener.remove();
        line.setMap(null);
        rubber.setMap(null);
        for (const vertex of vertices) vertex.setMap(null);
      });
    };
  }, [draft, draftStyle]);

  useEffect(() => {
    const map = partsRef.current?.map;
    if (!map) return;
    map.setCenter(toLatLng(view.center));
    map.setZoom(view.zoom);
  }, [view]);

  return (
    <div className={cn("relative", props.className ?? "h-[380px] w-full sm:h-[460px]")}>
      <div ref={containerRef} role="application" aria-label="Mapa de ubicación del inmueble" className="h-full w-full" />
      <div
        ref={noteRef}
        hidden
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 z-[3] max-w-60 rounded-sm border border-border/60 bg-background/80 px-1.5 py-0.5 text-[11px] leading-snug text-foreground shadow-xs"
        data-croquis-tip=""
      />
    </div>
  );
}

/** The note beside the pointer (`at`, from the center of the map), turned to the other side near the right or bottom edge. */
function placeNote(container: HTMLElement, at: Offset) {
  const note = container.parentElement?.querySelector<HTMLElement>("[data-croquis-tip]");
  if (!note || note.hidden) return;
  const width = container.clientWidth;
  const height = container.clientHeight;
  const x = at.x + width / 2;
  const y = at.y + height / 2;
  const left = x + NOTE_GAP + note.offsetWidth > width ? x - NOTE_GAP - note.offsetWidth : x + NOTE_GAP;
  const top = y + NOTE_GAP + note.offsetHeight > height ? y - NOTE_GAP - note.offsetHeight : y + NOTE_GAP;
  note.style.transform = `translate(${Math.max(0, left)}px, ${Math.max(0, top)}px)`;
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}
