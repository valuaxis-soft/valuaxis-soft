"use client";

import React, { type ChangeEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

import { ImagePlus, Plus, Trash2 } from "lucide-react";

import type {
  CaratulaFormData,
  ImageContent,
  Letterhead,
  ValuationMeta,
} from "@/features/valuations/model";

import {
  describeCaratulaErrors,
  formatMexicanPhone,
  hasCaratulaValidationErrors,
  validateCaratula,
  type CaratulaValidationErrors,
} from "@/features/valuations/services/caratula-validation";

import { formatDateValue } from "@/features/valuations/services/concept-value-format";
import {
  formatValidityMonths,
  MAX_VALIDITY_MONTHS,
  validUntilDate,
} from "@/features/valuations/services/valuation-signatures";

import { ValuationDateField } from "./valuation-date-field";
import {
  HEADER_EXTRA_LABEL_MAX,
  HEADER_EXTRA_VALUE_MAX,
  MAX_HEADER_EXTRA_FIELDS,
} from "@/features/valuations/services/caratula-company-header";
import type { HeaderExtraField } from "@/features/valuations/model";
import { VALUE_TITLE_MAX } from "@/features/valuations/metadata";
import { deleteConfirmation, useConfirmDelete } from "./delete-confirm";
import { UploadButton } from "./image-upload-control";
import { ConfigFold, ConfigHint } from "./editor-config-panel";

/** 1 to 12 whole months, at the appraiser's discretion. */
/** Today at midnight, local time: the earliest valuation date (video 5.2, 3 Nov 2026). */
const startOfToday = () => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate()); };

const VALIDITY_MONTH_OPTIONS = Array.from({ length: MAX_VALIDITY_MONTHS }, (_, index) => index + 1);

/** "8440000" as "$8,440,000.00"; empty or not a number, as it is. */
function moneyText(value: string) {
  const amount = value.trim() ? Number(value.replace(/[$,\s]/g, "")) : Number.NaN;
  return Number.isFinite(amount) ? amount.toLocaleString("es-MX", { style: "currency", currency: "MXN" }) : value;
}

/** The errors of the header of the pages, as its folded panel tells them. */
function headerProblems(errors: CaratulaValidationErrors) {
  const { folio, telefonoEmpresa, correoEmpresa } = errors;
  const own = { ...(folio ? { folio } : {}), ...(telefonoEmpresa ? { telefonoEmpresa } : {}), ...(correoEmpresa ? { correoEmpresa } : {}) };
  return hasCaratulaValidationErrors(own) ? [describeCaratulaErrors(own)] : [];
}

/** What the firm's data fill in when the valuation has none of its own, and the note that says so. */
const INHERITED_NOTE = "Del despacho («Datos del despacho»). Si lo cambias aquí, cambia solo en este avalúo.";

/**
 * A datum of the header as it prints: the valuation's own, or else the
 * firm's (video 9.7, 11:48: the fields read empty while the header printed
 * the firm's address, phone and email). `inherited` when it is the firm's.
 */
export function headerFieldShown(own: string, firm: string | null | undefined): { value: string; inherited: boolean } {
  if (own.trim()) return { value: own, inherited: false };
  const fallback = firm?.trim() ?? "";
  return { value: fallback, inherited: Boolean(fallback) };
}

/**
 * «Encabezado del documento»: the data of the header of every page (address,
 * phone, email, extra data, dates, folio and logo). It is configuration
 * (video 9.1, 02:20), folded with what it holds in one line.
 */
