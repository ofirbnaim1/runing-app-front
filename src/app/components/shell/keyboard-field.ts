const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color', 'image']);

/** True when the focused element opens the on-screen keyboard (text-like field, select, textarea, editable). */
export function isKeyboardField(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') return !NON_TEXT_INPUTS.has(((element as HTMLInputElement).type || 'text').toLowerCase());
  return (element as HTMLElement).isContentEditable === true;
}

/** Below the tallest viewport seen by more than this, the on-screen keyboard is up (smaller changes are browser bars). */
export const KEYBOARD_MIN_PX = 150;

/**
 * The keyboard covers the dock only while a text field has focus and the visual viewport has actually shrunk.
 * A field keeps focus after the keyboard is dismissed (iOS "Done", Android back, a picked <select> option), and a
 * field removed by navigation leaves no focusout behind, so focus alone would hide the dock for good.
 * Without a visualViewport (old browsers) focus decides.
 */
export function isKeyboardOpen(fieldFocused: boolean, viewportHeight: number | null, tallestHeight: number): boolean {
  if (!fieldFocused) return false;
  if (viewportHeight === null) return true;
  return tallestHeight - viewportHeight > KEYBOARD_MIN_PX;
}
