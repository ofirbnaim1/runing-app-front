import { boardCellKey, parseBoardCellKey } from './board-grid.ts';
import { addDays, isAutofillOrigin, isLiveAssignment } from './week-autofill.ts';

// E1: several board cells selected at once (Ctrl/⌘-click, Shift-click for a rectangle, or a day header) open the
// assign flow together. Last week's key sessions show dashed on the same weekday of the shown week.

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

/**
 * "שיבוץ ל־N": the picked athletes for the assign flow, with their day when every cell is on the same one. A single
 * athlete goes as `athleteId` (the flow's fixed athlete); several as `athleteIds`.
 */
export function selectionAssignTargets(cells: ReadonlyArray<BoardCellRef>): { athleteId?: string; athleteIds: string[]; date?: string } {
  const athleteIds = [...new Set(cells.map((cell) => cell.athleteId))];
  const days = new Set(cells.map((cell) => cell.date));
  const date = days.size === 1 ? [...days][0] : undefined;
  return athleteIds.length === 1 ? { athleteId: athleteIds[0], athleteIds, date } : { athleteIds, date };
}

// ---- Last week's shadows ------------------------------------------------------------------------------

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
