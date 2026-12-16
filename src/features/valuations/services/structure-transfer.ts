/**
 * Structure transfer — moving and copying parts of the document across its
 * sections: several concepts at once, an Apartado or a whole Block.
 *
 *  - A move keeps every id: the same concepts, tables and images change
 *    place, so links and formulas that point at them keep working.
 *  - A copy gets new ids for everything it holds (Block, Apartados,
 *    concepts, tables, images and the layout references to them). Links and
 *    formulas between the copied items follow the copies; a link to a concept
 *    outside the copy stays with that concept.
 *  - What the calculation writes (and the template Blocks its results
 *    replace), the carátula's company header and the content pinned to its
 *    Apartado are never moved or copied (see content-move-rules.ts).
 *  - The carátula's Blocks move, copy and duplicate like any other (video
 *    5.5). It holds concepts and subbloques only, so a Block or Apartado with
 *    tables or images does not go into it; and its conclusion, which prints
 *    the commercial value, does not leave it while it is the only one.
 *
 * Pure: no side effects, no rendering.
 */

import { isGeneratedBlock } from "../calculation/market-document";
import { pinFullLinkResolution } from "../concept-links";
import type {
  Apartado,
  AppSection,
  Block,
  BlockFlowStructuralRow,
  BlockFlowV2,
  Concept,
  ContentLayout,
  ContentLayoutColumnV2,
  ContentLayoutItemRef,
  ContentLayoutRowV2,
  ImageContent,
  TableContent,
} from "../model";
import { contentRowStructuralId, moveBlockFlowV2Apartado, normalizeBlockFlowV2, resolveBlockFlowV2, isBlockFlowV2 } from "./block-flow";
import { resolveContentLayout } from "./content-layout";
import {
  applyContentDropToBlocks,
  canMoveContent,
  contentItemKey,
  type ContentDropSource,
  type ContentDropTarget,
  type ContentMoveRules,
} from "./content-drop";
import { stripTextMarks } from "./text-marks";
import { contentMoveRulesForSection } from "./content-move-rules";
import { getCaratulaBlockKind } from "./caratula-blocks";
import { COMPANY_HEADER_BLOCK_ID } from "./caratula-company-header";
import { isRelationManagedImageSection } from "./image-source";
import { followsSigners } from "./document-signers";
import type { FormulaDisplay } from "./formula-notation";
import { isPersonalDataTitle, withoutContactData, withoutNames } from "./personal-data";
import { boxesPart, withBoxCells } from "../calculation/conclusion-boxes";
import { isOwnTable } from "../calculation/generated-block-layout";
import { ensureTableV2, type FormulaExpression, type FormulaOperand, type TableBoxes, type TableFormula, type TableRow, type TableSchema, type TableV2 } from "./table";
import { withLegacyCroquisMarker } from "@/features/maps/croquis-marker";

/* ================================================================== */
/*  ADDRESSES AND LOCKS                                                */
/* ================================================================== */

/** A Block, or one of its Apartados, somewhere in the document. */
export type ContainerAddress = { sectionId: string; blockId: string; apartadoId?: string };

export type TransferResult = { changed: boolean; sections: AppSection[]; reason?: string };

/** What moved things go before or after, inside a Block or Apartado: one of its rows or (in a Block) one of its Apartados. */
export type TransferAnchor = { type: "row"; rowId: string } | { type: "apartado"; apartadoId: string };

/**
 * Where moved things land inside their destination. "end" is after
 * everything it holds (in a Block, after its Apartados too), as before
 * there was a choice (video 5.6, 31:58: the concepts went under the
 * Apartado and could not be put back above it).
 */
export type TransferPosition = { placement: "start" | "end" } | { placement: "before" | "after"; anchor: TransferAnchor };

const AT_END: TransferPosition = { placement: "end" };

const unchanged = (sections: AppSection[], reason: string): TransferResult => ({ changed: false, sections, reason });

const isCaratula = (section: Pick<AppSection, "id">) => section.id === "caratula";

export const LOCKED_BLOCK_REASON = "Este bloque lo escribe el cálculo o tiene un lugar fijo: no se mueve ni se copia.";
const CARATULA_CONTENT_REASON = "La carátula lleva solo conceptos y subbloques: quita las tablas e imágenes antes de llevarlo ahí.";
const CARATULA_CONCLUSION_MOVE_REASON = "Este bloque imprime el valor comercial de la carátula: no sale de ella. Puedes copiarlo o duplicarlo.";
const MISSING_REASON = "El destino ya no existe.";

const newId = () => crypto.randomUUID();

/** Why the Block can give or take no content, or null when it can. */
export function blockLockReason(section: AppSection, blockId: string): string | null {
  return contentMoveRulesForSection(section).lockedBlockIds.has(blockId) ? LOCKED_BLOCK_REASON : null;
}

/** Why the Block (or the Apartados inside it) cannot be moved, copied or duplicated, or null. */
export function structureLockReason(section: AppSection, blockId: string): string | null {
  if (isCaratula(section)) return blockLockReason(section, blockId);
  const lock = blockLockReason(section, blockId);
  return lock && !isGeneratedBlock({ id: blockId }) ? TEMPLATE_BLOCK_MOVE_REASON : lock;
}

/** Why a template Block the calculation replaces with its results cannot be moved: its copies can. */
export const TEMPLATE_BLOCK_MOVE_REASON = "El cálculo reemplaza este bloque con sus resultados: no se mueve, pero sí se copia o se duplica.";

/**
 * Why the Block cannot be copied or duplicated, or null. A copy gets new ids
 * and is the appraiser's own, so a template Block the calculation replaces
 * (Ingresos, Costos, Mercado before calculating) is copied like any other;
 * what the calculation writes and the carátula's Blocks are not.
 */
export function blockCopyLockReason(section: AppSection, blockId: string): string | null {
  if (isCaratula(section)) return blockLockReason(section, blockId);
  return isGeneratedBlock({ id: blockId }) ? LOCKED_BLOCK_REASON : null;
}

/** Why the Block cannot go to another section, or null: what locks its structure, or being the carátula's only conclusion. */
export function blockMoveLockReason(section: AppSection, blockId: string): string | null {
  const lock = structureLockReason(section, blockId);
  if (lock || !isCaratula(section)) return lock;
  const block = section.blocks.find((item) => item.id === blockId);
  if (!block || getCaratulaBlockKind(block) !== "conclusion") return null;
  const conclusions = section.blocks.filter((item) => item.id !== COMPANY_HEADER_BLOCK_ID && getCaratulaBlockKind(item) === "conclusion");
  return conclusions.length === 1 ? CARATULA_CONCLUSION_MOVE_REASON : null;
}

/** Why the Block or Apartado cannot go into the section, or null: the carátula takes concepts and subbloques only. */
function destinationContentReason(destination: Pick<AppSection, "id">, item: Block | Apartado): string | null {
  return isCaratula(destination) && containersOf(item).some((container) => container.images.length > 0 || container.tables.length > 0)
    ? CARATULA_CONTENT_REASON
    : null;
}

function findContainer(sections: AppSection[], address: ContainerAddress) {
  const section = sections.find((item) => item.id === address.sectionId);
  const block = section?.blocks.find((item) => item.id === address.blockId);
  if (!section || !block) return null;
  if (!address.apartadoId) return { section, block, container: block as Block | Apartado };
  const apartado = block.apartados.find((item) => item.id === address.apartadoId);
  return apartado ? { section, block, container: apartado as Block | Apartado } : null;
}

const sameContainer = (a: ContainerAddress, b: ContainerAddress) =>
  a.sectionId === b.sectionId && a.blockId === b.blockId && (a.apartadoId ?? null) === (b.apartadoId ?? null);

function mapBlock(sections: AppSection[], sectionId: string, blockId: string, fn: (block: Block) => Block): AppSection[] {
  return sections.map((section) => section.id !== sectionId ? section : {
    ...section,
    blocks: section.blocks.map((block) => (block.id === blockId ? fn(block) : block)),
  });
}

/** A Block after its own content or its Apartados changed: layout and flow follow, keeping their order. */
function withReconciledBlock(block: Block): Block {
  const contentLayout = resolveContentLayout(block);
  const next = { ...block, contentLayout };
  const flow = isBlockFlowV2(block.blockFlow) ? normalizeBlockFlowV2(next, block.blockFlow) : resolveBlockFlowV2(next);
  return { ...next, blockFlow: flow };
}

function mapContainer(
  sections: AppSection[],
  address: ContainerAddress,
  fn: (container: Block | Apartado) => Block | Apartado,
): AppSection[] {
  return mapBlock(sections, address.sectionId, address.blockId, (block) => {
    if (!address.apartadoId) return withReconciledBlock(fn(block) as Block);
    return {
      ...block,
      apartados: block.apartados.map((apartado) => (apartado.id === address.apartadoId ? fn(apartado) as Apartado : apartado)),
    };
  });
}

/* ================================================================== */
/*  CONCEPTS — "Mover a…"                                              */
/* ================================================================== */

/**
 * Moves the chosen concepts of a container to another one, in the same
 * section or another. They keep their order and the rows they share: each
 * row of the source that holds chosen concepts becomes a row of the
 * destination with those concepts side by side, after what it already holds.
 */
export function moveConceptsTo(
  sections: AppSection[],
  source: ContainerAddress,
  conceptIds: readonly string[],
  destination: ContainerAddress,
  /** Where they land; without one they go to the end, and never to the container they are in. */
  position?: TransferPosition,
): TransferResult {
  return moveContentTo(sections, source, conceptIds.map((id) => ({ type: "concept", id })), destination, position);
}

/** Concepts, images and tables of one Block or Apartado, chosen together («Seleccionar», video 9.9, 01:31). */
export type ContentRef = ContentLayoutItemRef;

const refKey = (ref: ContentRef) => `${ref.type}:${ref.id}`;

const CARATULA_ITEMS_REASON = "La carátula lleva solo conceptos y subbloques: las imágenes y tablas no van ahí.";
const RELATION_IMAGES_REASON = "Las imágenes de Datos generales se suben en esa sección: no se mueven ni se copian ahí desde otra.";
const PINNED_REASON = "Una de las tablas seleccionadas tiene un lugar fijo en su subbloque: no se mueve. Puedes copiarla.";

/** The chosen refs the container holds, in its arrays. */
function heldRefs(container: Block | Apartado, refs: readonly ContentRef[]): Set<string> {
  const held = new Set([
    ...container.concepts.map((item) => `concept:${item.id}`),
    ...container.images.map((item) => `image:${item.id}`),
    ...container.tables.map((item) => `table:${item.id}`),
  ]);
  return new Set(refs.map(refKey).filter((key) => held.has(key)));
}

