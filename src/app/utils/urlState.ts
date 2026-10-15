// Small URL helpers shared by the Workouts and Calendar screens: validated yyyy-MM-dd query values,
// Back targets that keep the screen's query string, and the Compare hand-off link. Pure, no React.

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day as yyyy-MM-dd, or '' for anything else ("2026-02-30", "15/10/2026", null). */
export function parseIsoDayParam(value: string | null | undefined): string {
  const text = (value || '').trim();
  const match = text.match(ISO_DAY);
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? text : '';
}

/** "/workouts" + "?status=done" → "/workouts?status=done"; an empty search leaves the path alone. */
export function withSearch(path: string, search: string | null | undefined): string {
  const text = (search || '').trim();
  if (!text || text === '?') return path;
  return `${path}${text.startsWith('?') ? text : `?${text}`}`;
}

/** A Back target that returns to the screen with its filters (the current query string) intact. */
export function withCurrentSearch<T extends { to: string; label: string }>(target: T, search: string | null | undefined): T {
  return { ...target, to: withSearch(target.to, search) };
}

/** Compare reads `?ids=a,b`; ids are trimmed, de-duplicated and URL-encoded one by one. */
export function buildCompareHref(ids: readonly string[]): string {
  const unique = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  return unique.length > 0 ? `/compare?ids=${unique.map(encodeURIComponent).join(',')}` : '/compare';
}
