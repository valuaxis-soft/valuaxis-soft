"use client";

import { createContext, useContext, type ReactNode } from "react";

type AiAssist = {
  /** The installation has the AI key and this user may edit this valuation. */
  enabled: boolean;
  valuationId: string | null;
};

const AiAssistContext = createContext<AiAssist>({ enabled: false, valuationId: null });

/** Tells the editor whether to offer the AI assistance. Without it, nothing is offered. */
export function AiAssistProvider({ enabled, valuationId, children }: AiAssist & { children: ReactNode }) {
  return <AiAssistContext value={{ enabled: enabled && Boolean(valuationId), valuationId }}>{children}</AiAssistContext>;
}

export const useAiAssist = () => useContext(AiAssistContext);

/** The note of «Pegar anuncio»: what goes to the provider (AI annex 2.2) and that the answer is a proposal. */
export const AI_NOTICE = "El texto y la liga del anuncio se envían a un servicio de IA (Anthropic) para leerlo; las imágenes no se envían. El resultado es una propuesta: revísala antes de guardarla.";
