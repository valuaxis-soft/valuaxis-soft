/**
 * How the statuses look (firm/valuation-statuses.ts says which there are):
 * the classes of each color, from the tokens of docs/DISENO.md.
 */
import { defaultStatusCatalog, statusView, type StatusColor, type StatusView } from "@/features/firm/valuation-statuses";

/**
 * `dot` for the small marker, `soft` for a tinted surface with readable text.
 * The text stays foreground so contrast does not depend on the hue; the hue is
 * never the only signal (the label is always shown).
 */
export const STATUS_COLOR_CLASSES: Record<StatusColor, { dot: string; soft: string }> = {
  gris: { dot: "bg-muted-foreground", soft: "bg-muted text-foreground ring-border" },
  marino: { dot: "bg-primary", soft: "bg-primary/10 text-foreground ring-primary/30" },
  azul: { dot: "bg-chart-1", soft: "bg-chart-1/10 text-foreground ring-chart-1/30" },
  cian: { dot: "bg-brand-sky", soft: "bg-brand-sky/12 text-foreground ring-brand-sky/40" },
  turquesa: { dot: "bg-status-turquesa", soft: "bg-status-turquesa/12 text-foreground ring-status-turquesa/40" },
  verde: { dot: "bg-success", soft: "bg-success/12 text-foreground ring-success/40" },
  lima: { dot: "bg-status-lima", soft: "bg-status-lima/15 text-foreground ring-status-lima/45" },
  ocre: { dot: "bg-highlight-strong", soft: "bg-highlight/15 text-foreground ring-highlight/45" },
  naranja: { dot: "bg-chart-5", soft: "bg-chart-5/12 text-foreground ring-chart-5/40" },
  rojo: { dot: "bg-destructive", soft: "bg-destructive/10 text-foreground ring-destructive/30" },
  rosa: { dot: "bg-status-rosa", soft: "bg-status-rosa/12 text-foreground ring-status-rosa/40" },
  violeta: { dot: "bg-chart-4", soft: "bg-chart-4/12 text-foreground ring-chart-4/40" },
};

const DEFAULTS = defaultStatusCatalog();

/** A status of the catalog of the system, without a firm's configuration. */
export const getStatusPresentation = (key: string, fallbackName?: string): StatusView => statusView(DEFAULTS, key, null, fallbackName);
