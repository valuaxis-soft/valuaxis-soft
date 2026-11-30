"use client";

/**
 * The figures of the document that contradict the calculation (video 8.16,
 * 08:55–09:30), listed before concluding and before the preview: a warning
 * with the way to fix each, never a block (conclusion-mismatches.ts).
 */
import { Link, TriangleAlert } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ConclusionMismatch } from "@/features/valuations/services/conclusion-mismatches";

export type ConclusionMismatchActions = {
  mismatches: ConclusionMismatch[];
  /** «Volver a vincular»: the concept takes the calculation's value again. */
  onRelink?: (mismatch: ConclusionMismatch) => void;
  onOpen: (mismatch: ConclusionMismatch) => void;
};

/** The list, one line each, with «Volver a vincular» where it applies and «Ver». */
export function ConclusionMismatchList({ mismatches, onRelink, onOpen }: ConclusionMismatchActions) {
  if (!mismatches.length) return null;
  return (
    <div className="grid gap-2 rounded-md border border-highlight bg-highlight/15 p-3 text-left text-sm" role="status" data-conclusion-mismatches={mismatches.length}>
      <p className="flex items-center gap-2 font-medium text-highlight-strong">
        <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
        {mismatches.length === 1 ? "Un dato no coincide con el cálculo" : `${mismatches.length} datos no coinciden con el cálculo`}
      </p>
      <ul className="grid gap-1.5">
        {mismatches.map((mismatch, index) => (
          <li key={mismatch.conceptId ?? `m-${index}`} className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 flex-1 basis-64">{mismatch.text}</span>
            <span className="flex gap-1">
              {onRelink && mismatch.conceptId ? (
                <Button type="button" size="xs" variant="outline" onClick={() => onRelink(mismatch)}>
                  <Link data-icon="inline-start" />
                  Volver a vincular
                </Button>
              ) : null}
              <Button type="button" size="xs" variant="ghost" onClick={() => onOpen(mismatch)}>Ver</Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Before the preview of the dictamen, only when something does not match. */
export function ConclusionMismatchDialog({ open, onOpenChange, onContinue, ...list }: ConclusionMismatchActions & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onContinue: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="sm:max-w-2xl" data-conclusion-mismatch-dialog="">
        <AlertDialogHeader>
          <AlertDialogTitle>Revisa estos datos antes de la vista previa</AlertDialogTitle>
          <AlertDialogDescription>
            El dictamen imprime lo que está escrito. Puedes volver a vincularlos con el cálculo o dejarlos como están.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {list.mismatches.length ? <ConclusionMismatchList {...list} /> : <p className="text-sm">Todo coincide con el cálculo.</p>}
        <AlertDialogFooter>
          <AlertDialogCancel>Seguir editando</AlertDialogCancel>
          <AlertDialogAction type="button" onClick={onContinue}>Abrir la vista previa</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