/** Why the chosen items cannot go from `source` to `destination` (another container), or null. */
function contentDestinationReason(source: ContainerAddress, destination: ContainerAddress, chosen: ReadonlySet<string>): string | null {
  const types = new Set([...chosen].map((key) => key.split(":")[0]));
  if (isCaratula({ id: destination.sectionId }) && (types.has("image") || types.has("table"))) return CARATULA_ITEMS_REASON;
  if (types.has("image") && destination.sectionId !== source.sectionId && isRelationManagedImageSection(destination.sectionId)) return RELATION_IMAGES_REASON;
  return null;
}

/** The chosen columns out of the layout, row by row in document order, and what stays. */
function splitChosenRows(container: Block | Apartado, chosen: ReadonlySet<string>) {
  const isChosen = (column: ContentLayoutColumnV2) => {
    const item = column.items[0];
    return Boolean(item && chosen.has(refKey(item)));
  };
  const movedRows: ContentLayoutColumnV2[][] = [];
  const remainingRows: ContentLayoutRowV2[] = [];
  for (const row of resolveContentLayout(container).rows) {
    const moved = row.columns.filter(isChosen);
    const kept = row.columns.filter((column) => !isChosen(column));
    if (moved.length) movedRows.push(moved);
    if (kept.length) remainingRows.push({ ...row, columns: kept });
  }
  return { movedRows, remainingRows };
}

/**
 * Moves the chosen concepts, images and tables of a container to another
 * one (or to another place of its own), together, in one step: they keep
 * their order and the rows they share, as «Mover a…» of the concepts.
 * The carátula takes no images nor tables, the images of Datos generales are
 * uploaded there, and a table with a fixed place stays in it.
 */
export function moveContentTo(
  sections: AppSection[],
  source: ContainerAddress,
  refs: readonly ContentRef[],
  destination: ContainerAddress,
  position?: TransferPosition,
): TransferResult {
  const onlyConcepts = refs.every((ref) => ref.type === "concept");
  if (!position && sameContainer(source, destination)) return unchanged(sections, onlyConcepts ? "Los conceptos ya están ahí." : "Ya están ahí.");
  const from = findContainer(sections, source);
  const to = findContainer(sections, destination);
  if (!from || !to) return unchanged(sections, MISSING_REASON);
  const fromLock = source.blockId !== destination.blockId || source.sectionId !== destination.sectionId
    ? blockLockReason(from.section, source.blockId) ?? blockLockReason(to.section, destination.blockId)
    : null;
  if (fromLock) return unchanged(sections, fromLock);

  const chosen = heldRefs(from.container, refs);
  if (!chosen.size) return unchanged(sections, onlyConcepts ? "No hay conceptos seleccionados." : "No hay nada seleccionado.");
  if (!sameContainer(source, destination)) {
    const reason = contentDestinationReason(source, destination, chosen);
    if (reason) return unchanged(sections, reason);
    const { pinnedItems } = contentMoveRulesForSection(from.section);
    if ([...chosen].some((key) => key.startsWith("table:") && pinnedItems.has(contentItemKey("table", key.slice("table:".length))))) return unchanged(sections, PINNED_REASON);
  }

  // The chosen rows, in document order, out of the source layout.
  const { movedRows, remainingRows } = splitChosenRows(from.container, chosen);
  const order = movedRows.flatMap((columns) => columns.map((column) => column.items[0]));
  const ofType = <T extends { id: string }>(items: T[], type: ContentRef["type"]) => {
    const byId = new Map(items.map((item) => [item.id, item]));
    // Those of the layout in its order, then any the layout did not show.
    const ordered = order.flatMap((item) => (item.type === type && byId.has(item.id) ? [byId.get(item.id)!] : []));
    return [...ordered, ...items.filter((item) => chosen.has(`${type}:${item.id}`) && !ordered.includes(item))];
  };
  const moving = ofType(from.container.concepts, "concept");
  const movingImages = ofType(from.container.images, "image");
  const movingTables = ofType(from.container.tables, "table");

  // A full link reads from its first concept in document order: settle it before the order changes.
  const allConcepts = sections.flatMap((section) => section.blocks.flatMap((block) => [
    ...block.concepts,
    ...block.apartados.flatMap((apartado) => apartado.concepts),
  ]));
  const pinned = new Map(moving.flatMap((concept) => pinFullLinkResolution(concept.id, allConcepts)).map((concept) => [concept.id, concept]));
  const settle = (concept: Concept) => pinned.get(concept.id) ?? concept;
  let next = pinned.size === 0 ? sections : sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => ({
      ...block,
      concepts: block.concepts.map(settle),
      apartados: block.apartados.map((apartado) => ({ ...apartado, concepts: apartado.concepts.map(settle) })),
    })),
  }));

  next = mapContainer(next, source, (container) => ({
    ...container,
    concepts: container.concepts.filter((concept) => !chosen.has(`concept:${concept.id}`)),
    images: container.images.filter((image) => !chosen.has(`image:${image.id}`)),
    tables: container.tables.filter((table) => !chosen.has(`table:${table.id}`)),
    contentLayout: { version: 2, rows: remainingRows },
  }));
  const moved = moving.map(settle);
  next = mapContainer(next, destination, (container) => ({
    ...placeRows(container, freshRows(resolveContentLayout(container), movedRows), position ?? AT_END),
    concepts: [...container.concepts, ...moved],
    images: [...container.images, ...movingImages],
    tables: [...container.tables, ...movingTables],
  }));
  return { changed: true, sections: next };
}

/* ================================================================== */
/*  IMAGES — "Mover a…"                                                */
/* ================================================================== */

const GENERATED_IMAGE_REASON = "Esta imagen la escribe el cálculo (las fichas de comparables): se ordena en su bloque, no se mueve.";

/** Why an image cannot go from `source` to `destination`, or null. */
function imageMoveReason(sections: AppSection[], source: ContainerAddress, imageId: string, destination: ContainerAddress): string | null {
  const from = findContainer(sections, source);
  const to = findContainer(sections, destination);
  if (!from || !to || !from.container.images.some((image) => image.id === imageId)) return MISSING_REASON;
  if (imageId.toLowerCase().startsWith("motor-")) return GENERATED_IMAGE_REASON;
  if (isCaratula(to.section)) return CARATULA_CONTENT_REASON;
  // A photo of Datos goes out of it with its file, as «Seleccionar conceptos → Mover a…» takes it (QA of video 9.6); into it, none.
  if (source.sectionId !== destination.sectionId && isRelationManagedImageSection(destination.sectionId)) return RELATION_IMAGES_REASON;
  // Into a block the calculation writes it would not stay (it keeps only what its subbloques hold).
  if (!destination.apartadoId && isGeneratedBlock({ id: destination.blockId })) return LOCKED_BLOCK_REASON;
  return null;
}

/**
 * Moves one image (a photo, a croquis) to another Block or Apartado, of this
 * section or another (video 9.6, 16:43: «los quería arrastrar a cada
 * apartado y no se puede»). It keeps its id, file, size, captions and
 * framing; it takes a row of its own at `position`, the end without one.
 */
export function moveImageTo(
  sections: AppSection[],
  source: ContainerAddress,
  imageId: string,
  destination: ContainerAddress,
  position?: TransferPosition,
): TransferResult {
  if (!position && sameContainer(source, destination)) return unchanged(sections, "La imagen ya está ahí.");
  const reason = imageMoveReason(sections, source, imageId, destination);
  if (reason) return unchanged(sections, reason);
  const image = findContainer(sections, source)!.container.images.find((item) => item.id === imageId)!;
  const layout = resolveContentLayout(findContainer(sections, source)!.container);
  const rows = layout.rows
    .map((row) => ({ ...row, columns: row.columns.map((column) => ({ ...column, items: column.items.filter((item) => !(item.type === "image" && item.id === imageId)) })).filter((column) => column.items.length) }))
    .filter((row) => row.columns.length);
  let next = mapContainer(sections, source, (container) => ({
    ...container,
    images: container.images.filter((item) => item.id !== imageId),
    contentLayout: { version: 2, rows },
  }));
  const own: ContentLayoutColumnV2[][] = [[{ id: `c-image-${imageId}`, items: [{ type: "image", id: imageId }] }]];
  next = mapContainer(next, destination, (container) => ({
    ...placeRows(container, freshRows(resolveContentLayout(container), own), position ?? AT_END),
    images: [...container.images, image],
  }));
  return { changed: true, sections: next };
}

/** Every Block and Apartado an image may go to; its own container too, to change its place there. */
export function imageDestinations(sections: AppSection[], source: ContainerAddress, imageId: string): TransferDestination[] {
  return conceptDestinations(sections, source).filter((destination) => destination.here || imageMoveReason(sections, source, imageId, destination.address) === null);
}

/**
 * Copies of the chosen concepts, images and tables of a container, under new
 * ids, placed in another container or in their own (`position`; without one,
 * at the end). Their rows and order come with them; a formula among them
 * reads the copies of what it read among them, and the rest as before.
 */
export function copyContentTo(
  sections: AppSection[],
  source: ContainerAddress,
  refs: readonly ContentRef[],
  destination: ContainerAddress,
  position?: TransferPosition,
): TransferResult {
  const from = findContainer(sections, source);
  const to = findContainer(sections, destination);
  if (!from || !to) return unchanged(sections, MISSING_REASON);
  const lock = blockLockReason(from.section, source.blockId) ?? blockLockReason(to.section, destination.blockId);
  if (lock) return unchanged(sections, lock);
  const chosen = heldRefs(from.container, refs);
  if (!chosen.size) return unchanged(sections, "No hay nada seleccionado.");
  const reason = contentDestinationReason(source, destination, chosen);
  if (reason) return unchanged(sections, reason);

  // Only what was chosen, with its rows, copied as a subbloque of its own would be.
  const { movedRows } = splitChosenRows(from.container, chosen);
  const part: Apartado = {
    id: "copy",
    title: "",
    enabled: true,
    concepts: from.container.concepts.filter((item) => chosen.has(`concept:${item.id}`)),
    images: from.container.images.filter((item) => chosen.has(`image:${item.id}`)),
    tables: from.container.tables.filter((item) => chosen.has(`table:${item.id}`)),
    contentLayout: { version: 2, rows: movedRows.map((columns, index) => ({ id: `copy-${index}`, columns })) },
  };
  const copy = copyApartadoWith(part, createCopyContext(part, sections, {}));
  const rows = resolveContentLayout(copy).rows.map((row) => row.columns);
  const next = mapContainer(sections, destination, (container) => ({
    ...placeRows(container, freshRows(resolveContentLayout(container), rows), position ?? AT_END),
    concepts: [...container.concepts, ...copy.concepts],
    images: [...container.images, ...copy.images],
    tables: [...container.tables, ...copy.tables],
  }));
  return { changed: true, sections: next };
}

