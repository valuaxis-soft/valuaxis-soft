"use client";

import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { AppSection } from "@/features/valuations/model";
import {
  ANNEX_PAGE_NUMBER_LABELS,
  isAnnexPageNumbers,
  isPageNumberFormat,
  isPageNumberPosition,
  PAGE_NUMBER_FORMAT_LABELS,
  PAGE_NUMBER_POSITION_LABELS,
  resolvePageNumbering,
  storedPageNumbering,
  type PageNumbering,
} from "@/features/valuations/services/page-numbering";
import { documentPagePresentation } from "@/features/valuations/services/page-presentation";
import { usePrintVersion } from "../print-version-context";
import { ConfigHint } from "./editor-config-panel";

/**
 * «Números de página» (video 9.6, 25:34): where the number goes on the foot
 * of the page, how it reads, whether the carátula prints it and how the
 * annexes are numbered. Kept on the carátula section; the preview of each
 * section shows them as they print.
 */
export function DocumentPageNumbersControl({
  section,
  readOnly,
  onUpdateSection,
}: {
  section: AppSection;
  readOnly: boolean;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
}) {
  const numbering = resolvePageNumbering(documentPagePresentation([section]).pageNumbers, usePrintVersion());
  const change = (patch: Partial<PageNumbering>) => onUpdateSection(section.id, { pageNumbers: storedPageNumbering({ ...numbering, ...patch }) });
  return (
    <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-4" data-page-numbers-control="">
      <Field className="gap-1">
        <div className="flex items-center gap-1.5">
          <FieldLabel htmlFor="document-page-number-position">Número de página</FieldLabel>
          <ConfigHint label="Dónde va el número de página">
            Al pie de cada página. La vista previa de cada sección lo muestra como se imprime; ahí cuenta desde la primera página de la sección, y el dictamen completo, desde la primera del documento.
          </ConfigHint>
        </div>
        <NativeSelect
          id="document-page-number-position"
          className="w-full"
          value={numbering.position}
          disabled={readOnly}
          onChange={(event) => {
            if (isPageNumberPosition(event.target.value)) change({ position: event.target.value });
          }}
        >
          {Object.entries(PAGE_NUMBER_POSITION_LABELS).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field className="gap-1">
        <FieldLabel htmlFor="document-page-number-format">Cómo se escribe</FieldLabel>
        <NativeSelect
          id="document-page-number-format"
          className="w-full"
          value={numbering.format}
          disabled={readOnly}
          onChange={(event) => {
            if (isPageNumberFormat(event.target.value)) change({ format: event.target.value });
          }}
        >
          {Object.entries(PAGE_NUMBER_FORMAT_LABELS).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
      <Field className="gap-1">
        <FieldLabel htmlFor="document-page-number-cover">Carátula</FieldLabel>
        <NativeSelect
          id="document-page-number-cover"
          className="w-full"
          value={numbering.cover ? "yes" : "no"}
          disabled={readOnly}
          onChange={(event) => change({ cover: event.target.value === "yes" })}
        >
          <NativeSelectOption value="no">Sin número</NativeSelectOption>
          <NativeSelectOption value="yes">Con número (cuenta como página 1)</NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field className="gap-1">
        <FieldLabel htmlFor="document-page-number-annexes">Anexos</FieldLabel>
        <NativeSelect
          id="document-page-number-annexes"
          className="w-full"
          value={numbering.annexes}
          disabled={readOnly}
          onChange={(event) => {
            if (isAnnexPageNumbers(event.target.value)) change({ annexes: event.target.value });
          }}
        >
          {Object.entries(ANNEX_PAGE_NUMBER_LABELS).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>
    </div>
  );
}
