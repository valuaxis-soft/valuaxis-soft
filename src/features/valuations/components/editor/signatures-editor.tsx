"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  emptySignature,
  MAX_SIGNATURES,
  signatureErrors,
  withSignatureIds,
  type ValuationSignature,
} from "@/features/valuations/services/valuation-signatures";

/**
 * Who signs: one row per signature with name, cédula profesional, an
 * optional title and the specialty, printed under the line where each one
 * signs by hand. Rows
 * are added, removed and reordered; they print in this order. There is no
 * scanned signature: a pasted image has no legal validity (observations of
 * 27 Oct 2026).
 */
export function SignaturesEditor({
  description,
  idPrefix,
  onChange,
  readOnly,
  signatures,
  title = "Firmas",
}: {
  description: string;
  idPrefix: string;
  onChange: (signatures: ValuationSignature[]) => void;
  readOnly: boolean;
  signatures: ValuationSignature[];
  title?: string;
}) {
  // Their ids go with them: a signature of the document follows its signer, not its place.
  const list = withSignatureIds(signatures);
  const update = (index: number, patch: Partial<ValuationSignature>) =>
    onChange(signatures.map((signature, position) => (position === index ? { ...signature, ...patch } : signature)));
  const move = (index: number, offset: -1 | 1) => {
    const next: ValuationSignature[] = [...list];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  };
  const full = signatures.length >= MAX_SIGNATURES;

  return (
    <section className="space-y-4 rounded-lg border bg-muted/20 p-4" data-signatures-editor="">
      <div>
        <FieldTitle>{title}</FieldTitle>
        <FieldDescription>{description}</FieldDescription>
      </div>
      {signatures.length === 0 ? (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Sin firmas. Agrega a quien firma con su cédula profesional; la cédula se exige para concluir el avalúo.</p>
      ) : null}
      {signatures.map((signature, index) => {
        const errors = signatureErrors(signature);
        const id = `${idPrefix}-${index}`;
        return (
          // Rows have no identity of their own: the position is the key.
          <div className="grid gap-3 rounded-md border bg-background p-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,2fr)_auto] md:items-start" key={index}>
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor={`${id}-name`}>Nombre de quien firma</FieldLabel>
              <Input id={`${id}-name`} aria-invalid={Boolean(errors.name)} disabled={readOnly} value={signature.name} maxLength={180}
                placeholder="Ing. Nombre Apellido" onChange={(event) => update(index, { name: event.target.value })} />
              {errors.name ? <FieldError>{errors.name}</FieldError> : null}
            </Field>
            <Field data-invalid={Boolean(errors.cedula)}>
              <FieldLabel htmlFor={`${id}-cedula`}>Cédula profesional</FieldLabel>
              <Input id={`${id}-cedula`} aria-invalid={Boolean(errors.cedula)} disabled={readOnly} value={signature.cedula} maxLength={60}
                onChange={(event) => update(index, { cedula: event.target.value })} />
              {errors.cedula ? <FieldError>{errors.cedula}</FieldError> : null}
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-role`}>Cargo (opcional)</FieldLabel>
              <Input id={`${id}-role`} disabled={readOnly} value={signature.role} maxLength={120} placeholder="Perito valuador"
                onChange={(event) => update(index, { role: event.target.value })} />
            </Field>
            {/* Matrix 1.7: the report prints name, cédula and specialty; a verified accreditation of that cédula fills it in. */}
            <Field data-invalid={Boolean(errors.specialty)}>
              <FieldLabel htmlFor={`${id}-specialty`}>Especialidad</FieldLabel>
              <Input id={`${id}-specialty`} aria-invalid={Boolean(errors.specialty)} disabled={readOnly} value={signature.specialty ?? ""} maxLength={300}
                placeholder="Maestría en Valuación Inmobiliaria" onChange={(event) => update(index, { specialty: event.target.value })} />
              {errors.specialty ? <FieldError>{errors.specialty}</FieldError> : null}
            </Field>
            <div className="flex gap-1 md:pt-6">
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Mover la firma ${index + 1} arriba`} title="Mover arriba"
                disabled={readOnly || index === 0} onClick={() => move(index, -1)}>
                <ArrowUp />
              </Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Mover la firma ${index + 1} abajo`} title="Mover abajo"
                disabled={readOnly || index === signatures.length - 1} onClick={() => move(index, 1)}>
                <ArrowDown />
              </Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Quitar firma ${index + 1}`} title="Quitar"
                disabled={readOnly} onClick={() => onChange(list.filter((_, position) => position !== index))}>
                <Trash2 />
              </Button>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="outline" disabled={readOnly || full} onClick={() => onChange(withSignatureIds([...list, emptySignature()]))}>
          <Plus /> Agregar firma
        </Button>
        {full ? <FieldDescription>Máximo {MAX_SIGNATURES} firmas.</FieldDescription> : null}
      </div>
    </section>
  );
}
