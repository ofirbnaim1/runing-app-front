/** Emoji a composer's picker offers (the phone keyboard has the rest). One list for every composer. */
export const COMPOSER_EMOJI = ['👍', '🔥', '💪', '👏', '❤️', '😮', '🙏', '😊', '😅', '😂', '🤔', '👌', '💯', '🎯', '🏆', '🥇', '🏃', '🏃‍♀️', '⏱️', '😴', '🤕', '☀️', '🌧️', '🎉'];

/** The text with `insert` at the field's cursor (or the end), cut to `max`, and where the cursor goes after it. */
export function insertAtCursor(text: string, insert: string, selection: { start?: number | null; end?: number | null }, max: number) {
  const start = selection.start ?? text.length;
  const end = selection.end ?? text.length;
  const next = `${text.slice(0, start)}${insert}${text.slice(end)}`.slice(0, max);
  return { next, caret: Math.min(start + insert.length, next.length) };
}
