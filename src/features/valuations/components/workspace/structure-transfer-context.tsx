"use client";

import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import type { Apartado, AppSection, Block } from "@/features/valuations/model";
import {
  copyContentTo,
  duplicateApartado,
  duplicateBlock,
  duplicateContentItem,
  insertTableAfter,
  moveContentItemTo,
  duplicateContent,
  moveApartadoTo,
  moveBlockToSection,
  moveConceptGroupToDrop,
  moveConceptsTo,
  moveContentTo,
  moveImageTo,
  pasteApartado,
  removeContent,
  pasteBlock,
  type ApartadoBeside,
  type ContainerAddress,
  type ContentItem,
  type ContentRef,
  type TransferPosition,
  type TransferResult,
} from "@/features/valuations/services/structure-transfer";
import {
  importStructure,
  importFormulasNotice,
  importSummaryText,
  type ImportOptions,
  type ImportPlan,
} from "@/features/valuations/services/structure-import";
import type { ContentDropSource, ContentDropTarget, ContentMoveRules } from "@/features/valuations/services/content-drop";
import { withDocumentTableFormat } from "@/features/valuations/services/table-format-scope";
import { createTable } from "./model/content-factories";

/** What "Copiar" took: pasted as a new copy each time, from the content as it was then. */
type StructureClipboard =
  | { kind: "block"; block: Block; label: string }
  | { kind: "apartado"; apartado: Apartado; label: string };

type BlockAddress = Omit<ContainerAddress, "apartadoId">;

type StructureTransfer = {
  sections: AppSection[];
  readOnly: boolean;
  /** The valuation being edited; other valuations of the firm are offered to import Blocks from. */
  valuationId: string | null;
  clipboard: StructureClipboard | null;
  copyBlock: (block: Block) => void;
  copyApartado: (apartado: Apartado) => void;
  duplicateBlock: (sectionId: string, blockId: string) => void;
  duplicateApartado: (sectionId: string, blockId: string, apartadoId: string) => void;
  moveBlock: (sectionId: string, blockId: string, destinationSectionId: string) => void;
  moveApartado: (source: Required<ContainerAddress>, destination: BlockAddress, position?: TransferPosition, beside?: ApartadoBeside) => void;
  moveConcepts: (source: ContainerAddress, conceptIds: string[], destination: ContainerAddress, position?: TransferPosition) => boolean;
  /** Concepts, images and tables chosen together: moved, copied, duplicated or deleted in one step (video 9.9, 01:31). */
  moveContent: (source: ContainerAddress, refs: ContentRef[], destination: ContainerAddress, position?: TransferPosition) => boolean;
  copyContent: (source: ContainerAddress, refs: ContentRef[], destination: ContainerAddress, position?: TransferPosition) => boolean;
  duplicateContent: (source: ContainerAddress, refs: ContentRef[]) => boolean;
  removeContent: (source: ContainerAddress, refs: ContentRef[]) => boolean;
  /** "Mover a…" of an image or croquis: to another Block or Apartado, or another place of its own. */
  moveImage: (source: ContainerAddress, imageId: string, destination: ContainerAddress, position?: TransferPosition) => boolean;
  /** Drops the chosen concepts where one of them was dragged to, together and in their order. */
  dropConceptGroup: (sectionId: string, source: ContentDropSource, conceptIds: string[], target: ContentDropTarget, rules: ContentMoveRules) => boolean;
  /** «Duplicar» of a table or an image: a copy right after it. */
  duplicateItem: (address: ContainerAddress, item: ContentItem) => void;
  /** «Mover a…» of a table or an image. */
  moveItem: (source: ContainerAddress, item: ContentItem, destination: ContainerAddress, position?: TransferPosition) => void;
  /** A new table right after a concept, table or image, instead of at the end. */
  insertTableAfter: (address: ContainerAddress, after: { type: "concept" | "table" | "image"; id: string }) => void;
  pasteBlock: (sectionId: string) => void;
  pasteApartado: (destination: BlockAddress) => void;
  /**
   * Brings the Blocks, subbloques and whole sections of a template or another
   * valuation in one step, and says what came and how many concepts were linked.
   */
  importStructure: (sectionId: string, plan: ImportPlan, options: ImportOptions) => boolean;
  /** The document as it is now, also from a callback that runs after a field commits. */
  latestSections: () => AppSection[];
  /** The editor's «Deshacer», for the notice of a change made from a block's own controls (the order of the fichas). */
  undo?: () => void;
};

const StructureTransferContext = createContext<StructureTransfer | null>(null);

/** The moves and copies of Blocks, Apartados and concepts across the sections, when the editor offers them. */
export function useStructureTransfer() {
  return useContext(StructureTransferContext);
}

const titleOf = (title: string, fallback: string) => title.trim() || fallback;

