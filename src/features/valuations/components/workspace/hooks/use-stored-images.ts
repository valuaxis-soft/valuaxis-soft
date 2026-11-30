import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

import { api } from "@/lib/api-client";
import type { AppSection, PrincipalCoverImage } from "@/features/valuations/model";
import { mergeDatosImages, mergeDocumentHeaderImage } from "../model/initial-hydration";

type StoredImagesPart = "cover" | "header" | "datos";

/** A read that failed is tried again after these waits: under load, the first one may time out. */
const RETRY_MS = [600, 2_000];

async function readWithRetry<T>(read: () => Promise<T>): Promise<T> {
  for (const wait of RETRY_MS) {
    try {
      return await read();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
  return read();
}

/**
 * Loads the images stored per valuation (principal cover, document header and
 * Datos generales) with fresh temporary URLs, merging the last two into the
 * sections. Used by the editor and by the printable dictamen.
 */
export function useStoredValuationImages({
  setSections,
  valuationId,
}: {
  setSections: Dispatch<SetStateAction<AppSection[]>>;
  valuationId: string | null;
}) {
  const [principalCoverImage, setPrincipalCoverImage] = useState<PrincipalCoverImage | null>(null);
  // Which of the three were read, or could not be: the PDF waits for all of them (QA of 30 Nov 2026: made under load, it
  // printed «Imagen principal pendiente» over a cover there was).
  const [read, setRead] = useState<Record<StoredImagesPart, "loading" | "ready" | "failed">>({ cover: "loading", header: "loading", datos: "loading" });
  const settled = (part: StoredImagesPart, state: "ready" | "failed") => setRead((current) => ({ ...current, [part]: state }));

  useEffect(() => {
    let active = true;
    if (!valuationId) {
      return;
    }
    readWithRetry(() => api.valuations.coverImage.get(valuationId))
      .then((image) => {
        if (!active) return;
        setPrincipalCoverImage(image);
        // There is one and its address could not be made: what shows in its place is not the cover.
        settled("cover", image && !image.url ? "failed" : "ready");
      })
      .catch(() => {
        if (!active) return;
        setPrincipalCoverImage(null);
        settled("cover", "failed");
      });
    return () => {
      active = false;
    };
  }, [valuationId]);

  useEffect(() => {
    let active = true;
    if (!valuationId) return;
    readWithRetry(() => api.valuations.documentHeaderImage.get(valuationId))
      .then((image) => {
        if (!active) return;
        setSections((current) => mergeDocumentHeaderImage(current, image));
        settled("header", image && !image.url ? "failed" : "ready");
      })
      .catch(() => {
        if (active) settled("header", "failed");
        // La estructura editable permanece aunque no se pueda renovar la URL temporal.
      });
    return () => {
      active = false;
    };
  }, [setSections, valuationId]);

  useEffect(() => {
    let active = true;
    if (!valuationId) return;
    readWithRetry(() => api.valuations.datosImages.list(valuationId))
      .then((images) => {
        if (!active) return;
        setSections((current) => mergeDatosImages(current, images));
        settled("datos", images.some((image) => !image.url) ? "failed" : "ready");
      })
      .catch(() => {
        if (active) settled("datos", "failed");
        // Los nodos existentes siguen disponibles aunque no se pueda renovar la URL temporal.
      });
    return () => {
      active = false;
    };
  }, [setSections, valuationId]);

  const states = Object.values(read);
  const imagesState = !valuationId ? "ready" : states.includes("failed") ? "failed" : states.includes("loading") ? "loading" : "ready";
  return { principalCoverImage, setPrincipalCoverImage, imagesState };
}