/** A copy of the chosen items right after the last row that holds one of them («Duplicar» of a selection). */
export function duplicateContent(sections: AppSection[], address: ContainerAddress, refs: readonly ContentRef[]): TransferResult {
  const found = findContainer(sections, address);
  if (!found) return unchanged(sections, MISSING_REASON);
  const chosen = heldRefs(found.container, refs);
  const last = [...resolveContentLayout(found.container).rows].reverse()
    .find((row) => row.columns.some((column) => column.items[0] && chosen.has(refKey(column.items[0]))));
  return copyContentTo(sections, address, refs, address, last ? { placement: "after", anchor: { type: "row", rowId: last.id } } : AT_END);
}

/** The container without the chosen items, in one step («Eliminar» of a selection). */
export function removeContent(sections: AppSection[], address: ContainerAddress, refs: readonly ContentRef[]): TransferResult {
  const found = findContainer(sections, address);
  if (!found) return unchanged(sections, MISSING_REASON);
  const chosen = heldRefs(found.container, refs);
  if (!chosen.size) return unchanged(sections, "No hay nada seleccionado.");
  const { remainingRows } = splitChosenRows(found.container, chosen);
  return {
    changed: true,
    sections: mapContainer(sections, address, (container) => ({
      ...container,
      concepts: container.concepts.filter((item) => !chosen.has(`concept:${item.id}`)),
      images: container.images.filter((item) => !chosen.has(`image:${item.id}`)),
      tables: container.tables.filter((item) => !chosen.has(`table:${item.id}`)),
      contentLayout: { version: 2, rows: remainingRows },
    })),
  };
}

/** The rows, under row and column ids the layout does not use yet. */
function freshRows(layout: ContentLayout, rows: ContentLayoutColumnV2[][]): ContentLayoutRowV2[] {
  const usedRows = new Set(layout.rows.map((row) => row.id));
  const usedColumns = new Set(layout.rows.flatMap((row) => row.columns.map((column) => column.id)));
  const fresh = (prefix: string, used: Set<string>) => {
    let id = `${prefix}-${newId()}`;
    while (used.has(id)) id = `${prefix}-${newId()}`;
    used.add(id);
    return id;
  };
  return rows.map((columns) => ({
    id: fresh("r", usedRows),
    columns: columns.map((column) => ({ ...column, id: usedColumns.has(column.id) ? fresh("c", usedColumns) : (usedColumns.add(column.id), column.id) })),
  }));
}

const anchorInRow = (row: BlockFlowStructuralRow, anchor: TransferAnchor) =>
  row.items.some((item) => anchor.type === "row"
    ? item.type === "content-row" && item.rowId === anchor.rowId
    : item.type === "apartado" && item.apartadoId === anchor.apartadoId);

/** Where `position` falls among `count` places, given where its anchor is (-1: gone, so the end). */
function insertionIndex(position: TransferPosition, count: number, anchorIndex: () => number): number {
  if (position.placement === "start") return 0;
  if (position.placement === "end") return count;
  const index = anchorIndex();
  if (index < 0) return count;
  return position.placement === "before" ? index : index + 1;
}

/** Index in the Block's flow where `position` falls. */
function flowInsertionIndex(flow: BlockFlowV2, position: TransferPosition): number {
  return insertionIndex(position, flow.rows.length, () =>
    position.placement === "before" || position.placement === "after"
      ? flow.rows.findIndex((row) => anchorInRow(row, position.anchor))
      : -1);
}

/**
 * The container with `rows` (already under fresh ids) placed at `position`.
 * In a Block the flow decides the order, so the rows take their place there
 * and in the layout, which keeps the flow's order of content rows.
 */
function placeRows<T extends Block | Apartado>(container: T, rows: ContentLayoutRowV2[], position: TransferPosition): T {
  const layout = resolveContentLayout(container);
  const flow = "apartados" in container ? resolveBlockFlowV2(container) : undefined;
  if (!flow) {
    const at = insertionIndex(position, layout.rows.length, () =>
      position.placement === "before" || position.placement === "after"
        ? layout.rows.findIndex((row) => position.anchor.type === "row" && row.id === position.anchor.rowId)
        : -1);
    const nextRows = [...layout.rows];
    nextRows.splice(at, 0, ...rows);
    return { ...container, contentLayout: { version: 2, rows: nextRows } };
  }
  const at = flowInsertionIndex(flow, position);
  const flowRows = [...flow.rows];
  flowRows.splice(at, 0, ...rows.map((row) => ({ id: contentRowStructuralId(row.id), items: [{ type: "content-row" as const, rowId: row.id }] })));
  const rowsBefore = new Set(flowRows.slice(0, at).flatMap((row) => row.items.flatMap((item) => (item.type === "content-row" ? [item.rowId] : []))));
  let layoutAt = 0;
  layout.rows.forEach((row, index) => { if (rowsBefore.has(row.id)) layoutAt = index + 1; });
  const nextRows = [...layout.rows];
  nextRows.splice(layoutAt, 0, ...rows);
  return { ...container, contentLayout: { version: 2, rows: nextRows }, blockFlow: { version: 2, rows: flowRows } };
}

/* ================================================================== */
/*  CONCEPTS — several dragged at once                                 */
/* ================================================================== */

/**
 * Drops the concepts chosen with "Seleccionar conceptos" where one of them
 * was dragged to (video 5.6, 4:13): the dragged one takes the slot and the
 * others gather around it in their order, those that came before it above
 * and the rest below, with the ones that shared a row still together. One
 * result, so it is a single undo step.
 *
 * Only the chosen concepts of the dragged one's container go, and only
 * those the drop may take (`rules`).
 */
export function moveConceptGroupToDrop(
  sections: AppSection[],
  sectionId: string,
  source: ContentDropSource,
  conceptIds: readonly string[],
  target: ContentDropTarget,
  rules: ContentMoveRules,
): TransferResult {
  const section = sections.find((item) => item.id === sectionId);
  if (!section) return unchanged(sections, MISSING_REASON);
  const sourceAddress: ContainerAddress = { sectionId, blockId: source.container.blockId, ...(source.container.kind === "apartado" ? { apartadoId: source.container.apartadoId } : {}) };
  const from = findContainer(sections, sourceAddress);
  if (!from) return unchanged(sections, MISSING_REASON);

  const chosen = new Set(conceptIds);
  const ordered = resolveContentLayout(from.container).rows
    .flatMap((row) => row.columns.map((column) => column.items[0]))
    .flatMap((item) => (item?.type === "concept" && chosen.has(item.id) ? [item.id] : []))
    .filter((id) => id === source.itemId || canMoveContent(rules, { ...source, itemType: "concept", itemId: id }, target.container));
  const draggedAt = ordered.indexOf(source.itemId);

  // A full link reads from its first concept in document order: settle it before the order changes.
  const allConcepts = sections.flatMap((item) => item.blocks.flatMap((block) => [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]));
  const pinned = new Map(pinFullLinkResolution(source.itemId, allConcepts).map((concept) => [concept.id, concept]));
  const settle = (concept: Concept) => pinned.get(concept.id) ?? concept;
  const blocks = pinned.size === 0 ? section.blocks : section.blocks.map((block) => ({
    ...block,
    concepts: block.concepts.map(settle),
    apartados: block.apartados.map((apartado) => ({ ...apartado, concepts: apartado.concepts.map(settle) })),
  }));
  const dropped = applyContentDropToBlocks(blocks, source, target, rules);
  if (!dropped.changed) return unchanged(sections, "");
  let next = sections.map((item) => (item.id === sectionId ? { ...item, blocks: dropped.blocks } : item));
  if (draggedAt < 0) return { changed: true, sections: next };

  // Where the dragged one landed: the others go around its row.
  const landed = dropped.blocks.find((block) => block.id === target.container.blockId);
  const landedIn = target.container.kind === "apartado"
    ? landed?.apartados.find((apartado) => target.container.kind === "apartado" && apartado.id === target.container.apartadoId)
    : landed;
  const anchorRow = landedIn
    ? resolveContentLayout(landedIn).rows.find((row) => row.columns.some((column) => column.items.some((item) => item.type === "concept" && item.id === source.itemId)))
    : undefined;
  if (!anchorRow) return { changed: true, sections: next };
  const destination: ContainerAddress = { sectionId, blockId: target.container.blockId, ...(target.container.kind === "apartado" ? { apartadoId: target.container.apartadoId } : {}) };
  const anchor: TransferAnchor = { type: "row", rowId: anchorRow.id };

  const before = ordered.slice(0, draggedAt);
  const after = ordered.slice(draggedAt + 1);
  if (before.length) next = moveConceptsTo(next, sourceAddress, before, destination, { placement: "before", anchor }).sections;
  if (after.length) next = moveConceptsTo(next, sourceAddress, after, destination, { placement: "after", anchor }).sections;
  return { changed: true, sections: next };
}

/* ================================================================== */
/*  COPIES — new ids for everything                                    */
/* ================================================================== */

export type CopyOptions = {
  /** Keep the captured values (concept values, table cells). Formulas are kept either way. */
  includeData?: boolean;
  /** Keep the images. */
  includeImages?: boolean;
  /**
   * With the data, leave out the names of people, the phones and the emails
   * (personal-data.ts): what «Importar» and a template «con datos» bring
   * from another valuation. Copies inside the valuation keep everything.
   */
  withoutPersonalData?: boolean;
  /** With `withoutPersonalData`, the people of the source (applicant, owner, client): their names leave every text (personal-data.ts). */
  personalNames?: readonly string[];
  /**
   * A concept with a value that shares its link key with one of the document
   * the copy goes into (both valuations were made from one template) leaves
   * that link and keeps its value: "always" when theirs differs, "over-blank"
   * only when theirs is blank. Absent: it stays linked and shows theirs.
   */
  ownValues?: "always" | "over-blank";
};

type CopyContext = {
  concepts: Map<string, string>;
  tables: Map<string, string>;
  keys: Map<string, string>;
  /** Link keys shared with concepts outside the copy: the copy stays linked to them. */
  externalKeys: ReadonlySet<string>;
  /** The value shown under each link key of the document the copy goes into. */
  externalValues: ReadonlyMap<string, string>;
  options: Required<Omit<CopyOptions, "ownValues">> & Pick<CopyOptions, "ownValues">;
  /** The concepts and tables of the document the copy goes into: a formula may read them. */
  destination: ReadonlySet<string>;
  /** Every id stays: the same content without its data, for a document of its own (a template). */
  keepIds: boolean;
  /**
   * The rows of each table of the copy (by the table's id in the source) that
   * a formula the copy keeps reads: without the data they come all the same,
   * blank, so the formula reads the copy's row and not a row that is gone
   * (16 Dec 2026: an imported table read «#REF!»).
   */
  readRows: ReadonlyMap<string, ReadonlySet<string>>;
};

