// Compare keeps its selection in the URL (?ids=a,b,c) so a reload, a shared link or a step back
// restores the same comparison. The legacy location.state handoff ({ selectedWorkoutIds }) still
// works for callers that have not moved to the query string yet.

export const MAX_COMPARE_IDS = 8;
export const COMPARE_IDS_PARAM = 'ids';
export const COMPARE_REF_PARAM = 'ref';

function cleanIds(values: unknown[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  values.forEach((value) => {
    if (typeof value !== 'string') {
      return;
    }
    const id = value.trim();
    if (id && !seen.has(id) && ids.length < MAX_COMPARE_IDS) {
      seen.add(id);
      ids.push(id);
    }
  });
  return ids;
}

/** The ids from a query string, in order, de-duplicated and capped. */
export function parseCompareIds(search: string): string[] {
  const raw = new URLSearchParams(search).get(COMPARE_IDS_PARAM);
  return raw ? cleanIds(raw.split(',')) : [];
}

/** The reference run asked for in the URL (?ref=<id>), or null. Whether it is in the selection is checked by pickReferenceId. */
export function parseCompareRef(search: string): string | null {
  const raw = new URLSearchParams(search).get(COMPARE_REF_PARAM)?.trim();
  return raw ? raw : null;
}

function legacyStateIds(state: unknown): string[] {
  if (!state || typeof state !== 'object' || !('selectedWorkoutIds' in state)) {
    return [];
  }
  const ids = (state as { selectedWorkoutIds?: unknown }).selectedWorkoutIds;
  return Array.isArray(ids) ? cleanIds(ids) : [];
}

/** URL first; the legacy navigation state only when the URL carries no selection. */
export function resolveCompareIds(search: string, state: unknown): string[] {
  const fromUrl = parseCompareIds(search);
  return fromUrl.length > 0 ? fromUrl : legacyStateIds(state);
}

/**
 * The navigation state once the selection is in the URL: other keys (e.g. backNavigation) stay,
 * the legacy ids go, so clearing the selection does not bring them back.
 */
export function withoutLegacySelection(state: unknown): unknown {
  if (!state || typeof state !== 'object' || !('selectedWorkoutIds' in state)) {
    return state ?? null;
  }
  const { selectedWorkoutIds: _legacy, ...rest } = state as Record<string, unknown>;
  return Object.keys(rest).length > 0 ? rest : null;
}

/**
 * The query string for a selection, keeping any other parameters. Empty selection drops ?ids.
 * `referenceId` is written as ?ref= only while it is one of the selected runs; otherwise ?ref is dropped
 * (the first run is the reference by default).
 */
export function compareSearchFor(ids: string[], currentSearch = '', referenceId: string | null = null): string {
  const params = new URLSearchParams(currentSearch);
  const clean = cleanIds(ids);
  if (clean.length > 0) {
    params.set(COMPARE_IDS_PARAM, clean.join(','));
  } else {
    params.delete(COMPARE_IDS_PARAM);
  }
  if (referenceId && clean.includes(referenceId)) {
    params.set(COMPARE_REF_PARAM, referenceId);
  } else {
    params.delete(COMPARE_REF_PARAM);
  }
  // Commas stay readable in the address bar.
  const query = params.toString().replace(/%2C/gi, ',');
  return query ? `?${query}` : '';
}

/** The Compare route for a selection, e.g. /compare?ids=a,b. */
export function compareHref(ids: string[]): string {
  return `/compare${compareSearchFor(ids)}`;
}

/** "Compare with past runs": this run first, then its newest same-workout runs (else similar runs), up to `max`. */
export function pastRunsCompareIds(
  activityId: string,
  similar: { sameWorkout?: { activityId: string }[] | null; similar?: { activityId: string }[] | null },
  max = 6,
): string[] {
  const same = similar.sameWorkout ?? [];
  const pool = same.length > 0 ? same : similar.similar ?? [];
  return cleanIds([activityId, ...pool.map((item) => item.activityId)]).slice(0, max);
}

export function sameIds(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export type SuggestableRun = {
  activityId: string;
  workoutName: string;
  date: string;
  activityDate?: string;
  startTimeUtc?: string | null;
};

function runTime(run: SuggestableRun): number {
  const value = Date.parse(run.startTimeUtc || run.activityDate || run.date);
  return Number.isNaN(value) ? 0 : value;
}

function sessionName(run: SuggestableRun): string {
  return run.workoutName.trim().toLowerCase();
}

/**
 * A starting point when Compare opens empty: the latest run next to the latest earlier run of the
 * same session (same name), so the athlete sees progress on a workout they repeat. Without a
 * repeat it falls back to the two most recent runs. Fewer than two runs: nothing to suggest.
 */
export function suggestComparison(runs: SuggestableRun[]): { ids: string[]; sameSession: boolean } | null {
  const sorted = runs
    .filter((run) => Boolean(run.activityId))
    .slice()
    .sort((left, right) => runTime(right) - runTime(left));
  if (sorted.length < 2) {
    return null;
  }

  for (let index = 0; index < sorted.length; index += 1) {
    const name = sessionName(sorted[index]);
    if (!name) {
      continue;
    }
    const earlier = sorted.slice(index + 1).find((run) => sessionName(run) === name);
    if (earlier) {
      return { ids: [sorted[index].activityId, earlier.activityId], sameSession: true };
    }
  }

  return { ids: [sorted[0].activityId, sorted[1].activityId], sameSession: false };
}
