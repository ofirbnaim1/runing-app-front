import type { DashboardChangeSetDto, DashboardMileagePointDto } from '../api/contracts';
import { formatDistance } from './formatters.ts';
import { ltr, t } from '../i18n/i18n.ts';

export type WeeklyMileageBar = {
  label: string;
  date: string;
  distanceKm: number;
  /** Same weekday last week; null when the dashboard has no last-week data at all. */
  lastWeekKm: number | null;
  isFuture: boolean;
  isToday: boolean;
  // Bar height as a share of the busiest day of either week (0-100).
  heightPercent: number;
  lastWeekHeightPercent: number;
};

export function toLocalIsoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function positiveKm(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function toHeightPercent(distanceKm: number, maxDistance: number) {
  return maxDistance > 0 && distanceKm > 0 ? Math.max(4, Math.round((distanceKm / maxDistance) * 100)) : 0;
}

/** Seven day bars, Sunday first, with last week's same weekday as a faint background bar when known. */
export function buildWeeklyMileageBars(points: DashboardMileagePointDto[], todayIsoDate: string): WeeklyMileageBar[] {
  const ordered = [...points].sort((left, right) => (left.currentDate || '').localeCompare(right.currentDate || ''));
  const distances = ordered.map((point) => positiveKm(point.currentDistanceKm));
  const lastWeek = ordered.map((point) => positiveKm(point.comparisonDistanceKm));
  // All zeros means the dashboard had nothing for last week: no ghost bars rather than seven empty ones.
  const hasLastWeek = lastWeek.some((value) => value > 0);
  const maxDistance = Math.max(0, ...distances, ...(hasLastWeek ? lastWeek : []));

  return ordered.map((point, index) => {
    const distanceKm = distances[index];
    return {
      label: point.label,
      date: point.currentDate,
      distanceKm,
      lastWeekKm: hasLastWeek ? lastWeek[index] : null,
      // Days after today have no data yet; they are not rest days.
      isFuture: point.currentDate > todayIsoDate,
      isToday: point.currentDate === todayIsoDate,
      heightPercent: toHeightPercent(distanceKm, maxDistance),
      lastWeekHeightPercent: hasLastWeek ? toHeightPercent(lastWeek[index], maxDistance) : 0,
    };
  });
}

// Text alternative for the daily distance chart.
export function describeWeeklyMileage(bars: WeeklyMileageBar[]) {
  if (bars.length === 0) return t('No daily distance available for this week.');
  const days = bars.map((bar) => {
    const thisWeek = bar.isFuture ? t('upcoming') : formatDistance(bar.distanceKm);
    return bar.lastWeekKm === null
      ? t('{label} {value}', { label: bar.label, value: thisWeek })
      : t('{label} {value} (last week {last})', { label: bar.label, value: thisWeek, last: formatDistance(bar.lastWeekKm) });
  });
  return t('Distance per day this week: {days}.', { days: days.join(', ') });
}

export type WeekChangeItem = {
  key: 'distance' | 'pace' | 'avgHr';
  label: string;
  value: string;
};

function formatPercent(value: number) {
  return `${Math.abs(value).toFixed(1)}%`;
}

// Change versus the previous week, worded so the direction never depends on color. Pace and heart
// rate are skipped when there are no runs this week (the API then reports 0, which would read as
// "unchanged").
export function buildWeekChangeItems(changes: DashboardChangeSetDto | null | undefined, runsThisWeek: number): WeekChangeItem[] {
  if (!changes) return [];
  const items: WeekChangeItem[] = [];

  if (changes.distancePct != null && Number.isFinite(changes.distancePct)) {
    const value = changes.distancePct === 0
      ? t('no change')
      : ltr(`${changes.distancePct > 0 ? '+' : '−'}${formatPercent(changes.distancePct)}`);
    items.push({ key: 'distance', label: t('Distance'), value });
  }

  if (runsThisWeek > 0 && changes.paceImprovementPct != null && Number.isFinite(changes.paceImprovementPct)) {
    const value = changes.paceImprovementPct === 0
      ? t('unchanged')
      : changes.paceImprovementPct > 0
        ? t('{percent} faster', { percent: formatPercent(changes.paceImprovementPct) })
        : t('{percent} slower', { percent: formatPercent(changes.paceImprovementPct) });
    items.push({ key: 'pace', label: t('Pace'), value });
  }

  if (runsThisWeek > 0 && changes.avgHrDelta != null && Number.isFinite(changes.avgHrDelta)) {
    const delta = Math.round(changes.avgHrDelta);
    const value = delta === 0 ? t('unchanged') : `${delta > 0 ? '+' : '−'}${Math.abs(delta)} ${t('bpm')}`;
    items.push({ key: 'avgHr', label: t('Avg HR'), value });
  }

  return items;
}

export type ThisWeekRingInput = {
  completedKm: number | null | undefined;
  /** The athlete's weekly running target; null when none is set. */
  targetKm: number | null | undefined;
  /** Sum of this week's planned (estimated) distances. */
  plannedKm: number | null | undefined;
};

export type ThisWeekRing = {
  value: number;
  /** Ring maximum: the target, else the planned km; null shows the km without a ring. */
  max: number | null;
  /** "24.7" */
  label: string;
  /** "of 45.0 km target", "of 38.0 km planned" or "km this week". */
  sub: string;
  /** "20.3 km to go", "Weekly target reached" or "No weekly target set". */
  progressText: string;
  ariaLabel: string;
};

function formatKmShort(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

/** The This week ring: km done against the weekly target (or the planned km when there is no target). */
export function buildThisWeekRing({ completedKm, targetKm, plannedKm }: ThisWeekRingInput): ThisWeekRing {
  const value = positiveKm(completedKm);
  const target = positiveKm(targetKm);
  const planned = positiveKm(plannedKm);
  const label = formatKmShort(value);

  if (target > 0) {
    const remaining = Math.round((target - value) * 10) / 10;
    const percent = Math.round((value / target) * 100);
    return {
      value,
      max: target,
      label,
      // Past the target, "72 of 29" reads as a typo; name the target instead.
      sub: value > target ? t('target {target} km', { target: formatKmShort(target) }) : t('of {target} km target', { target: formatKmShort(target) }),
      progressText: remaining > 0 ? t('{remaining} km to go', { remaining: formatKmShort(remaining) }) : t('Weekly target reached'),
      ariaLabel: t('{label} of {target} kilometres target, {percent} percent', { label, target: formatKmShort(target), percent }),
    };
  }

  if (planned > 0) {
    return {
      value,
      max: planned,
      label,
      sub: value > planned ? t('{planned} km planned', { planned: formatKmShort(planned) }) : t('of {planned} km planned', { planned: formatKmShort(planned) }),
      progressText: t('No weekly target set'),
      ariaLabel: t('{label} of {planned} kilometres planned', { label, planned: formatKmShort(planned) }),
    };
  }

  return { value, max: null, label, sub: t('km this week'), progressText: t('No weekly target set'), ariaLabel: t('{label} kilometres this week', { label }) };
}
