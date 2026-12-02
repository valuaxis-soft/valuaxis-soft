"use client";

import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, Table2, type LucideIcon } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { BLOG_LIMITS } from "../blog-rules";
import { BlogContent } from "./blog-content";

type Edit = { start: number; end: number; text: string; selectFrom: number; selectTo: number };

/** Wraps the selection in a mark, or takes it off if it already has it. */
export function toggleMark(value: string, start: number, end: number, mark: string, placeholder: string): Edit {
  const size = mark.length;
  // A lone «*» beside the selection can be half of a «**»: only the exact mark counts.
  const exact = (from: number, to: number) => value.slice(from, to) === mark && (mark.length > 1 || (value[from - 1] !== "*" && value[to] !== "*"));
  if (start >= size && exact(start - size, start) && exact(end, end + size)) {
    return { start: start - size, end: end + size, text: value.slice(start, end), selectFrom: start - size, selectTo: end - size };
  }
  const picked = value.slice(start, end);
  // The spaces at the edges stay outside: «** texto **» is not bold.
  const lead = /^\s*/.exec(picked)?.[0] ?? "";
  const body = picked.trim();
  const trail = body ? picked.slice(lead.length + body.length) : "";
  const inner = body || placeholder;
  const from = start + (body ? lead.length : picked.length) + size;
  return { start, end, text: `${body ? lead : picked}${mark}${inner}${mark}${trail}`, selectFrom: from, selectTo: from + inner.length };
}

/** Puts a prefix on every line of the selection («## », «- », «1. »), or takes it off if all have it. */
export function togglePrefix(value: string, start: number, end: number, prefix: "## " | "### " | "- " | "1. " | "> "): Edit {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = value.indexOf("\n", end);
  const to = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(from, to).split("\n");
  const own = prefix === "1. " ? /^\d{1,3}[.)]\s+/ : new RegExp(`^${prefix}`);
  const any = /^(?:#{1,6}\s+|[-*•]\s+|\d{1,3}[.)]\s+|>\s?)/;
  const filled = lines.filter((line) => line.trim());
  const off = filled.length > 0 && filled.every((line) => own.test(line));
  let number = 0;
  const text = lines
    .map((line) => {
      if (!line.trim() && lines.length > 1) return line;
      if (off) return line.replace(own, "");
      number += 1;
      return `${prefix === "1. " ? `${number}. ` : prefix}${line.replace(any, "")}`;
    })
    .join("\n");
  return { start: from, end: to, text, selectFrom: lines.length > 1 ? from : from + text.length, selectTo: from + text.length };
}

/** A block of its own (a table): with an empty line before and after. */
function blockEdit(value: string, start: number, end: number, block: string): Edit {
  const before = value.slice(0, start);
  const lead = !before || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const after = value.slice(end);
  const trail = after.startsWith("\n\n") || !after ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  const from = start + lead.length;
  return { start, end, text: `${lead}${block}${trail}`, selectFrom: from, selectTo: from + block.length };
}

const TABLE = "| Columna 1 | Columna 2 |\n| --- | --- |\n| Dato | Dato |\n| Dato | Dato |";

type MakeEdit = (value: string, start: number, end: number) => Edit;

const bold: MakeEdit = (text, start, end) => toggleMark(text, start, end, "**", "negrita");
const italic: MakeEdit = (text, start, end) => toggleMark(text, start, end, "*", "cursiva");
const prefix = (mark: Parameters<typeof togglePrefix>[3]): MakeEdit => (text, start, end) => togglePrefix(text, start, end, mark);

/** The link's address stays selected, to paste it over. */
const link: MakeEdit = (text, start, end) => {
  const label = text.slice(start, end).trim().replace(/[[\]\n]/g, " ") || "texto de la liga";
  const address = "https://";
  const from = start + label.length + 3;
  return { start, end, text: `[${label}](${address})`, selectFrom: from, selectTo: from + address.length };
};

