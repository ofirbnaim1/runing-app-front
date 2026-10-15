// Pure helpers for the Glass Weekly screen: the one-sentence summary at the top and where a tap on a
// day goes. Derived from the client weekly summary (utils/weeklySummary), which carries the same
// numbers as GET /api/athlete/weekly-summary. No React, so it runs under `node --test`.
import { t, tk, tn } from '../i18n/i18n.ts';
import type { PlanScores } from './planScores.ts';
import type { WeekDaySummary, WeekSummary, WeeklyBaselineMode } from './weeklySummary.ts';

export type WeeklyInsightInput = {
  summary: Pick<WeekSummary, 'actualKm' | 'runCount' | 'plannedCount'>;
  /** This week minus the baseline, in km; null without a baseline. */
  distanceDeltaKm: number | null;
  baselineMode: WeeklyBaselineMode;
  isCurrentWeek: boolean;
  scores: PlanScores;
  /** Planned workouts still to come this week. */
  upcomingCount: number;
};

function km(value: number) {
  return (Math.round(Math.abs(value) * 10) / 10).toFixed(1);
}


/**
 * One plain sentence about the week, e.g. "So far you ran 24.7 km, 3.2 km more than last week, and
 * did 3 of 4 planned workouts (92% on target)." Only facts the screen also shows.
 */
export function buildWeeklyInsight({ summary, distanceDeltaKm, baselineMode, isCurrentWeek, scores, upcomingCount }: WeeklyInsightInput): string {
  const base = baselineMode === 'last-week' ? t('last week') : t('your 4-week average');
  const { adherence, execution } = scores;

  let volume: string;
  if (summary.runCount > 0 && summary.actualKm > 0) {
    const total = km(summary.actualKm);
    if (distanceDeltaKm === null) {
      volume = isCurrentWeek ? t('So far you ran {km} km', { km: total }) : t('You ran {km} km', { km: total });
    } else if (Math.abs(distanceDeltaKm) < 0.05) {
      volume = isCurrentWeek
        ? t('So far you ran {km} km, the same as {base}', { km: total, base })
        : t('You ran {km} km, the same as {base}', { km: total, base });
    } else {
      const diff = km(distanceDeltaKm);
      const more = distanceDeltaKm > 0;
      if (isCurrentWeek) {
        volume = more
          ? t('So far you ran {km} km, {diff} km more than {base}', { km: total, diff, base })
          : t('So far you ran {km} km, {diff} km less than {base}', { km: total, diff, base });
      } else {
        volume = more
          ? t('You ran {km} km, {diff} km more than {base}', { km: total, diff, base })
          : t('You ran {km} km, {diff} km less than {base}', { km: total, diff, base });
      }
    }
  } else {
    volume = isCurrentWeek ? t('No runs yet this week') : t('No runs this week');
  }

  let plan = '';
  if (adherence && adherence.done !== null && adherence.due !== null) {
    plan = tn(adherence.due, '{done} of {count} planned workout done', '{done} of {count} planned workouts done', { done: adherence.done });
    if (execution) plan += ` ${t('({percent}% on target)', { percent: execution.percent })}`;
  } else if (adherence) {
    plan = adherence.label;
  }
  if (isCurrentWeek && upcomingCount > 0) {
    const ahead = t('{count} still to come', { count: upcomingCount });
    plan = plan ? `${plan}, ${ahead}` : tn(upcomingCount, '{count} planned workout to come', '{count} planned workouts to come');
  }

  return plan ? `${volume}; ${plan}.` : `${volume}.`;
}

export type WeekDayLink =
  | { kind: 'run'; activityId: string; title: string }
  | { kind: 'planned'; assignedWorkoutId: string; title: string }
  | { kind: 'day'; dayKey: string };

/**
 * Where a tap on a day goes: the day's run (planned vs actual when it had a plan), else the planned
 * workout, else nowhere (a rest day is not a button). A day with several runs opens that day in the
 * calendar (`/calendar?date=`).
 */
export function resolveWeekDayLink(day: Pick<WeekDaySummary, 'planned' | 'activityIds'> & { dayKey?: string }): WeekDayLink | null {
  const planTitle = day.planned.map((entry) => entry.title).filter(Boolean).join(' + ');
  const runIds = day.activityIds.filter((id) => Boolean(id?.trim()));
  if (runIds.length > 1 && day.dayKey) return { kind: 'day', dayKey: day.dayKey };
  const activityId = runIds[0];
  if (activityId) return { kind: 'run', activityId, title: planTitle || t('Run') };
  const plan = day.planned.find((entry) => Boolean(entry.assignedWorkoutId));
  if (plan?.assignedWorkoutId) return { kind: 'planned', assignedWorkoutId: plan.assignedWorkoutId, title: plan.title || t('Planned workout') };
  return null;
}

export type WeeklyMetric = 'distance' | 'time' | 'load' | 'zones';

const BASE_METRIC_ITEMS: ReadonlyArray<{ value: WeeklyMetric; label: string }> = [
  { value: 'distance', label: tk('Distance') },
  { value: 'time', label: tk('Duration') },
  { value: 'load', label: tk('Load') },
];

/** Minutes in Z1..Z5 for the week, or null when nothing reports time in zone. */
export function readZoneMinutes(minutes: ReadonlyArray<number | null | undefined> | null | undefined): number[] | null {
  if (!minutes || minutes.length === 0) return null;
  const clean = Array.from({ length: 5 }, (_, index) => {
    const value = minutes[index];
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
  });
  return clean.some((value) => value > 0) ? clean : null;
}

/**
 * The Weekly metric chips. "Zones" shows time in each heart-rate zone, so it is offered only when
 * that data exists; zone definitions alone live in the profile, not here.
 */
export function buildWeeklyMetricItems(zoneMinutes: number[] | null) {
  return zoneMinutes ? [...BASE_METRIC_ITEMS, { value: 'zones' as const, label: tk('Zones') }] : [...BASE_METRIC_ITEMS];
}
