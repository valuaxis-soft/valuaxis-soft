import Link from "next/link";
import { cn } from "@/lib/utils";
import { parseBlogMarkdown, type BlogBlock, type BlogInline } from "../blog-markdown";

const linkClass = "font-medium text-brand underline underline-offset-2 outline-none hover:text-primary focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50";

export function Inline({ parts }: { parts: readonly BlogInline[] }) {
  return parts.map((part, index) => {
    if (part.type === "text") return part.text;
    if (part.type === "bold") return <strong key={index} className="font-semibold text-foreground"><Inline parts={part.children} /></strong>;
    if (part.type === "italic") return <em key={index}><Inline parts={part.children} /></em>;
    if (part.external) {
      return (
        <a key={index} href={part.href} target="_blank" rel="noopener noreferrer nofollow" className={cn(linkClass, "break-words")}>
          <Inline parts={part.children} />
          <span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
      );
    }
    if (part.href.startsWith("/")) return <Link key={index} href={part.href} className={linkClass}><Inline parts={part.children} /></Link>;
    return <a key={index} href={part.href} className={linkClass}><Inline parts={part.children} /></a>;
  });
}

/** The lines of a paragraph: each one ends where the author ended it. */
function Lines({ lines }: { lines: readonly BlogInline[][] }) {
  return lines.map((line, index) => (
    <span key={index}>
      {index > 0 ? <br /> : null}
      <Inline parts={line} />
    </span>
  ));
}

export function Block({ block }: { block: BlogBlock }) {
  switch (block.type) {
    case "heading": {
      const Heading = block.level === 2 ? "h2" : "h3";
      return (
        <Heading className={cn("font-display font-semibold tracking-tight text-balance text-primary", block.level === 2 ? "mt-4 text-2xl sm:text-[1.75rem]" : "mt-2 text-xl")}>
          <Inline parts={block.children} />
        </Heading>
      );
    }
    case "list": {
      const items = block.items.map((item, index) => <li key={index} className="pl-1 marker:text-brand"><Inline parts={item} /></li>);
      return block.ordered
        ? <ol start={block.start} className="grid list-decimal gap-2 pl-6">{items}</ol>
        : <ul className="grid list-disc gap-2 pl-6">{items}</ul>;
    }
    case "quote":
      return <blockquote className="border-l-4 border-brand/60 bg-muted/60 py-3 pr-4 pl-5 text-foreground/90"><Lines lines={block.lines} /></blockquote>;
    case "table":
      return (
        // Focusable so a keyboard can scroll a wide table.
        <div tabIndex={0} role="region" aria-label="Tabla" className="overflow-x-auto rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <table className="w-full border-collapse text-left text-[0.95rem]">
            <thead className="bg-muted">
              <tr>{block.head.map((cell, index) => <th key={index} scope="col" className="border-b px-3 py-2.5 align-bottom font-semibold"><Inline parts={cell} /></th>)}</tr>
            </thead>
            <tbody className="tabular-nums">
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-b last:border-b-0">
                  {row.map((cell, index) => <td key={index} className="px-3 py-2.5 align-top"><Inline parts={cell} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return <p><Lines lines={block.lines} /></p>;
  }
}

/** The text of a post. React elements only, never raw HTML; no hooks, so the site and the editor's preview draw it the same. */
export function BlogContent({ source, className }: { source: string; className?: string }) {
  return (
    <div data-blog-content="" className={cn("grid grid-cols-[minmax(0,1fr)] gap-5 text-[1.0625rem] leading-[1.7] text-pretty", className)}>
      {parseBlogMarkdown(source).map((block, index) => <Block key={index} block={block} />)}
    </div>
  );
}
