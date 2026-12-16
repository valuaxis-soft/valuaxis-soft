/**
 * FAL-11 (decision of the appraiser, 14 nov 2026): the photographs of the
 * subject and of the comparables print two per row, each with its caption
 * (its description), instead of one per page. Applied when the dictamen is
 * laid out (on screen, in the preview and in the server's PDF, which share
 * the renderer), so the photos of every valuation print this way without
 * touching what the editor stores. Pure functions.
 *
 * Video of 15 Dec 2026 («las quise acomodar una debajo de la otra y no se
 * acomodaron»): the subject's photographs print the rows of the editor,
 * which shows them two a row from the start (`arrangedPhotoBlock`, print
 * rule 13). Only the fichas of the comparables, whose photos a row are
 * chosen in their own panel, are still grouped when the dictamen is laid out.
 */
import type { Apartado, AppSection, Block, ContentLayout, ContentLayoutRowV2, ImageContent } from "../model";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { isBlockFlowV2, normalizeBlockFlowV2 } from "./block-flow";
import { clampImageWidthPercent, resolveImageWidthPercent } from "./document-image-layout";
import { GENERATED_ID_PREFIX as GENERATED_BLOCK_PREFIX } from "../calculation/generated-block-layout";
import { resolveContentLayout } from "./content-layout";
import { printedImageCaptions } from "./image-captions";
import { CURRENT_PRINT_VERSION, printsWith } from "./print-version";

/** The section of the subject's photographs. */
const PHOTO_SECTION_KEY = "FOTOS_SUJETO";
/** The calculation's photo block of a market («FOTOGRAFÍAS DE COMPARABLES: …»): `motor-…-fotos`. */
const COMPARABLE_PHOTOS = new RegExp(`^${GENERATED_BLOCK_PREFIX}.*-fotos`, "i");

/** Whether a block is the fichas of a market's comparables («Croquis y fotografías de comparables»). */
export const isComparableFichasBlock = (block: Pick<Block, "id">) => COMPARABLE_PHOTOS.test(block.id);

/** The images of a block of fichas in the order the appraiser left them (its layout), the enabled and the hidden ones. */
export function fichasInOrder(block: Block): ImageContent[] {
  const byId = new Map(block.images.map((image) => [image.id, image]));
  const ordered = resolveContentLayout(block).rows.flatMap((row) => row.columns.flatMap((column) => column.items))
    .flatMap((item) => (item.type === "image" && byId.has(item.id) ? [byId.get(item.id)!] : []));
  return [...ordered, ...block.images.filter((image) => !ordered.includes(image))];
}

/**
 * Video 8.14: the fichas in this order, each in a row of its own (the
 * print groups them 2 or 3 a row, `photoGridBlock`); the concepts and
 * tables of the block, if the appraiser added any, keep their rows first.
 */
export function withFichasOrder(block: Block, imageIds: readonly string[]): Block {
  const images = new Set(block.images.map((image) => image.id));
  const others = resolveContentLayout(block).rows
    .map((row) => ({ ...row, columns: row.columns.map((column) => ({ ...column, items: column.items.filter((item) => item.type !== "image") })).filter((column) => column.items.length) }))
    .filter((row) => row.columns.length);
  const rows: ContentLayoutRowV2[] = imageIds.filter((id) => images.has(id)).map((id) => ({ id: `r-image-${id}`, columns: [{ id: `c-image-${id}`, items: [{ type: "image", id }] }] }));
  return { ...block, contentLayout: { version: 2, rows: [...others, ...rows] } };
}

/** Moves one item of a list to another place (the fichas dragged or moved with ↑ ↓). */
export function movedTo<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Whether a block's images are photographs: every block of the subject's photos, and the comparables' photo blocks. */
export function isPhotoBlock(sectionKey: string, block: Pick<Block, "id">) {
  return sectionKey === PHOTO_SECTION_KEY || COMPARABLE_PHOTOS.test(block.id);
}

/** A title that is only the file's name («IMG_2034.jpg») says nothing under a photo. */
const FILE_NAME = /\.(jpe?g|png|webp|gif|heic|heif|bmp|tiff?|avif)$/i;

/** The caption a photo prints: its description (its title), unless that is only its file's name. */
export function photoCaption(image: Pick<ImageContent, "title">) {
  const text = image.title?.trim() ?? "";
  return text && !FILE_NAME.test(text) ? text : null;
}

/** A photo with no caption of its own gets its description under it; one with a caption keeps it. */
function withCaption(image: ImageContent): ImageContent {
  if (image.croquis || printedImageCaptions(image, "top").length || printedImageCaptions(image, "bottom").length) return image;
  const text = photoCaption(image);
  return text ? { ...image, captions: [{ id: "photo-caption", text, position: "bottom", align: "center" }] } : image;
}

