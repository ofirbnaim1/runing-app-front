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
 * How a column writes its number: always one upright line, smaller down to `min`; size 0 when the column is too thin
 * for that (a tap shows the pace in the panel). Owner, 2026-11-18: a pace is never split ("5:" over "23" read broken).
 */
export function columnNumberFit(text: string, width: number, full: number, min: number): { size: number; lines: string[] } {
  return { size: columnNumberSize(text, width, full, min), lines: [text] };
}

/** The label under a column: the full one ("ק"מ 4", "670 מ'") while it fits the column and its gap, else the short one. */
export function columnLabel(label: string, short: string, room: number, size: number): string {
  return textWidth(label, size) <= room ? label : short;
}