const COPY_ALL: Required<Omit<CopyOptions, "ownValues">> = { includeData: true, includeImages: true, withoutPersonalData: false, personalNames: [] };

function containersOf(item: Block | Apartado): Array<Block | Apartado> {
  return "apartados" in item ? [item, ...item.apartados] : [item];
}

/** The link keys of the concepts outside `inside` (by concept id). */
function keysOutside(sections: AppSection[], inside: ReadonlySet<string>): Set<string> {
  const keys = new Set<string>();
  for (const section of sections) {
    for (const block of section.blocks) {
      for (const container of containersOf(block)) {
        for (const concept of container.concepts) {
          if (inside.has(concept.id)) continue;
          if (concept.labelKey) keys.add(concept.labelKey);
          if (concept.valueKey) keys.add(concept.valueKey);
        }
      }
    }
  }
  return keys;
}

/** The value each link key shows: the first concept's that has it. */
function valuesByKey(sections: AppSection[]): Map<string, string> {
  const values = new Map<string, string>();
  for (const section of sections) {
    for (const block of section.blocks) {
      for (const container of containersOf(block)) {
        for (const { valueKey, value } of container.concepts) if (valueKey && !values.has(valueKey)) values.set(valueKey, value);
      }
    }
  }
  return values;
}

function createCopyContext(item: Block | Apartado, sections: AppSection[], options: CopyOptions, keepIds = false): CopyContext {
  const concepts = new Map<string, string>();
  const tables = new Map<string, string>();
  for (const container of containersOf(item)) {
    for (const concept of container.concepts) concepts.set(concept.id, keepIds ? concept.id : newId());
    for (const table of container.tables) tables.set(table.id, keepIds ? table.id : `tbl-${newId()}`);
  }
  const context: CopyContext = {
    concepts,
    tables,
    keys: new Map(),
    externalKeys: keepIds ? new Set() : keysOutside(sections, new Set(concepts.keys())),
    externalValues: keepIds ? new Map() : valuesByKey(sections),
    options: { ...COPY_ALL, ...options, personalNames: options.personalNames ?? [] },
    destination: new Set(sections.flatMap((section) => section.blocks.flatMap((block) => containersOf(block).flatMap((container) => [
      ...container.concepts.map((concept) => concept.id), ...container.tables.map((table) => table.id),
    ])))),
    keepIds,
    readRows: new Map(),
  };
  // Only a copy without the data leaves rows behind.
  return context.options.includeData ? context : { ...context, readRows: rowsReadByKeptFormulas(item, context) };
}

/** The rows of the tables of `item` that the formulas its copy keeps read, by table (see `CopyContext.readRows`). */
function rowsReadByKeptFormulas(item: Block | Apartado, context: CopyContext): Map<string, Set<string>> {
  const read = new Map<string, Set<string>>();
  const tablesById = new Map(containersOf(item).flatMap((container) => container.tables).flatMap((table) => (table.version === 2 ? [[table.id, table as unknown as TableV2] as const] : [])));
  const add = (tableId: string | undefined, rowIds: readonly string[]) => {
    if (!tableId || !tablesById.has(tableId)) return;
    const rows = read.get(tableId) ?? new Set<string>();
    for (const rowId of rowIds) rows.add(rowId);
    read.set(tableId, rows);
  };
  const visit = (node: FormulaExpression, home: string | undefined) => {
    if (node.type === "binary" || node.type === "compare") {
      visit(node.left, home);
      visit(node.right, home);
    } else if (node.type === "function") {
      node.args.forEach((arg) => visit(arg, home));
    } else if (node.type === "operand") {
      const { operand } = node;
      if (operand.type === "cell") add(operand.tableId ?? home, [operand.rowId]);
      else if (operand.type === "row") add(home, [operand.rowId]);
      else if (operand.type === "range") add(home, operand.cells.map((cell) => cell.rowId));
      else if (operand.type === "span") {
        // Every row between its corners, as the table shows them: the range stays the one it was.
        const tableId = operand.tableId ?? home;
        const rows = (tableId ? tablesById.get(tableId)?.rows : undefined) ?? [];
        const from = rows.findIndex((row) => row.id === operand.from.rowId);
        const to = rows.findIndex((row) => row.id === operand.to.rowId);
        if (from >= 0 && to >= 0) add(tableId, rows.slice(Math.min(from, to), Math.max(from, to) + 1).map((row) => row.id));
      }
    }
  };
  eachFormula(item, (formula, home) => {
    if (keepsFormula(formula, context)) visit(formula.expression, home);
  });
  return read;
}

/** Every formula of a Block or Apartado: of its concepts, of the cells of its tables, of their results and of the rows of their boxes (`home`: its table). */
function eachFormula(item: Block | Apartado, visit: (formula: TableFormula, home?: string) => void) {
  for (const container of containersOf(item)) {
    for (const concept of container.concepts) if (concept.formula) visit(concept.formula);
    for (const table of container.tables) {
      if (table.version !== 2) continue;
      const v2 = table as unknown as TableV2;
      for (const row of v2.rows) for (const cell of Object.values(row.cells ?? {})) if (cell?.kind === "formula") visit(cell.formula, v2.id);
      for (const group of v2.schema?.resultGroups ?? []) for (const entry of group.items) if (entry.formula) visit(entry.formula, v2.id);
      for (const boxes of [v2.schema?.ownBoxes, v2.schema?.generated?.layout]) {
        for (const rows of Object.values(boxes?.boxRows ?? {})) for (const extra of rows.extra ?? []) if (extra.cell?.kind === "formula") visit(extra.cell.formula, v2.id);
      }
    }
  }
}

/**
 * How many formulas of the Block read something its copy into `sections`
 * leaves behind (a concept or a table of another Block of the source), so the
 * copy does not keep them: with the data their figure comes, without them
 * they come blank. «Importar» says so.
 */
export function formulasLeftBehind(block: Block, sections: AppSection[], options: CopyOptions = {}): number {
  const context = createCopyContext(block, sections, options);
  let left = 0;
  eachFormula(block, (formula) => {
    if (formulaReferences(formula.expression).reads && !keepsFormula(formula, context)) left += 1;
  });
  return left;
}

function copyKey(key: string | undefined, context: CopyContext, own = false): string | undefined {
  if (!key || context.keepIds || (!own && context.externalKeys.has(key))) return key;
  let copied = context.keys.get(key);
  if (!copied) {
    copied = `${newId()}-key`;
    context.keys.set(key, copied);
  }
  return copied;
}

type IdMaps = Pick<CopyContext, "concepts" | "tables">;

function remapOperand(operand: FormulaOperand, context: IdMaps): FormulaOperand {
  if (operand.type === "concept") return { ...operand, conceptId: context.concepts.get(operand.conceptId) ?? operand.conceptId };
  if ((operand.type === "cell" || operand.type === "span") && operand.tableId) {
    return { ...operand, tableId: context.tables.get(operand.tableId) ?? operand.tableId };
  }
  return operand;
}

function remapExpression(expression: FormulaExpression, context: IdMaps): FormulaExpression {
  switch (expression.type) {
    case "operand":
      return { ...expression, operand: remapOperand(expression.operand, context) };
    case "binary":
    case "compare":
      return { ...expression, left: remapExpression(expression.left, context), right: remapExpression(expression.right, context) };
    case "function":
      return { ...expression, args: expression.args.map((arg) => remapExpression(arg, context)) };
    default:
      return expression;
  }
}

/** The formula pointing at the copies of what it pointed at inside the copy. */
function remapFormula(formula: TableFormula, context: IdMaps): TableFormula {
  return { ...formula, expression: remapExpression(formula.expression, context) };
}

/** The concepts and tables a formula reads, by id; its own table's cells have none. `reads` is whether it reads anything at all. */
function formulaReferences(expression: FormulaExpression): { reads: boolean; ids: string[] } {
  const ids: string[] = [];
  let reads = false;
  const visit = (node: FormulaExpression) => {
    if (node.type === "operand") {
      const { operand } = node;
      if (operand.type !== "constant") reads = true;
      if (operand.type === "concept") ids.push(operand.conceptId);
      else if ((operand.type === "cell" || operand.type === "span") && operand.tableId) ids.push(operand.tableId);
    } else if (node.type === "binary" || node.type === "compare") {
      visit(node.left);
      visit(node.right);
    } else if (node.type === "function") {
      node.args.forEach(visit);
    }
  };
  visit(expression);
  return { reads, ids };
}

/**
 * Whether a copy keeps the formula. Without data, one that reads nothing
 * («=1345*235») is a captured figure, and goes with them. From another
 * valuation or a template, one that reads something that does not come with
 * it would read another valuation's: with the data its figure comes instead;
 * without them it stays only when this valuation has what it reads.
 */
function keepsFormula(formula: TableFormula, context: CopyContext): boolean {
  const { reads, ids } = formulaReferences(formula.expression);
  if (!context.options.includeData && !reads) return false;
  if (context.keepIds || !context.options.withoutPersonalData) return true;
  const inside = (id: string) => context.concepts.has(id) || context.tables.has(id);
  return ids.every((id) => inside(id) || (!context.options.includeData && context.destination.has(id)));
}

/** A text of the source as the copy takes it: none without the data, and without names, phones or emails when the people's data stay. */
function copiedText(text: string, context: CopyContext): string {
  if (!context.options.includeData) return "";
  return context.options.withoutPersonalData ? withoutPersonalText(text, context) : text;
}

const withoutPersonalText = (text: string, context: CopyContext) => withoutContactData(withoutNames(text, context.options.personalNames));

const withoutPeople = (display: FormulaDisplay, context: CopyContext): FormulaDisplay =>
  display.legend && context.options.withoutPersonalData ? { ...display, legend: withoutPersonalText(display.legend, context) } : display;

/** A title that names a person's datum, or a concept filled with who signs: its value is personal. */
const isPersonalConcept = (concept: Concept) => isPersonalDataTitle(concept.label) || followsSigners(concept);

/**
 * What an imported concept that comes blank shows: the value of the destination's concept it
 * stays linked to. Blank, it would be read by every concept of that link that
 * comes after it, and their datum would be gone from view.
 */
function blankOrTheirs(concept: Concept, value: string, context: CopyContext): string {
  if (value.trim() || concept.valueKey === undefined || !context.options.withoutPersonalData) return value;
  return context.externalValues.get(concept.valueKey) ?? value;
}

