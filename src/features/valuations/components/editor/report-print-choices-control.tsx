"use client";

import { Checkbox } from "@/components/ui/checkbox";
import type { AppSection } from "@/features/valuations/model";
import { AI_TOOLS_LEGEND } from "@/features/valuations/legal-notices";
import { ConfigHint } from "./editor-config-panel";
import { ADVERTISER_DATA_HINT, ADVERTISER_DATA_LABEL } from "@/features/valuations/services/advertiser-data";

export const AI_TOOLS_LEGEND_LABEL = "Imprimir la leyenda de uso de herramientas e inteligencia artificial";

/**
 * Two choices of what the report prints, kept on the carátula section and
 * saved with the document; both off by default (matrix 1.5 bis and 1.7): the
 * advertisers' name and phone, and the legend of software and AI tools.
 */
export function ReportPrintChoicesControl({
  section,
  readOnly,
  onUpdateSection,
}: {
  section: AppSection;
  readOnly: boolean;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
}) {
  return (
    <div className="grid gap-2 rounded-md border bg-background px-3 py-2" data-report-print-choices="">
      <h4 className="text-sm font-medium">Qué más imprime el reporte</h4>
      <div className="flex items-center gap-1.5 text-sm">
        <label className="flex items-center gap-2">
          <Checkbox
            checked={section.advertiserData === true}
            disabled={readOnly}
            onCheckedChange={(checked) => onUpdateSection(section.id, { advertiserData: checked === true ? true : undefined })}
            data-advertiser-data-toggle=""
          />
          {ADVERTISER_DATA_LABEL}
        </label>
        <ConfigHint label="Qué imprimen los datos del anunciante">{ADVERTISER_DATA_HINT}</ConfigHint>
      </div>
      <div className="flex items-center gap-1.5 text-sm">
        <label className="flex items-center gap-2">
          <Checkbox
            checked={section.aiToolsLegend === true}
            disabled={readOnly}
            onCheckedChange={(checked) => onUpdateSection(section.id, { aiToolsLegend: checked === true ? true : undefined })}
            data-ai-tools-legend-toggle=""
          />
          {AI_TOOLS_LEGEND_LABEL}
        </label>
        <ConfigHint label="Qué dice la leyenda y dónde se imprime">
          Se imprime como un punto más de «Declaraciones, supuestos y condiciones limitantes» (o de «Comentarios generales, supuestos y condiciones limitantes», si el avalúo no tiene ese apartado en la conclusión), no en la carátula: «{AI_TOOLS_LEGEND}»
        </ConfigHint>
      </div>
    </div>
  );
}