/**
 * The rows of a container with its lone photos grouped `perRow` a row (two
 * by default): consecutive rows that each hold only one photo become rows
 * of that many columns, in order. Rows with anything else (concepts,
 * tables, a croquis, images the appraiser already put side by side) stay
 * as they are, and a group never crosses them. The last group may be
 * shorter; the renderer prints it with the width of the full ones (`inPhotoGrid`).
 */
export function pairedPhotoRows(layout: ContentLayout, images: ReadonlyMap<string, ImageContent>, perRow = 2): ContentLayoutRowV2[] {
  const lonePhoto = (row: ContentLayoutRowV2) => {
    if (row.columns.length !== 1 || row.columns[0].items.length !== 1) return false;
    const item = row.columns[0].items[0];
    const image = item.type === "image" ? images.get(item.id) : undefined;
    return Boolean(image && !image.croquis);
  };
  const rows: ContentLayoutRowV2[] = [];
  let pending: ContentLayoutRowV2 | null = null;
  const flush = () => {
    if (pending) rows.push(pending);
    pending = null;
  };
  for (const row of layout.rows) {
    if (!lonePhoto(row)) {
      flush();
      rows.push(row);
      continue;
    }
    const grown: ContentLayoutRowV2 = pending ? { ...pending, columns: [...pending.columns, row.columns[0]] } : row;
    if (grown.columns.length >= perRow) {
      rows.push(grown);
      pending = null;
    } else pending = grown;
  }
  flush();
  return rows;
}

/** Video 8.14: the photos a row and the size of each, as the appraiser chose them for a block of fichas; two a row at full size by default. */
export function photoGridOf(block: Pick<Block, "photoGrid">) {
  return { perRow: block.photoGrid?.perRow ?? 2, size: block.photoGrid?.size ?? 100, fit: block.photoGrid?.fit ?? "cover" };
}

/** The section of the subject's photographs, by its id or its key. */
export const isPhotoSection = (sectionKey: string) => getCanonicalSectionKey(sectionKey) === PHOTO_SECTION_KEY;

/** A row where a photo shares the line with something: only the appraiser puts it there. */
function holdsPhotoBeside(row: ContentLayoutRowV2, images: ReadonlyMap<string, ImageContent>) {
  return row.columns.length > 1 && row.columns.some((column) => column.items.some((item) => {
    const image = item.type === "image" ? images.get(item.id) : undefined;
    return Boolean(image && !image.croquis);
  }));
}

/**
 * The photos of a block or subbloque never laid out in the editor, in the
 * rows they always printed in: `perRow` a row. One left alone by them (the
 * odd last one) keeps the width it printed with, a cell of the row, now
 * centered and in its own shape. Where a photo already shares a row the appraiser laid them
 * out, and every row stays as he left it (the video: two photos each in its
 * row and two side by side printed as a grid of 2 × 2).
 */
function arrangedPhotos<T extends Block | Apartado>(container: T, perRow: number): T {
  if (!container.images.length) return container;
  const byId = new Map(container.images.map((image) => [image.id, image]));
  const layout = resolveContentLayout(container);
  if (layout.rows.some((row) => holdsPhotoBeside(row, byId))) return container;
  const rows = pairedPhotoRows(layout, byId, perRow);
  const alone = new Set(perRow > 1 ? rows.flatMap((row) => {
    const item = row.columns.length === 1 && row.columns[0].items.length === 1 ? row.columns[0].items[0] : undefined;
    const image = item?.type === "image" ? byId.get(item.id) : undefined;
    // An empty frame of the template has no width to keep: the photo uploaded into it takes the whole one.
    return image && !image.croquis && image.src ? [image.id] : [];
  }) : []);
  const images = container.images.map((image) => (alone.has(image.id)
    ? { ...image, layoutWidthPercent: clampImageWidthPercent(resolveImageWidthPercent(image) / perRow) }
    : image));
  return { ...container, images, contentLayout: { version: 2, rows } };
}

/**
 * A block of the subject's photographs with the rows the editor shows and
 * the dictamen prints (video of 15 Dec 2026). The first time, its photos go
 * into the rows they printed in (`arrangedPhotos`) and the block is marked
 * (`photosArranged`); from then on its rows are only what the appraiser
 * does in the editor, and nothing groups them again.
 */
