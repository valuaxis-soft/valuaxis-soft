/**
 * What the appraiser hides or deletes of a block the calculation writes
 * (videos 9.2, 34:10, and 9.3, 20:34: «si alguien no quiere esta tabla… que
 * se elimine, o no mostrarla»): its subbloques and its tables, the
 * calculation's and his own. Both leave the dictamen and never the
 * calculation, which keeps its figures; what is hidden stays in the editor,
 * faded, and what is deleted goes, with a way to put it back.
 *
 * They are lists of ids in the block, so they reach what the dictamen does
 * not have yet (a market without comparables) and stay when the calculation
 * writes the block again; `enabled` of each subbloque and table, which is
 * what prints, follows them.
 *
 * Pure: no React, no requests.
 */
import type { Apartado, Block, TableContent } from "../model";
import { isOwnApartado } from "./generated-block-layout";

/** What is hidden or deleted of a block: the ids of its subbloques and tables. */
export type GeneratedVisibility = Pick<Block, "removedApartados" | "hiddenApartados" | "removedTables" | "hiddenTables">;

export type VisibilityKind = "apartado" | "table";
export type VisibilityState = "hidden" | "removed";

const LISTS = {
  apartado: { hidden: "hiddenApartados", removed: "removedApartados" },
  table: { hidden: "hiddenTables", removed: "removedTables" },
} as const;

/** Saved ids come back in lower case. */
const key = (id: string) => id.toLowerCase();

const holds = (ids: readonly string[] | undefined, id: string) => (ids ?? []).some((item) => key(item) === key(id));

const without = (ids: readonly string[] | undefined, id: string): string[] | undefined => {
  const rest = (ids ?? []).filter((item) => key(item) !== key(id));
  return rest.length ? rest : undefined;
};

/** Whether a subbloque or a table of the block is hidden or deleted. */
export const isGeneratedOut = (block: GeneratedVisibility, kind: VisibilityKind, state: VisibilityState, id: string) => holds(block[LISTS[kind][state]], id);

const prints = (block: GeneratedVisibility, kind: VisibilityKind, id: string) =>
  !isGeneratedOut(block, kind, "hidden", id) && !isGeneratedOut(block, kind, "removed", id);

const tableShown = (block: GeneratedVisibility, table: TableContent): TableContent =>
  (prints(block, "table", table.id) ? table : { ...table, enabled: false });

/**
 * A subbloque whose every table is out prints nothing: it is out too, so it
 * takes no number. One of the appraiser's own keeps what he chose for it.
 */
const holdsNothing = (apartado: Pick<Apartado, "concepts" | "images" | "tables">) =>
  apartado.tables.length > 0 && !apartado.concepts.length && !apartado.images.length && apartado.tables.every((table) => table.enabled === false);

/** The block the calculation writes with what the appraiser hid or deleted of it out of the dictamen. */
export function withGeneratedVisibility(block: Block, lists: GeneratedVisibility | undefined): Block {
  if (!lists || !Object.values(LISTS).some((list) => lists[list.hidden]?.length || lists[list.removed]?.length)) return block;
  return {
    ...block,
    tables: block.tables.map((table) => tableShown(lists, table)),
    apartados: block.apartados.map((apartado): Apartado => {
      const tables = apartado.tables.map((table) => tableShown(lists, table));
      const shown = prints(lists, "apartado", apartado.id) && (isOwnApartado(apartado) || !holdsNothing({ ...apartado, tables }));
      return { ...apartado, tables, ...(shown ? {} : { enabled: false }) };
    }),
  };
}

/** The lists of a block, to carry them over when it is written again. */
export function visibilityListsOf(block: GeneratedVisibility): GeneratedVisibility {
  return {
    ...(block.removedApartados?.length ? { removedApartados: block.removedApartados } : {}),
    ...(block.hiddenApartados?.length ? { hiddenApartados: block.hiddenApartados } : {}),
    ...(block.removedTables?.length ? { removedTables: block.removedTables } : {}),
    ...(block.hiddenTables?.length ? { hiddenTables: block.hiddenTables } : {}),
  };
}

/**
 * The change that hides (`hidden`), deletes (`removed`) or shows again a
 * subbloque or a table. Deleted is also not hidden, so putting it back shows
 * it as it was before it was hidden.
 */
export function generatedVisibilityPatch(block: Block, kind: VisibilityKind, id: string, state: VisibilityState, out: boolean): Partial<Block> {
  const list = LISTS[kind][state];
  const lists: GeneratedVisibility = { ...visibilityListsOf(block), [list]: out ? [...(without(block[list], id) ?? []), id] : without(block[list], id) };
  const enabled = prints(lists, kind, id);
  const patched = <T extends { id: string; enabled?: boolean }>(items: T[]) => items.map((item) => (key(item.id) === key(id) ? { ...item, enabled } : item));
  const withShown = (apartado: Apartado): Apartado => (isOwnApartado(apartado) ? apartado : { ...apartado, enabled: prints(lists, "apartado", apartado.id) && !holdsNothing(apartado) });
  return {
    removedApartados: lists.removedApartados,
    hiddenApartados: lists.hiddenApartados,
    removedTables: lists.removedTables,
    hiddenTables: lists.hiddenTables,
    ...(kind === "apartado"
      ? { apartados: patched(block.apartados).map((apartado) => (key(apartado.id) === key(id) ? withShown(apartado) : apartado)) }
      : {
          tables: patched(block.tables),
          apartados: block.apartados.map((apartado) => (apartado.tables.some((table) => key(table.id) === key(id)) ? withShown({ ...apartado, tables: patched(apartado.tables) }) : apartado)),
        }),
  };
}

