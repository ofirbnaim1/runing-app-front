import type { DashboardChangeSetDto, DashboardMileagePointDto } from '../api/contracts';
import { formatDistance } from './formatters.ts';

export type WeeklyMileageBar = {
  label: string;
  date: string;
  distanceKm: number;
  isFuture: boolean;
  isToday: boolean;
  // Bar height as a share of the busiest day (0-100).
  heightPercent: number;
};

export function toLocalIsoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function buildWeeklyMileageBars(points: DashboardMileagePointDto[], todayIsoDate: string): WeeklyMileageBar[] {
  const distances = points.map((point) => (Number.isFinite(point.currentDistanceKm) && point.currentDistanceKm > 0 ? point.currentDistanceKm : 0));
  const maxDistance = Math.max(0, ...distances);

  return points.map((point, index) => {
    const distanceKm = distances[index];
    return {
      label: point.label,
      date: point.currentDate,
      distanceKm,
      // Days after today have no data yet; they are not rest days.
      isFuture: point.currentDate > todayIsoDate,
      isToday: point.currentDate === todayIsoDate,
      heightPercent: maxDistance > 0 && distanceKm > 0 ? Math.max(4, Math.round((distanceKm / maxDistance) * 100)) : 0,
    };
  });
}

// Text alternative for the daily distance chart.
export function describeWeeklyMileage(bars: WeeklyMileageBar[]) {
  if (bars.length === 0) return 'No daily distance available for this week.';
  const days = bars.map((bar) => `${bar.label} ${bar.isFuture ? 'upcoming' : formatDistance(bar.distanceKm)}`);
  return `Distance per day this week: ${days.join(', ')}.`;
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
      ? 'no change'
      : `${changes.distancePct > 0 ? '+' : '−'}${formatPercent(changes.distancePct)}`;
    items.push({ key: 'distance', label: 'Distance', value });
  }

  if (runsThisWeek > 0 && changes.paceImprovementPct != null && Number.isFinite(changes.paceImprovementPct)) {
    const value = changes.paceImprovementPct === 0
      ? 'unchanged'
      : `${formatPercent(changes.paceImprovementPct)} ${changes.paceImprovementPct > 0 ? 'faster' : 'slower'}`;
    items.push({ key: 'pace', label: 'Pace', value });
  }

  if (runsThisWeek > 0 && changes.avgHrDelta != null && Number.isFinite(changes.avgHrDelta)) {
    const delta = Math.round(changes.avgHrDelta);
    const value = delta === 0 ? 'unchanged' : `${delta > 0 ? '+' : '−'}${Math.abs(delta)} bpm`;
    items.push({ key: 'avgHr', label: 'Avg HR', value });
  }

  return items;
}
