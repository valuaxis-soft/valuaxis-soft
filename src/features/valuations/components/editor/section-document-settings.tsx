"use client";

import { upperCaseTyped } from "./upper-case-field";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { stripLeadingRomanNumeral } from "@/features/valuations/components/datos-generales-display";
import type { AppSection } from "@/features/valuations/model";
import {
  SECTION_PAGE_BREAK_LABELS,
  canChooseDocumentRole,
  isSectionDocumentRole,
  isSectionPageBreak,
  resolvePageBreak,
  sectionDocumentRole,
} from "@/features/valuations/services/document-structure";
import {
  reportSwitchIncluded,
  sectionLeftOutOfReport,
  sectionReportApproaches,
  sectionReportSwitches,
  withReportSwitch,
} from "@/features/valuations/services/report-approaches";
import { CaptureSlotTarget, SECTION_CONFIG_SLOT } from "./capture-host";
import { ConfigHint, ConfigSwitch, EditorConfigPanel } from "./editor-config-panel";

const ANNEX_TITLE_MAX = 60;

/** "No incluido en el informe": the section, or some of its approaches, stay out of the dictamen. */
export function ReportInclusionBadge({ section, machinery = false }: { section: AppSection; machinery?: boolean }) {
  const held = sectionReportApproaches(section);
  if (!held.length) return null;
  if (sectionLeftOutOfReport(section)) {
    return <Badge variant="destructive" data-report-inclusion="out">No incluido en el informe</Badge>;
  }
  // A machinery valuation names its switches as it shows them (one market, not land and buildings).
  const out = sectionReportSwitches(section, { machinery }).filter((entry) => !reportSwitchIncluded(section, entry));
  if (!out.length) return null;
  return (
    <Badge variant="outline" className="border-destructive/50 text-destructive" data-report-inclusion="partial">
      No incluido en el informe: {out.map((entry) => entry.label.toLowerCase()).join(", ")}
    </Badge>
  );
}

/**
 * How the section enters the dictamen: whether each of its approaches goes in
 * ("Agregar al informe valuatorio"), chapter or annex and the annex's label,
 * and where it starts on the printed pages. Nothing of it prints.
 */