/** The copy leaves a link key of the destination: its value would be hidden by theirs (`ownValues`). */
function keepsOwnValue(concept: Concept, value: string, context: CopyContext): boolean {
  const theirs = concept.valueKey === undefined ? undefined : context.externalValues.get(concept.valueKey);
  if (theirs === undefined || !value.trim() || theirs === value) return false;
  return context.options.ownValues === "always" || (context.options.ownValues === "over-blank" && !theirs.trim());
}

function copyConcept(concept: Concept, context: CopyContext): Concept {
  // A formula shown is the method's, not a datum of the property: it comes with every copy, without names like any text.
  const shown = concept.formulaDisplay ? withoutPeople(concept.formulaDisplay, context) : undefined;
  const value = shown ? concept.value
    : context.options.withoutPersonalData && isPersonalConcept(concept) ? "" : copiedText(concept.value, context);
  const own = keepsOwnValue(concept, value, context);
  const copy: Concept = {
    ...concept,
    id: context.concepts.get(concept.id) ?? newId(),
    labelKey: copyKey(concept.labelKey, context, own),
    valueKey: copyKey(concept.valueKey, context, own),
    value: blankOrTheirs(concept, value, context),
    ...(shown ? { formulaDisplay: shown } : {}),
  };
  if (concept.formula) {
    if (keepsFormula(concept.formula, context)) copy.formula = remapFormula(concept.formula, context);
    else delete copy.formula;
  }
  if (!copy.labelKey) delete copy.labelKey;
  if (!copy.valueKey) delete copy.valueKey;
  return copy;
}

/** A table row is data when one of its cells holds a written value. */
const rowHasFormula = (row: TableRow) => Object.values(row.cells ?? {}).some((cell) => cell?.kind === "formula");

/**
 * A cell of a copied table holding `value`: its format goes with it, and so
 * does the datum it follows while it keeps its text (cell-links.ts); a cell
 * left blank (no data, a person's datum) follows nothing.
 */
function copiedCell(cell: TableRow["cells"][string], value: string) {
  const link = cell.kind === "value" && cell.link && value !== "" && value === cell.value ? cell.link : undefined;
  return { kind: "value" as const, value, ...(cell.format ? { format: cell.format } : {}), ...(link ? { link } : {}) };
}

function copyTable(table: TableContent, context: CopyContext): TableContent {
  const id = context.tables.get(table.id) ?? `tbl-${newId()}`;
  const personal = context.options.includeData && context.options.withoutPersonalData;
  if (table.version !== 2) {
    // A column titled as a person's datum comes blank; any other cell without the emails and phones in it.
    const blankColumns = new Set(personal ? table.columns.flatMap((title, index) => (isPersonalDataTitle(title) ? [index] : [])) : []);
    const rows = !context.options.includeData
      ? table.rows.slice(0, 1).map((row) => row.map(() => ""))
      : personal
        ? table.rows.map((row) => row.map((cell, index) =>
            blankColumns.has(index) || (index > 0 && isPersonalDataTitle(row[0] ?? "")) ? "" : withoutPersonalText(cell, context)))
        : table.rows;
    return { ...table, id, rows };
  }
  const blankColumns = new Set(personal
    ? ((table as unknown as { columns?: Array<{ id: string; name?: string }> }).columns ?? []).filter((column) => isPersonalDataTitle(column.name ?? "")).map((column) => column.id)
    : []);
  const rows = table.rows as unknown as TableRow[];
  // The row of a person's datum («Propietario | …») is told by its first column's text.
  const firstColumn = (table as unknown as { columns?: Array<{ id: string }> }).columns?.[0]?.id;
  const personalRow = (row: TableRow) => {
    const first = firstColumn ? row.cells?.[firstColumn] : undefined;
    return personal && first?.kind === "value" && isPersonalDataTitle(first.value);
  };
  // A method's settings (its weights, its exponent, its factors) are not the property's data: they come without it too.
  const settings = new Set((table.schema as TableSchema | undefined)?.settingColumns ?? []);
  const isSetting = (columnId: string) => !context.options.includeData && settings.has(columnId);
  const keptValue = (row: TableRow, columnId: string, value: string) =>
    blankColumns.has(columnId) || (columnId !== firstColumn && personalRow(row)) ? "" : copiedText(value, context);
  const results = (table as unknown as { formulaResults?: Record<string, { ok: boolean; value?: unknown }> }).formulaResults;
  /** The figure a formula gave in the source, when the formula itself does not come. */
  const figureOf = (row: TableRow, columnId: string) => {
    const result = results?.[`${row.id}:${columnId}`];
    return result?.ok && (typeof result.value === "number" || typeof result.value === "string") ? String(result.value) : "";
  };
  const remapped = rows.map((row) => ({
    ...row,
    cells: Object.fromEntries(Object.entries(row.cells ?? {}).map(([columnId, cell]) => [
      columnId,
      cell.kind === "formula" && keepsFormula(cell.formula, context)
        ? { ...cell, formula: remapFormula(cell.formula, context) }
        : copiedCell(cell, cell.kind === "value" && isSetting(columnId) ? cell.value : keptValue(row, columnId, cell.kind === "formula" ? figureOf(row, columnId) : cell.value)),
    ])),
  }));
  // Without data the table keeps its headers, its formula rows, the rows those formulas read (blank) and one empty row to start from.
  const readRows = context.readRows.get(table.id);
  const holdsSetting = (row: TableRow) => Object.entries(row.cells ?? {}).some(([columnId, cell]) => settings.has(columnId) && cell.kind === "value" && cell.value.trim() !== "");
  const kept = context.options.includeData ? remapped : remapped.filter((row) => rowHasFormula(row) || holdsSetting(row) || readRows?.has(row.id) === true);
  const finalRows = kept.length || !remapped.length ? kept : [remapped[0]];
  const stored = table.schema as TableSchema | undefined;
  const boxResults = (table as unknown as { boxResults?: BoxResults }).boxResults ?? {};
  const schema = context.options.includeData && !personal ? stored && schemaWithBoxes(stored, context, boxResults) : stored && schemaWithoutData(stored, context);
  const copiedSchema = schema?.resultGroups
    ? {
        ...schema,
        resultGroups: schema.resultGroups.map((group) => ({
          ...group,
          items: group.items.map((item) => {
            if (!item.formula) return item;
            if (keepsFormula(item.formula, context)) return { ...item, formula: remapFormula(item.formula, context) };
            const { formula: _figure, ...rest } = item;
            return rest;
          }),
        })),
      }
    : schema;
  const { formulaResults: _derived, boxResults: _boxes, ...content } = table as TableContent & { formulaResults?: unknown; boxResults?: unknown };
  return {
    ...content,
    id,
    rows: finalRows as unknown as TableContent["rows"],
    ...(copiedSchema ? { schema: copiedSchema } : {}),
  };
}

/** The table's settings with the formulas of the rows of its boxes pointing at the copies of what they read. */
function schemaWithBoxes(schema: TableSchema, context: CopyContext, results: BoxResults): TableSchema {
  const own = schema.ownBoxes ? copiedBoxes(schema.ownBoxes, context, results) : null;
  const layout = schema.generated ? copiedBoxes(schema.generated.layout, context, results) : null;
  if (!own && !layout) return schema;
  return {
    ...schema,
    ...(own ? { ownBoxes: own } : {}),
    ...(layout && schema.generated ? { generated: { ...schema.generated, layout: { ...schema.generated.layout, ...layout } } } : {}),
  };
}

/**
 * The table's settings without what was written in them: its notes and the
 * figures of its boxes are texts like its cells, and a table of a calculation
 * keeps its former cells in `generated`.
 */
function schemaWithoutData(schema: TableSchema, context: CopyContext): TableSchema {
  const { generated, notes, summaryBoxes: written, ownBoxes, ...rest } = schema;
  const summaryBoxes = written?.map((box) => ({ ...box, rows: box.rows.map((row) => ({ ...row, value: isPersonalDataTitle(row.label) ? "" : copiedText(row.value, context) })) }));
  const arrangement = generated ? copiedBoxes(generated.layout, context, {}) : null;
  return {
    ...rest,
    ...(ownBoxes ? { ownBoxes: copiedBoxes(ownBoxes, context, {}) ?? ownBoxes } : {}),
    // How its boxes are arranged comes, over the boxes without their figures: the calculation writes the rest again.
    ...(generated && arrangement ? {
      generated: {
        source: { id: generated.source.id, title: "", version: 2 as const, columns: generated.source.columns, rows: [], schema: { zones: [], ...(summaryBoxes ? { summaryBoxes } : {}) } },
        layout: arrangement,
      },
    } : {}),
    ...(notes && context.options.includeData ? { notes: notes.map((note) => ({ ...note, text: copiedText(note.text, context) })) } : {}),
    ...(summaryBoxes ? { summaryBoxes } : {}),
  };
}

type BoxResults = Record<string, { ok: boolean; value?: unknown }>;

/** How the boxes of a table are arranged, with the rows of the appraiser's as the copy takes them; null when nothing is. */
function copiedBoxes(boxes: TableBoxes, context: CopyContext, results: BoxResults): TableBoxes | null {
  const { boxLabels, boxRows, boxes: arrangement, boxFrame, boxStyle } = boxes;
  if (!boxLabels && !boxRows && !arrangement && !boxFrame && !boxStyle) return null;
  const personal = context.options.withoutPersonalData === true;
  const labelOf = (text: string) => (personal ? withoutPersonalText(text, context) : text);
  const kept: TableBoxes = {
    ...(boxLabels ? { boxLabels: Object.fromEntries(Object.entries(boxLabels).map(([key, text]) => [key, labelOf(text)])) } : {}),
    ...(boxRows ? { boxRows } : {}),
    ...(arrangement ? { boxes: arrangement } : {}),
    ...(boxFrame ? { boxFrame } : {}),
    ...(boxStyle ? { boxStyle } : {}),
  };
  return withBoxCells(kept, (row, key) => {
    const { cell, ...written } = row;
    const label = labelOf(row.label);
    if (cell?.kind === "formula" && keepsFormula(cell.formula, context)) return { ...written, label, value: "", cell: { ...cell, formula: remapFormula(cell.formula, context) } };
    const result = results[key];
    const figure = cell?.kind === "formula" ? (result?.ok && context.options.includeData ? String(result.value ?? "") : "") : row.value;
    return { ...written, label, value: personal && isPersonalDataTitle(row.label) ? "" : copiedText(figure, context) };
  });
}

