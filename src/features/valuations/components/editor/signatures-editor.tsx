"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  cedulaLabelOf,
  DEFAULT_CEDULA_LABEL,
  emptySignature,
  isBoldLine,
  MAX_SIGNATURE_EXTRAS,
  MAX_SIGNATURES,
  newSignatureExtra,
  printedSignatureLines,
  signatureErrors,
  signatureLineOrder,
  withSignatureIds,
  type SignatureExtra,
  type SignatureLineKey,
  type ValuationSignature,
} from "@/features/valuations/services/valuation-signatures";
import { ContextMenu, ContextMenuCheckboxItem, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";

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
        const extras = signature.extras ?? [];
        const updateExtra = (extraId: string, patch: Partial<SignatureExtra>) =>
          update(index, { extras: extras.map((extra) => (extra.id === extraId ? { ...extra, ...patch } : extra)) });
        return (
          // Rows have no identity of their own: the position is the key.
          <div className="grid gap-3 rounded-md border bg-background p-3" key={index} data-signature-row={index}>
            <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_auto] md:items-start">
              <Field data-invalid={Boolean(errors.name)}>
                <FieldLabel htmlFor={`${id}-name`}>Nombre de quien firma</FieldLabel>
                <Input id={`${id}-name`} aria-invalid={Boolean(errors.name)} disabled={readOnly} value={signature.name} maxLength={180}
                  placeholder="Ing. Nombre Apellido" onChange={(event) => update(index, { name: event.target.value })} />
                {errors.name ? <FieldError>{errors.name}</FieldError> : null}
              </Field>
              {/* Video 9.7, 05:03: the cédula may be federal, estatal, catastral…; it prints with the name given here. */}
              <Field data-invalid={Boolean(errors.cedulaLabel)}>
                <FieldLabel htmlFor={`${id}-cedula-label`}>Nombre de la cédula</FieldLabel>
                <Input id={`${id}-cedula-label`} aria-invalid={Boolean(errors.cedulaLabel)} disabled={readOnly} value={signature.cedulaLabel ?? ""} maxLength={60}
                  placeholder={DEFAULT_CEDULA_LABEL} onChange={(event) => update(index, { cedulaLabel: event.target.value })} />
                {errors.cedulaLabel ? <FieldError>{errors.cedulaLabel}</FieldError> : null}
              </Field>
              <Field data-invalid={Boolean(errors.cedula)}>
                <FieldLabel htmlFor={`${id}-cedula`}>{cedulaLabelOf(signature)}</FieldLabel>
                <Input id={`${id}-cedula`} aria-invalid={Boolean(errors.cedula)} disabled={readOnly} value={signature.cedula} maxLength={60}
                  onChange={(event) => update(index, { cedula: event.target.value })} />
                {errors.cedula ? <FieldError>{errors.cedula}</FieldError> : null}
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
            <div className="grid gap-3 md:grid-cols-2 md:items-start">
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
            </div>
            {/* Video 9.6, 22:19: a registry before an institution, or any datum of his own. */}
            {extras.map((extra, extraIndex) => (
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] md:items-start" key={extra.id} data-signature-extra={extra.id}>
                <Field>
                  <FieldLabel htmlFor={`${id}-extra-${extra.id}-label`}>Dato adicional {extraIndex + 1}</FieldLabel>
                  <Input id={`${id}-extra-${extra.id}-label`} disabled={readOnly} value={extra.label} maxLength={80} placeholder="Registro"
                    onChange={(event) => updateExtra(extra.id, { label: event.target.value })} />
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-extra-${extra.id}-value`}>Valor</FieldLabel>
                  <Input id={`${id}-extra-${extra.id}-value`} disabled={readOnly} value={extra.value} maxLength={200}
                    onChange={(event) => updateExtra(extra.id, { value: event.target.value })} />
                </Field>
                <div className="flex md:pt-6">
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Quitar el dato adicional ${extraIndex + 1} de la firma ${index + 1}`} title="Quitar el dato"
                    disabled={readOnly} onClick={() => update(index, withoutExtra(signature, extra.id))}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
            {errors.extras ? <FieldError>{errors.extras}</FieldError> : null}
            <div>
              <Button type="button" size="sm" variant="ghost" disabled={readOnly || extras.length >= MAX_SIGNATURE_EXTRAS}
                onClick={() => update(index, { extras: [...extras, newSignatureExtra(signature)] })}>
                <Plus /> Agregar dato
              </Button>
            </div>
            <SignatureLinesOrder signature={signature} index={index} readOnly={readOnly} onChange={(patch) => update(index, patch)} />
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

/** The signature without one of his own data, nor its place in the order nor its bold. */
function withoutExtra(signature: ValuationSignature, extraId: string): Partial<ValuationSignature> {
  const key: SignatureLineKey = `extra:${extraId}`;
  return {
    extras: (signature.extras ?? []).filter((extra) => extra.id !== extraId),
    ...(signature.lines ? { lines: signature.lines.filter((line) => line !== key) } : {}),
    ...(signature.bold ? { bold: signature.bold.filter((line) => line !== key) } : {}),
  };
}

const LINE_NAMES: Record<string, string> = { name: "Nombre", cedula: "Cédula", specialty: "Especialidad", role: "Cargo" };

/** The bold lines once one is turned on or off: from his choice, or from «only the name». */
function toggledBold(signature: ValuationSignature, key: SignatureLineKey): SignatureLineKey[] {
  const keys: SignatureLineKey[] = ["name", ...signatureLineOrder(signature)];
  const bold = keys.filter((line) => isBoldLine(signature, line));
  return bold.includes(key) ? bold.filter((line) => line !== key) : [...bold, key];
}

/**
 * How the lines under the signature print (video 9.6, 22:19 and 23:19): in
 * this order after the name, which always goes first, each in bold or not.
 * The bold of a line is on its «N» and on its right click, as the text's.
 */
function SignatureLinesOrder({ signature, index, readOnly, onChange }: {
  signature: ValuationSignature;
  index: number;
  readOnly: boolean;
  onChange: (patch: Partial<ValuationSignature>) => void;
}) {
  const order = signatureLineOrder(signature);
  const printed = new Map(printedSignatureLines(signature).map((line) => [line.key, line.text]));
  const keys: SignatureLineKey[] = ["name", ...order];
  const moveLine = (position: number, offset: -1 | 1) => {
    const next = [...order];
    [next[position], next[position + offset]] = [next[position + offset], next[position]];
    onChange({ lines: next });
  };
  const nameOf = (key: SignatureLineKey) => LINE_NAMES[key] ?? (signature.extras?.find((extra) => `extra:${extra.id}` === key)?.label.trim() || "Dato adicional");
  return (
    <div className="grid gap-1" data-signature-lines={index}>
      <FieldLabel>Se imprime bajo la línea, en este orden</FieldLabel>
      <FieldDescription>Clic derecho en un renglón, o su «N», para ponerlo en negritas. El nombre va siempre primero.</FieldDescription>
      <ol className="grid gap-1">
        {keys.map((key) => {
          const bold = isBoldLine(signature, key);
          const position = order.indexOf(key);
          const text = printed.get(key);
          return (
            <ContextMenu key={key}>
              <ContextMenuTrigger
                render={<li />}
                className="flex items-center gap-2 rounded border bg-muted/30 px-2 py-1 text-sm"
                data-signature-line-row={key}
              >
                <span className="w-28 shrink-0 text-xs text-muted-foreground">{nameOf(key)}</span>
                <span className={cn("min-w-0 flex-1 truncate", bold && "font-bold", !text && "italic text-muted-foreground")}>{text ?? "Vacío: no se imprime"}</span>
                <Button type="button" size="icon-xs" variant={bold ? "secondary" : "ghost"} aria-pressed={bold}
                  aria-label={`Negritas en ${nameOf(key)} de la firma ${index + 1}`} title="Negritas"
                  disabled={readOnly} onClick={() => onChange({ bold: toggledBold(signature, key) })}>
                  {/* «N», as the bold of the text is called in Spanish. */}
                  <span className="text-xs font-bold" aria-hidden="true">N</span>
                </Button>
                {key === "name" ? <span className="w-[52px]" aria-hidden="true" /> : (
                  <>
                    <Button type="button" size="icon-xs" variant="ghost" aria-label={`Subir ${nameOf(key)} de la firma ${index + 1}`} title="Subir"
                      disabled={readOnly || position === 0} onClick={() => moveLine(position, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" size="icon-xs" variant="ghost" aria-label={`Bajar ${nameOf(key)} de la firma ${index + 1}`} title="Bajar"
                      disabled={readOnly || position === order.length - 1} onClick={() => moveLine(position, 1)}>
                      <ArrowDown />
                    </Button>
                  </>
                )}
              </ContextMenuTrigger>
              {readOnly ? null : (
                <ContextMenuContent>
                  <ContextMenuCheckboxItem checked={bold} onCheckedChange={() => onChange({ bold: toggledBold(signature, key) })}>Negritas</ContextMenuCheckboxItem>
                  {key === "name" ? null : (
                    <>
                      <ContextMenuItem disabled={position === 0} onClick={() => moveLine(position, -1)}>Subir</ContextMenuItem>
                      <ContextMenuItem disabled={position === order.length - 1} onClick={() => moveLine(position, 1)}>Bajar</ContextMenuItem>
                    </>
                  )}
                </ContextMenuContent>
              )}
            </ContextMenu>
          );
        })}
      </ol>
    </div>
  );
}
