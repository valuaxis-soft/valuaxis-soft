"use client";

import { useId, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  DEFAULT_TEXT_SCALE,
  DOCUMENT_TYPEFACES,
  TEXT_SCALES,
  readDocumentTypography,
  textScaleOf,
  typefaceOf,
  type DocumentTypography,
  type TypefaceKey,
} from "@/features/valuations/services/document-typography";

/** The size of the text of the sample (the concepts', 11 px on the page). */
const SAMPLE_PX = 13;

/** The typeface and the size of the document, with a sample of both; `undefined` is the format's own. */
export function DocumentTypographyPicker({
  value,
  disabled,
  onChange,
  actions,
}: {
  value: DocumentTypography | undefined;
  disabled: boolean;
  onChange: (typography: DocumentTypography | undefined) => void;
  actions?: ReactNode;
}) {
  const typefaceId = useId();
  const scaleId = useId();
  const change = (patch: DocumentTypography) => onChange(readDocumentTypography({ ...value, ...patch }));
  return (
    <div className="grid gap-2" data-document-typography-picker="">
      <div className="grid items-end gap-3 @md:grid-cols-2">
        <Field className="gap-1">
          <FieldLabel htmlFor={typefaceId}>Tipo de letra</FieldLabel>
          <NativeSelect id={typefaceId} className="w-full" disabled={disabled} value={typefaceOf(value).key} onChange={(event) => change({ typeface: event.target.value as TypefaceKey })}>
            {DOCUMENT_TYPEFACES.map((typeface) => (
              <NativeSelectOption key={typeface.key} value={typeface.key}>{`${typeface.name} (${typeface.hint})`}</NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field className="gap-1">
          <FieldLabel htmlFor={scaleId}>Tamaño de letra</FieldLabel>
          <NativeSelect id={scaleId} className="w-full" disabled={disabled} value={String(value?.textScale ?? DEFAULT_TEXT_SCALE)} onChange={(event) => change({ textScale: Number(event.target.value) })}>
            {TEXT_SCALES.map((scale) => <NativeSelectOption key={scale.value} value={String(scale.value)}>{scale.label}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p
          className="min-w-0 flex-1 rounded-md border bg-card px-2 py-1 leading-snug text-foreground"
          style={{ fontFamily: typefaceOf(value).family, fontSize: `${SAMPLE_PX * textScaleOf(value)}px` }}
          data-typography-sample=""
        >
          Valor comercial <strong>$1,234,567.89 M.N.</strong> <em>(muestra)</em>
        </p>
        <Button type="button" size="sm" variant="outline" disabled={disabled || !value} onClick={() => onChange(undefined)}>
          <RotateCcw data-icon="inline-start" />
          Restablecer a la del formato
        </Button>
        {actions}
      </div>
    </div>
  );
}
