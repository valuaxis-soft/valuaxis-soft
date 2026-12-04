"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { AppSection } from "@/features/valuations/model";
import type { TableDocumentFormat } from "@/features/valuations/services/table";
import type { TableFormatScope } from "@/features/valuations/services/table-format-scope";

type TableFormatScopeValue = {
  /** The document as it is now, to say how many tables a scope has. */
  sections: readonly AppSection[];
  /** Gives the heights, frame and lines of a table to the others of its section or of the document; one step to undo. */
  apply: (tableId: string, scope: TableFormatScope, format: TableDocumentFormat) => void;
};

const TableFormatScopeContext = createContext<TableFormatScopeValue | null>(null);

export function TableFormatScopeProvider({ value, children }: { value: TableFormatScopeValue; children?: ReactNode }) {
  return <TableFormatScopeContext.Provider value={value}>{children}</TableFormatScopeContext.Provider>;
}

/** Null where there is no document around the table. */
export const useTableFormatScope = () => useContext(TableFormatScopeContext);
