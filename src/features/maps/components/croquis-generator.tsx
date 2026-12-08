"use client";

import { MapPinned } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { EditorConfigPanel } from "@/features/valuations/components/editor/editor-config-panel";
import { newId } from "@/features/valuations/components/workspace/model/content-factories";
import type { AppSection } from "@/features/valuations/model";
import { getCanonicalSectionKey } from "@/features/valuations/sections/section-registry";

import { croquisKind, type CroquisKind } from "../croquis";
import {
  croquisReplacements,
  croquisSectionKey,
  documentCroquis,
  findCroquisById,
  findCroquisImage,
  isLocationOpening,
  placeGeneratedCroquis,
  withChosenCroquis,
  type CroquisLocation,
  type CroquisTarget,
  type GeneratedCroquis,
} from "../croquis-document";
import type { CroquisImageMarker } from "../croquis-marker";
import { CroquisGeneratorBody, type GoogleMapsPageConfig } from "./location-panel";

interface CroquisGeneratorApi {
  /** «Agregar → Croquis de localización» of this block or subbloque. */
  openInsert: (at: CroquisLocation) => void;
  /** The generator of one croquis of the document («Croquis» on its image). */
  openImage: (imageId: string) => void;
  /** The section's own access (Croquis, Mapa de comparables). */
  openSection: (captures: readonly CroquisKind[]) => void;
}

const CroquisGeneratorContext = createContext<CroquisGeneratorApi | null>(null);

/** The generator of the editor; null outside it (a new valuation not saved yet, the template views). */
export function useCroquisGenerator() {
  return useContext(CroquisGeneratorContext);
}

/** "Terreno › Información del terreno › Medidas", as the appraiser reads where the croquis goes. */
function placeName(sections: readonly AppSection[], at: CroquisLocation) {
  const section = sections.find((item) => item.id === at.sectionId);
  const block = section?.blocks.find((item) => item.id === at.blockId);
  const apartado = at.apartadoId ? block?.apartados.find((item) => item.id === at.apartadoId) : undefined;
  return [section?.title, block?.title, apartado?.title].filter((part) => part?.trim()).join(" › ") || "el bloque";
}

/**
 * The croquis generator in its own window (V5.7-03): opened from
 * «Agregar → Croquis de localización» in any block or subbloque, from the
 * «Croquis» of a croquis image, or from the compact access of the Croquis
 * section and the annex. It places what it generates where it was opened
 * from, in one step of the editor's history.
 */