export function SectionDocumentSettings({
  section,
  allSections,
  readOnly,
  onUpdateSection,
  machinery = false,
}: {
  section: AppSection;
  allSections: AppSection[];
  readOnly: boolean;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
  /** A machinery valuation: its market section has one switch, of machinery and equipment. */
  machinery?: boolean;
}) {
  if (section.id === "caratula") return null;
  const switches = sectionReportSwitches(section, { machinery });
  const role = sectionDocumentRole(section, allSections);
  const choosesRole = canChooseDocumentRole(section);
  const pageBreak = section.pageBreak ?? "new-page";
  // «Continuar…» is followed whatever its first block says: the panel says so when that block asks for a new page.
  const firstBlock = section.blocks.find((block) => block.enabled);
  const firstBlockBreaks = pageBreak === "continue" && firstBlock !== undefined && resolvePageBreak(firstBlock) === "new-page";
  const id = (name: string) => `section-${section.id}-${name}`;

  const summary = [
    ...switches.map((entry) => `${reportSwitchIncluded(section, entry) ? "En el informe" : "Fuera del informe"}${switches.length > 1 ? `: ${entry.label.toLowerCase()}` : ""}`),
    ...(choosesRole ? [role === "annex" ? "Anexo" : "Capítulo"] : []),
    SECTION_PAGE_BREAK_LABELS[pageBreak],
  ].join(" · ");

  return (
    <EditorConfigPanel
      title="Configuración de la sección"
      fold={{ id: "seccion", summary }}
      actions={<CaptureSlotTarget address={{ table: SECTION_CONFIG_SLOT, part: "after" }} className="flex min-w-0 max-w-full flex-wrap items-center gap-1 empty:hidden" />}
    >
      {/* In few lines (video 9.3, 10:53: «no abarcar tanto»): what each choice does is behind its «?». */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {switches.length ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2" data-report-approaches="">
            {switches.map((entry) => (
              <ConfigSwitch
                key={entry.key}
                compact
                checked={reportSwitchIncluded(section, entry)}
                disabled={readOnly}
                // Named when the section has more than one, or when its one is not the section's only approach (machinery's market).
                label={switches.length > 1 || entry.approaches.length > 1 ? `Agregar al informe valuatorio: ${entry.label.toLowerCase()}` : "Agregar al informe valuatorio"}
                description={reportSwitchIncluded(section, entry)
                  ? "Se imprime en el dictamen y entra a la conclusión."
                  : "No se imprime ni entra a la conclusión; sus cálculos se conservan."}
                onCheckedChange={(included) => onUpdateSection(section.id, { excludedFromReport: withReportSwitch(section, entry, included) })}
              />
            ))}
          </div>
        ) : null}
        {choosesRole ? (
          <div className="flex min-w-0 max-w-full items-center gap-2">
            <label htmlFor={id("role")} className="text-sm font-medium">Tipo de sección</label>
            <ConfigHint label="Qué es el tipo de sección">Las secciones después de la conclusión son anexos, salvo que elijas otra cosa.</ConfigHint>
            <NativeSelect
              id={id("role")}
              size="sm"
              className="min-w-0"
              value={role}
              disabled={readOnly}
              onChange={(event) => {
                if (isSectionDocumentRole(event.target.value)) onUpdateSection(section.id, { documentRole: event.target.value });
              }}
            >
              <NativeSelectOption value="chapter">Capítulo (número romano)</NativeSelectOption>
              <NativeSelectOption value="annex">Anexo («ANEXO n»)</NativeSelectOption>
            </NativeSelect>
          </div>
        ) : null}
        {role === "annex" ? (
          <div className="flex min-w-0 max-w-full items-center gap-2">
            <label htmlFor={id("annex-title")} className="text-sm font-medium">Rótulo del anexo</label>
            <ConfigHint label="Qué es el rótulo del anexo">Se imprime en lugar del número romano. Vacío, se numera solo.</ConfigHint>
            <Input
              id={id("annex-title")}
              className="h-7 w-44"
              maxLength={ANNEX_TITLE_MAX}
              placeholder={section.annexTitle ? "ANEXO" : section.label || "ANEXO"}
              value={section.annexTitle ?? ""}
              disabled={readOnly}
              onChange={(event) => onUpdateSection(section.id, { annexTitle: upperCaseTyped(event) || undefined })}
            />
          </div>
        ) : null}
        <div className="flex min-w-0 max-w-full items-center gap-2">
          <label htmlFor={id("page-break")} className="text-sm font-medium">Inicio de la sección</label>
          <ConfigHint label="Dónde empieza la sección">
            {pageBreak === "continue"
              ? `En el dictamen empieza justo debajo de la sección anterior, sin dejar hueco.${firstBlockBreaks ? ` El salto de página de su primer bloque (${stripLeadingRomanNumeral(firstBlock.title)}) no se aplica.` : ""}`
              : "En el dictamen empieza en una página nueva."}
          </ConfigHint>
          <NativeSelect
            id={id("page-break")}
            size="sm"
            className="min-w-0"
            value={pageBreak}
            disabled={readOnly}
            onChange={(event) => {
              const value = event.target.value;
              if (isSectionPageBreak(value)) onUpdateSection(section.id, { pageBreak: value === "new-page" ? undefined : value });
            }}
          >
            {(["new-page", "continue"] as const).map((value) => (
              <NativeSelectOption key={value} value={value}>{SECTION_PAGE_BREAK_LABELS[value]}</NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      {/* What its calculation configures and does not print. */}
      <CaptureSlotTarget address={{ table: SECTION_CONFIG_SLOT, part: "before" }} className="grid grid-cols-[minmax(0,1fr)] gap-2 border-t pt-2 empty:hidden" />
    </EditorConfigPanel>
  );
}