/**
 * The change that puts back in the dictamen a table of the calculation that
 * was deleted from it, with its subbloque if that was deleted (video 10.5,
 * 01:40: with C) deleted, «+ Instalación» added rows nobody could see);
 * null when neither was deleted.
 */
export function shownAgainPatch(block: Block, apartadoId: string | null, tableId: string): Partial<Block> | null {
  let current = block;
  let patch: Partial<Block> | null = null;
  if (apartadoId && isGeneratedOut(current, "apartado", "removed", apartadoId)) {
    patch = generatedVisibilityPatch(current, "apartado", apartadoId, "removed", false);
    current = { ...current, ...patch };
  }
  if (isGeneratedOut(current, "table", "removed", tableId)) patch = { ...patch, ...generatedVisibilityPatch(current, "table", tableId, "removed", false) };
  return patch;
}

/* ------------------------------------------------------------------ */
/*  Blocks the dictamen does not have yet                              */
/* ------------------------------------------------------------------ */

/** What the appraiser sets on a block before the calculation writes it in the dictamen: its titles, what it hides and how it prints. */
export type PendingBlockSettings = GeneratedVisibility
  & Partial<Pick<Block, "title" | "ownTitles" | "enabled" | "titleHidden" | "titleStyle" | "pageBreak" | "startOnNewPage" | "pageOrientation" | "conceptPresentation">>;

/** By the id of the block, in lower case. */
export type PendingBlocks = Record<string, PendingBlockSettings>;

const PENDING_FIELDS = [
  "title", "ownTitles", "enabled", "titleHidden", "titleStyle", "pageBreak", "startOnNewPage", "pageOrientation", "conceptPresentation",
  "removedApartados", "hiddenApartados", "removedTables", "hiddenTables",
] as const satisfies ReadonlyArray<keyof PendingBlockSettings>;

/**
 * A change that is only settings a pending block keeps (its titles, what it
 * hides, how it prints), with the subbloques and tables it shows for them;
 * anything else takes it into the document (`withTakenBlock`).
 */
export function isPendingSettingsPatch(patch: Partial<Block>): boolean {
  const fields = Object.keys(patch);
  const setting = (field: string) => (PENDING_FIELDS as readonly string[]).includes(field);
  return fields.some(setting) && fields.every((field) => setting(field) || field === "apartados" || field === "tables");
}

/** The settings of a pending block with a change made to it; undefined once nothing is set. Its contents are the calculation's: not kept. */
export function withPendingSettings(pending: PendingBlocks | undefined, blockId: string, patch: Partial<Block>): PendingBlocks | undefined {
  const { [key(blockId)]: before, ...others } = pending ?? {};
  const merged: Record<string, unknown> = { ...before };
  for (const field of PENDING_FIELDS) if (field in patch) merged[field] = patch[field];
  const settings = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== undefined)) as PendingBlockSettings;
  const next = Object.keys(settings).length ? { ...others, [key(blockId)]: settings } : others;
  return Object.keys(next).length ? next : undefined;
}

/** The pending block as the appraiser set it: what the calculation would write, with his titles and what he hid. */
export function pendingBlock(block: Block, pending: PendingBlocks | undefined): Block {
  const settings = pending?.[key(block.id)];
  if (!settings) return block;
  const apartados = block.apartados.map((apartado) => {
    const own = settings.ownTitles?.[key(apartado.id)];
    return own ? { ...apartado, title: own.title } : apartado;
  });
  return withGeneratedVisibility({ ...block, ...settings, apartados }, settings);
}

/** The block of before a calculation's first result takes its settings from: the pending one, without contents; undefined when nothing was set. */
export function pendingAsPrevious(block: Block, pending: PendingBlocks | undefined): Block | undefined {
  const settings = pending?.[key(block.id)];
  return settings ? { ...block, ...settings, concepts: [], tables: [], images: [], apartados: [], contentLayout: undefined, blockFlow: undefined } : undefined;
}

/** The settings left once those blocks are in the dictamen, which keeps them from then on. */
export function withoutPending(pending: PendingBlocks | undefined, written: ReadonlyArray<Pick<Block, "id">>): PendingBlocks | undefined {
  if (!pending) return undefined;
  const ids = new Set(written.map((block) => key(block.id)));
  const left = Object.entries(pending).filter(([id]) => !ids.has(id));
  return left.length ? Object.fromEntries(left) : undefined;
}