export function CaratulaHeaderSettings({
  caratula,
  meta,
  onUpdate,
  readOnly,
  headerImage,
  headerImageUploading,
  letterhead,
  onHeaderImageRemove,
  onHeaderImageUpload,
}: {
  caratula: CaratulaFormData;
  /** The firm's data, which the header prints where the valuation has none. */
  letterhead?: Letterhead | null;
  meta: ValuationMeta;
  onUpdate: (patch: Partial<CaratulaFormData>) => void;
  readOnly: boolean;
  headerImage: ImageContent | null;
  headerImageUploading: boolean;
  onHeaderImageRemove?: () => void;
  onHeaderImageUpload?: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const errors = validateCaratula(caratula, meta);
  const address = headerFieldShown(caratula.direccionEmpresa, letterhead?.address);
  const phone = headerFieldShown(caratula.telefonoEmpresa, letterhead?.phone);
  const email = headerFieldShown(caratula.correoEmpresa, letterhead?.email);
  const validUntil = validUntilDate(caratula.fechaAvaluo, caratula.mesesVigencia);
  const summary = [
    caratula.folio ? `Folio ${caratula.folio}` : "Sin folio",
    caratula.fechaAvaluo ? formatDateValue(caratula.fechaAvaluo, "long") : "Sin fecha",
    caratula.mesesVigencia === null ? null : `Vigencia ${formatValidityMonths(caratula.mesesVigencia)}`,
    headerImage ? "Con imagen" : null,
  ].filter(Boolean).join(" · ");

  return (
    <ConfigFold id="encabezado" title="Encabezado del documento" summary={summary} problems={headerProblems(errors)}>
      <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-12">
        <div className="min-w-0 @md:col-span-2 @3xl:col-span-6">
          <CaratulaField
            label="Dirección del encabezado"
            value={address.value}
            description={address.inherited ? INHERITED_NOTE : undefined}
            readOnly={readOnly}
            onChange={(direccionEmpresa) => onUpdate({ direccionEmpresa })}
          />
        </div>
        <div className="min-w-0 @3xl:col-span-2">
          <CaratulaField
            error={errors.telefonoEmpresa}
            inputMode="numeric"
            label="Teléfono"
            type="tel"
            value={phone.inherited ? phone.value : formatMexicanPhone(caratula.telefonoEmpresa)}
            description={phone.inherited ? INHERITED_NOTE : undefined}
            readOnly={readOnly}
            onChange={(telefonoEmpresa) => onUpdate({ telefonoEmpresa: formatMexicanPhone(telefonoEmpresa) })}
            // The firm's own stays the firm's until it is changed here.
            onBlur={phone.inherited ? undefined : (telefonoEmpresa) => onUpdate({ telefonoEmpresa: formatMexicanPhone(telefonoEmpresa) })}
          />
        </div>
        <div className="min-w-0 @3xl:col-span-4">
          <CaratulaField
            error={errors.correoEmpresa}
            label="Correo"
            type="email"
            value={email.value}
            description={email.inherited ? INHERITED_NOTE : undefined}
            readOnly={readOnly}
            onChange={(correoEmpresa) => onUpdate({ correoEmpresa })}
          />
        </div>
        <div className="min-w-0 @3xl:col-span-4">
          <ValuationDateField
            label="Fecha del avalúo"
            minDate={startOfToday()}
            value={caratula.fechaAvaluo}
            readOnly={readOnly}
            onChange={(fechaAvaluo) => onUpdate({ fechaAvaluo })}
          />
        </div>
        <div className="min-w-0 @3xl:col-span-4">
          <Field>
            <FieldLabel htmlFor="caratula-vigencia">Vigencia</FieldLabel>
            <NativeSelect
              id="caratula-vigencia"
              className="w-full"
              disabled={readOnly}
              value={caratula.mesesVigencia === null ? "" : String(caratula.mesesVigencia)}
              onChange={(event) => onUpdate({ mesesVigencia: event.target.value ? Number(event.target.value) : null })}
            >
              {caratula.mesesVigencia === null ? <NativeSelectOption value="">Elige los meses</NativeSelectOption> : null}
              {VALIDITY_MONTH_OPTIONS.map((months) => (
                <NativeSelectOption key={months} value={String(months)}>{formatValidityMonths(months)}</NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldDescription>
              {validUntil ? `Vigente hasta: ${formatDateValue(validUntil, "long")}.` : "Se cuenta desde la fecha del avalúo."}
            </FieldDescription>
          </Field>
        </div>
        <div className="min-w-0 @md:col-span-2 @3xl:col-span-4">
          <CaratulaField
            error={errors.folio}
            label="Folio"
            value={caratula.folio}
            readOnly={readOnly}
            onChange={(folio) => onUpdate({ folio })}
          />
        </div>
        <div className="min-w-0 @md:col-span-2 @3xl:col-span-6">
          <HeaderExtraFieldsEditor
            fields={caratula.camposEncabezado ?? []}
            readOnly={readOnly}
            onChange={(camposEncabezado) => onUpdate({ camposEncabezado })}
          />
        </div>
        <div className="min-w-0 @md:col-span-2 @3xl:col-span-6">
          <DocumentHeaderImageEditor
            image={headerImage}
            firmLogoUrl={letterhead?.logoUrl ?? null}
            readOnly={readOnly}
            uploading={headerImageUploading}
            onRemove={onHeaderImageRemove}
            onUpload={onHeaderImageUpload}
          />
        </div>
      </div>
    </ConfigFold>
  );
}

function DocumentHeaderImageEditor({
  firmLogoUrl,
  image,
  onRemove,
  onUpload,
  readOnly,
  uploading,
}: {
  /** The firm's logo, which prints while the valuation has no image of its own. */
  firmLogoUrl: string | null;
  image: ImageContent | null;
  onRemove?: () => void;
  onUpload?: (event: ChangeEvent<HTMLInputElement>) => void;
  readOnly: boolean;
  uploading: boolean;
}) {
  const uploadDisabled = readOnly || uploading || !onUpload;
  const confirmDelete = useConfirmDelete();

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/20 p-2">
      <div className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
        {image?.src || firmLogoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="max-h-full max-w-full object-contain" src={image?.src || firmLogoUrl || ""} alt={image?.title || "Imagen del encabezado"} data-header-image-shown={image?.src ? "own" : "firm"} />
        ) : (
          <ImagePlus className="size-5" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <FieldLabel>Imagen del encabezado</FieldLabel>
        <FieldDescription className={image?.src || !firmLogoUrl ? "truncate" : undefined}>
          {image?.title || (firmLogoUrl ? "El logo del despacho («Datos del despacho»). Si subes otra imagen, cambia solo en este avalúo." : "Opcional; el logo del documento.")}
        </FieldDescription>
      </div>
      <div className="flex items-center gap-1">
        <UploadButton
          accept="image/png,image/jpeg,image/webp"
          disabled={uploadDisabled}
          label={uploading ? "Subiendo…" : image ? "Reemplazar imagen" : "Agregar imagen"}
          onChange={onUpload ?? (() => undefined)}
        />
        {image ? (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Quitar imagen del encabezado"
            title="Quitar imagen del encabezado"
            disabled={readOnly || !onRemove}
            onClick={() => onRemove && confirmDelete({ ...deleteConfirmation("image", "Imagen del encabezado"), onConfirm: onRemove })}
          >
            <Trash2 />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function CalculatedValuesEditor({
  caratula,
  onUpdate,
  readOnly,
  valueTitle,
}: {
  caratula: CaratulaFormData;
  onUpdate: (patch: Partial<CaratulaFormData>) => void;
  readOnly: boolean;
  /**
   * The title of the value's box, written by hand in the carátula (26 Nov
   * 2026): empty, the one of the kind of property («VALOR COMERCIAL DEL
   * INMUEBLE», «… DE LA RETROEXCAVADORA») prints.
   */
  valueTitle?: { value: string; automatic: string; onChange: (value: string) => void };
}) {
  return (
    <div className="rounded-lg border bg-muted/20 p-4">
      {valueTitle ? (
        <Field className="mb-3" data-value-title-field="">
          <FieldLabel htmlFor="caratula-value-title">Título del valor</FieldLabel>
          <Input
            id="caratula-value-title"
            autoComplete="off"
            disabled={readOnly}
            maxLength={VALUE_TITLE_MAX}
            placeholder={valueTitle.automatic}
            value={valueTitle.value}
            onChange={(event) => valueTitle.onChange(event.target.value)}
          />
          <FieldDescription>
            Se imprime en el recuadro del valor de la carátula. Vacío, dice «{valueTitle.automatic}».
          </FieldDescription>
        </Field>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        <CaratulaField
          description="Este valor será calculado automáticamente por el sistema."
          inputReadOnly
          label="Valor total"
          // The concluded value with its sign and separators ("$8,440,000.00"); it is stored as the bare number.
          value={moneyText(caratula.valorTotal)}
          readOnly={readOnly}
          onChange={(valorTotal) => onUpdate({ valorTotal })}
        />
        <CaratulaField
          description="Este valor será calculado automáticamente por el sistema."
          inputReadOnly
          label="Valor con letra"
          value={caratula.valorConLetra}
          readOnly={readOnly}
          onChange={(valorConLetra) => onUpdate({ valorConLetra })}
        />
      </div>
    </div>
  );
}

/**
 * Up to three short data of the appraiser's choice (RFC, cédula, sitio web…)
 * printed in the page header after the address, phone and email.
 */
function HeaderExtraFieldsEditor({
  fields,
  readOnly,
  onChange,
}: {
  fields: HeaderExtraField[];
  readOnly: boolean;
  onChange: (fields: HeaderExtraField[]) => void;
}) {
  const confirmDelete = useConfirmDelete();
  const update = (index: number, patch: Partial<HeaderExtraField>) =>
    onChange(fields.map((field, position) => (position === index ? { ...field, ...patch } : field)));
  return (
    <div className="space-y-2" data-testid="header-extra-fields">
      <div className="flex items-center gap-1.5 text-sm font-medium">
        Datos adicionales
        <ConfigHint label="Qué son los datos adicionales del encabezado">
          Hasta {MAX_HEADER_EXTRA_FIELDS} datos con un nombre corto y su valor, por ejemplo RFC, cédula o sitio web. Se imprimen en el encabezado de cada página.
        </ConfigHint>
      </div>
      {fields.map((field, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] items-center gap-2">
          <Input
            aria-label={`Nombre del dato ${index + 1}`}
            autoComplete="off"
            maxLength={HEADER_EXTRA_LABEL_MAX}
            placeholder="Nombre (RFC, cédula…)"
            readOnly={readOnly}
            value={field.label}
            onChange={(event) => update(index, { label: event.target.value })}
          />
          <Input
            aria-label={`Valor del dato ${index + 1}`}
            autoComplete="off"
            maxLength={HEADER_EXTRA_VALUE_MAX}
            placeholder="Valor"
            readOnly={readOnly}
            value={field.value}
            onChange={(event) => update(index, { value: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Quitar el dato ${index + 1}`}
            disabled={readOnly}
            onClick={() => confirmDelete({
              ...deleteConfirmation("headerField", field.label),
              onConfirm: () => onChange(fields.filter((_, position) => position !== index)),
            })}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      {!readOnly && fields.length < MAX_HEADER_EXTRA_FIELDS ? (
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...fields, { label: "", value: "" }])}>
          <Plus data-icon="inline-start" />
          Dato del encabezado
        </Button>
      ) : null}
    </div>
  );
}

function CaratulaField({
  description,
  error,
  inputMode,
  inputReadOnly = false,
  label,
  onBlur,
  onChange,
  readOnly,
  type = "text",
  value,
}: {
  description?: string;
  error?: string;
  inputMode?: React.ComponentProps<"input">["inputMode"];
  inputReadOnly?: boolean;
  label: string;
  onBlur?: (value: string) => void;
  onChange: (value: string) => void;
  readOnly: boolean;
  type?: string;
  value: string;
}) {
  const id = React.useId();
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        aria-invalid={Boolean(error)}
        disabled={readOnly}
        inputMode={inputMode}
        readOnly={inputReadOnly}
        type={type}
        value={value}
        onBlur={() => onBlur?.(value)}
        onChange={(event) => onChange(event.target.value)}
      />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
}