/**
 * A stand-in for the Maps JavaScript API, for the browser tests: the key only
 * answers to the production address, so on localhost Google refuses the map.
 * It keeps Google's shapes and rules for what the croquis generator uses
 * (Web Mercator, fractional zoom, pan with the mouse, wheel zoom, «idle»,
 * markers with icon, anchor, shape and drag, polylines, info windows,
 * overlay views) and draws them in the page, so the real component is driven
 * with the real mouse. The base is a plain grid: Google's own tiles, styles
 * and touch gestures are not tested here.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- it imitates an untyped browser global */
function stub() {
  const win = window as any;
  const listenersOf = new WeakMap<object, Map<string, Set<(event?: any) => void>>>();
  const on = (target: object, name: string, handler: (event?: any) => void) => {
    const all = listenersOf.get(target) ?? new Map();
    listenersOf.set(target, all);
    if (!all.has(name)) all.set(name, new Set());
    all.get(name).add(handler);
    return { remove: () => all.get(name).delete(handler) };
  };
  const fire = (target: object, name: string, event?: any) => {
    for (const handler of [...(listenersOf.get(target)?.get(name) ?? [])]) handler(event);
  };
  const has = (target: object, name: string) => Boolean(listenersOf.get(target)?.get(name)?.size);

  class LatLng {
    constructor(readonly a: number, readonly b: number) {}
    lat() { return this.a; }
    lng() { return this.b; }
  }
  const latLng = (value: any) => (value instanceof LatLng ? value : new LatLng(value.lat, value.lng));
  class Point { constructor(readonly x: number, readonly y: number) {} }
  class Size { constructor(readonly width: number, readonly height: number) {} }
  const world = (at: LatLng, zoom: number) => {
    const size = 256 * 2 ** zoom;
    const sin = Math.sin((at.lat() * Math.PI) / 180);
    return { x: ((at.lng() + 180) / 360) * size, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size };
  };
  const unworld = (x: number, y: number, zoom: number) => {
    const size = 256 * 2 ** zoom;
    return new LatLng((Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI, (x / size) * 360 - 180);
  };
  class Base {
    addListener(name: string, handler: (event?: any) => void) { return on(this, name, handler); }
  }

  class Map2 extends Base {
    center: LatLng;
    zoom: number;
    markers = new Set<any>();
    lines = new Set<any>();
    overlays = new Set<any>();
    panes: Record<string, HTMLElement> = {};
    svg: SVGSVGElement;
    idleTimer: any = null;
    options: any;
    constructor(readonly div: HTMLElement, options: any) {
      super();
      this.options = { ...options };
      this.center = latLng(options.center);
      this.zoom = options.zoom;
      Object.assign(div.style, { overflow: "hidden", touchAction: "none", userSelect: "none" });
      div.style.background = "repeating-linear-gradient(0deg,#e9ece6 0 39px,#d8ddd2 39px 40px)";
      for (const name of ["mapPane", "overlayLayer", "markerLayer", "floatPane"]) {
        const pane = document.createElement("div");
        Object.assign(pane.style, { position: "absolute", inset: "0", pointerEvents: "none" });
        pane.dataset.stubPane = name;
        div.appendChild(pane);
        this.panes[name] = pane;
      }
      this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      Object.assign(this.svg.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
      this.panes.overlayLayer.appendChild(this.svg);
      div.addEventListener("pointerdown", (event) => this.down(event));
      div.addEventListener("wheel", (event) => {
        event.preventDefault();
        const at = this.local(event);
        const before = this.toLatLng(at.x, at.y);
        this.zoom = Math.max(2, Math.min(21, this.zoom - event.deltaY / 400));
        const now = this.toPixel(before);
        const c = world(this.center, this.zoom);
        this.center = unworld(c.x + now.x - at.x, c.y + now.y - at.y, this.zoom);
        fire(this, "zoom_changed");
        this.changed();
      }, { passive: false });
      new ResizeObserver(() => this.changed()).observe(div);
      this.changed();
    }
    local(event: MouseEvent) {
      const rect = this.div.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }
    toPixel(at: LatLng) {
      const c = world(this.center, this.zoom);
      const p = world(at, this.zoom);
      return { x: this.div.clientWidth / 2 + p.x - c.x, y: this.div.clientHeight / 2 + p.y - c.y };
    }
    toLatLng(x: number, y: number) {
      const c = world(this.center, this.zoom);
      return unworld(c.x + x - this.div.clientWidth / 2, c.y + y - this.div.clientHeight / 2, this.zoom);
    }
    changed() {
      this.draw();
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => fire(this, "idle"), 60);
    }
    draw() {
      for (const marker of this.markers) marker.draw();
      for (const line of this.lines) line.draw();
      for (const overlay of this.overlays) overlay.draw?.();
    }
    down(event: PointerEvent) {
      if (event.button !== 0) return;
      const start = this.local(event);
      const marker = [...this.markers].filter((item) => item.hit(start)).sort((a, b) => (b.options.zIndex ?? 0) - (a.options.zIndex ?? 0))[0];
      const line = marker ? null : [...this.lines].filter((item) => item.hit(start)).sort((a, b) => (b.options.zIndex ?? 0) - (a.options.zIndex ?? 0))[0];
      let moved = false;
      let last = start;
      const origin = marker ? this.toPixel(marker.position) : null;
      const move = (next: PointerEvent) => {
        const at = this.local(next);
        if (!moved && Math.hypot(at.x - start.x, at.y - start.y) < 4) return;
        if (marker?.options.draggable) {
          if (!moved) fire(marker, "dragstart");
          marker.position = this.toLatLng(origin!.x + at.x - start.x, origin!.y + at.y - start.y);
          marker.draw();
          fire(marker, "drag");
        } else if (!marker) {
          const c = world(this.center, this.zoom);
          this.center = unworld(c.x - (at.x - last.x), c.y - (at.y - last.y), this.zoom);
          this.draw();
        }
        moved = true;
        last = at;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        if (moved && marker?.options.draggable) fire(marker, "dragend");
        else if (moved && !marker) this.changed();
        else if (!moved) {
          const payload = { latLng: this.toLatLng(start.x, start.y), stop: () => undefined };
          if (marker) fire(marker, "click", payload);
          else if (line) fire(line, "click", payload);
          else fire(this, "click", payload);
        }
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    }
    setOptions(options: any) { Object.assign(this.options, options); }
    setMapTypeId(type: string) { this.options.mapTypeId = type; }
    getCenter() { return this.center; }
    getZoom() { return this.zoom; }
    getBounds() {
      const sw = this.toLatLng(0, this.div.clientHeight);
      const ne = this.toLatLng(this.div.clientWidth, 0);
      return { getSouthWest: () => sw, getNorthEast: () => ne };
    }
    setCenter(value: any) { this.center = latLng(value); this.changed(); }
    setZoom(value: number) { this.zoom = value; fire(this, "zoom_changed"); this.changed(); }
  }

  class Marker extends Base {
    options: any;
    position: LatLng | undefined;
    map: Map2 | null = null;
    element = document.createElement("div");
    constructor(options: any) {
      super();
      this.options = { ...options };
      this.position = options.position ? latLng(options.position) : undefined;
      this.setMap(options.map ?? null);
    }
    setMap(map: Map2 | null) {
      this.map?.markers.delete(this);
      this.element.remove();
      this.map = map;
      if (!map) return;
      map.markers.add(this);
      map.panes.markerLayer.appendChild(this.element);
      this.draw();
    }
    getMap() { return this.map; }
    getPosition() { return this.position; }
    setPosition(value: any) { this.position = latLng(value); this.draw(); }
    setDraggable(value: boolean) { this.options.draggable = value; }
    setIcon(icon: any) { this.options.icon = icon; this.draw(); }
    setShape(shape: any) { this.options.shape = shape; }
    box() {
      const icon = this.options.icon ?? {};
      if (icon.url) return { width: icon.scaledSize.width, height: icon.scaledSize.height, ax: icon.anchor.x, ay: icon.anchor.y };
      const r = (icon.scale ?? 8) + (icon.strokeWeight ?? 0) / 2;
      return { width: r * 2, height: r * 2, ax: r, ay: r };
    }
    draw() {
      if (!this.map || !this.position) return;
      const at = this.map.toPixel(this.position);
      const { width, height, ax, ay } = this.box();
      const { icon = {}, label, title } = this.options;
      const css = { position: "absolute", left: `${at.x - ax}px`, top: `${at.y - ay}px`, width: `${width}px`, height: `${height}px`, zIndex: String(this.options.zIndex ?? 0) };
      Object.assign(this.element.style, css);
      this.element.dataset.stubMarker = title ?? "";
      let image = this.element.querySelector("img");
      if (icon.url) {
        if (!image) {
          image = document.createElement("img");
          Object.assign(image.style, { width: "100%", height: "100%", maxWidth: "none" });
          this.element.appendChild(image);
        }
        if (image.src !== icon.url) image.src = icon.url;
      } else {
        Object.assign(this.element.style, { borderRadius: "50%", background: icon.fillColor, border: `${icon.strokeWeight}px solid ${icon.strokeColor}`, boxSizing: "border-box" });
        this.element.textContent = "";
        if (label) {
          const text = document.createElement("span");
          text.textContent = label.text;
          text.className = label.className ?? "";
          Object.assign(text.style, { position: "absolute", left: "50%", top: "-9px", transform: "translate(-50%,-50%)" });
          this.element.appendChild(text);
        }
      }
    }
    hit(at: { x: number; y: number }) {
      if (!this.map || !this.position || this.options.clickable === false) return false;
      const pixel = this.map.toPixel(this.position);
      const { width, height, ax, ay } = this.box();
      const x = at.x - pixel.x + ax;
      const y = at.y - pixel.y + ay;
      const shape = this.options.shape;
      if (shape?.type === "circle") return Math.hypot(x - shape.coords[0], y - shape.coords[1]) <= shape.coords[2];
      if (shape?.type === "poly") {
        let inside = false;
        const c = shape.coords;
        for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) {
          if (c[i + 1] > y !== c[j + 1] > y && x < ((c[j] - c[i]) * (y - c[i + 1])) / (c[j + 1] - c[i + 1]) + c[i]) inside = !inside;
        }
        return inside;
      }
      return x >= 0 && y >= 0 && x <= width && y <= height;
    }
  }

  class Path extends Base {
    constructor(readonly points: LatLng[]) { super(); }
    getArray() { return this.points; }
    getLength() { return this.points.length; }
    removeAt(index: number) { this.points.splice(index, 1); fire(this, "remove_at"); }
  }
  class Polyline extends Base {
    options: any;
    path: Path;
    visible = true;
    element = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    map: Map2 | null = null;
    constructor(options: any) {
      super();
      this.options = { ...options };
      this.path = new Path((options.path ?? []).map(latLng));
      this.setMap(options.map ?? null);
    }
    setMap(map: Map2 | null) {
      this.map?.lines.delete(this);
      this.element.remove();
      this.map = map;
      if (!map) return;
      map.lines.add(this);
      map.svg.appendChild(this.element);
      this.draw();
    }
    getPath() { return this.path; }
    setPath(points: any[]) { this.path = new Path(points.map(latLng)); this.draw(); }
    setOptions(options: any) { Object.assign(this.options, options); this.draw(); }
    setVisible(visible: boolean) { this.visible = visible; this.draw(); }
    draw() {
      if (!this.map) return;
      this.element.setAttribute("points", this.path.points.map((point) => { const { x, y } = this.map!.toPixel(point); return `${x},${y}`; }).join(" "));
      const { strokeColor, strokeOpacity, strokeWeight } = this.options;
      for (const [name, value] of Object.entries({ fill: "none", stroke: strokeColor ?? "none", "stroke-opacity": strokeOpacity ?? 1, "stroke-width": strokeWeight ?? 1, "stroke-linecap": "round", visibility: this.visible ? "visible" : "hidden" })) this.element.setAttribute(name, String(value));
    }
    hit(at: { x: number; y: number }) {
      if (!this.map || !this.visible || this.options.clickable === false || !has(this, "click")) return false;
      const points = this.path.points.map((point) => this.map!.toPixel(point));
      return points.slice(1).some((b, index) => {
        const a = points[index];
        const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((at.x - a.x) * (b.x - a.x) + (at.y - a.y) * (b.y - a.y)) / length));
        return Math.hypot(at.x - a.x - t * (b.x - a.x), at.y - a.y - t * (b.y - a.y)) <= (this.options.strokeWeight ?? 1) / 2;
      });
    }
  }

  class InfoWindow extends Base {
    setContent() {}
    setPosition() {}
    open() {}
    close() {}
  }
  class OverlayView extends Base {
    map: Map2 | null = null;
    draw?: () => void;
    onAdd?: () => void;
    onRemove?: () => void;
    setMap(map: Map2 | null) {
      if (this.map) {
        this.map.overlays.delete(this);
        this.onRemove?.();
      }
      this.map = map;
      if (!map) return;
      map.overlays.add(this);
      this.onAdd?.();
      this.draw?.();
    }
    getPanes() { return this.map?.panes; }
    getProjection() { return { fromLatLngToDivPixel: (at: any) => this.map!.toPixel(latLng(at)) }; }
  }

  win.google = {
    maps: {
      Map: class extends Map2 {
        constructor(div: HTMLElement, options: any) {
          super(div, options);
          win.__stubMap = this;
        }
      },
      Marker, Polyline, InfoWindow, OverlayView, LatLng, Point, Size,
      SymbolPath: { CIRCLE: 0 },
      event: { clearInstanceListeners: (target: object) => listenersOf.delete(target) },
    },
  };
}

/** The script served in place of Google's; it calls the loader's callback, as Google's does. */
export function googleMapsStubScript(callback: string) {
  return `var __name = (value) => value; (${stub.toString()})(); window[${JSON.stringify(callback)}]?.();`;
}
