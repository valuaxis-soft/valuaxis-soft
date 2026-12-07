"use client";

import { createContext, useContext } from "react";

import type { GoogleMapsPageConfig } from "@/features/maps/components/location-panel";

/**
 * The browser key of Google Maps for the machinery panel's «Buscar
 * comparables», which shows the firm's machinery on the same map as a
 * property market (QA of 6 dic 2026). The workspace provides it; without it
 * the window has no map.
 */
export const MachineryMapsContext = createContext<GoogleMapsPageConfig | null>(null);

export const useMachineryMaps = () => useContext(MachineryMapsContext);
