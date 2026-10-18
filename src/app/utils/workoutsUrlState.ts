// URL state of the Workouts screen, so Back from a run (or from Compare) returns to the same view.
// The screen writes it with `replace`, so filtering never adds history entries.
//
//   ?status=done|planned|missed      status tab (absent = All)
//   ?type=intervals,threshold        workout kinds (absent = all kinds)
//   ?q=tempo                         search text
//   ?range=week|month|last-month|90d preset date range (absent = All time)
//   ?from=yyyy-MM-dd&to=yyyy-MM-dd   custom range (`range=custom` only while both dates are empty)
//   ?dist=short|mid|long             distance band of the run (absent = any distance)
//   ?select=a,b                      Select mode for Compare and the picked runs (present = mode on)
//
// Expanded rows stay out of the URL on purpose. Pure, no React.
import { tk } from '../i18n/i18n.ts';
import { parseIsoDayParam } from './urlState.ts';
import { parseWorkoutKinds, type WorkoutKind } from './workoutKinds.ts';
import { parseWorkoutsTab, type WorkoutsRangePreset, type WorkoutsTab } from './workoutsList.ts';

/** Distance bands of the history list: up to 8 km, 8–15 km, 15 km and more. */
export type WorkoutDistanceBand = 'all' | 'short' | 'mid' | 'long';
export const DISTANCE_BANDS: ReadonlyArray<{ value: WorkoutDistanceBand; label: string }> = [
  { value: 'all', label: tk('Any distance') },
  { value: 'short', label: tk('Up to 8 km') },
  { value: 'mid', label: tk('8–15 km') },
  { value: 'long', label: tk('15 km and more') },
];

export function parseDistanceBand(value: string | null | undefined): WorkoutDistanceBand {
  const normalized = (value || '').trim().toLowerCase();
  return DISTANCE_BANDS.some((band) => band.value === normalized) ? (normalized as WorkoutDistanceBand) : 'all';
}

/** Whether a run of `distanceMeters` falls in the band; a run without a distance only matches "any". */
export function matchesDistanceBand(distanceMeters: number | null | undefined, band: WorkoutDistanceBand): boolean {
  if (band === 'all') return true;
  const km = (distanceMeters ?? 0) / 1000;
  if (!(km > 0)) return false;
  if (band === 'short') return km < 8;
  if (band === 'mid') return km >= 8 && km < 15;
  return km >= 15;
}

export const MAX_COMPARE_SELECTION = 8;

const RANGE_PRESETS: readonly WorkoutsRangePreset[] = ['all', 'week', 'month', 'last-month', '90d', 'custom'];
const MAX_QUERY_LENGTH = 100;

export type WorkoutsUrlState = {
  tab: WorkoutsTab;
  query: string;
  kinds: WorkoutKind[];
  range: WorkoutsRangePreset;
  /** Custom range bounds (yyyy-MM-dd or ''), only set when range is 'custom'. */
  from: string;
  to: string;
  distance: WorkoutDistanceBand;
  /** Runs picked for Compare, in pick order; null when Select mode is off. */
  selection: string[] | null;
};

function parseRange(value: string | null): WorkoutsRangePreset | null {
  const normalized = (value || '').trim().toLowerCase();
  return (RANGE_PRESETS as readonly string[]).includes(normalized) ? (normalized as WorkoutsRangePreset) : null;
}

/** Picked ids from `?select=`: trimmed, de-duplicated, at most MAX_COMPARE_SELECTION. */
export function parseSelection(value: string | null): string[] | null {
  if (value === null) return null;
  return Array.from(new Set(value.split(',').map((id) => id.trim()).filter(Boolean))).slice(0, MAX_COMPARE_SELECTION);
}

export function readWorkoutsUrlState(params: URLSearchParams): WorkoutsUrlState {
  let from = parseIsoDayParam(params.get('from'));
  let to = parseIsoDayParam(params.get('to'));
  const explicitRange = parseRange(params.get('range'));
  const range: WorkoutsRangePreset = from || to ? 'custom' : explicitRange ?? 'all';

  if (range !== 'custom') {
    from = '';
    to = '';
  } else if (from && to && from > to) {
    [from, to] = [to, from];
  }

  return {
    tab: parseWorkoutsTab(params.get('status')),
    query: (params.get('q') || '').slice(0, MAX_QUERY_LENGTH),
    kinds: parseWorkoutKinds(params.get('type')),
    range,
    from,
    to,
    distance: parseDistanceBand(params.get('dist')),
    selection: parseSelection(params.get('select')),
  };
}

/** The query string for a state; defaults are left out so a plain /workouts stays clean. */
export function writeWorkoutsUrlState(current: URLSearchParams, patch: Partial<WorkoutsUrlState>): URLSearchParams {
  const next = new URLSearchParams(current);
  const state = { ...readWorkoutsUrlState(current), ...patch };

  if (state.tab === 'all') next.delete('status');
  else next.set('status', state.tab);

  const query = state.query.trim() ? state.query.slice(0, MAX_QUERY_LENGTH) : '';
  if (query) next.set('q', query);
  else next.delete('q');

  if (state.kinds.length > 0) next.set('type', state.kinds.join(','));
  else next.delete('type');

  next.delete('range');
  next.delete('from');
  next.delete('to');
  if (state.range === 'custom') {
    const from = parseIsoDayParam(state.from);
    const to = parseIsoDayParam(state.to);
    if (from) next.set('from', from);
    if (to) next.set('to', to);
    if (!from && !to) next.set('range', 'custom');
  } else if (state.range !== 'all') {
    next.set('range', state.range);
  }

  if (state.distance === 'all') next.delete('dist');
  else next.set('dist', state.distance);

  if (state.selection === null) next.delete('select');
  else next.set('select', (parseSelection(state.selection.join(',')) ?? []).join(','));

  return next;
}

/** Adds or removes a run from the Compare selection; adding past the limit changes nothing. */
export function toggleCompareSelection(selection: readonly string[], id: string, max = MAX_COMPARE_SELECTION): string[] {
  if (selection.includes(id)) return selection.filter((item) => item !== id);
  if (selection.length >= max) return [...selection];
  return [...selection, id];
}