export function arrangedPhotoBlock(block: Block): Block {
  if (block.photosArranged || isComparableFichasBlock(block)) return block;
  const { perRow } = photoGridOf(block);
  const arranged: Block = { ...arrangedPhotos(block, perRow), apartados: block.apartados.map((apartado) => arrangedPhotos(apartado, perRow)), photosArranged: true };
  // The rows joined to another are gone from the block's flow too.
  return arranged.blockFlow && isBlockFlowV2(arranged.blockFlow) ? { ...arranged, blockFlow: normalizeBlockFlowV2(arranged, arranged.blockFlow) } : arranged;
}

/** The document with the blocks of the subject's photographs as the editor shows them (`arrangedPhotoBlock`); the same document when they already are. */
export function withArrangedPhotos(sections: AppSection[]): AppSection[] {
  if (!sections.some((section) => isPhotoSection(section.id) && section.blocks.some((block) => arrangedPhotoBlock(block) !== block))) return sections;
  return sections.map((section) => (isPhotoSection(section.id) ? { ...section, blocks: section.blocks.map(arrangedPhotoBlock) } : section));
}

/**
 * Photos just uploaded to a block of the subject's photographs: each came on
 * a row of its own, and they go `perRow` a row among themselves (FAL-11),
 * after what the block already holds, which does not move.
 */
export function withNewPhotosPaired<T extends Block | Apartado>(container: T, imageIds: readonly string[], perRow = 2): T {
  const added = new Map(container.images.filter((image) => imageIds.includes(image.id)).map((image) => [image.id, image]));
  if (added.size < 2) return container;
  return { ...container, contentLayout: { version: 2, rows: pairedPhotoRows(resolveContentLayout(container), added, perRow) } };
}

type GridOptions = { perRow: number; size: number; fit: "cover" | "contain"; fichas: boolean; grouped: boolean };

function photoGrid<T extends Block | Apartado>(container: T, { perRow, size, fit, fichas, grouped }: GridOptions): T {
  if (!container.images.length) return container;
  const sized = (image: ImageContent) => image.layoutWidthPercent !== undefined || Boolean(image.layoutWidth);
  // The chosen size, for the photos the appraiser did not size one by one. A ficha takes «Completa» too: an
  // image without a size prints at 70 % of its cell, and the fichas looked small (video 9.6, 17:06).
  const images = container.images.map(withCaption).map((image) => {
    const widened = !sized(image) && (size < 100 || fichas) ? { ...image, layoutWidthPercent: size } : image;
    // «Imagen completa»: the photo whole in its frame, for the fichas that did not get a framing of their own.
    return fichas && fit === "contain" && widened.framing?.size?.fit === "cover" && widened.framing.size.scale === 100
      ? { ...widened, framing: { ...widened.framing, size: { ...widened.framing.size, fit: "contain" as const } } }
      : widened;
  });
  if (!grouped) return { ...container, images };
  const layout = resolveContentLayout(container);
  return { ...container, images, contentLayout: { version: 2, rows: pairedPhotoRows(layout, new Map(images.map((image) => [image.id, image])), perRow) } };
}

/**
 * Print rule 13 (video of 15 Dec 2026): the subject's photographs print the
 * rows of the editor. The fichas of the comparables, and a dictamen
 * concluded before, are grouped when the dictamen is laid out.
 */
const printsEditorRows = (block: Pick<Block, "id">, printVersion: number) => printsWith(printVersion, 13) && !isComparableFichasBlock(block);

/** The photos a row the renderer keeps for the short rows of the block (`inPhotoGrid`); none when it prints the rows of the editor. */
export function photoGridColumns(block: Pick<Block, "id" | "photoGrid">, printVersion = CURRENT_PRINT_VERSION) {
  return printsEditorRows(block, printVersion) ? 0 : photoGridOf(block).perRow;
}

/**
 * The block as its photographs print: two per row (or as chosen), with their
 * captions, in the block and in its apartados. With print rule 5 (video
 * 9.6) the fichas of comparables print at the size chosen, «Completa» the
 * whole cell, and whole in their frames when chosen. With print rule 13 the
 * subject's photographs keep the rows of the editor; a block the editor has
 * not laid out yet (saved before) prints as it will show there.
 */
export function photoGridBlock(source: Block, printVersion = CURRENT_PRINT_VERSION): Block {
  const grouped = !printsEditorRows(source, printVersion);
  const block = grouped ? source : arrangedPhotoBlock(source);
  const { perRow, size, fit } = photoGridOf(block);
  const options: GridOptions = { perRow, size, fit, fichas: isComparableFichasBlock(block) && printsWith(printVersion, 5), grouped };
  return { ...photoGrid(block, options), apartados: block.apartados.map((apartado) => photoGrid(apartado, options)) };
}
