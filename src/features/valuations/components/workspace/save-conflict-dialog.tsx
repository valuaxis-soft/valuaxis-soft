"use client";

import { useEffect, useRef, useState } from "react";

import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { describeSaveConflict, type SaveConflict } from "@/features/valuations/services/save-marks";
import { setSaveConflictAsker, type ConflictChoice } from "@/lib/save-marks-client";

type Question = { conflict: SaveConflict; answer: (choice: ConflictChoice) => void };

/**
 * Another tab or person saved the same part since this tab read it: nothing
 * is written over until the appraiser says so (QA of 30 Nov 2026). Several at
 * once (the document and a calculation) are asked one after the other.
 */
export function SaveConflictDialog({ valuationId }: { valuationId: string }) {
  const [questions, setQuestions] = useState<Question[]>([]);
  // What shows while the dialog closes.
  const [shown, setShown] = useState<SaveConflict | null>(null);
  const pending = useRef(questions);
  useEffect(() => {
    pending.current = questions;
  }, [questions]);
  useEffect(() => setSaveConflictAsker((conflict) => new Promise((answer) => {
    setShown((current) => current ?? conflict);
    setQuestions((current) => [...current, { conflict, answer }]);
  })), []);
  // Closed with the editor: nobody to ask, nothing written over.
  useEffect(() => () => pending.current.forEach((question) => question.answer("keep")), []);
  const question = questions[0] ?? null;
  const answer = (choice: ConflictChoice) => {
    question?.answer(choice);
    setShown(questions[1]?.conflict ?? shown);
    setQuestions((current) => current.slice(1));
  };
  const conflict = question?.conflict ?? shown;
  return (
    <AlertDialog open={question !== null} onOpenChange={(open) => { if (!open) answer("keep"); }} onOpenChangeComplete={(open) => { if (!open) setShown(null); }}>
      <AlertDialogContent className="max-w-xl" data-save-conflict={conflict?.key}>
        <AlertDialogHeader>
          <AlertDialogTitle>No se guardó: este avalúo cambió en otro lado</AlertDialogTitle>
          <AlertDialogDescription>
            {conflict ? describeSaveConflict(conflict) : ""} Lo que tienes aquí se abrió antes de eso. Si guardas lo tuyo de todos modos, reemplaza lo que se guardó ahí; mientras no elijas, lo
            tuyo sigue en esta pestaña sin guardarse.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-wrap">
          <Button type="button" variant="ghost" onClick={() => answer("keep")}>Ahora no</Button>
          <Button type="button" variant="outline" onClick={() => window.open(`/workspace?id=${valuationId}`, "_blank", "noopener")}>Ver lo guardado</Button>
          <Button
            type="button"
            variant="outline"
            title="Vuelve a abrir el avalúo aquí con lo que se guardó. Lo del documento que no se guardó se te ofrece después."
            onClick={() => {
              answer("keep");
              window.setTimeout(() => window.location.reload(), 0);
            }}
          >
            Cargar lo guardado
          </Button>
          <Button type="button" onClick={() => answer("mine")}>Guardar lo mío de todos modos</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
