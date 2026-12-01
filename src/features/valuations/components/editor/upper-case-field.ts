import type { ChangeEvent } from "react";

/**
 * What was typed in a title field, in capitals, with the caret where it was.
 * A field whose value comes back changed sends the caret to its end, so a
 * letter typed in the middle of a title left the rest of the word there
 * (video 9.1 review): the field takes the capitals itself, with the selection
 * put back, before the document does.
 */
export function upperCaseTyped(event: ChangeEvent<HTMLInputElement>): string {
  const field = event.currentTarget;
  const typed = field.value;
  const upper = typed.toLocaleUpperCase("es-MX");
  if (upper === typed) return upper;
  const { selectionStart, selectionEnd, selectionDirection } = field;
  const restore = () => {
    if (field.ownerDocument.activeElement !== field || selectionStart === null || selectionEnd === null) return;
    field.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
  };
  // An accent still being composed is the keyboard's: the field is left alone until it is written.
  if ((event.nativeEvent as InputEvent).isComposing) {
    requestAnimationFrame(restore);
    return upper;
  }
  field.value = upper;
  restore();
  return upper;
}
