"use client";

import { Loader2, Type } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DocumentTypographyPicker } from "@/features/valuations/components/editor/document-typography-picker";
import { sameTypography, type DocumentTypography } from "@/features/valuations/services/document-typography";
import { api, SessionExpiredError } from "@/lib/api-client";

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : fallback;

/**
 * Despacho → Letra del dictamen: the typeface and size the firm's new
 * valuations and new templates start with. The valuations it already has keep theirs.
 */
export function DocumentTypographyCard() {
  const [saved, setSaved] = useState<{ typography: DocumentTypography | undefined } | null>(null);
  const [draft, setDraft] = useState<DocumentTypography | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.firm.documentTypography()
      .then(({ typography }) => {
        if (!active) return;
        setSaved({ typography: typography ?? undefined });
        setDraft(typography ?? undefined);
      })
      .catch((error: unknown) => { if (active) setLoadError(errorMessage(error, "No se pudo cargar la letra del dictamen.")); });
    return () => { active = false; };
  }, []);

  if (loadError) return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{loadError}</p>;
  if (!saved) {
    return (
      <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Cargando la letra del dictamen…
      </div>
    );
  }

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const { typography } = await api.firm.saveDocumentTypography(draft ?? null);
      setSaved({ typography: typography ?? undefined });
      setDraft(typography ?? undefined);
      toast.success("Letra del dictamen guardada: los avalúos nuevos nacerán con ella.");
    } catch (error) {
      toast.error(errorMessage(error, "No se pudo guardar la letra del dictamen."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} data-firm-document-typography>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Type className="size-5" /> Letra del dictamen</CardTitle>
          <CardDescription>
            El tipo y el tamaño de letra con que nacen los avalúos nuevos y las plantillas nuevas del despacho. Los avalúos y las plantillas que
            ya existen no cambian; en cada uno se elige otra en «Carátula › Configuración del avalúo › Formato del documento».
          </CardDescription>
        </CardHeader>
        <CardContent className="@container grid gap-4">
          <DocumentTypographyPicker value={draft} disabled={busy} onChange={setDraft} />
          <div className="flex justify-end">
            <Button type="submit" disabled={busy || sameTypography(draft, saved.typography)}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : null} Guardar letra
            </Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
