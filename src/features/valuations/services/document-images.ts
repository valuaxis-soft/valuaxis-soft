/** Every image the dictamen prints, with its section, to check them before concluding. */
import type { AppSection, ImageContent, PrincipalCoverImage } from "../model";
import type { MissingImage } from "./missing-images";
import { COMPANY_HEADER_BLOCK_ID } from "./caratula-company-header";
import { printableSectionGroups } from "./printable-sections";

export type DocumentImageRef = MissingImage & { src: string | null };

export function documentImageRefs(sections: AppSection[], apart: { cover: PrincipalCoverImage | null; header: { title?: string; src: string } | null }): DocumentImageRef[] {
  const refs: DocumentImageRef[] = [];
  if (apart.cover) refs.push({ name: "Imagen principal", section: "CARÁTULA", src: apart.cover.url });
  if (apart.header) refs.push({ name: apart.header.title?.trim() || "Imagen del encabezado", section: "Encabezado", src: apart.header.src });
  for (const section of printableSectionGroups(sections).flat()) {
    const add = (images: ImageContent[]) => {
      for (const image of images) {
        // One never given prints as such: there is nothing to load.
        if (image.enabled !== false && image.src) refs.push({ name: image.title.trim() || "Imagen sin nombre", section: section.title, src: image.src });
      }
    };
    for (const block of section.blocks) {
      // The header prints on every page, and is already listed.
      if (!block.enabled || block.id === COMPANY_HEADER_BLOCK_ID) continue;
      add(block.images);
      for (const apartado of block.apartados) if (apartado.enabled !== false) add(apartado.images);
    }
  }
  const seen = new Set<string>();
  return refs.filter((ref) => {
    const key = `${ref.section}|${ref.name}|${ref.src}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Images read at a time. */
const AT_ONCE = 6;

/** The ones that could not be loaded, in the order of the document. */
export async function unavailableImages(refs: readonly DocumentImageRef[], loads: (src: string) => Promise<boolean>): Promise<MissingImage[]> {
  const result = refs.map(() => true);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, refs.length) }, async () => {
    for (let index = next++; index < refs.length; index = next++) {
      const { src } = refs[index];
      result[index] = src !== null && await loads(src);
    }
  }));
  return refs.filter((_, index) => !result[index]).map(({ name, section }) => ({ name, section }));
}
