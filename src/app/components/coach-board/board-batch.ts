import { boardCellKey, parseBoardCellKey } from './board-grid.ts';
import { addDays, isAutofillOrigin, isLiveAssignment } from './week-autofill.ts';

// E1: several board cells selected at once (Ctrl/⌘-click, Shift-click for a rectangle, or a day header) get one
// workout together. E2: a free day this week echoes what the athlete had on the same weekday last week.

export type BoardCellRef = { athleteId: string; date: string };

// ---- E1 selection ------------------------------------------------------------------------------------

export function toggleCellKey(keys: readonly string[], key: string): string[] {
  return keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key];
}

/** Shift-click: every cell in the rectangle between the anchor and this cell, in board order. */
export function rectangleKeys(anchor: string, key: string, athleteIds: readonly string[], days: readonly string[]): string[] {
  const from = parseBoardCellKey(anchor);
  const to = parseBoardCellKey(key);
  if (!from || !to) return [key];
  const rows = [athleteIds.indexOf(from.athleteId), athleteIds.indexOf(to.athleteId)];
  const cols = [days.indexOf(from.date), days.indexOf(to.date)];
  if (rows.includes(-1) || cols.includes(-1)) return [key];
  const keys: string[] = [];
  for (let row = Math.min(...rows); row <= Math.max(...rows); row += 1) {
    for (let col = Math.min(...cols); col <= Math.max(...cols); col += 1) keys.push(boardCellKey(athleteIds[row], days[col]));
  }
  return keys;
}

/** Day header with cells selected: the whole column (every visible athlete on that day). */
export function columnKeys(date: string, athleteIds: readonly string[]): string[] {
  return athleteIds.map((athleteId) => boardCellKey(athleteId, date));
}

export function mergeKeys(keys: readonly string[], add: readonly string[]): string[] {
  const seen = new Set(keys);
  return [...keys, ...add.filter((key) => !seen.has(key))];
}

/** One template request per day: the API schedules many athletes on one date. Past days are left out. */
export function groupCellsByDate(cells: ReadonlyArray<BoardCellRef>, today: string): Array<{ date: string; athleteIds: string[] }> {
  const byDate = new Map<string, string[]>();
  cells.forEach(({ athleteId, date }) => {
    if (date < today) return;
    const ids = byDate.get(date) ?? [];
    if (!ids.includes(athleteId)) ids.push(athleteId);
    byDate.set(date, ids);
  });
  return Array.from(byDate, ([date, athleteIds]) => ({ date, athleteIds })).sort((a, b) => a.date.localeCompare(b.date));
}

export function cellsFromKeys(keys: readonly string[]): BoardCellRef[] {
  return keys.map(parseBoardCellKey).filter((cell): cell is BoardCellRef => cell != null);
}

// ---- E2 last week's echo -----------------------------------------------------------------------------

export type EchoAssignment = {
  assignedWorkoutId: string;
  athleteId: string;
  scheduledDate: string;
  name: string;
  sourceTemplateId?: string | null;
  status?: string | null;
  executionStatus?: unknown;
  origin?: string | null;
  createdAt?: string;
  isKeySession?: boolean;
};

export type WeekEcho = { athleteId: string; date: string; templateId: string; name: string };

/**
 * For each free day this week (today or later), the Library workout the athlete had on the same weekday last week.
 * Only workouts scheduled from a Library workout that still exists; autofill runs and cancelled ones are left out.
 */
export function lastWeekEchoes(input: {
  lastWeek: ReadonlyArray<EchoAssignment>;
  thisWeek: ReadonlyArray<EchoAssignment>;
  athleteIds: readonly string[];
  templateIds: ReadonlySet<string>;
  today: string;
}): Map<string, WeekEcho> {
  const athletes = new Set(input.athleteIds);
  const busy = new Set(
    input.thisWeek.filter((item) => isLiveAssignment(item)).map((item) => boardCellKey(item.athleteId, item.scheduledDate.slice(0, 10))),
  );
  const echoes = new Map<string, WeekEcho>();
  [...input.lastWeek]
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    .forEach((item) => {
      const templateId = item.sourceTemplateId ?? '';
      if (!athletes.has(item.athleteId) || !templateId || !input.templateIds.has(templateId)) return;
      if (!isLiveAssignment(item) || isAutofillOrigin(item)) return;
      const date = addDays(item.scheduledDate.slice(0, 10), 7);
      const key = boardCellKey(item.athleteId, date);
      if (date < input.today || busy.has(key) || echoes.has(key)) return;
      echoes.set(key, { athleteId: item.athleteId, date, templateId, name: item.name });
    });
  return echoes;
}

export type WeekShadow = { id: string; name: string };

/**
 * Last week's key sessions and Library workouts, shifted onto the same weekday of the shown week, so the coach can
 * compare the planned week with the last one by eye. Autofill runs nobody approved and cancelled ones are left out.
 */
export function lastWeekShadows(input: { lastWeek: ReadonlyArray<EchoAssignment>; athleteIds: readonly string[] }): Map<string, WeekShadow[]> {
  const athletes = new Set(input.athleteIds);
  const shadows = new Map<string, WeekShadow[]>();
  [...input.lastWeek]
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate) || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    .forEach((item) => {
      if (!athletes.has(item.athleteId) || !isLiveAssignment(item) || isAutofillOrigin(item)) return;
      if (item.isKeySession !== true && !item.sourceTemplateId) return;
      const key = boardCellKey(item.athleteId, addDays(item.scheduledDate.slice(0, 10), 7));
      shadows.set(key, [...(shadows.get(key) ?? []), { id: item.assignedWorkoutId, name: item.name }]);
    });
  return shadows;
}

/** "Accept all": the echoes grouped by workout and day, one request each. */
export function groupEchoes(echoes: Iterable<WeekEcho>): Array<{ templateId: string; name: string; date: string; athleteIds: string[] }> {
  const groups = new Map<string, { templateId: string; name: string; date: string; athleteIds: string[] }>();
  for (const echo of echoes) {
    const key = `${echo.templateId}|${echo.date}`;
    const group = groups.get(key) ?? { templateId: echo.templateId, name: echo.name, date: echo.date, athleteIds: [] };
    group.athleteIds.push(echo.athleteId);
    groups.set(key, group);
  }
  return Array.from(groups.values()).sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

export const ECHO_KEY = 'rc.board.echo.v1';
