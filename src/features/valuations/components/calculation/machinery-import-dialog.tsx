"use client";

import { ChevronDown, FileDown, FileSpreadsheet, FolderOpen, Loader2, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { MachineryOfferImport } from "@/features/valuations/calculation/machinery-offer-import";
import { MACHINERY_MAX_OFFERS } from "@/features/valuations/calculation/machinery-schemas";
import type { MachineryOfferDto } from "@/features/valuations/calculation/machinery-types";
import { api, SessionExpiredError } from "@/lib/api-client";
import { cn } from "@/lib/utils";

const money = (value: number | null) => (value === null ? "—" : value.toLocaleString("es-MX", { style: "currency", currency: "MXN" }));
const errorMessage = (error: unknown) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : "No se pudo leer el archivo.";
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * «Importar Excel» of the machinery market (16 Dec 2026): the template or an
 * exported file, read on the server and shown row by row with its errors
 * before anything changes. The offers ready are added after the market's or
 * put in their place (the panel asks first); the panel writes them in its
 * tables, so they save and undo as any change of the capture.
 */
export function MachineryImportDialog({ valuationId, offerCount, onImport }: {
  valuationId: string;
  /** The offers the market has now. */
  offerCount: number;
  onImport: (offers: MachineryOfferDto[], mode: "append" | "replace") => void;
}) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<MachineryOfferImport | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const templateHref = `/api/avaluos/${valuationId}/maquinaria/importar`;

  const reset = () => {
    setFile(null);
    setPreview(null);
    if (input.current) input.current.value = "";
  };
  const choose = async (next: File) => {
    setFile(next);
    setBusy(true);
    try {
      setPreview((await api.machinery.previewImport(valuationId, next)).preview);
    } catch (error) {
      toast.error(errorMessage(error));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const ready = preview?.rows.flatMap((row) => (row.offer ? [row.offer] : [])) ?? [];
  const withErrors = preview?.rows.filter((row) => !row.offer).length ?? 0;
  const appendFits = offerCount + ready.length <= MACHINERY_MAX_OFFERS;
  const replaceFits = ready.length <= MACHINERY_MAX_OFFERS;
  const apply = (mode: "append" | "replace") => {
    onImport(ready, mode);
    setOpen(false);
    reset();
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={(
            <Button type="button" size="sm" variant="ghost" title="Las ofertas del mercado desde un Excel: la plantilla o un archivo exportado" data-machinery-import-menu="">
              <FileSpreadsheet data-icon="inline-start" /> Importar Excel <ChevronDown data-icon="inline-end" />
            </Button>
          )}
        />
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuItem className="min-h-9" render={<a href={templateHref} download />}>
            <FileDown /> Descargar plantilla
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-9" onClick={() => input.current?.click()}>
            <FolderOpen /> Elegir archivo
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        className="hidden"
        aria-label="Archivo de Excel con ofertas de maquinaria"
        data-machinery-import-file=""
        onChange={(event) => {
          const next = event.target.files?.[0];
          if (!next) return;
          setOpen(true);
          void choose(next);
        }}
      />
      <Dialog open={open} onOpenChange={(next) => { if (!busy) { setOpen(next); if (!next) reset(); } }}>
        <DialogContent className="sm:max-w-4xl" data-machinery-import-dialog="">
          <DialogHeader>
            <DialogTitle>Importar ofertas desde Excel</DialogTitle>
            <DialogDescription>
              La plantilla o un archivo de «Exportar Excel», editado o no. Antes de cambiar el mercado ves cada renglón con sus errores;
              los renglones con errores no se importan. El contacto, el teléfono y el correo del anunciante no se importan.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <a className={cn(buttonVariants({ variant: "outline", size: "sm" }))} href={templateHref} download>
              <FileDown data-icon="inline-start" /> Descargar plantilla
            </a>
            <Button type="button" size="sm" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? <Loader2 data-icon="inline-start" className="animate-spin" /> : <FileSpreadsheet data-icon="inline-start" />}
              {file ? "Elegir otro archivo" : "Elegir archivo"}
            </Button>
            {file ? <span className="truncate text-xs text-muted-foreground">{file.name}</span> : null}
          </div>

          {preview ? (
            <div className="grid gap-2">
              {preview.missingColumns.length ? (
                <p className="text-sm text-destructive">
                  No encontré las columnas {preview.missingColumns.map((name) => `«${name}»`).join(" ni ")}. Usa la plantilla o un archivo de «Exportar Excel».
                </p>
              ) : null}
              <p className="text-sm" data-machinery-import-summary="">
                <span className="font-medium text-success-strong">{plural(ready.length, "oferta lista", "ofertas listas")} para importar</span>
                {withErrors ? <span className="text-destructive"> · {plural(withErrors, "renglón con errores", "renglones con errores")} (no se importan)</span> : null}
                {preview.ignoredColumns.length ? (
                  <span className="text-muted-foreground"> · no se leen: {preview.ignoredColumns.join(", ")}</span>
                ) : null}
              </p>
              {preview.rows.length ? (
                <div className="max-h-[24rem] overflow-auto rounded-md border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-muted">
                      <tr className="text-left">
                        <th className="px-2 py-1.5">Renglón</th>
                        <th className="px-2 py-1.5">Ref.</th>
                        <th className="px-2 py-1.5">Descripción</th>
                        <th className="px-2 py-1.5">Marca y modelo</th>
                        <th className="px-2 py-1.5">Año</th>
                        <th className="px-2 py-1.5 text-right">Precio</th>
                        <th className="px-2 py-1.5">Estado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.map((row) => (
                        <tr key={row.row} className="border-t align-top" data-machinery-import-row={row.row}>
                          <td className="px-2 py-1.5 tabular-nums">{row.row}</td>
                          <td className="px-2 py-1.5">{row.offer?.ref || <span className="text-muted-foreground">(se numera)</span>}</td>
                          <td className="px-2 py-1.5">{row.offer?.description ?? ""}</td>
                          <td className="px-2 py-1.5">{row.offer ? [row.offer.brand, row.offer.model].filter(Boolean).join(" ") : ""}</td>
                          <td className="px-2 py-1.5 tabular-nums">{row.offer?.year ?? ""}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{row.offer ? money(row.offer.price) : ""}</td>
                          <td className="px-2 py-1.5">
                            {row.errors.length ? (
                              <span className="flex items-start gap-1 text-destructive"><XCircle className="mt-0.5 size-3.5 shrink-0" />{row.errors.join(" ")}</span>
                            ) : <span className="text-success-strong">Lista</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : !preview.missingColumns.length ? <p className="text-sm text-muted-foreground">El archivo no trae ofertas debajo de los encabezados.</p> : null}
              {ready.length && (!appendFits || !replaceFits) ? (
                <p className="text-sm text-highlight-strong">
                  Un mercado lleva hasta {MACHINERY_MAX_OFFERS} ofertas{offerCount ? ` y ya tiene ${offerCount}` : ""}: {replaceFits ? "puedes reemplazar las del mercado o quitar renglones del archivo." : "quita renglones del archivo."}
                </p>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => { setOpen(false); reset(); }}>Cancelar</Button>
            {offerCount ? (
              <Button type="button" variant="outline" disabled={busy || !ready.length || !replaceFits} onClick={() => apply("replace")} data-machinery-import-replace="">
                {offerCount === 1 ? "Reemplazar la oferta del mercado" : `Reemplazar las ${offerCount} ofertas del mercado`}
              </Button>
            ) : null}
            <Button type="button" disabled={busy || !ready.length || !appendFits} onClick={() => apply("append")} data-machinery-import-append="">
              {offerCount ? `Agregar ${plural(ready.length, "oferta", "ofertas")}` : `Importar ${plural(ready.length, "oferta", "ofertas")}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
