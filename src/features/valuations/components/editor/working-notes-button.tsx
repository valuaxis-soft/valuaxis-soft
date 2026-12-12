"use client";

/**
 * «Apuntes» at the head of every section (video 9.16, 16:14): a gallery of
 * the images the appraiser keeps to remember where a figure came from. The
 * button says how many the section has; the dictamen never prints them, the
 * calculation memory shows them at its end.
 */
import { useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, NotebookPen, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import {
  DOCUMENT_IMAGE_ACCEPT,
  documentImageUploadError,
  documentImageUploadProblem,
  documentImageUploadSummary,
} from "@/features/valuations/services/document-image-upload";
import {
  WORKING_NOTE_TITLE_MAX,
  WORKING_NOTES_MAX,
  workingNotesLabel,
  type WorkingNote,
} from "@/features/valuations/services/working-notes";
import { newId } from "../workspace/model/content-factories";
import { useConfirmDelete } from "./delete-confirm";
import { ImageRightsNotice } from "../legal-notice";

export function WorkingNotesButton({ sectionTitle, notes = [], readOnly, canUpload, onChange }: {
  sectionTitle: string;
  notes?: WorkingNote[];
  readOnly: boolean;
  /** Images are stored with a saved valuation; a template has none. */
  canUpload: boolean;
  onChange: (notes: WorkingNote[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const confirmDelete = useConfirmDelete();
  const room = WORKING_NOTES_MAX - notes.length;

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).slice(0, Math.max(0, room));
    event.target.value = "";
    if (!files.length) return;
    setUploading(true);
    const added: WorkingNote[] = [];
    for (const file of files) {
      const problem = documentImageUploadProblem(file);
      if (problem) {
        toast.error(documentImageUploadError(file.name, problem));
        continue;
      }
      try {
        const uploaded = await api.uploads.create(file);
        if (uploaded.url) added.push({ id: newId(), src: uploaded.url, title: file.name.replace(/\.[^.]+$/, "").slice(0, WORKING_NOTE_TITLE_MAX) });
      } catch (error) {
        toast.error(documentImageUploadError(file.name, error instanceof Error ? error.message : "error desconocido."));
      }
    }
    setUploading(false);
    if (!added.length) return;
    toast.success(documentImageUploadSummary(added.length, files.length));
    onChange([...notes, ...added]);
  };

  const update = (id: string, patch: Partial<WorkingNote>) => onChange(notes.map((note) => (note.id === id ? { ...note, ...patch } : note)));
  // Like any image of the editor: it asks first, and «Deshacer» brings it back.
  const remove = (note: WorkingNote) => confirmDelete({
    title: note.title?.trim() ? `¿Eliminar el apunte «${note.title.trim()}»?` : "¿Eliminar el apunte?",
    description: "Se quita de los apuntes de la sección. Puedes deshacerlo con «Deshacer» antes de guardar.",
    confirmLabel: "Eliminar apunte",
    onConfirm: () => onChange(notes.filter((current) => current.id !== note.id)),
  });

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        title="Imágenes de apoyo de la sección; no se imprimen en el dictamen, salen al final de la memoria de cálculo"
        onClick={() => setOpen(true)}
        data-working-notes-button=""
        data-working-notes-count={notes.length}
      >
        <NotebookPen />
        {workingNotesLabel(notes)}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl" data-working-notes-dialog="">
          <DialogHeader>
            <DialogTitle>Apuntes · {sectionTitle}</DialogTitle>
            <DialogDescription>
              Imágenes para recordar de dónde salió un dato: una tabla, una página, una captura. No se imprimen en el dictamen; salen al
              final de la memoria de cálculo, por sección.
            </DialogDescription>
          </DialogHeader>
          {notes.length ? (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-working-notes="">
              {notes.map((note) => (
                <li key={note.id} className="grid gap-2 rounded-md border bg-muted/30 p-2" data-working-note={note.id}>
                  <a href={note.src} target="_blank" rel="noreferrer" title="Ver la imagen completa" className="block overflow-hidden rounded-sm bg-background">
                    {/* eslint-disable-next-line @next/next/no-img-element -- a stored image behind the session, not an optimizable asset */}
                    <img src={note.src} alt={note.title || "Apunte"} className="h-36 w-full object-contain" loading="lazy" />
                  </a>
                  <div className="flex items-center gap-1">
                    <Input
                      value={note.title ?? ""}
                      maxLength={WORKING_NOTE_TITLE_MAX}
                      placeholder="Descripción (opcional)"
                      aria-label="Descripción del apunte"
                      autoComplete="off"
                      disabled={readOnly}
                      className="h-8 text-xs"
                      onChange={(event) => update(note.id, { title: event.target.value })}
                    />
                    {!readOnly ? (
                      <Button type="button" size="icon-sm" variant="ghost" aria-label="Eliminar apunte" title="Eliminar apunte" onClick={() => remove(note)}>
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">Esta sección no tiene apuntes.</p>
          )}
          {!readOnly ? (
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept={DOCUMENT_IMAGE_ACCEPT} multiple hidden onChange={(event) => void upload(event)} data-working-notes-input="" />
              <Button type="button" size="sm" disabled={!canUpload || uploading || room <= 0} onClick={() => fileRef.current?.click()}>
                <ImagePlus />
                {uploading ? "Subiendo…" : "Agregar imágenes"}
              </Button>
              {!canUpload ? <span className="text-xs text-muted-foreground">Guarda el avalúo para agregar apuntes.</span> : null}
              {room <= 0 ? <span className="text-xs text-muted-foreground">Llegaste al máximo de {WORKING_NOTES_MAX} apuntes en la sección.</span> : null}
              {canUpload && room > 0 ? <ImageRightsNotice className="basis-full" /> : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
