"use client";

import { useCallback, useState } from "react";

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { IMAGES_MISSING_CODE, UNAVAILABLE_IMAGE_TEXT, type MissingImage } from "@/features/valuations/services/missing-images";

/** The images that the answer of a document says are gone; null for any other answer. */
export function missingImagesOf(status: number, body: unknown): MissingImage[] | null {
  const answer = body as { code?: unknown; images?: unknown } | null;
  return status === 409 && answer?.code === IMAGES_MISSING_CODE && Array.isArray(answer.images) ? answer.images as MissingImage[] : null;
}

/** The names by section, in the order of the document. */
export function MissingImagesList({ images }: { images: readonly MissingImage[] }) {
  const sections = [...new Set(images.map((image) => image.section))];
  return (
    <ul className="max-h-48 list-disc overflow-y-auto pl-5 text-sm" data-missing-images="">
      {sections.map((section) => (
        <li key={section}>
          {section ? <strong className="font-medium">{section}: </strong> : null}
          {images.filter((image) => image.section === section).map((image) => image.name).join(", ")}
        </li>
      ))}
    </ul>
  );
}

/**
 * Images of a concluded valuation that are gone: the document is made without
 * them only if he says so here, and they print as «Imagen no disponible».
 * `ask` resolves to his choice; the caller renders the dialog.
 */
export function useMissingImagesChoice(label = "Generar sin esas imágenes") {
  const [question, setQuestion] = useState<{ images: MissingImage[]; answer: (without: boolean) => void } | null>(null);
  const ask = useCallback((images: MissingImage[]) => new Promise<boolean>((answer) => setQuestion({ images, answer })), []);
  const close = (without: boolean) => {
    question?.answer(without);
    setQuestion(null);
  };
  const dialog = (
    <AlertDialog open={question !== null} onOpenChange={(open) => { if (!open) close(false); }}>
      <AlertDialogContent data-missing-images-choice="">
        <AlertDialogHeader>
          <AlertDialogTitle>Hay imágenes que ya no están disponibles</AlertDialogTitle>
          <AlertDialogDescription>
            Su archivo ya no existe o no se puede leer. Si generas el documento sin ellas, en su lugar se imprime «{UNAVAILABLE_IMAGE_TEXT}» y queda registrado.
          </AlertDialogDescription>
          <MissingImagesList images={question?.images ?? []} />
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={() => close(true)}>{label}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { ask, dialog };
}
