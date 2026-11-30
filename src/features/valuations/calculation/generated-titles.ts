/**
 * The titles of the blocks a calculation writes, and of their subbloques, as
 * the appraiser names them (video 8.17, 02:03 and 03:51: «no puedo modificar
 * este nombre… los títulos de los cálculos»). A title he writes stays when
 * the calculation writes the block again, even after a time without that
 * subbloque; with it the block keeps the name the calculation gives
 * (`ownTitles`), which comes back when he leaves it empty. One he never wrote
 * follows the calculation's, so a change of the default names reaches the
 * valuations already worked on.
 *
 * Pure: no React, no requests.
 */
import type { Apartado, Block } from "../model";

/** The key of the block's own title among `ownTitles`; its subbloques go by their id, in lower case as saved. */
const BLOCK_KEY = "*";
const apartadoKey = (id: string) => id.toLowerCase();

const same = (left: string, right: string) => left.trim().toLocaleUpperCase("es-MX") === right.trim().toLocaleUpperCase("es-MX");

/**
 * The names the calculation gave the pages of the markets before 30 Nov 2026,
 * when only those pages were renamed and nothing said which were: a page
 * still named so was never renamed.
 */
const EARLIER_TITLES = [
  "ENFOQUE COMPARATIVO DE MERCADO (TERRENOS)",
  "ENFOQUE COMPARATIVO DE MERCADO (INMUEBLES)",
  "MERCADO DE RENTAS",
  "MERCADO DE RENTAS (TERRENOS)",
  "ENFOQUE COMPARATIVO DE MERCADO",
];
const RENAMED_BEFORE = /^motor-(mercado-[a-z_]+-enfoque|maquinaria-mercado)$/i;

type Titles = Pick<Block, "id" | "title" | "apartados" | "ownTitles">;

/** The title the calculation gives a block, or one of its subbloques (`apartadoId`), whatever it is named now. */
export function generatedTitleOf(block: Titles, apartadoId?: string): string {
  if (apartadoId === undefined) return block.ownTitles?.[BLOCK_KEY]?.original ?? block.title;
  return block.ownTitles?.[apartadoKey(apartadoId)]?.original ?? block.apartados.find((apartado) => apartado.id === apartadoId)?.title ?? "";
}

/** Whether the block's own title is the appraiser's. */
export const hasOwnTitle = (block: Titles) => block.ownTitles?.[BLOCK_KEY] !== undefined;

/**
 * The change that names a block the calculation writes, or one of its
 * subbloques, as it is typed (its spaces stay). The calculation's own name
 * gives it back; so does an empty subbloque's, at once, and an empty
 * block's, once the calculation writes it again.
 */
export function generatedTitlePatch(block: Titles, title: string, apartadoId?: string): Partial<Block> {
  const key = apartadoId === undefined ? BLOCK_KEY : apartadoKey(apartadoId);
  const original = generatedTitleOf(block, apartadoId);
  const { [key]: _before, ...others } = block.ownTitles ?? {};
  const empty = title.trim() === "";
  const renamed = !empty && title !== original;
  const kept = apartadoId === undefined && empty;
  const titles = renamed || kept ? { ...others, [key]: { title, original } } : others;
  const ownTitles = Object.keys(titles).length ? titles : undefined;
  const next = renamed || kept ? title : original;
  if (apartadoId === undefined) return { title: next, ownTitles };
  return { ownTitles, apartados: block.apartados.map((apartado) => (apartado.id === apartadoId ? { ...apartado, title: next } : apartado)) };
}

/** The block the calculation writes now (`block`), with the titles the appraiser gave it and its subbloques before. */
export function withAppraiserTitles(block: Block, previous: Block | undefined): Block {
  if (!previous) return block;
  // Those of subbloques the calculation does not write now wait for when it does.
  const titles = { ...previous.ownTitles };
  const own = previous.title.trim();
  const renamedBefore = RENAMED_BEFORE.test(block.id) && own !== "" && !same(own, block.title) && !EARLIER_TITLES.some((earlier) => same(earlier, own));
  const title = own !== "" && !same(own, block.title) && (BLOCK_KEY in titles || renamedBefore) ? previous.title : block.title;
  if (title !== block.title) titles[BLOCK_KEY] = { title, original: block.title };
  else delete titles[BLOCK_KEY];
  const before = new Map(previous.apartados.map((apartado): [string, Apartado] => [apartadoKey(apartado.id), apartado]));
  const apartados = block.apartados.map((apartado) => {
    const key = apartadoKey(apartado.id);
    const kept = titles[key];
    if (!kept) return apartado;
    const shown = before.get(key)?.title ?? kept.title;
    titles[key] = { title: shown, original: apartado.title };
    return { ...apartado, title: shown };
  });
  if (!Object.keys(titles).length) return block;
  return { ...block, title, apartados, ownTitles: titles };
}
