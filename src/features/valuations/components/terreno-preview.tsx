import { useMemo, type ReactNode } from "react";

import type { AppSection } from "../model";
import { isTerrenoMainBlock } from "../sections/terreno";
import { useDocumentTheme } from "@/features/valuations/components/document-theme";
import { documentBlockFlowItems } from "./document-block-renderer";
import { usePrintVersion } from "./print-version-context";
import { CURRENT_PRINT_VERSION } from "@/features/valuations/services/print-version";
import {
  AutoPaginatedDocumentFlow,
  computeDocumentLayoutKey,
  type DocumentFlowItem,
} from "./document-preview-page";
import { terrenoApartadoHead } from "./terreno-preview-modules";

/** The printed items of the terreno section. The main block prints like any other; only "Medidas y colindancias" has a format of its own. */
export function terrenoFlowItems(section: AppSection, printVersion = CURRENT_PRINT_VERSION): DocumentFlowItem[] {
  return section.blocks
    .filter((block) => block.enabled)
    .flatMap((block) => documentBlockFlowItems(block, {
      renderTitleBar: true,
      renderApartadoHead: isTerrenoMainBlock(block) ? (element, label) => terrenoApartadoHead(element, label, printVersion) : undefined,
      printVersion,
    }));
}

export function TerrenoPreview({ header, section }: { header: ReactNode; section: AppSection }) {
  const theme = useDocumentTheme();
  const items = terrenoFlowItems(section, usePrintVersion());

  const contentLayoutKey = useMemo(() => computeDocumentLayoutKey(section), [section]);

  return (
    <AutoPaginatedDocumentFlow
      contentClassName={`${theme.sectionGap} ${theme.pagePadding}`}
      contentLayoutKey={contentLayoutKey}
      header={header}
      items={items}
      pageKeyPrefix="terreno"
    />
  );
}
