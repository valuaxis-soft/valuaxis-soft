"use client";

import { useEffect } from "react";
import { foldedField } from "../../services/pasted-symbols";

/** Fields whose text is the appraiser's: a password or a file is never touched. */
function takesText(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
  if (target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !["password", "file", "checkbox", "radio", "hidden"].includes(target.type);
}

/**
 * While the editor is open, the math letters of a formula pasted from Word or
 * Excel (𝜏, 𝜑, 𝜇) become plain ones (τ, φ, μ) as they enter any text field,
 * the editor's and those of its dialogs (services/pasted-symbols.ts). The
 * field is rewritten through the browser's own setter and says so with an
 * `input` event, which is how React learns a field changed.
 */
export function usePlainSymbols() {
  useEffect(() => {
    const onInput = (event: Event) => {
      const field = event.target;
      if (!takesText(field) || (event instanceof InputEvent && event.isComposing)) return;
      let caret: number | null = null;
      try { caret = field.selectionStart; } catch { /* A field without a caret (a number, an e-mail). */ }
      const next = foldedField(field.value, caret);
      if (!next) return;
      const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, next.value);
      try { if (next.caret !== null) field.setSelectionRange(next.caret, next.caret); } catch { /* Same fields. */ }
      field.dispatchEvent(new Event("input", { bubbles: true }));
    };
    // Before React hears the field, so it reads the folded text once.
    document.addEventListener("input", onInput, true);
    return () => document.removeEventListener("input", onInput, true);
  }, []);
}
