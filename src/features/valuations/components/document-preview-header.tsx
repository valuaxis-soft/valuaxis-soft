"use client";

import type { CaratulaFormData, ImageContent, Letterhead } from "../model";
import { usePagePresentation } from "./page-presentation-context";
import { appraisedGoodWording } from "../services/appraised-good-wording";
import { normalizeHeaderExtraFields } from "../services/caratula-company-header";
import { formatDateValue } from "../services/concept-value-format";
import { printedHeaderDatum } from "../services/document-header-data";
import { validUntilDate } from "../services/valuation-signatures";

/**
 * The date the validity ends, alone: the months are a form input, not printed.
 * A valuation saved before the validity was in months prints its stored date.
 */
function validityText(caratula: CaratulaFormData) {
  if (caratula.mesesVigencia === null) return formatDateValue(caratula.fechaVigencia, "normal");
  return formatDateValue(validUntilDate(caratula.fechaAvaluo, caratula.mesesVigencia) ?? "", "normal");
}

/**
 * The header of every document page. The valuation's own carátula data and
 * header image come first; the firm's letterhead fills whatever they leave empty.
 * The name printed is the firm's legal name; the organization name stands in
 * only while the firm has none. A datum hidden in this valuation, or written
 * here empty, prints no line (video 10.1; document-header-data.ts).
 */
export function DocumentPreviewHeader({
  caratula,
  letterhead,
  headerImage,
  propertyKind,
}: {
  caratula: CaratulaFormData;
  letterhead: Letterhead;
  headerImage?: ImageContent | null;
  /** The valuation's property type: the title band names what is appraised. */
  propertyKind?: string | null;
}) {
  const image = headerImage?.src
    ? headerImage
    : letterhead.logoUrl
      ? { src: letterhead.logoUrl, title: `Logotipo de ${letterhead.legalName?.trim() || letterhead.name}` }
      : null;
  const address = printedHeaderDatum(caratula, letterhead, "direccion", "Dirección pendiente");
  const phone = printedHeaderDatum(caratula, letterhead, "telefono", "Teléfono pendiente");
  const email = printedHeaderDatum(caratula, letterhead, "correo", "Correo pendiente");
  const extraFields = normalizeHeaderExtraFields(caratula.camposEncabezado);
  const firmName = printedHeaderDatum(caratula, letterhead, "nombre", "Empresa valuadora pendiente");
  const rfc = printedHeaderDatum(caratula, letterhead, "rfc", null);
  const rfcLine = rfc ? `RFC ${rfc}` : "";
  const { titleBand, documentTitle } = usePagePresentation();
  // The name the appraiser gave the document; without one, what is appraised names it.
  // A word of his longer than the band breaks inside it; the automatic names never need to.
  const bandStyle = documentTitle ? { overflowWrap: "anywhere" as const } : undefined;
  const bandTitle = documentTitle ?? appraisedGoodWording(propertyKind).documentTitle;

  return (
    <header className="px-5 pt-5 sm:px-8 sm:pt-7" data-document-preview-header>
      {/* Matrix 1.7: only the firm's own logo or image prints; without one the header has no logo (it printed a «VA» box). */}
      <div className={image?.src ? "grid gap-3 sm:grid-cols-[190px_minmax(0,1fr)]" : "grid gap-3"}>
        {image?.src ? (
          <div className="flex h-24 items-center justify-center bg-white shadow-sm" data-header-logo>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="max-h-full max-w-full object-contain"
              src={image.src}
              alt={image.title || "Imagen del encabezado"}
            />
          </div>
        ) : null}
        <div className="min-w-0 text-center sm:text-left">
          {firmName ? (
            <p className="text-sm font-black tracking-wide text-[var(--caratula-blue)]">
              {firmName}
            </p>
          ) : null}
          {rfcLine ? <p className="text-[10px] leading-tight text-slate-600">{rfcLine}</p> : null}
          {address ? (
            <p className="mt-0.5 text-[11px] leading-tight text-slate-700">
              {address}
            </p>
          ) : null}
          {phone || email ? (
            <div className="mt-0.5 flex flex-wrap justify-center gap-x-4 text-[11px] leading-tight text-slate-700 sm:justify-start">
              {phone ? <span>{phone}</span> : null}
              {email ? <span>{email}</span> : null}
            </div>
          ) : null}
          {extraFields.length ? (
            <div className="mt-0.5 flex flex-wrap justify-center gap-x-4 text-[11px] leading-tight text-slate-700 sm:justify-start" data-header-extra-fields>
              {extraFields.map((field, index) => (
                <span key={index}>
                  {field.label ? <strong>{field.label}:</strong> : null} {field.value}
                </span>
              ))}
            </div>
          ) : null}
          <div className="mt-4 grid items-end gap-2 text-[11px] leading-tight sm:grid-cols-[minmax(0,1fr)_230px]">
            <div>
              <p><strong>Fecha del Avalúo:</strong> {formatDateValue(caratula.fechaAvaluo, "normal")}</p>
              <p className="mt-0.5"><strong>Vigencia del Avalúo:</strong> {validityText(caratula)}</p>
            </div>
            <div className="flex items-center gap-2">
              <strong className="shrink-0 text-slate-700">
                Folio:
              </strong>

              <p className="min-w-0 flex-1 break-words border-2 border-[var(--caratula-blue)] bg-white px-2 py-0.5 text-center text-xs font-black leading-none text-[var(--caratula-blue)]">
                {caratula.folio || caratula.numeroAvaluo || "Pendiente"}
              </p>
            </div>
          </div>
        </div>
      </div>
      {/* Video 5.1: filled, the band is just the blue bar, with no frame; unfilled, blue letters on white
          inside a frame like the folio's box. */}
      {titleBand === "outline" ? (
        <div
          className="mt-1 border-2 border-[var(--caratula-dark-blue)] bg-white px-5 py-0.5 text-center text-base font-black leading-tight text-[var(--caratula-dark-blue)]"
          data-title-band={titleBand}
          style={bandStyle}
        >
          {bandTitle}
        </div>
      ) : (
        <div
          className="mt-1 bg-[var(--caratula-dark-blue)] px-5 py-0.5 text-center text-base font-black leading-tight text-[color:var(--doc-on-strong,#fff)] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]"
          data-title-band={titleBand}
          style={bandStyle}
        >
          {bandTitle}
        </div>
      )}
    </header>
  );
}
