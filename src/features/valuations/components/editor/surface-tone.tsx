"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * The editor's alternating surfaces (video 10.3, 8 Dec 2026: «intercálenos de
 * color porque me pierdo», in every section). Two tones from the tokens of
 * globals.css: white (`card`) and a soft Valuaxis blue (`surface-tint`).
 * Blocks alternate white, blue, white…; the first subbloque of a block takes
 * the other tone and its siblings alternate from there; a frame inside a
 * subbloque (a table, the conclusion boxes) takes the other tone again. So a
 * neighbour and whatever is nested always read apart.
 */
export type SurfaceTone = "plain" | "tint";

export const SURFACE_TONE_CLASS: Record<SurfaceTone, string> = {
  plain: "bg-card",
  tint: "bg-surface-tint",
};

const other = (tone: SurfaceTone): SurfaceTone => (tone === "plain" ? "tint" : "plain");

/** A block of the section, by its place: the first one white. */
export function blockTone(index: number): SurfaceTone {
  return index % 2 === 0 ? "plain" : "tint";
}

/** A child among its siblings: the first one apart from its parent, the rest alternating. */
export function siblingTone(parent: SurfaceTone, index: number): SurfaceTone {
  return index % 2 === 0 ? other(parent) : parent;
}

// Out of any block (a table in a panel), the page is white.
const SurfaceToneContext = createContext<SurfaceTone>("plain");

/** The tone of the surface this sits on. */
export function useSurfaceTone(): SurfaceTone {
  return useContext(SurfaceToneContext);
}

/** The tone of a frame nested in the current surface: the other one. */
export function useNestedTone(): SurfaceTone {
  return other(useSurfaceTone());
}

export function SurfaceToneProvider({ tone, children }: { tone: SurfaceTone; children: ReactNode }) {
  return <SurfaceToneContext.Provider value={tone}>{children}</SurfaceToneContext.Provider>;
}
