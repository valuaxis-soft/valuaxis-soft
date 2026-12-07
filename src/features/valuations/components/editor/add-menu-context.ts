"use client";

import { createContext, useContext } from "react";

/**
 * Closes the «Agregar» menu a control sits in. «Concepto» opens inside it, and
 * its «Fórmula» opens a window: the menu closed only the inner list and stayed
 * open behind the window (QA of 6 dic 2026, N7).
 */
export const CloseAddMenuContext = createContext<(() => void) | null>(null);

export const useCloseAddMenu = () => useContext(CloseAddMenuContext);
