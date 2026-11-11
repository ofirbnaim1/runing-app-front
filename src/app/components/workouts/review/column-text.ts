// How a 3D chart column fits its number and label into its width.

/** Rough width of a text run: digits and Hebrew letters near 0.6em, a colon, dot or quote near 0.3em. */
function textWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) em += /[:.'"״׳ ]/.test(ch) ? 0.3 : 0.6;
  return em * size;
}

/**
 * The font size a column's number gets: the full size when it fits, smaller down to `min` when the column is narrow,
 * 0 when even that does not fit (the panel carries it). Never turned on its side: a number reads upright or not at all.
 */
export function columnNumberSize(text: string, width: number, full: number, min: number): number {
  const room = width - 6;
  const fullWidth = textWidth(text, full);
  if (fullWidth <= room) return full;
  const size = Math.floor((full * room / fullWidth) * 2) / 2;
  return size >= min ? size : 0;
}

/**
 * How a column writes its number: one upright line while it fits, else a pace splits at its colon into two short lines
 * ("4:" over "22") so a rep of a set keeps it; size 0 when not even that fits.
 */
export function columnNumberFit(text: string, width: number, full: number, min: number): { size: number; lines: string[] } {
  const one = columnNumberSize(text, width, full, min);
  if (one) return { size: one, lines: [text] };
  const colon = text.indexOf(':');
  if (colon < 1) return { size: 0, lines: [text] };
  const lines = [text.slice(0, colon + 1), text.slice(colon + 1)];
  const wider = lines.reduce((a, b) => (textWidth(b, 1) > textWidth(a, 1) ? b : a));
  return { size: columnNumberSize(wider, width + 2, full, min), lines };
}

/** The label under a column: the full one ("ק"מ 4", "670 מ'") while it fits the column and its gap, else the short one. */
export function columnLabel(label: string, short: string, room: number, size: number): string {
  return textWidth(label, size) <= room ? label : short;
}
