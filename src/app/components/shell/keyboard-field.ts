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

/**
 * How far the bottom dock must move (px, + is down) so its bottom meets the bottom of what the user sees.
 * iOS can leave the layout viewport at the keyboard-open height after the keyboard closes, so `bottom: 0` lands
 * mid-screen until the page is reloaded. `navBottom` is the dock's measured bottom with `currentShift` applied;
 * 0 while pinch-zoomed (the dock then stays where the browser puts it) or when it is already in place.
 * The dock only ever moves down: on returning to the app iOS briefly reports a short visual viewport (keyboard or
 * app-switcher height) without a later resize, and lifting the dock to it left the tab bar stuck mid-screen.
 * Only a keyboard-sized gap is corrected: smaller ones are the browser's own toolbar and home-indicator changes while
 * the page scrolls, which `bottom: 0` already follows; nudging the dock for them made it jump on every scroll.
 */
export function dockShift(navBottom: number, currentShift: number, viewportBottom: number, scale = 1): number {
  if (scale > 1.01) return 0;
  const shift = Math.round(viewportBottom - (navBottom - currentShift));
  return shift > KEYBOARD_MIN_PX ? shift : 0;
}
