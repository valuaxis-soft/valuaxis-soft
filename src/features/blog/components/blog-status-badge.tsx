import { cn } from "@/lib/utils";
import { BLOG_STATUS_LABELS, type BlogStatus } from "../blog-rules";

const TONES: Record<BlogStatus, { badge: string; dot: string }> = {
  BORRADOR: { badge: "bg-muted", dot: "bg-muted-foreground" },
  PROGRAMADA: { badge: "bg-highlight/15", dot: "bg-highlight-strong" },
  PUBLICADA: { badge: "bg-success/15", dot: "bg-success" },
  DESPUBLICADA: { badge: "bg-destructive/10", dot: "bg-destructive" },
};

export function BlogStatusBadge({ status }: { status: BlogStatus }) {
  return (
    <span data-blog-status={status} className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap text-foreground", TONES[status].badge)}>
      <span aria-hidden="true" className={cn("size-2 rounded-full", TONES[status].dot)} />
      {BLOG_STATUS_LABELS[status]}
    </span>
  );
}
