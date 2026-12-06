"use client";

import { useEffect, useState, type ReactNode } from "react";

import { api } from "@/lib/api-client";
import type { AppSection } from "@/features/valuations/model";
import type { CalculationPrecision } from "@/features/valuations/calculation/calculation-precision";
import { CalculationPrecisionControl } from "../calculation/calculation-precision-control";
import { DocumentTypographyControl } from "./document-typography-control";
import { typographySummary } from "@/features/valuations/services/document-typography";
import { DocumentPaletteControl } from "./document-palette-control";
import { documentNumberPresentation } from "@/features/valuations/services/number-presentation";
import { documentPagePresentation } from "@/features/valuations/services/page-presentation";
import { ConfigFold, EditorConfigPanel } from "./editor-config-panel";
import { DocumentNumberFormatControl } from "./number-format-control";
import { DocumentPageFormatControl } from "./page-format-control";
import { DocumentPageNumbersControl } from "./page-numbers-control";
import { ReportPrintChoicesControl } from "./report-print-choices-control";

/**
 * "Configuración del avalúo", at the top of the carátula: what is appraised,
 * the header of the pages, the choices that shape the whole document
 * (thousands separator, binding margin, title bars and band, colours) and the
 * precision of the calculation, set apart from the carátula's content, which
 * prints. Short (video 9.1, 01:25: «abarca mucho espacio»): what is seldom
 * touched folds, and the long explanations are behind their «?».
 */
export function ValuationSettingsPanel({
  bare = false,
  section,
  readOnly,
  valuationId,
  subject,
  header,
  onUpdateSection,
}: {
  /** In its own tab, whose title already says what it is: without the panel around it. */
  bare?: boolean;
  section: AppSection;
  readOnly: boolean;
  valuationId?: string | null;
  /** «Clase de avalúo», «¿Qué se está valuando?», «Tipo de avalúo» and «Tipo de operación». */
  subject?: ReactNode;
  /** «Encabezado del documento». */
  header?: ReactNode;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
}) {
  const { thousandsSeparator } = documentNumberPresentation([section]);
  const { bindingMargin, titleBars, titleBand, typography, tableFrame } = documentPagePresentation([section]);
  const summary = [
    thousandsSeparator ? "Con separador de miles" : "Sin separador de miles",
    bindingMargin === "wide" ? "Margen amplio" : "Margen normal",
    titleBars === "outline" ? "Títulos con marco" : "Títulos en barra",
    titleBand === "outline" ? "Banda sin relleno" : "Banda en barra",
    tableFrame ? "Tablas con marco" : "Tablas sin marco",
    typographySummary(typography),
  ].join(" · ");
  const content = (
      <div className="@container grid gap-2" data-valuation-settings="">
        {subject ? <div className="grid gap-3 rounded-md border bg-background px-3 py-2 @md:grid-cols-2 @3xl:grid-cols-4" data-appraisal-subject="">{subject}</div> : null}
        {header}
        <ConfigFold id="formato" title="Formato del documento" summary={summary}>
          <div className="grid gap-3">
            <DocumentNumberFormatControl section={section} readOnly={readOnly} onUpdateSection={onUpdateSection} />
            <DocumentPageFormatControl section={section} readOnly={readOnly} onUpdateSection={onUpdateSection} />
            <DocumentPageNumbersControl section={section} readOnly={readOnly} onUpdateSection={onUpdateSection} />
            <DocumentTypographyControl section={section} readOnly={readOnly} onUpdateSection={onUpdateSection} />
          </div>
        </ConfigFold>
        {/* Video 9.5 (13:11): inside the fold «Incluir datos del anunciante» was «un poquito perdidiza»; it shows unfolded. */}
        {valuationId ? <ReportPrintChoicesControl section={section} readOnly={readOnly} onUpdateSection={onUpdateSection} /> : null}
        <DocumentPaletteControl section={section} readOnly={readOnly} onUpdateSection={onUpdateSection} />
        {valuationId ? <PrecisionAccess valuationId={valuationId} readOnly={readOnly} /> : null}
      </div>
  );
  if (bare) return content;
  return <EditorConfigPanel title="Configuración del avalúo" badge="Se aplica a todo el documento">{content}</EditorConfigPanel>;
}

/** The precision of the calculation, the same control the calculation panels show. */
function PrecisionAccess({ valuationId, readOnly }: { valuationId: string; readOnly: boolean }) {
  const [precision, setPrecision] = useState<(CalculationPrecision & { locked: boolean }) | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    api.precision.get(valuationId)
      .then((next) => { if (active) setPrecision(next); })
      .catch(() => { if (active) setPrecision(null); });
    return () => { active = false; };
  }, [valuationId, version]);
  if (!precision) return null;
  return (
    <CalculationPrecisionControl
      valuationId={valuationId}
      precision={precision}
      readOnly={readOnly || precision.locked}
      onChanged={() => setVersion((current) => current + 1)}
    />
  );
}
