"use client";

import { useRef, type ComponentProps } from "react";

import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import { TEXT_MARK_EVENT, stripTextMarks, type TextMark, type TextMarkEventDetail } from "@/features/valuations/services/text-marks";
import { TextMarksField } from "./text-marks-toolbar";

const MARKS: ReadonlyArray<[TextMark, string, string]> = [
  ["bold", "Negrita", "Ctrl+B"],
  ["italic", "Cursiva", "Ctrl+I"],
  ["underline", "Subrayado", "Ctrl+U"],
];

/**
 * A caption's field with bold, italic and underline as a concept's text has
 * them (video 9.6, 20:22: «para las leyendas… negrita, cursiva… con clic
 * derecho»): Ctrl/⌘+B, I, U, and the right-click menu, on the words selected
 * or on the whole caption when none is.
 */
export function MarkedCaptionInput({ value, onChange, disabled, ...input }: Omit<ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const fieldRef = useRef<HTMLDivElement>(null);
  // What was selected when the menu opened: the menu takes the focus away from the field.
  const selected = useRef<{ start: number; end: number } | null>(null);
  const mark = (which: TextMark) => {
    const range = selected.current ?? { start: 0, end: stripTextMarks(value).length };
    fieldRef.current?.querySelector("[data-text-marks-field]")?.dispatchEvent(
      new CustomEvent<TextMarkEventDetail>(TEXT_MARK_EVENT, { detail: { mark: which, ...range } }),
    );
  };
  return (
    <div className="min-w-32 flex-1" ref={fieldRef}>
      <ContextMenu>
        <ContextMenuTrigger
          onContextMenu={(event) => {
            const field = (event.target as HTMLElement).closest("input");
            selected.current = field && field.selectionStart !== null && field.selectionEnd !== null && field.selectionStart !== field.selectionEnd
              ? { start: field.selectionStart, end: field.selectionEnd }
              : null;
          }}
        >
          <TextMarksField value={value} onChange={onChange} disabled={disabled}>
            {(field) => (
              <Input {...input} disabled={disabled} value={field.text} onChange={(event) => onChange(field.valueOf(event.target.value))} />
            )}
          </TextMarksField>
        </ContextMenuTrigger>
        {disabled ? null : <ContextMenuContent className="w-56" aria-label="Formato de la leyenda">
          {MARKS.map(([which, label, keys]) => (
            <ContextMenuItem key={which} data-caption-mark={which} onClick={() => mark(which)}>
              {label}
              <span className="ml-auto text-xs text-muted-foreground">{keys}</span>
            </ContextMenuItem>
          ))}
        </ContextMenuContent>}
      </ContextMenu>
    </div>
  );
}
