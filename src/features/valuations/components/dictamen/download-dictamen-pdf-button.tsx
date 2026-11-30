"use client";

import { FileArchive, FileDown, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { MissingImage } from "@/features/valuations/services/missing-images";
import { useExportNotice } from "./export-notice";
import { missingImagesOf, useMissingImagesChoice } from "./missing-images-choice";

const DOCUMENTS = {
  dictamen: { path: "dictamen/pdf", label: "Descargar PDF", filename: "Dictamen.pdf", generating: "Generando el dictamen…", done: "Dictamen descargado.", cancelled: "No se generó el PDF." },
  memoria: { path: "memoria-calculo/pdf", label: "Memoria de cálculo", filename: "Memoria-de-calculo.pdf", generating: "Generando memoria…", done: "Memoria descargada.", cancelled: "No se generó el PDF de la memoria." },
  /** The dictamen and its calculation memory, together in one .zip. */
  entregables: { path: "entregables", label: "Informe y memoria (.zip)", filename: "Entregables.zip", generating: "Generando el informe y la memoria…", done: "Informe y memoria descargados.", cancelled: "No se generaron los PDF del informe y la memoria." },
} as const;

/**
 * Asks the server for one of the documents and saves it, with a notice while it
 * is generated and when it is done. Callers show the export notice first
 * (export-notice.tsx).
 */
export async function downloadValuationDocument(valuationId: string, kind: keyof typeof DOCUMENTS, askMissing: (images: MissingImage[]) => Promise<boolean>) {
  const target = DOCUMENTS[kind];
  // The download gives no sign of its own: the toast says it is generating and when it is saved.
  const notice = toast.loading(target.generating);
  try {
    const request = (withoutImages: boolean) => fetch(`/api/avaluos/${valuationId}/${target.path}`, {
      method: "POST",
      ...(withoutImages ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sinImagenes: true }) } : {}),
    });
    let response = await request(false);
    if (!response.ok) {
      let body = await response.json().catch(() => null) as { error?: string } | null;
      const missing = missingImagesOf(response.status, body);
      if (missing) {
        toast.dismiss(notice);
        if (!(await askMissing(missing))) {
          toast.info(target.cancelled);
          return false;
        }
        toast.loading(target.generating, { id: notice });
        response = await request(true);
        body = response.ok ? null : await response.json().catch(() => null) as { error?: string } | null;
      }
      if (!response.ok) throw new Error(response.status === 401 ? "Tu sesión expiró. Vuelve a iniciar sesión." : body?.error ?? "No se pudo generar el documento.");
    }
    const filename = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? target.filename;
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toast.success(target.done, { id: notice });
    return true;
  } catch (error) {
    toast.error(error instanceof Error ? error.message : "No se pudo generar el PDF.", { id: notice });
    return false;
  }
}

/**
 * Asks the server for a PDF of the valuation and saves it: the dictamen (which
 * also stays with the valuation), its calculation memory, or both in a .zip.
 */
export function DownloadDictamenPdfButton({
  kind = "dictamen",
  label,
  valuationId,
  variant,
}: {
  kind?: keyof typeof DOCUMENTS;
  /** Instead of the document's own label. */
  label?: string;
  valuationId: string;
  variant?: "outline" | "default";
}) {
  const [pending, setPending] = useState(false);
  const target = DOCUMENTS[kind];
  const notice = useExportNotice();
  const missing = useMissingImagesChoice();

  const download = async () => {
    setPending(true);
    await downloadValuationDocument(valuationId, kind, missing.ask);
    setPending(false);
  };

  return (
    <>
    <Button variant={variant} onClick={() => notice.ask(() => void download())} disabled={pending}>
      {pending ? <Loader2 data-icon="inline-start" className="animate-spin" /> : kind === "entregables" ? <FileArchive data-icon="inline-start" /> : <FileDown data-icon="inline-start" />}
      {pending ? (kind === "entregables" ? "Generando los dos PDF…" : "Generando PDF…") : label ?? target.label}
    </Button>
    {notice.dialog}
    {missing.dialog}
    </>
  );
}