export function StructureTransferProvider({
  children,
  readOnly,
  sections,
  updateSections,
  valuationId,
  onUndo,
  onShowSection,
}: {
  children: ReactNode;
  readOnly: boolean;
  sections: AppSection[];
  valuationId: string | null;
  updateSections: (updater: (current: AppSection[]) => AppSection[]) => void;
  /** The editor's «Deshacer», offered in the notice of an import. */
  onUndo?: () => void;
  /** Opens a section: the one a whole section was imported to. */
  onShowSection?: (sectionId: string) => void;
}) {
  const [clipboard, setClipboard] = useState<StructureClipboard | null>(null);
  const sectionsRef = useRef(sections);
  useLayoutEffect(() => {
    sectionsRef.current = sections;
  }, [sections]);

  /** One update per operation keeps it a single undo step; a refusal says why. */
  const apply = (operation: (current: AppSection[]) => TransferResult, done?: string) => {
    if (readOnly) return false;
    const result = operation(sections);
    if (!result.changed) {
      if (result.reason) toast.error(result.reason);
      return false;
    }
    updateSections(() => result.sections);
    if (done) toast.success(done);
    return true;
  };

  const value: StructureTransfer = {
    sections,
    readOnly,
    valuationId,
    clipboard,
    copyBlock: (block) => {
      setClipboard({ kind: "block", block, label: titleOf(block.title, "Bloque") });
      toast.success("Bloque copiado. Pégalo en la sección que quieras.");
    },
    copyApartado: (apartado) => {
      setClipboard({ kind: "apartado", apartado, label: titleOf(apartado.title, "Apartado") });
      toast.success("Apartado copiado. Pégalo dentro del bloque que quieras.");
    },
    duplicateBlock: (sectionId, blockId) => {
      apply((current) => duplicateBlock(current, sectionId, blockId), "Bloque duplicado.");
    },
    duplicateApartado: (sectionId, blockId, apartadoId) => {
      apply((current) => duplicateApartado(current, sectionId, blockId, apartadoId), "Apartado duplicado.");
    },
    moveBlock: (sectionId, blockId, destinationSectionId) => {
      apply((current) => moveBlockToSection(current, sectionId, blockId, destinationSectionId), "Bloque movido.");
    },
    moveApartado: (source, destination, position, beside) => {
      apply((current) => moveApartadoTo(current, source, destination, position, beside), "Apartado movido.");
    },
    moveConcepts: (source, conceptIds, destination, position) =>
      apply((current) => moveConceptsTo(current, source, conceptIds, destination, position), conceptIds.length === 1 ? "Concepto movido." : "Conceptos movidos."),
    duplicateItem: (address, item) => {
      apply((current) => duplicateContentItem(current, address, item), item.type === "table" ? "Tabla duplicada." : "Imagen duplicada.");
    },
    moveItem: (source, item, destination, position) => {
      apply((current) => moveContentItemTo(current, source, item, destination, position), item.type === "table" ? "Tabla movida." : "Imagen movida.");
    },
    insertTableAfter: (address, after) => {
      apply((current) => insertTableAfter(current, address, after, withDocumentTableFormat(createTable(), current)), "Tabla insertada aquí.");
    },
    moveContent: (source, refs, destination, position) =>
      apply((current) => moveContentTo(current, source, refs, destination, position), "Selección movida."),
    copyContent: (source, refs, destination, position) =>
      apply((current) => copyContentTo(current, source, refs, destination, position), "Selección copiada."),
    duplicateContent: (source, refs) => apply((current) => duplicateContent(current, source, refs), "Selección duplicada."),
    removeContent: (source, refs) => apply((current) => removeContent(current, source, refs)),
    moveImage: (source, imageId, destination, position) =>
      apply((current) => moveImageTo(current, source, imageId, destination, position), "Imagen movida."),
    dropConceptGroup: (sectionId, source, conceptIds, target, rules) =>
      apply((current) => moveConceptGroupToDrop(current, sectionId, source, conceptIds, target, rules)),
    pasteBlock: (sectionId) => {
      if (clipboard?.kind !== "block") return;
      apply((current) => pasteBlock(current, sectionId, clipboard.block), "Bloque pegado.");
    },
    pasteApartado: (destination) => {
      if (clipboard?.kind !== "apartado") return;
      apply((current) => pasteApartado(current, destination, clipboard.apartado), "Apartado pegado.");
    },
    importStructure: (sectionId, plan, options) => {
      if (readOnly) return false;
      const result = importStructure(sections, sectionId, plan, options);
      if (!result.changed || !result.summary) {
        if (result.reason) toast.error(result.reason);
        return false;
      }
      updateSections(() => result.sections);
      if (result.summary.focusSectionId) onShowSection?.(result.summary.focusSectionId);
      const formulasNotice = importFormulasNotice(result.summary, Boolean(options.includeData));
      toast.success(importSummaryText(result.summary, Boolean(options.autoLink)), {
        ...(formulasNotice ? { description: formulasNotice } : {}),
        duration: 10_000,
        ...(onUndo ? { action: { label: "Deshacer", onClick: onUndo } } : {}),
      });
      return true;
    },
    latestSections: () => sectionsRef.current,
    undo: onUndo,
  };

  return <StructureTransferContext.Provider value={value}>{children}</StructureTransferContext.Provider>;
}
