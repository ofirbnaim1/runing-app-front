import { getWeekStart, shiftIsoDate } from './coachGlass.ts';

/** The slice of a workout-overview row the by-week history needs. */
export type HistoryRowLike = {
  id: string;
  date: string;
  status: 'completed' | 'scheduled' | 'cancelled';
  origin?: 'planned' | 'garmin';
  distanceMeters: number | null;
  code?: string;
  plannedDetails?: {
    workoutType?: string;
    isKeySession?: boolean;
    estimatedDistanceMeters?: number | null;
  } | null;
  athleteFeedback?: { pain: boolean } | null;
  /** The past-runs import that added this run; the row says "imported" instead of "unplanned". */
  historyImportId?: string | null;
};

export type HistoryWeek<T extends HistoryRowLike> = {
  weekStart: string;
  weekEnd: string;
  /** Newest first. */
  rows: T[];
  /** Planned sessions of the week (coach workouts that are not cancelled) and how many were done. */
  plannedCount: number;
  doneCount: number;
  unplannedCount: number;
  doneKm: number;
  /** Planned km (estimates of the coach workouts), null when no estimate exists. */
  plannedKm: number | null;
  /** Every quality workout of the week (a week often has two), in the order they were run. */
  qualityCodes: string[];
  longCode: string;
  hasPain: boolean;
};

/** 'imported' = the runs a past-runs import added (offered only when the athlete has any). */
export type HistoryFilter = 'all' | 'coach' | 'garmin' | 'imported';

function isLong(row: HistoryRowLike) {
  const type = row.plannedDetails?.workoutType?.toLowerCase() ?? '';
  return type === 'long' || /^LONG\b/i.test(row.code ?? '');
}

/** Groups rows by app week (Sunday to Saturday), newest week first, with the week's plan-vs-done numbers. */
export function groupHistoryByWeek<T extends HistoryRowLike>(rows: ReadonlyArray<T>): Array<HistoryWeek<T>> {
  const byWeek = new Map<string, T[]>();
  for (const row of rows) {
    const day = row.date.slice(0, 10);
    if (!day) continue;
    const key = getWeekStart(day);
    const list = byWeek.get(key);
    if (list) list.push(row); else byWeek.set(key, [row]);
  }
  return [...byWeek.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([weekStart, list]) => {
      const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date));
      const coach = sorted.filter((row) => row.origin !== 'garmin' && row.status !== 'cancelled');
      const done = sorted.filter((row) => row.status === 'completed');
      const estimates = coach.map((row) => row.plannedDetails?.estimatedDistanceMeters ?? 0);
      const plannedMeters = estimates.reduce((sum, value) => sum + (value > 0 ? value : 0), 0);
      const quality = coach.filter((row) => row.plannedDetails?.isKeySession && !isLong(row) && row.code).reverse();
      const long = coach.find((row) => isLong(row) && row.code);
      return {
        weekStart,
        weekEnd: shiftIsoDate(weekStart, 6),
        rows: sorted,
        plannedCount: coach.length,
        doneCount: coach.filter((row) => row.status === 'completed').length,
        unplannedCount: sorted.filter((row) => row.origin === 'garmin').length,
        doneKm: done.reduce((sum, row) => sum + (row.distanceMeters && row.distanceMeters > 0 ? row.distanceMeters : 0), 0) / 1000,
        plannedKm: plannedMeters > 0 ? plannedMeters / 1000 : null,
        qualityCodes: quality.map((row) => row.code ?? ''),
        longCode: long?.code ?? '',
        hasPain: sorted.some((row) => row.athleteFeedback?.pain),
      };
    });
}

/** "25.10–31.10" */
export function formatWeekRange(weekStart: string, weekEnd: string): string {
  const short = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;
  return `${short(weekStart)}–${short(weekEnd)}`;
}
