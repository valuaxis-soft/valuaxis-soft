"use client";

/** Who signs the document being shown: its signature concepts («Agregar → Firma») print them wherever they are. */
import { createContext, useContext, type ReactNode } from "react";

import type { ValuationSignature } from "../services/valuation-signatures";

const DocumentSignaturesContext = createContext<readonly ValuationSignature[]>([]);

export function DocumentSignaturesProvider({ signatures, children }: { signatures: readonly ValuationSignature[]; children?: ReactNode }) {
  return <DocumentSignaturesContext.Provider value={signatures}>{children}</DocumentSignaturesContext.Provider>;
}

export const useDocumentSignatures = () => useContext(DocumentSignaturesContext);
