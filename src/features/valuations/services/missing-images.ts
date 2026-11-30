/**
 * Images of the document that cannot be loaded any more (QA of 30 Nov 2026).
 * A failure that may pass (a timeout, an error of the server) only asks to try
 * again; an image that is gone or unreadable must not leave a concluded
 * valuation without its PDF: it is named, and the PDF is made without it only
 * when the appraiser says so, with «Imagen no disponible» in its frame.
 */
export type MissingImage = { name: string; section: string };

export const IMAGES_MISSING_CODE = "IMAGES_MISSING";
/** What prints in the frame of an image left out knowingly. */
export const UNAVAILABLE_IMAGE_TEXT = "Imagen no disponible";
/** The section of the document an image is in, read by the renderer. */
export const DOCUMENT_SECTION_ATTRIBUTE = "data-document-section";
/** Address the document gives to an image that has none any more: it answers «not found», as its file would. */
export const UNAVAILABLE_IMAGE_SRC = "/api/archivos/imagen";

/** «Fachada» (FOTOGRAFÍAS SUJETO), in the order of the document. */
export const missingImageLabel = (image: MissingImage) => (image.section ? `«${image.name}» (${image.section})` : `«${image.name}»`);

/** Several with the same name in a section are said once; the copy the page measures its content with is in no section. */
export function distinctMissingImages(images: readonly MissingImage[]): MissingImage[] {
  const seen = new Set<string>();
  return images.filter((image) => {
    if (!image.section && images.some((other) => other.section && other.name === image.name)) return false;
    const key = `${image.section}|${image.name}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Whether an image that failed will not come back by trying again: gone,
 * forbidden or unreadable. A timeout, the network or the server's own error
 * may pass.
 */
export function failsForGood(outcome: number | "network" | "blocked" | undefined, src: string): boolean {
  if (!/^https?:/.test(src)) return true;
  if (outcome === "blocked") return true;
  if (typeof outcome !== "number") return false;
  // Answered and still not an image: its file is corrupt.
  if (outcome >= 200 && outcome < 300) return true;
  return outcome >= 400 && outcome < 500 && ![401, 408, 425, 429].includes(outcome);
}

export const UNAVAILABLE_IMAGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675"><rect x="6" y="6" width="1188" height="663" fill="#f1f5f9" stroke="#94a3b8" stroke-width="12"/><text x="600" y="360" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="64" fill="#475569">${UNAVAILABLE_IMAGE_TEXT}</text></svg>`;
