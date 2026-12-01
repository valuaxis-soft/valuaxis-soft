/**
 * The look of the capture tables of the calculation panels, the same as the
 * tables of the dictamen: the light blue header band with navy bold text and
 * white rules as thick as the dictamen's (2px), gray and white rows
 * alternating (the first gray), soft blue-gray rules instead of black ones,
 * dark gray text and the resultant factors in bold.
 */

/**
 * The heading of an apartado of a calculation panel («1. Comparables»,
 * «Cómo se concluye»…): the title line of a subbloque of the editor (videos
 * 5.3, 16:51, and 9.2, 31:11: «me ponen los títulos como del mismo tamaño»).
 */
export const CALC_SECTION_HEADING = "flex flex-wrap items-center justify-between gap-2 border-b border-brand/15 pb-2 text-sm leading-tight font-bold tracking-wide text-primary uppercase";

/** The card of an apartado of a calculation panel, as a subbloque's: framed, with every other one tinted (video 9.2, 31:35). */
export const calcPart = (index: number) =>
  `grid gap-3 rounded-lg border border-l-[3px] border-l-brand/50 p-4 ${index % 2 === 0 ? "border-brand/25 bg-brand/[0.07] dark:bg-brand/10" : "bg-background"}`;

/** Frame of a capture table, scrolling sideways when it does not fit. */
// In light they keep the dictamen's own colours on purpose (the appraiser compares them with the printed
// tables); in dark they follow the theme's tokens.
export const CALC_TABLE_FRAME = "overflow-x-auto rounded-md border border-[#C9D6E6] bg-background dark:border-border";

/** The table: one size for every capture table, in dark gray. */
export const CALC_TABLE = "border-collapse text-xs text-[#333333] tabular-nums dark:text-foreground";

/** The header band, as the printed tables. */
export const CALC_HEAD = "bg-[var(--doc-pastel,#BDD7EE)] text-[color:var(--doc-on-pastel,#00285A)] dark:bg-primary/20 dark:text-foreground";

/** A header cell. */
export const CALC_HEAD_CELL = "border-2 border-white px-1.5 py-1 text-center align-middle font-bold dark:border-border";

/** A row: gray and white alternate, the first one gray. */
export const CALC_ROW = "border-t border-[#DCE4EE] odd:bg-[var(--doc-zebra,#F1F5F9)] dark:border-border dark:odd:bg-muted/40";

/** A shaded row of a table of the editor: the palette's tint, as the dictamen prints it (video 8.12, 26:35). */
export const EDITOR_ZEBRA_ROW = "bg-[var(--doc-zebra,#F1F5F9)]";

/** A row the table names as shaded (the «calificación» of the rate table): the stronger tint. */
export const EDITOR_SHADED_ROW = "bg-[var(--doc-zebra-strong,#E2E8F0)]";

/** A body cell with a rule on each side, so the columns read apart (video 5.4). */
export const CALC_CELL = "border-x border-[#DCE4EE] dark:border-border";

/** A resultant factor (FRe, F. Result.): in bold. */
export const CALC_RESULT = "font-bold";