export function CroquisGeneratorProvider({
  valuationId,
  readOnly,
  googleMaps,
  address,
  sections,
  updateSections,
  onUndo,
  children,
}: {
  valuationId: string | null;
  readOnly: boolean;
  googleMaps: GoogleMapsPageConfig;
  address: string;
  sections: AppSection[];
  updateSections: (updater: (current: AppSection[]) => AppSection[]) => void;
  onUndo: () => void;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<CroquisTarget | null>(null);
  /** Each opening mounts the generator afresh, with the frames and names of what it opened. */
  const [opening, setOpening] = useState(0);
  /** Where the last croquis of this opening went: «Agregar como croquis nuevo» from a section adds the next one beside it. */
  const lastPlace = useRef<CroquisLocation | null>(null);

  const api = useMemo<CroquisGeneratorApi | null>(() => {
    if (!valuationId) return null;
    const open = (next: CroquisTarget) => {
      lastPlace.current = null;
      setOpening((count) => count + 1);
      setTarget(next);
    };
    return {
      openInsert: (at) => open({ mode: "insert", at, captures: ["macro", "micro"] }),
      openImage: (imageId) => open({ mode: "image", imageId }),
      openSection: (captures) => open({ mode: "section", captures }),
    };
  }, [valuationId]);

  const resolved = target ? resolveTarget(sections, target) : null;

  /** The generator's say before closing: false while it asks about changes that are not in the image. */
  const closeGuard = useRef<(() => boolean) | null>(null);
  const registerCloseGuard = useCallback((guard: (() => boolean) | null) => {
    closeGuard.current = guard;
  }, []);

  const onGenerated = (
    drawn: readonly GeneratedCroquis[],
    replacements: Partial<Record<CroquisKind, { id: string }>>,
    options: { asNew?: boolean } = {},
  ): CroquisKind[] => {
    if (!target) return drawn.map((item) => item.kind);
    const generated = drawn.map((item) => ({ ...item, id: newId() }));
    // «Agregar como croquis nuevo»: the croquis opened from an image goes beside it, and the image stays (video 8.5, 8:28).
    // From the section's access, beside its croquis (or the last one this opening placed): video 9.6, 12:00, one button for it instead of «Generar otro croquis».
    const sectionImage = options.asNew && target.mode === "section"
      ? Object.values(resolveTarget(sections, target)?.imageIds ?? {}).map((id) => findCroquisById(sections, id ?? "")).find(Boolean) ?? null
      : null;
    const found = options.asNew && target.mode === "image" ? findCroquisById(sections, target.imageId) : sectionImage;
    const besideLast = options.asNew && target.mode === "section" && !found && lastPlace.current ? lastPlace.current : null;
    const effective: CroquisTarget = options.asNew && target.mode === "inserted"
      ? { mode: "insert", at: target.at, captures: generated.map((item) => item.kind) }
      : found
      ? { mode: "insert", at: { sectionId: found.sectionId, blockId: found.blockId, ...(found.apartadoId ? { apartadoId: found.apartadoId } : {}) }, captures: generated.map((item) => item.kind) }
      : besideLast
      ? { mode: "insert", at: besideLast, captures: generated.map((item) => item.kind) }
      : target;
    const placed = placeGeneratedCroquis(sections, effective, generated, replacements);
    if (placed.sections) {
      updateSections((current) => placeGeneratedCroquis(current, effective, generated, replacements).sections ?? current);
      lastPlace.current = placed.at;
      if (effective.mode === "insert") {
        setTarget({ mode: "inserted", at: effective.at, captures: effective.captures, imageIds: Object.fromEntries(generated.map((item) => [item.kind, item.id])) });
      } else if (effective.mode === "inserted") {
        const again = generated.filter((item) => !findCroquisById(sections, effective.imageIds[item.kind] ?? ""));
        if (again.length) setTarget({ ...effective, imageIds: { ...effective.imageIds, ...Object.fromEntries(again.map((item) => [item.kind, item.id])) } });
      }
    }
    return placed.missing;
  };

  return (
    <CroquisGeneratorContext.Provider value={api}>
      {children}
      {/* A drag of the map released over a message or past the edge of the window is not a click outside: it closes with its X (or Esc). */}
      <Dialog open={Boolean(target && resolved)} disablePointerDismissal onOpenChange={(next) => (next || closeGuard.current?.() === false ? null : setTarget(null))}>
        <DialogContent
          className="flex h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none sm:p-0"
          data-croquis-dialog=""
        >
          <div className="border-b px-4 pt-5 pb-3 pr-12">
            <DialogTitle>Generador de croquis</DialogTitle>
            <DialogDescription>
              Ubica el inmueble, encuadra cada croquis, resalta calles y acomoda sus letreros; el croquis se guarda como imagen del avalúo, así el dictamen no
              depende de Google.
            </DialogDescription>
            {/* Video 8.14: why the satellite view cannot be the stored croquis, said once and always. */}
            <p className="mt-1 text-xs text-muted-foreground" data-satellite-why="">
              La vista satélite es solo para ver en pantalla: los términos de Google no permiten guardar sus imágenes, por eso el croquis guardado es siempre el
              mapa de OpenStreetMap.
            </p>
          </div>
          {target && resolved && valuationId ? (
            <CroquisGeneratorBody
              key={opening}
              valuationId={valuationId}
              readOnly={readOnly}
              googleMaps={googleMaps}
              address={address}
              captures={resolved.captures}
              onCapturesChange={
                isLocationOpening(resolved.captures) || target.mode === "insert"
                  ? (captures) => setTarget(isLocationOpening(captures) ? withChosenCroquis(sections, target, captures) : target.mode === "insert" ? { ...target, captures } : target)
                  : undefined
              }
              offersComparables={target.mode === "insert"}
              canAddAsNew={target.mode === "image" || target.mode === "inserted" || (target.mode === "section" && Object.keys(resolved.imageIds).length > 0)}
              markers={resolved.markers}
              imageIds={resolved.imageIds}
              destination={resolved.destination}
              onGenerated={onGenerated}
              replacementsFor={target.mode === "section" ? (kinds) => croquisReplacements(sections, kinds) : undefined}
              onUndo={onUndo}
              onDone={() => setTarget(null)}
              registerCloseGuard={registerCloseGuard}
              onRestored={() => setOpening((count) => count + 1)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </CroquisGeneratorContext.Provider>
  );
}

/** What an opening generates, with the markers of the croquis it generates again and where they go. */
function resolveTarget(sections: readonly AppSection[], target: CroquisTarget) {
  if (target.mode === "insert") return { captures: target.captures, markers: {}, imageIds: {}, destination: placeName(sections, target.at) };
  if (target.mode === "image") {
    const found = findCroquisById(sections, target.imageId);
    if (!found) return null;
    const marker = found.image.croquis;
    return {
      captures: [marker.kind] as const,
      markers: { [marker.kind]: marker } as Partial<Record<CroquisKind, CroquisImageMarker>>,
      imageIds: { [marker.kind]: found.image.id } as Partial<Record<CroquisKind, string>>,
      destination: `${placeName(sections, found)} (${found.image.title?.trim() || croquisKind(marker.kind).caption})`,
    };
  }
  if (target.mode === "inserted") {
    const found = target.captures.flatMap((kind) => {
      const image = findCroquisById(sections, target.imageIds[kind] ?? "")?.image;
      return image ? [[kind, image] as const] : [];
    });
    return {
      captures: target.captures,
      markers: Object.fromEntries(found.map(([kind, image]) => [kind, image.croquis])) as Partial<Record<CroquisKind, CroquisImageMarker>>,
      imageIds: Object.fromEntries(found.map(([kind, image]) => [kind, image.id])) as Partial<Record<CroquisKind, string>>,
      destination: placeName(sections, target.at),
    };
  }
  const markers: Partial<Record<CroquisKind, CroquisImageMarker>> = {};
  const imageIds: Partial<Record<CroquisKind, string>> = {};
  for (const kind of target.captures) {
    const image = findCroquisImage(sections, kind);
    if (!image?.croquis) continue;
    markers[kind] = image.croquis;
    imageIds[kind] = image.id;
  }
  const section = sections.find((item) => !item.removed && getCanonicalSectionKey(item.id) === croquisSectionKey(target.captures[0]));
  return { captures: target.captures, markers, imageIds, destination: section?.title ?? "su sección" };
}

/**
 * The compact access of the Croquis section and of the annex Mapa de
 * comparables, where the map used to sit at full width (V5.7-03): what the
 * section has and a button that opens the generator.
 */
export function CroquisSectionAccess({ captures, sections }: { captures: readonly CroquisKind[]; sections: readonly AppSection[] }) {
  const generator = useCroquisGenerator();
  const comparables = captures.includes("comparables");
  const elsewhere = documentCroquis(sections).filter((entry) => getCanonicalSectionKey(entry.sectionId) !== croquisSectionKey(captures[0])).length;
  const here = captures.filter((kind) => findCroquisImage(sections, kind));
  return (
    <EditorConfigPanel
      title={comparables ? "Mapa de comparables" : "Ubicación y croquis del inmueble"}
      description={
        comparables
          ? "El mapa de comparables toma el pin del inmueble sujeto y los comparables del avalúo que tienen coordenadas."
          : "El generador abre en su propia ventana. También puedes poner un croquis en cualquier bloque con «Agregar → Croquis de localización»."
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground" role="status">
          {here.length ? `En esta sección: ${here.map((kind) => croquisKind(kind).title.toLowerCase()).join(" y ")}.` : "Esta sección aún no tiene croquis generado."}
          {elsewhere ? ` Hay ${elsewhere} croquis más en otras secciones.` : ""}
        </p>
        <Button type="button" disabled={!generator} title={generator ? undefined : "Guarda el avalúo para generar croquis."} onClick={() => generator?.openSection(captures)}>
          <MapPinned data-icon="inline-start" />
          {comparables ? "Abrir generador del mapa de comparables" : "Abrir generador de croquis"}
        </Button>
      </div>
    </EditorConfigPanel>
  );
}
