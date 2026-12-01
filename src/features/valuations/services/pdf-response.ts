import { NextResponse } from "next/server";
import { z } from "zod";

import { PdfImagesError, PdfMissingImagesError, PdfRenderError } from "@/infrastructure/pdf/chromium-pdf";
import { IMAGES_MISSING_CODE, missingImageLabel, type MissingImage } from "./missing-images";

const choiceSchema = z.object({ sinImagenes: z.boolean().optional() });

/** Whether the request asks for the PDF «sin esas imágenes»; a request without a body does not. */
export async function asksWithoutImages(request: Request): Promise<boolean> {
  const text = await request.text().catch(() => "");
  if (!text || text.length > 1_000) return false;
  try {
    const parsed = choiceSchema.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.sinImagenes === true;
  } catch {
    return false;
  }
}

/** What the audit of an export says of the images it went out without, knowingly. */
export const missingImagesAudit = (images: readonly MissingImage[]): Record<string, string> => (images.length ? { withoutImages: images.map(missingImageLabel).join(", ").slice(0, 500) } : {});

/** The answer when the PDF could not be made; null for any other error. */
export function pdfErrorResponse(error: unknown, tag: string, message: string): NextResponse | null {
  if (!(error instanceof PdfRenderError)) return null;
  if (error instanceof PdfMissingImagesError) {
    return NextResponse.json({ error: error.message, code: IMAGES_MISSING_CODE, images: error.images }, { status: 409 });
  }
  console.error(tag, error, error.cause);
  return NextResponse.json({ error: error instanceof PdfImagesError ? error.message : message }, { status: 503 });
}