/** An image with its captions and name without the people's data, when those stay. */
function copyImage(image: ImageContent, id: string, context: CopyContext): ImageContent {
  // A croquis known by its old fixed id stays a croquis under its new id.
  const copy = { ...withLegacyCroquisMarker(image), id };
  if (!context.options.withoutPersonalData) return copy;
  return {
    ...copy,
    title: withoutPersonalText(copy.title, context),
    ...(copy.captionText ? { captionText: withoutPersonalText(copy.captionText, context) } : {}),
    ...(copy.captions ? { captions: copy.captions.map((caption) => ({ ...caption, text: withoutPersonalText(caption.text, context) })) } : {}),
  };
}

function copyContent<T extends Block | Apartado>(container: T, context: CopyContext): T {
  const images = new Map<string, string>();
  const keptImages: ImageContent[] = context.options.includeImages
    ? container.images.map((image) => {
        const id = context.keepIds ? image.id : newId();
        images.set(image.id, id);
        return copyImage(image, id, context);
      })
    : [];
  const refId = (type: "concept" | "image" | "table", id: string) =>
    (type === "concept" ? context.concepts : type === "table" ? context.tables : images).get(id);
  // The layout as the source shows it, resolved against its own content before its ids change: one never
  // saved (a valuation of before) or with refs of its own gone stale would otherwise be rebuilt from the
  // copy, with its images and tables side by side where the source had them apart (video 8.5, 3:35).
  const sourceLayout = container.contentLayout || container.concepts.length || container.tables.length || container.images.length
    ? resolveContentLayout(container)
    : undefined;
  const contentLayout = sourceLayout
    ? {
        version: 2 as const,
        rows: sourceLayout.rows.map((row) => ({
          ...row,
          columns: row.columns
            .map((column) => ({
              ...column,
              items: column.items
                .map((item) => {
                  const id = refId(item.type, item.id);
                  return id ? { ...item, id } : null;
                })
                .filter((item): item is NonNullable<typeof item> => item !== null),
            }))
            .filter((column) => column.items.length > 0),
        })).filter((row) => row.columns.length > 0),
      }
    : undefined;
  return {
    ...container,
    concepts: container.concepts.map((concept) => copyConcept(concept, context)),
    tables: container.tables.map((table) => copyTable(table, context)),
    images: keptImages,
    ...(contentLayout ? { contentLayout } : {}),
    // The extra data of the carátula's header: their names stay, what was written in them is data.
    ...("headerFields" in container && container.headerFields
      ? { headerFields: container.headerFields.map((field) => ({ ...field, value: context.options.withoutPersonalData && isPersonalDataTitle(field.label) ? "" : copiedText(field.value, context) })) }
      : {}),
  };
}

function copyApartadoWith(apartado: Apartado, context: CopyContext): Apartado {
  const copy = copyContent(apartado, context);
  return { ...copy, id: context.keepIds ? apartado.id : newId(), contentLayout: resolveContentLayout(copy) };
}

/**
 * A copy of the Apartado with new ids for itself and all it holds. `sections`
 * is the document the copy goes into: links to concepts outside the copy are
 * kept against it.
 */
export function copyApartado(apartado: Apartado, sections: AppSection[], options: CopyOptions = {}): Apartado {
  return copyApartadoWith(apartado, createCopyContext(apartado, sections, options));
}

/** A copy of the Block with new ids for itself, its Apartados and all they hold. */
export function copyBlock(block: Block, sections: AppSection[], options: CopyOptions = {}): Block {
  return copyBlockWith(block, createCopyContext(block, sections, options));
}

/**
 * The Block as it is, ids included, without the data or the images the
 * options leave out: what a template keeps of it.
 */
export function blockWithoutData(block: Block, options: CopyOptions): Block {
  return copyBlockWith(block, createCopyContext(block, [], options, true));
}

function copyBlockWith(block: Block, context: CopyContext): Block {
  const apartadoIds = new Map<string, string>();
  const apartados = block.apartados.map((apartado) => {
    const copy = copyApartadoWith(apartado, context);
    apartadoIds.set(apartado.id, copy.id);
    return copy;
  });
  const content = copyContent(block, context);
  // The order of the source as it shows it (its flow resolved against its own content), with the copy's ids.
  const sourceFlow = isBlockFlowV2(block.blockFlow) ? resolveBlockFlowV2(block) : undefined;
  const blockFlow = sourceFlow
    ? {
        version: 2 as const,
        rows: sourceFlow.rows.map((row) => ({
          ...row,
          id: context.keepIds ? row.id : newId(),
          items: row.items.map((item) => item.type === "apartado"
            ? { ...item, apartadoId: apartadoIds.get(item.apartadoId) ?? item.apartadoId }
            : item),
        })),
      }
    : undefined;
  return withReconciledBlock({
    ...content,
    id: context.keepIds ? block.id : newId(),
    apartados,
    ...(blockFlow ? { blockFlow } : {}),
  });
}

/** Images of Datos generales are files of their own service, known by id: a copy cannot take them there. */
function withoutImagesFor<T extends Block | Apartado>(sectionId: string, item: T): T {
  if (!isRelationManagedImageSection(sectionId)) return item;
  const strip = <C extends Block | Apartado>(container: C): C => {
    const next = { ...container, images: [] };
    return { ...next, contentLayout: resolveContentLayout(next) };
  };
  if (!("apartados" in item)) return strip(item);
  const block = item as Block;
  return withReconciledBlock(strip({ ...block, apartados: block.apartados.map(strip) })) as T;
}

const hasImages = (item: Block | Apartado) => containersOf(item).some((container) => container.images.length > 0);

/* ================================================================== */
/*  BLOCKS                                                             */
/* ================================================================== */

function insertBlock(sections: AppSection[], sectionId: string, block: Block, afterBlockId?: string): AppSection[] {
  return sections.map((section) => {
    if (section.id !== sectionId) return section;
    const index = afterBlockId ? section.blocks.findIndex((item) => item.id === afterBlockId) : -1;
    const blocks = [...section.blocks];
    blocks.splice(index >= 0 ? index + 1 : blocks.length, 0, block);
    return { ...section, blocks };
  });
}

/** A copy of the Block right after it. */
export function duplicateBlock(sections: AppSection[], sectionId: string, blockId: string): TransferResult {
  const section = sections.find((item) => item.id === sectionId);
  const block = section?.blocks.find((item) => item.id === blockId);
  if (!section || !block) return unchanged(sections, MISSING_REASON);
  const lock = blockCopyLockReason(section, blockId);
  if (lock) return unchanged(sections, lock);
  return { changed: true, sections: insertBlock(sections, sectionId, copyBlock(block, sections), blockId) };
}

/** Moves the Block to the end of another section, with its ids. */
export function moveBlockToSection(sections: AppSection[], sectionId: string, blockId: string, destinationSectionId: string): TransferResult {
  if (sectionId === destinationSectionId) return unchanged(sections, "El bloque ya está en esa sección.");
  const section = sections.find((item) => item.id === sectionId);
  const destination = sections.find((item) => item.id === destinationSectionId);
  const block = section?.blocks.find((item) => item.id === blockId);
  if (!section || !destination || !block) return unchanged(sections, MISSING_REASON);
  const lock = blockMoveLockReason(section, blockId) ?? destinationContentReason(destination, block);
  if (lock) return unchanged(sections, lock);
  if (isRelationManagedImageSection(destinationSectionId) && hasImages(block)) {
    return unchanged(sections, "Las imágenes de Datos generales se suben en esa sección: quita las imágenes del bloque antes de moverlo ahí.");
  }
  const removed = sections.map((item) => item.id !== sectionId ? item : { ...item, blocks: item.blocks.filter((candidate) => candidate.id !== blockId) });
  return { changed: true, sections: insertBlock(removed, destinationSectionId, block) };
}

/** A copy of the Block (taken earlier) pasted at the end of a section, or after one of its Blocks. */
export function pasteBlock(sections: AppSection[], destinationSectionId: string, block: Block, options: CopyOptions & { afterBlockId?: string } = {}): TransferResult {
  const destination = sections.find((item) => item.id === destinationSectionId);
  if (!destination) return unchanged(sections, MISSING_REASON);
  const contentLock = destinationContentReason(destination, block);
  if (contentLock) return unchanged(sections, contentLock);
  const copy = withoutImagesFor(destinationSectionId, copyBlock(block, sections, options));
  return { changed: true, sections: insertBlock(sections, destinationSectionId, copy, options.afterBlockId) };
}

/* ================================================================== */
/*  APARTADOS                                                          */
/* ================================================================== */

/** The Block with `apartado` placed right after `afterApartadoId` in its flow, or at its end. */
function insertApartado(block: Block, apartado: Apartado, afterApartadoId?: string): Block {
  const apartados = [...block.apartados];
  const index = afterApartadoId ? apartados.findIndex((item) => item.id === afterApartadoId) : -1;
  apartados.splice(index >= 0 ? index + 1 : apartados.length, 0, apartado);
  const flow = resolveBlockFlowV2(block);
  if (!flow || !afterApartadoId) return withReconciledBlock({ ...block, apartados });
  const rowIndex = flow.rows.findIndex((row) => row.items.some((item) => item.type === "apartado" && item.apartadoId === afterApartadoId));
  if (rowIndex < 0) return withReconciledBlock({ ...block, apartados });
  const rows = [...flow.rows];
  rows.splice(rowIndex + 1, 0, { id: newId(), items: [{ type: "apartado", apartadoId: apartado.id }] });
  return withReconciledBlock({ ...block, apartados, blockFlow: { version: 2, rows } });
}

function removeApartado(block: Block, apartadoId: string): Block {
  return withReconciledBlock({ ...block, apartados: block.apartados.filter((item) => item.id !== apartadoId) });
}

/** A copy of the Apartado right after it. */
export function duplicateApartado(sections: AppSection[], sectionId: string, blockId: string, apartadoId: string): TransferResult {
  const found = findContainer(sections, { sectionId, blockId, apartadoId });
  if (!found) return unchanged(sections, MISSING_REASON);
  const lock = structureLockReason(found.section, blockId);
  if (lock) return unchanged(sections, lock);
  const copy = copyApartado(found.container as Apartado, sections);
  return { changed: true, sections: mapBlock(sections, sectionId, blockId, (block) => insertApartado(block, copy, apartadoId)) };
}

/**
 * The Apartado's pinned tables (the measures of the Terreno, the cost
 * captures) are found in their section, whatever block holds them: the
 * Apartado goes with them to any block of its section, beside another one
 * too (video 10.3, 03:55: «¿por qué no puedo poner un subbloque al lado de
 * otro?»), but not to another section.
 */
function hasPinnedContent(section: AppSection, apartado: Apartado) {
  const { pinnedItems } = contentMoveRulesForSection(section);
  return apartado.tables.some((table) => pinnedItems.has(contentItemKey("table", table.id)));
}

