"use client";

/**
 * «Ancho de columna…» of a table's header: the width in pixels, typed, or the
 * column back to following its content. It was the browser's own prompt
 * («valuaxissoft.com dice»), where an emptied field dropped the width without
 * saying so (video obs1, 14 Dec 2026).
 */
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseColumnWidth } from "@/features/valuations/services/table-editor-widths";

export type ColumnWidthRequest = {
  columnId: string;
  columnName: string;
  /** The width it has by hand, when it has one. */
  fixed?: number;
  /** What it measures on the screen now, offered when it follows its content. */
  shown?: number;
};

export function ColumnWidthDialog({ request, onClose, onWidth, onAutofit }: {
  request: ColumnWidthRequest | null;
  onClose: () => void;
  onWidth: (columnId: string, width: number) => void;
  onAutofit: (columnId: string) => void;
}) {
  return (
    <Dialog open={request !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      {request ? <ColumnWidthForm key={request.columnId} request={request} onClose={onClose} onWidth={onWidth} onAutofit={onAutofit} /> : null}
    </Dialog>
  );
}

function ColumnWidthForm({ request, onClose, onWidth, onAutofit }: {
  request: ColumnWidthRequest;
  onClose: () => void;
  onWidth: (columnId: string, width: number) => void;
  onAutofit: (columnId: string) => void;
}) {
  const field = useId();
  const [typed, setTyped] = useState(String(request.fixed ?? request.shown ?? ""));
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseColumnWidth(typed);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    onWidth(request.columnId, parsed.width);
    onClose();
  };
  return (
    <DialogContent className="sm:max-w-md" data-column-width-dialog="">
      <form onSubmit={submit} className="grid gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>Ancho de columna</DialogTitle>
          <DialogDescription>
            «{request.columnName}» {request.fixed !== undefined ? `tiene un ancho fijo de ${request.fixed} px` : "sigue a su contenido"}. Un ancho fijo se conserva
            aunque cambie lo que la columna contiene; lo que no quepa se ve cortado en el editor y completo al entrar a la celda.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor={field}>Ancho en píxeles</Label>
          <Input
            id={field}
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            className="tabular-nums"
            value={typed}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${field}-error` : undefined}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => { setTyped(event.target.value); setError(null); }}
          />
          {error ? <p id={`${field}-error`} role="alert" className="text-sm text-destructive">{error}</p> : null}
        </div>
        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="outline" onClick={() => { onAutofit(request.columnId); onClose(); }}>
            Autoajustar al contenido
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit">Aplicar ancho</Button>
          </div>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