const TOOLS: readonly { label: string; icon: LucideIcon; edit: MakeEdit }[] = [
  { label: "Título de sección", icon: Heading2, edit: prefix("## ") },
  { label: "Subtítulo", icon: Heading3, edit: prefix("### ") },
  { label: "Negrita (Ctrl+B)", icon: Bold, edit: bold },
  { label: "Cursiva (Ctrl+I)", icon: Italic, edit: italic },
  { label: "Lista", icon: List, edit: prefix("- ") },
  { label: "Lista numerada", icon: ListOrdered, edit: prefix("1. ") },
  { label: "Cita", icon: Quote, edit: prefix("> ") },
  { label: "Liga (Ctrl+K)", icon: Link2, edit: link },
  { label: "Tabla", icon: Table2, edit: (text, start, end) => blockEdit(text, start, end, TABLE) },
];

/**
 * The text of a post: a field with buttons that write its marks, and beside it
 * how the site will show it. The browser's own undo (Ctrl/⌘ Z) undoes the
 * buttons too.
 */
export function BlogTextEditor({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled?: boolean }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [view, setView] = useState<"write" | "read">("write");

  const apply = (make: MakeEdit) => {
    const area = field.current;
    if (!area) return;
    const edit = make(area.value, area.selectionStart, area.selectionEnd);
    if (area.value.length - (edit.end - edit.start) + edit.text.length > BLOG_LIMITS.content) return;
    area.focus();
    area.setSelectionRange(edit.start, edit.end);
    // insertText keeps the browser's undo history; setRangeText would erase it.
    const typed = edit.text ? document.execCommand("insertText", false, edit.text) : document.execCommand("delete");
    if (!typed) {
      area.setRangeText(edit.text, edit.start, edit.end, "end");
      onChange(area.value);
    }
    area.setSelectionRange(edit.selectFrom, edit.selectTo);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const key = event.key.toLowerCase();
    const command = key === "b" ? bold : key === "i" ? italic : key === "k" ? link : null;
    if (!command) return;
    event.preventDefault();
    event.stopPropagation();
    apply(command);
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div className="flex flex-wrap items-center gap-1">
        <div role="toolbar" aria-label="Formato del texto" className="flex flex-wrap gap-1">
          {TOOLS.map((tool) => (
            // Keeps the field's selection: the mouse does not take the focus from it.
            <Button key={tool.label} type="button" variant="ghost" size="icon-lg" aria-label={tool.label} title={tool.label} disabled={disabled || view === "read"} onMouseDown={(event) => event.preventDefault()} onClick={() => apply(tool.edit)}>
              <tool.icon aria-hidden="true" />
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Qué ver del texto" className="ml-auto flex gap-1 xl:hidden">
          <Button type="button" variant={view === "write" ? "secondary" : "ghost"} aria-pressed={view === "write"} onClick={() => setView("write")}>Escribir</Button>
          <Button type="button" variant={view === "read" ? "secondary" : "ghost"} aria-pressed={view === "read"} onClick={() => setView("read")}>Cómo se ve</Button>
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        <Textarea
          ref={field}
          id="blog-content"
          aria-label="Texto de la publicación"
          aria-describedby="blog-content-help"
          value={value}
          maxLength={BLOG_LIMITS.content}
          disabled={disabled}
          spellCheck
          lang="es-MX"
          className={cn("field-sizing-fixed h-[28rem] resize-y bg-card leading-relaxed", view === "read" && "max-xl:hidden")}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange(event.target.value)}
        />
        <div
          tabIndex={0}
          role="region"
          aria-label="Cómo se ve el texto"
          className={cn("h-[28rem] overflow-y-auto rounded-lg border bg-background p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", view === "write" && "max-xl:hidden")}
        >
          {value.trim() ? <BlogContent source={value} className="text-base" /> : <p className="text-sm text-muted-foreground">Aquí se ve el texto como saldrá en el sitio.</p>}
        </div>
      </div>
      <p id="blog-content-help" className="text-xs text-muted-foreground">
        Escribe o pega el texto y usa los botones; una línea vacía separa párrafos. El texto debe ser tuyo: de otra publicación, cita solo lo necesario y pon su fuente.
      </p>
    </div>
  );
}