const PINNED_APARTADO_REASON = "Este apartado tiene una tabla que se llena en esta sección: se mueve dentro de ella, no a otra.";

/**
 * The Blocks of the section an Apartado is dragged between, as with "Mover
 * a…": every Block whose structure is not locked, in the carátula too (its
 * assumptions and conclusion as well).
 */
export function apartadoDragBlockIds(section: AppSection): Set<string> {
  return new Set(section.blocks.filter((block) => structureLockReason(section, block.id) === null).map((block) => block.id));
}

/**
 * Why the Apartado cannot be dragged to another Block of its section, or
 * null: in the carátula, one with tables or images (the carátula takes
 * concepts and subbloques only). One with a pinned table goes to any Block
 * of its section, as any other.
 */
export function apartadoCrossBlockReason(section: AppSection, apartado: Apartado): string | null {
  return destinationContentReason(section, apartado);
}

/** Beside a subbloque of the destination Block: on its left or right, or over or under it in its column. */
export type ApartadoBeside = { apartadoId: string; placement: "left" | "right" | "above" | "below" };

/**
 * Moves the Apartado, with its ids, to another Block of this or another
 * section: at its end, or at `position` (also inside its own Block); with
 * `beside`, next to a subbloque of the destination as in its own Block.
 */
export function moveApartadoTo(
  sections: AppSection[],
  source: Required<ContainerAddress>,
  destination: Omit<ContainerAddress, "apartadoId">,
  position?: TransferPosition,
  beside?: ApartadoBeside,
): TransferResult {
  const sameBlock = source.sectionId === destination.sectionId && source.blockId === destination.blockId;
  if (sameBlock && !position) return unchanged(sections, "El apartado ya está en ese bloque.");
  const from = findContainer(sections, source);
  const to = findContainer(sections, destination);
  if (!from || !to) return unchanged(sections, MISSING_REASON);
  const lock = structureLockReason(from.section, source.blockId) ?? structureLockReason(to.section, destination.blockId);
  if (lock) return unchanged(sections, lock);
  const apartado = from.container as Apartado;
  const contentLock = destinationContentReason(to.section, apartado);
  if (contentLock) return unchanged(sections, contentLock);
  if (source.sectionId !== destination.sectionId && hasPinnedContent(from.section, apartado)) return unchanged(sections, PINNED_APARTADO_REASON);
  if (isRelationManagedImageSection(destination.sectionId) && apartado.images.length && !sameBlock) {
    return unchanged(sections, "Las imágenes de Datos generales se suben en esa sección: quita las imágenes del apartado antes de moverlo ahí.");
  }
  const removed = mapBlock(sections, source.sectionId, source.blockId, (block) => removeApartado(block, apartado.id));
  const placed = (block: Block) => {
    const at = placeApartado(block, apartado, position ?? AT_END);
    const flow = beside ? resolveBlockFlowV2(at) : null;
    if (!beside || !flow) return at;
    const result = moveBlockFlowV2Apartado(flow, { apartadoId: apartado.id, target: { type: "apartado", apartadoId: beside.apartadoId, placement: beside.placement } });
    return result.changed ? withReconciledBlock({ ...at, blockFlow: result.flow }) : at;
  };
  return { changed: true, sections: mapBlock(removed, destination.sectionId, destination.blockId, placed) };
}

/** The Block with `apartado` at `position` in its flow. */
function placeApartado(block: Block, apartado: Apartado, position: TransferPosition): Block {
  const flow = resolveBlockFlowV2(block);
  const apartados = [...block.apartados, apartado];
  if (!flow) return withReconciledBlock({ ...block, apartados });
  const rows = [...flow.rows];
  rows.splice(flowInsertionIndex(flow, position), 0, { id: `bf-${newId()}`, items: [{ type: "apartado", apartadoId: apartado.id }] });
  return withReconciledBlock({ ...block, apartados, blockFlow: { version: 2, rows } });
}

/** A copy of the Apartado (taken earlier) pasted at the end of a Block. */
export function pasteApartado(sections: AppSection[], destination: Omit<ContainerAddress, "apartadoId">, apartado: Apartado, options: CopyOptions = {}): TransferResult {
  const to = findContainer(sections, destination);
  if (!to) return unchanged(sections, MISSING_REASON);
  const lock = structureLockReason(to.section, destination.blockId) ?? destinationContentReason(to.section, apartado);
  if (lock) return unchanged(sections, lock);
  const copy = withoutImagesFor(destination.sectionId, copyApartado(apartado, sections, options));
  return { changed: true, sections: mapBlock(sections, destination.sectionId, destination.blockId, (block) => insertApartado(block, copy)) };
}

/* ================================================================== */
/*  DESTINATIONS — what the pickers offer                              */
/* ================================================================== */

export type TransferDestination = {
  address: ContainerAddress;
  sectionTitle: string;
  blockTitle: string;
  apartadoTitle?: string;
  /** Where the moved things are now: choosing it only changes their place inside it. */
  here?: boolean;
};

const sectionName = (section: AppSection) => section.title || section.label || section.id;
const blockName = (block: Block, section: AppSection) => block.title || sectionName(section);

/** Every Block and Apartado the chosen concepts may go to; the source too, to change their place inside it. */
export function conceptDestinations(sections: AppSection[], source: ContainerAddress): TransferDestination[] {
  const from = findContainer(sections, source);
  if (!from) return [];
  const sourceLocked = blockLockReason(from.section, source.blockId) !== null;
  const destinations: TransferDestination[] = [];
  for (const section of sections) {
    const { lockedBlockIds } = contentMoveRulesForSection(section);
    for (const block of section.blocks) {
      const sameBlock = section.id === source.sectionId && block.id === source.blockId;
      if (!sameBlock && (sourceLocked || lockedBlockIds.has(block.id))) continue;
      const base = { sectionTitle: sectionName(section), blockTitle: blockName(block, section) };
      const blockAddress = { sectionId: section.id, blockId: block.id };
      destinations.push({ ...base, address: blockAddress, here: sameContainer(blockAddress, source) });
      for (const apartado of block.apartados) {
        const address = { ...blockAddress, apartadoId: apartado.id };
        destinations.push({ ...base, address, apartadoTitle: apartado.title, here: sameContainer(address, source) });
      }
    }
  }
  return destinations;
}

/** Every Block and Apartado the chosen concepts, images and tables may go to together (the carátula takes concepts only). */
export function contentDestinations(sections: AppSection[], source: ContainerAddress, refs: readonly ContentRef[]): TransferDestination[] {
  const chosen = new Set(refs.map(refKey));
  return conceptDestinations(sections, source).filter((destination) => destination.here || !contentDestinationReason(source, destination.address, chosen));
}

/** The sections a Block may move to: the carátula only for a Block of concepts and subbloques. */
export function blockDestinationSections(sections: AppSection[], sectionId: string, block?: Block): AppSection[] {
  return sections.filter((section) => section.id !== sectionId && !(block && destinationContentReason(section, block)));
}

/** The Blocks an Apartado may move or be pasted to; `current` is the Block it is in, offered to change its place there. */
export function apartadoDestinations(sections: AppSection[], current?: Omit<ContainerAddress, "apartadoId">, apartado?: Apartado): TransferDestination[] {
  return sections.flatMap((section) => section.blocks
    .filter((block) => structureLockReason(section, block.id) === null)
    .filter(() => !(apartado && destinationContentReason(section, apartado)))
    .map((block) => ({
      address: { sectionId: section.id, blockId: block.id },
      sectionTitle: sectionName(section),
      blockTitle: blockName(block, section),
      here: Boolean(current && section.id === current.sectionId && block.id === current.blockId),
    })));
}

/** A place inside the chosen Block or Apartado, as the picker offers it. */
export type TransferPositionOption = { key: string; label: string; position: TransferPosition };

const POSITION_LABEL_LENGTH = 48;

function shortName(text: string | undefined, fallback: string): string {
  const plain = stripTextMarks(text ?? "").replace(/\s+/g, " ").trim();
  if (!plain) return fallback;
  return plain.length > POSITION_LABEL_LENGTH ? `${plain.slice(0, POSITION_LABEL_LENGTH - 1)}…` : plain;
}

/**
 * The places inside a Block or Apartado where moved concepts or a moved
 * Apartado may go: before each of its rows (and, in a Block, before each of
 * its Apartados), or at the end. What is being moved is not a place.
 */
export function transferPositions(
  sections: AppSection[],
  destination: ContainerAddress,
  moving: { conceptIds?: readonly string[]; apartadoId?: string; item?: ContentItem; refs?: readonly ContentRef[] } = {},
): TransferPositionOption[] {
  const found = findContainer(sections, destination);
  if (!found) return [];
  const { container } = found;
  const movingConcepts = new Set(moving.conceptIds ?? []);
  const movingItems = new Set([...(moving.refs ?? []), ...(moving.item ? [moving.item] : [])].map(refKey));
  const layout = resolveContentLayout(container);
  const rowsById = new Map(layout.rows.map((row) => [row.id, row]));
  const names = new Map<string, string>([
    ...container.concepts.map((concept) => [concept.id, shortName(concept.label, "concepto sin nombre")] as const),
    ...container.images.map((image) => [image.id, shortName(image.title, "imagen")] as const),
    ...container.tables.map((table) => [table.id, shortName(table.title, "tabla")] as const),
  ]);

  const options: TransferPositionOption[] = [];
  const contentRow = (rowId: string) => {
    const row = rowsById.get(rowId);
    if (!row) return;
    const items = row.columns.flatMap((column) => column.items.slice(0, 1));
    const staying = items.filter((item) => !(item.type === "concept" && movingConcepts.has(item.id)) && !movingItems.has(refKey(item)));
    if (!staying.length) return;
    options.push({
      key: `row:${rowId}`,
      label: `Antes de «${staying.map((item) => names.get(item.id) ?? item.type).join(" · ")}»`,
      position: { placement: "before", anchor: { type: "row", rowId } },
    });
  };

  const flow = "apartados" in container ? resolveBlockFlowV2(container) : undefined;
  if (!flow) {
    layout.rows.forEach((row) => contentRow(row.id));
  } else {
    const apartados = new Map((container as Block).apartados.map((apartado) => [apartado.id, apartado]));
    for (const row of flow.rows) {
      const first = row.items[0];
      if (first?.type === "content-row") {
        contentRow(first.rowId);
        continue;
      }
      const staying = row.items.flatMap((item) => (item.type === "apartado" && item.apartadoId !== moving.apartadoId ? [item.apartadoId] : []));
      if (!staying.length) continue;
      const titles = staying.map((id) => `«${shortName(apartados.get(id)?.title, "sin título")}»`);
      options.push({
        key: `apartado:${staying[0]}`,
        label: titles.length === 1 ? `Antes del subbloque ${titles[0]}` : `Antes de los subbloques ${titles.join(" y ")}`,
        position: { placement: "before", anchor: { type: "apartado", apartadoId: staying[0] } },
      });
    }
  }
  options.push({ key: "end", label: "Al final", position: AT_END });
  return options;
}

