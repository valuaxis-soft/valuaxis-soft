"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import type { AppSection } from "@/features/valuations/model";
import { readDocumentTypography, sameTypography, type DocumentTypography } from "@/features/valuations/services/document-typography";
import { api } from "@/lib/api-client";
import { DocumentTypographyPicker } from "./document-typography-picker";
import { ConfigHint } from "./editor-config-panel";

/**
 * The letter of this document, kept on its carátula section like its colours:
 * the preview follows it at once (video 9.2, 4:18). «Usar la del despacho»
 * brings the firm's when this document has another.
 */
export function DocumentTypographyControl({
  section,
  readOnly,
  onUpdateSection,
}: {
  section: AppSection;
  readOnly: boolean;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
}) {
  const typography = readDocumentTypography(section.typography);
  const [firm, setFirm] = useState<DocumentTypography | null>(null);
  useEffect(() => {
    let active = true;
    api.firm.documentTypography()
      .then((dto) => { if (active) setFirm(dto.typography); })
      .catch(() => { if (active) setFirm(null); });
    return () => { active = false; };
  }, []);
  const set = (next: DocumentTypography | undefined) => onUpdateSection(section.id, { typography: next });
  return (
    <section className="grid gap-1" data-document-typography-control="">
      <div className="flex items-center gap-1.5">
        <h4 className="text-sm font-medium">Letra del documento</h4>
        <ConfigHint label="A qué se aplica la letra del documento">
          Se aplica a todo el documento: vista previa, dictamen, PDF y memoria de cálculo. El tamaño aumenta o reduce todos los textos en
          proporción; los títulos siguen siendo mayores que los datos. Con letra grande el dictamen puede tomar más páginas.
        </ConfigHint>
      </div>
      <DocumentTypographyPicker
        value={typography}
        disabled={readOnly}
        onChange={set}
        actions={firm && !readOnly && !sameTypography(firm, typography) ? (
          <Button type="button" variant="outline" size="sm" onClick={() => set(firm)}>Usar la del despacho</Button>
        ) : null}
      />
    </section>
  );
}
