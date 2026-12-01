import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";

import { captureEditorPlace, restoreEditorPlace } from "../model/editor-place";
import { rememberEditorPlace, rememberedEditorPlace } from "../model/editor-place-memory";

const EDITOR_ID = "valuation-form";
/** The panels of a section load their calculation: the place is looked for until it is there. */
const LOOK_EVERY_MS = 120;
const LOOK_FOR_MS = 4_000;

/**
 * Opening the dictamen or the memory takes the place down, and «Volver al
 * editor» (or the browser's Atrás, or F5) comes back to it: the same section
 * and the same concept (FAL-44).
 */
export function useEditorPlaceMemory({ valuationId, activeSectionId, sectionIds, openSection }: {
  valuationId: string | null;
  activeSectionId: string;
  sectionIds: readonly string[];
  openSection: (sectionId: string) => void;
}) {
  const ready = useRef(false);
  const remember = useEffectEvent(() => {
    if (!valuationId || !ready.current) return;
    const form = document.getElementById(EDITOR_ID);
    rememberEditorPlace({ valuationId, sectionId: activeSectionId, place: form ? captureEditorPlace(form, activeSectionId) : null, at: Date.now() });
  });
  const open = useEffectEvent((): (() => void) | undefined => {
    const remembered = valuationId && !ready.current ? rememberedEditorPlace(valuationId) : null;
    ready.current = true;
    if (!remembered || !sectionIds.includes(remembered.sectionId)) return undefined;
    if (remembered.sectionId !== activeSectionId) openSection(remembered.sectionId);
    const { place } = remembered;
    if (!place) return undefined;
    const started = Date.now();
    let restored = 0;
    const stop = () => {
      window.clearInterval(timer);
      for (const name of ["pointerdown", "keydown", "wheel"] as const) document.removeEventListener(name, stop, true);
    };
    const timer = window.setInterval(() => {
      const form = document.getElementById(EDITOR_ID);
      const anchored = form && (!place.anchor || form.querySelector(`[${place.anchor.attribute}="${CSS.escape(place.anchor.id)}"]`));
      if (form && anchored) {
        restoreEditorPlace(form, restored ? { ...place, focusConceptId: null } : place);
        restored += 1;
      }
      // A few times: what is above the place grows as its tables arrive.
      if (restored >= 5 || Date.now() - started > LOOK_FOR_MS) stop();
    }, LOOK_EVERY_MS);
    // The person is already moving: the editor is his.
    for (const name of ["pointerdown", "keydown", "wheel"] as const) document.addEventListener(name, stop, true);
    return stop;
  });

  useEffect(() => {
    let stop: (() => void) | undefined;
    const timer = window.setTimeout(() => { stop = open(); }, 0);
    return () => {
      window.clearTimeout(timer);
      stop?.();
    };
  }, []);
  useEffect(() => {
    const listener = () => remember();
    window.addEventListener("pagehide", listener);
    return () => window.removeEventListener("pagehide", listener);
  }, []);
  // Leaving inside the app: while the editor is still in the page.
  const onUnmount = useRef<() => void>(() => undefined);
  useEffect(() => {
    onUnmount.current = () => remember();
  });
  useLayoutEffect(() => () => onUnmount.current(), []);
}
