"use client";

import { Checkbox } from "@/components/ui/checkbox";
import type { AppSection } from "@/features/valuations/model";
import { documentNumberPresentation } from "@/features/valuations/services/number-presentation";
import { ConfigHint } from "./editor-config-panel";

/**
 * The document's choice of thousands separator, kept on its carátula section:
 * "40,000" with it, "40000" without. Amounts of money keep their format.
 */
export function DocumentNumberFormatControl({
  section,
  readOnly,
  onUpdateSection,
}: {
  section: AppSection;
  readOnly: boolean;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
}) {
  const { thousandsSeparator } = documentNumberPresentation([section]);
  return (
    <div className="flex items-center gap-1.5 text-sm">
      <label className="flex items-center gap-2">
        <Checkbox
          id="document-thousands-separator"
          checked={thousandsSeparator}
          disabled={readOnly}
          onCheckedChange={(checked) => onUpdateSection(section.id, { thousandsSeparator: checked === true })}
        />
        Separador de miles ({thousandsSeparator ? "40,000" : "40000"})
      </label>
      <ConfigHint label="Qué cambia el separador de miles">Los números del documento se escriben con separador (40,000) o sin él (40000). Los importes en pesos conservan su formato.</ConfigHint>
    </div>
  );
}
