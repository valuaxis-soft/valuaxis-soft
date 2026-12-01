import { stripLeadingRomanNumeral } from "./datos-generales-display";
import { STYLED_SECTION_TITLE, useDocumentTheme } from "@/features/valuations/components/document-theme";
import type { BlockTitleStyle } from "@/features/valuations/services/block-title";

/** The title with its number; empty when the block has no title (it prints none, video 7.1). */
export function formatDocumentBlockTitle(label: string, title: string) {
  const romanLabel = label.trim().replace(/\.+$/, "");
  const editableTitle = stripLeadingRomanNumeral(title).trim();
  if (!editableTitle) return "";
  return romanLabel ? `${romanLabel}. ${editableTitle}` : editableTitle;
}

/** The bar of a block's title, in its own style when it has one; nothing when the title is empty or «Imprimir título» is off. */
export function DocumentBlockTitleBar({ label, title, hidden = false, titleStyle }: { label: string; title: string; hidden?: boolean; titleStyle?: BlockTitleStyle }) {
  const theme = useDocumentTheme();
  if (hidden || !formatDocumentBlockTitle(label, title)) return null;
  return (
    <h2 className={titleStyle ? STYLED_SECTION_TITLE[titleStyle] : theme.sectionTitle} data-title-style={titleStyle}>
      {formatDocumentBlockTitle(label, title)}
    </h2>
  );
}
