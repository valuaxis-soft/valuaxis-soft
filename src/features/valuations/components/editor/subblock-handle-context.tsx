"use client";

import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";
import { createContext } from "react";

/**
 * What drags the subbloque around a table: the handle of a table alone in its
 * subbloque moves the subbloque, as there is nothing else to move it among.
 */
export const SubblockHandleContext = createContext<{
  attributes: DraggableAttributes;
  listeners: DraggableSyntheticListeners;
  /** The only table of the subbloque, whose handle is the subbloque's; null with several. */
  aloneWith: string | null;
} | null>(null);
