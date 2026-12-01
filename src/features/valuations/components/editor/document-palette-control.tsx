"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import type { AppSection } from "@/features/valuations/model";
import {
  DEFAULT_DOCUMENT_PALETTE,
  readDocumentPalette,
  sameDocumentPalette,
  type DocumentPalette,
} from "@/features/valuations/services/document-palette";
import { api } from "@/lib/api-client";
import { ConfigHint } from "./editor-config-panel";
import { DocumentPalettePicker } from "./document-palette-picker";

/**
 * The colours of this document, kept on its carátula section: the preview
 * follows the choice at once and it is saved with the document. «Usar los del
 * despacho» brings the firm's palette when this document has another.
 */
export function DocumentPaletteControl({
  section,
  readOnly,
  onUpdateSection,
}: {
  section: AppSection;
  readOnly: boolean;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
}) {
  const palette = readDocumentPalette(section.palette) ?? DEFAULT_DOCUMENT_PALETTE;
  const [firmPalette, setFirmPalette] = useState<DocumentPalette | null>(null);
  useEffect(() => {
    let active = true;
    api.firm.documentPalette()
      .then((firm) => { if (active) setFirmPalette(firm.palette); })
      .catch(() => { if (active) setFirmPalette(null); });
    return () => { active = false; };
  }, []);
  const set = (next: DocumentPalette) => onUpdateSection(section.id, { palette: next });
  return (
    <section className="rounded-md border bg-background px-3 py-2" data-document-palette-control="">
      <DocumentPalettePicker
        value={palette}
        disabled={readOnly}
        onChange={set}
        heading={
          <div className="flex min-h-7 flex-wrap items-center gap-1.5">
            <h4 className="text-sm font-medium">Colores del dictamen</h4>
            <ConfigHint label="A qué se aplican los colores del dictamen">
              Se aplican a todo el documento: vista previa, dictamen, PDF y memoria de cálculo. Las tablas de captura los siguen.
            </ConfigHint>
            {firmPalette && !sameDocumentPalette(firmPalette, palette) && !readOnly ? (
              <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => set(firmPalette)}>
                Usar los del despacho
              </Button>
            ) : null}
          </div>
        }
      />
    </section>
  );
}
