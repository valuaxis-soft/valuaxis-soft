"use client";

import type { CSSProperties } from "react";

import type { Concept, ContentRowTagStyle } from "@/features/valuations/model";
import { useDocumentTheme } from "@/features/valuations/components/document-theme";
import { cn } from "@/lib/utils";
import { DocumentFormula } from "./document-formula";
import { DocumentConceptValue } from "./document-concept-value";
import { usePrintVersion } from "./print-version-context";
import { printsWith } from "@/features/valuations/services/print-version";
import { withoutSpacerMark } from "@/features/valuations/services/paragraph-spacer";

/** The margins of a concept's "Espacio": above and below, in document pixels. */
export function conceptSpacingStyle(concept: Pick<Concept, "spacingBefore" | "spacingAfter">): CSSProperties {
  return { marginTop: concept.spacingBefore ?? 0, marginBottom: concept.spacingAfter ?? 0 };
}

/** A free text with no label, printed edge to edge in the width it was given. */
export function DocumentParagraph({
  concept,
  className,
  style,
  tagStyle,
}: {
  concept: Concept;
  className?: string;
  /** Printed as a data label: marks it for the row's "Etiquetas". */
  tagStyle?: ContentRowTagStyle;
  style?: CSSProperties;
}) {
  const theme = useDocumentTheme();
  const version = usePrintVersion();
  if (concept.formulaDisplay) {
    return (
      <div className={theme.conceptRow} style={style}>
        <DocumentFormula source={concept.value} display={concept.formulaDisplay} />
      </div>
    );
  }
  return (
    <div className={cn(theme.conceptRow, className)} style={style} data-concept-tag={tagStyle}>
      {/* Its «Alineación» over the justified text of every paragraph (video 9.8, 05:40; QA 4 dic 2026). */}
      <p className={theme.conceptValue} style={style?.textAlign ? { textAlign: "inherit" } : undefined}>
        {/* A dot written only to keep the spaces after it prints blank (print rule 5, video 9.12). */}
        <DocumentConceptValue concept={printsWith(version, 5) ? { ...concept, value: withoutSpacerMark(concept.value) } : concept} fallback="—" />
      </p>
    </div>
  );
}
