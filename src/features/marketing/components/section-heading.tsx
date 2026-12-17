import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { AccentedTitle } from "../content";

/**
 * The key word or phrase of a title: the display face in italic, in the logo
 * blue on paper and in its cyan on the ink bands (a dark section sets
 * `--vx-accent`, see `INK_SECTION` in the page), so every title reads the same.
 */
export const titleAccent = "font-display font-medium italic text-[var(--vx-accent,var(--brand))]";

/** A title with its accent; no space goes before the punctuation that follows it. */
export function Accented({ title: [before, accent, after] }: { title: AccentedTitle }) {
  const glued = !after || /^[.,;:]/.test(after);
  return (
    <>
      {before ? `${before} ` : null}
      <span className={titleAccent}>{accent}</span>
      {glued ? after : ` ${after}`}
    </>
  );
}

/** Eyebrow, title and lead shared by every section of the public page. */
export function SectionHeading({
  id,
  eyebrow,
  title,
  children,
  align = "start",
  tone = "default",
  className,
}: {
  id: string;
  eyebrow: string;
  title: AccentedTitle;
  children?: ReactNode;
  align?: "start" | "center";
  tone?: "default" | "inverse";
  className?: string;
}) {
  return (
    <div className={cn("grid max-w-2xl gap-4", align === "center" && "mx-auto justify-items-center text-center", className)}>
      <p
        className={cn(
          "inline-flex w-fit items-center gap-2 text-xs font-semibold tracking-[0.14em] uppercase",
          tone === "inverse" ? "text-brand-sky" : "text-brand",
        )}
      >
        <span aria-hidden="true" className="h-px w-6 bg-current" />
        {eyebrow}
      </p>
      <h2
        id={id}
        className={cn(
          "font-display text-3xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]",
          tone === "inverse" && "text-ink-foreground",
        )}
      >
        <Accented title={title} />
      </h2>
      {children ? (
        <p className={cn("text-lg text-pretty", tone === "inverse" ? "text-ink-foreground/80" : "text-muted-foreground")}>{children}</p>
      ) : null}
    </div>
  );
}
