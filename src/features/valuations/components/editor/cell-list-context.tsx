"use client";

import { createContext, useContext, type ReactNode } from "react";

/** The lists a table offers in some of its cells (the conservation of the construction section): the arrow beside what is written. */
export type CellLists = {
  /** The columns that have them: the editor gives them the room of the arrow. */
  columns: ReadonlySet<string>;
  /** The list of a cell, and why what is written in it is marked; null without one. */
  of: (rowId: string, columnId: string) => { control: ReactNode; warning: string | null } | null;
};

const CellListContext = createContext<CellLists | null>(null);

export const CellListProvider = CellListContext.Provider;

export const useCellLists = () => useContext(CellListContext);