/* ================================================================== */
/*  TABLES AND IMAGES — «Duplicar», «Mover a…» and inserting in place   */
/* ================================================================== */

/** A table or an image of a Block or Apartado. */
export type ContentItem = { type: "table" | "image"; id: string };

const CALCULATED_TABLE_REASON = "Esta tabla la escribe el cálculo: no se mueve. «Duplicar» hace una copia tuya, con lo que muestra ahora.";
const PINNED_TABLE_REASON = "Esta tabla se llena desde su lugar: no se mueve.";
const DATOS_IMAGES_REASON = "Las imágenes de Datos generales se suben en esa sección: no se llevan ahí desde otra, ni de ahí a otra.";

function holdsItem(container: Block | Apartado, item: ContentItem): boolean {
  return item.type === "table" ? container.tables.some((table) => table.id === item.id) : container.images.some((image) => image.id === item.id);
}

/** The layout row that holds the item, or undefined. */
function rowOfItem(container: Block | Apartado, item: ContentItem): ContentLayoutRowV2 | undefined {
  return resolveContentLayout(container).rows.find((row) => row.columns.some((column) => column.items.some((ref) => ref.type === item.type && ref.id === item.id)));
}

/**
 * Why the item cannot be duplicated (or moved), or null. A photo of Datos
 * generales is duplicated too: its copy keeps the file (image-source.ts), as
 * «Duplicar» of «Seleccionar conceptos» does (QA of video 9.12, 06:52).
 */
export function contentItemLockReason(sections: AppSection[], address: ContainerAddress, item: ContentItem): string | null {
  const found = findContainer(sections, address);
  if (!found || !holdsItem(found.container, item)) return MISSING_REASON;
  if (item.type === "table" && !isOwnTable(item)) return CALCULATED_TABLE_REASON;
  return null;
}

/** Why a table or image cannot be duplicated: only when it is not there; a table of the calculation is copied as his own. */
export function contentItemDuplicateLockReason(sections: AppSection[], address: ContainerAddress, item: ContentItem): string | null {
  const found = findContainer(sections, address);
  return !found || !holdsItem(found.container, item) ? MISSING_REASON : null;
}

/**
 * A table the calculation writes as a table of the appraiser's own (video
 * 9.16, 19:46: «si yo quisiera duplicar esta tabla para llevarla al otro
 * lado, cambiar los nombres y usarla»): its columns, headers, rows and
 * format as the editor shows them, every figure written as text, the
 * formulas he wrote in it kept; the calculation never writes it again.
 */
export function ownCopyOfCalculatedTable(table: TableContent): TableContent {
  const v2 = ensureTableV2(table);
  // A plain grid of the calculation (the offer level) is a table to edit once it is his.
  const { generated, capture: _capture, plain: _plain, ...schema } = v2.schema ?? { zones: [] };
  const rows = v2.rows.map((row) => ({
    ...row,
    cells: Object.fromEntries(Object.entries(row.cells).map(([id, cell]) => [id, cell.kind === "value"
      ? { kind: "value" as const, value: cell.value, ...(cell.format ? { format: cell.format } : {}) }
      : { kind: "formula" as const, formula: cell.formula, ...(cell.format ? { format: cell.format } : {}) }])),
  }));
  const boxes = generated ? boxesPart(generated.layout) : undefined;
  const own: TableV2 = { ...v2, rows, schema: { ...schema, ...(boxes && Object.keys(boxes).length ? { ownBoxes: boxes } : {}) } };
  const { formulaResults: _results, boxResults: _boxes, ...plain } = own as TableV2 & { formulaResults?: unknown; boxResults?: unknown };
  return plain as unknown as TableContent;
}

/**
 * The container with `table` or `image` added, in a row of its own at
 * `position`. The row is placed before the item joins the lists: the layout
 * would otherwise place it already, beside the images of the last row.
 */
function withPlacedItem<T extends Block | Apartado>(container: T, added: { table?: TableContent; image?: ImageContent }, position: TransferPosition): T {
  const ref: ContentItem = added.table ? { type: "table", id: added.table.id } : { type: "image", id: added.image!.id };
  const [row] = freshRows(resolveContentLayout(container), [[{ id: `c-${newId()}`, items: [ref] }]]);
  const placed = placeRows(container, [row], position);
  return {
    ...placed,
    tables: added.table ? [...placed.tables, added.table] : placed.tables,
    images: added.image ? [...placed.images, added.image] : placed.images,
  };
}

/**
 * A copy of the table or image right after it, in a row of its own (video
 * 9.12, 06:52: «quería nada más duplicar para que me apareciera otra»), as
 * «Duplicar» of a concept. The table keeps its columns, rows, data and
 * format; a formula that reads its own cells reads the copy's.
 */
export function duplicateContentItem(sections: AppSection[], address: ContainerAddress, item: ContentItem): TransferResult {
  const lock = contentItemDuplicateLockReason(sections, address, item);
  if (lock) return unchanged(sections, lock);
  const { container } = findContainer(sections, address)!;
  const row = rowOfItem(container, item);
  const position: TransferPosition = row ? { placement: "after", anchor: { type: "row", rowId: row.id } } : AT_END;
  if (item.type === "table") {
    const found = container.tables.find((candidate) => candidate.id === item.id)!;
    // A table the calculation writes is copied as one of his own, with what it shows now (video 9.16, 19:46).
    const table = isOwnTable(found) ? found : ownCopyOfCalculatedTable(found);
    const context = createCopyContext({ ...container, concepts: [], tables: [table], images: [] } as Apartado, sections, {});
    const copy = copyTable(table, context);
    return { changed: true, sections: mapContainer(sections, address, (current) => withPlacedItem(current, { table: copy }, position)) };
  }
  const image = container.images.find((candidate) => candidate.id === item.id)!;
  const copy = copyImage(image, newId(), createCopyContext({ ...container, concepts: [], tables: [], images: [] } as Apartado, sections, {}));
  return { changed: true, sections: mapContainer(sections, address, (current) => withPlacedItem(current, { image: copy }, position)) };
}

/** The container without the item: its column, and its row when it was alone in it, go too. */
function withoutItem<T extends Block | Apartado>(container: T, item: ContentItem): T {
  const layout = resolveContentLayout(container);
  const rows = layout.rows
    .map((row) => ({
      ...row,
      columns: row.columns
        .map((column) => ({ ...column, items: column.items.filter((ref) => !(ref.type === item.type && ref.id === item.id)) }))
        .filter((column) => column.items.length > 0),
    }))
    .filter((row) => row.columns.length > 0);
  return {
    ...container,
    tables: item.type === "table" ? container.tables.filter((table) => table.id !== item.id) : container.tables,
    images: item.type === "image" ? container.images.filter((image) => image.id !== item.id) : container.images,
    contentLayout: { version: 2, rows },
  };
}

/**
 * Moves the table or image, with its id, to another Block or Apartado of
 * this or another section (video 9.12, 07:03: «no sé enviar una tabla»), or
 * to another place of its own: at its end, or at `position`.
 */
export function moveContentItemTo(
  sections: AppSection[],
  source: ContainerAddress,
  item: ContentItem,
  destination: ContainerAddress,
  position?: TransferPosition,
): TransferResult {
  if (!position && sameContainer(source, destination)) return unchanged(sections, "Ya está ahí.");
  const lock = contentItemLockReason(sections, source, item);
  if (lock) return unchanged(sections, lock);
  const from = findContainer(sections, source)!;
  const to = findContainer(sections, destination);
  if (!to) return unchanged(sections, MISSING_REASON);
  if (item.type === "table" && contentMoveRulesForSection(from.section).pinnedItems.has(contentItemKey("table", item.id))) return unchanged(sections, PINNED_TABLE_REASON);
  if (isCaratula(to.section) && !isCaratula(from.section)) return unchanged(sections, CARATULA_CONTENT_REASON);
  if (item.type === "image" && source.sectionId !== destination.sectionId && (isRelationManagedImageSection(destination.sectionId) || isRelationManagedImageSection(source.sectionId))) return unchanged(sections, DATOS_IMAGES_REASON);
  const crossBlock = source.blockId !== destination.blockId || source.sectionId !== destination.sectionId;
  const blockLock = crossBlock ? blockLockReason(from.section, source.blockId) ?? blockLockReason(to.section, destination.blockId) : null;
  if (blockLock) return unchanged(sections, blockLock);

  const table = item.type === "table" ? from.container.tables.find((candidate) => candidate.id === item.id) : undefined;
  const image = item.type === "image" ? from.container.images.find((candidate) => candidate.id === item.id) : undefined;
  let next = mapContainer(sections, source, (container) => {
    const removed = withoutItem(container, item);
    return "apartados" in removed ? removed : { ...removed, contentLayout: resolveContentLayout(removed) };
  });
  next = mapContainer(next, destination, (container) => withPlacedItem(container, { table, image }, position ?? AT_END));
  return { changed: true, sections: next };
}

/** Every Block and Apartado a table or image may go to; its own too, to change its place inside it. */
export function contentItemDestinations(sections: AppSection[], source: ContainerAddress): TransferDestination[] {
  return conceptDestinations(sections, source).filter((destination) => !isCaratula({ id: destination.address.sectionId }) || destination.address.sectionId === source.sectionId);
}

/**
 * A new table (or a recuadro) put right after the item `after` of the
 * container, in a row of its own, instead of at the end of everything it
 * holds (video 9.12, 07:03: «me la inserta hasta el final, y luego para subirla…»).
 */
export function insertTableAfter(sections: AppSection[], address: ContainerAddress, after: { type: "concept" | "table" | "image"; id: string }, table: TableContent): TransferResult {
  const found = findContainer(sections, address);
  if (!found) return unchanged(sections, MISSING_REASON);
  if (isCaratula(found.section)) return unchanged(sections, CARATULA_CONTENT_REASON);
  const row = resolveContentLayout(found.container).rows.find((candidate) => candidate.columns.some((column) => column.items.some((ref) => ref.type === after.type && ref.id === after.id)));
  const position: TransferPosition = row ? { placement: "after", anchor: { type: "row", rowId: row.id } } : AT_END;
  return { changed: true, sections: mapContainer(sections, address, (container) => withPlacedItem(container, { table }, position)) };
}
