// The Workouts feed (B8): "Upcoming" for the next 7 days and "History" grouped by Sunday weeks, loaded
// in 8-week date windows (the server has no real pagination, so the screen pages by date with
// dateFrom / dateTo). Merging, filtering, grouping and the week headers live here. Pure, no React.
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { getLang, getLocale, ltr, t, tn } from '../i18n/i18n.ts';
import { EXECUTION_STATUS_LABELS, type ExecutionStatus } from '../api/execution-status.ts';
import { addDaysToKey, getWeekStartKey } from './weeklySummary.ts';
import { WORKOUTS_TABS, getWorkoutDayKey, isWithinRange, summarizeWorkoutsRange, type DateRange, type WorkoutsTab } from './workoutsList.ts';

export const HISTORY_WINDOW_WEEKS = 8;
export const UPCOMING_DAYS = 7;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Inclusive yyyy-MM-dd bounds of a load. */
export type DayWindow = { from: string; to: string };

/** Last day the feed shows: today + 6 (Upcoming covers the next 7 days, Calendar the rest). */
export function getUpcomingEnd(todayKey: string): string {
  return addDaysToKey(todayKey, UPCOMING_DAYS - 1);
}

/** First load: the last 8 Sunday weeks (this week included) plus the next 7 days, in one window. */
export function getInitialFeedWindow(todayKey: string): DayWindow {
  const weekStart = getWeekStartKey(todayKey);
  return { from: addDaysToKey(weekStart, -7 * (HISTORY_WINDOW_WEEKS - 1)), to: getUpcomingEnd(todayKey) };
}

/** "Load earlier weeks": the 8 weeks just before what is loaded. */
export function getEarlierFeedWindow(loadedFrom: string): DayWindow {
  return { from: addDaysToKey(loadedFrom, -7 * HISTORY_WINDOW_WEEKS), to: addDaysToKey(loadedFrom, -1) };
}

/**
 * The part of a date-range filter that is not loaded yet, from the Sunday of the range start so week
 * headers always count whole weeks. Null when the loaded weeks already cover it.
 */
export function getCoverageGap(loadedFrom: string, rangeStart: string): DayWindow | null {
  if (!loadedFrom || !ISO_DAY.test(rangeStart)) return null;
  const weekStart = getWeekStartKey(rangeStart);
  return weekStart && weekStart < loadedFrom ? { from: weekStart, to: addDaysToKey(loadedFrom, -1) } : null;
}

/**
 * Where the first load starts. Back from a run restores the weeks loaded before (kept in the history
 * entry's state); a date range that starts earlier is included so it needs no second request.
 */
export function resolveInitialFeedFrom(todayKey: string, restoredFrom: unknown, rangeStart = ''): string {
  let from = getInitialFeedWindow(todayKey).from;
  if (typeof restoredFrom === 'string' && ISO_DAY.test(restoredFrom) && getWeekStartKey(restoredFrom) === restoredFrom && restoredFrom < from) {
    from = restoredFrom;
  }
  const gap = getCoverageGap(from, rangeStart);
  return gap ? gap.from : from;
}

/**
 * Request params for a window, one day wider on each side: the run search filters on the stored
 * (UTC) day while the feed groups by the athlete's local day.
 */
export function toFeedRequestRange(window: DayWindow): { dateFrom: string; dateTo: string } {
  return { dateFrom: addDaysToKey(window.from, -1), dateTo: addDaysToKey(window.to, 1) };
}

/**
 * Merges two loads of the athlete workout list. The same id keeps the newer copy; a run that one
 * window returned on its own and another returned linked to its plan is kept once, as the plan.
 */
export function mergeAthleteWorkoutItems(
  existing: readonly AthleteWorkoutListItemDto[],
  incoming: readonly AthleteWorkoutListItemDto[],
): AthleteWorkoutListItemDto[] {
  const byId = new Map<string, AthleteWorkoutListItemDto>();
  [...existing, ...incoming].forEach((item) => {
    if (item?.id) byId.set(item.id, item);
  });

  const byActivity = new Map<string, AthleteWorkoutListItemDto>();
  const result: AthleteWorkoutListItemDto[] = [];
  byId.forEach((item) => {
    const activityId = item.activityId?.trim();
    if (!activityId) {
      result.push(item);
      return;
    }
    const current = byActivity.get(activityId);
    if (!current) {
      byActivity.set(activityId, item);
      return;
    }
    if (!current.assignedWorkoutId && item.assignedWorkoutId) byActivity.set(activityId, item);
  });

  return [...result, ...byActivity.values()];
}

/** Merges two loads of the run search by activityId (the newer copy wins). */
export function mergeRunSummaries(
  existing: readonly WorkoutSummaryListItemDto[],
  incoming: readonly WorkoutSummaryListItemDto[],
): WorkoutSummaryListItemDto[] {
  const byId = new Map<string, WorkoutSummaryListItemDto>();
  [...existing, ...incoming].forEach((item) => {
    const id = item?.activityId?.trim();
    if (id) byId.set(id, item);
  });
  return Array.from(byId.values());
}

/** The fields of a Workouts card the feed needs. */
export type FeedCard = {
  id: string;
  title: string;
  targetSummary: string;
  date: string;
  localDate?: string | null;
  startTimeUtc?: string | null;
  status: 'scheduled' | 'completed';
  activityId: string | null;
  assignedWorkoutId: string | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  executionStatus?: ExecutionStatus | null;
};

/** A synced run with recorded metrics (not a plan still to do). */
export function hasRecordedRun(card: Pick<FeedCard, 'status' | 'activityId'>): boolean {
  return card.status === 'completed' && Boolean(card.activityId);
}

export function matchesWorkoutsTab(status: ExecutionStatus | null | undefined, tab: WorkoutsTab): boolean {
  if (tab === 'all') return true;
  const statuses = WORKOUTS_TABS.find((item) => item.value === tab)?.statuses ?? [];
  return Boolean(status && statuses.includes(status));
}

export function matchesWorkoutsQuery(card: Pick<FeedCard, 'title' | 'targetSummary'>, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  return !normalized
    || (card.title || '').toLowerCase().includes(normalized)
    || (card.targetSummary || '').toLowerCase().includes(normalized);
}

export type FeedFilter = {
  tab: WorkoutsTab;
  query: string;
  /** Date-range filter, '' bounds are open. */
  range: DateRange;
  todayKey: string;
  /** First loaded day; earlier days are not shown because their weeks are incomplete. */
  loadedFrom: string;
};

/** Cards inside the loaded weeks (up to today + 6) that match the tab, search and date range. */
export function filterFeedCards<T extends FeedCard>(cards: readonly T[], filter: FeedFilter): T[] {
  const lastDay = getUpcomingEnd(filter.todayKey);
  return cards.filter((card) => {
    const day = getWorkoutDayKey(card);
    if (!day || day > lastDay || (filter.loadedFrom && day < filter.loadedFrom)) return false;
    return matchesWorkoutsTab(card.executionStatus ?? null, filter.tab)
      && matchesWorkoutsQuery(card, filter.query)
      && isWithinRange(day, filter.range.start, filter.range.end);
  });
}

/** Still to do in the next 7 days: no recorded run and not already marked missed. */
export function isUpcomingCard(card: FeedCard, todayKey: string): boolean {
  const day = getWorkoutDayKey(card);
  if (!day || day < todayKey || day > getUpcomingEnd(todayKey)) return false;
  if (hasRecordedRun(card)) return false;
  const status = card.executionStatus ?? null;
  return status === null || status === 'planned';
}

function startTimeValue(card: FeedCard) {
  const parsed = card.startTimeUtc ? Date.parse(card.startTimeUtc) : Number.NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
}

function compareNewestFirst(left: FeedCard, right: FeedCard) {
  const leftDay = getWorkoutDayKey(left);
  const rightDay = getWorkoutDayKey(right);
  if (leftDay !== rightDay) return leftDay < rightDay ? 1 : -1;
  const time = startTimeValue(right) - startTimeValue(left);
  if (time !== 0) return time;
  return (left.title || '').localeCompare(right.title || '');
}

function compareSoonestFirst(left: FeedCard, right: FeedCard) {
  const leftDay = getWorkoutDayKey(left);
  const rightDay = getWorkoutDayKey(right);
  if (leftDay !== rightDay) return leftDay < rightDay ? -1 : 1;
  return (left.title || '').localeCompare(right.title || '');
}

/** Upcoming soonest first; History (today and earlier) newest first. Plans past next week are left to Calendar. */
export function splitFeed<T extends FeedCard>(cards: readonly T[], todayKey: string): { upcoming: T[]; history: T[] } {
  const upcoming: T[] = [];
  const history: T[] = [];
  cards.forEach((card) => {
    if (isUpcomingCard(card, todayKey)) upcoming.push(card);
    else if (getWorkoutDayKey(card) <= todayKey) history.push(card);
  });
  return { upcoming: upcoming.sort(compareSoonestFirst), history: history.sort(compareNewestFirst) };
}

export type FeedWeekSummary = {
  distanceKm: number;
  runs: number;
  /** Planned workouts done (completed or partial) over those done or missed. */
  planDone: number;
  planDue: number;
};

export function summarizeFeedWeek(cards: readonly FeedCard[]): FeedWeekSummary {
  const summary = summarizeWorkoutsRange(cards.map((card) => ({
    activityId: card.activityId,
    assignedWorkoutId: card.assignedWorkoutId,
    distanceMeters: card.distanceMeters,
    durationSeconds: card.durationSeconds,
    executionStatus: card.executionStatus ?? null,
    hasActualMetrics: hasRecordedRun(card),
  })));
  return { distanceKm: summary.distanceKm, runs: summary.runs, planDone: summary.planDone, planDue: summary.planDue };
}

/** Short month name (1-12) in the active language. */
function monthName(month: number): string {
  return new Date(2000, month - 1, 1).toLocaleDateString(getLocale(), { month: 'short' });
}

function parts(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  return { year, month, day };
}

/** "23 Aug", with the year when it is not this year ("23 Aug 2025"). */
export function formatFeedDay(dayKey: string, todayKey: string): string {
  if (!ISO_DAY.test(dayKey)) return dayKey;
  const { year, month, day } = parts(dayKey);
  const label = `${day} ${monthName(month)}`;
  return ISO_DAY.test(todayKey) && parts(todayKey).year !== year ? `${label} ${year}` : label;
}

// Hebrew words around the dash need spaces to read in order; English keeps the compact dash.
const sep = () => (getLang() === 'he' ? ' – ' : '–');

/** A Sunday week as "12–18 Oct", "27 Sep–3 Oct", "12–18 Oct 2025" or "28 Dec 2025–3 Jan 2026". */
export function formatWeekRange(weekStart: string, todayKey: string): string {
  if (!ISO_DAY.test(weekStart)) return weekStart;
  const weekEnd = addDaysToKey(weekStart, 6);
  const start = parts(weekStart);
  const end = parts(weekEnd);
  const thisYear = ISO_DAY.test(todayKey) ? parts(todayKey).year : end.year;
  if (start.year !== end.year) {
    return `${start.day} ${monthName(start.month)} ${start.year}${sep()}${end.day} ${monthName(end.month)} ${end.year}`;
  }
  const yearSuffix = end.year !== thisYear ? ` ${end.year}` : '';
  if (start.month === end.month) return `${ltr(`${start.day}–${end.day}`)} ${monthName(end.month)}${yearSuffix}`;
  return `${start.day} ${monthName(start.month)}${sep()}${end.day} ${monthName(end.month)}${yearSuffix}`;
}

/** "12–18 Oct · 32.4 km · 4 runs · 3/4 on plan"; this week reads "This week · 11–17 Oct · …". */
export function formatHistoryWeekHeader(weekStart: string, summary: FeedWeekSummary, todayKey: string): string {
  const items = [formatWeekRange(weekStart, todayKey)];
  if (getWeekStartKey(todayKey) === weekStart) items.unshift(t('This week'));
  if (summary.runs > 0) {
    items.push(`${(Math.round(summary.distanceKm * 10) / 10).toFixed(1)} ${t('km')}`);
    items.push(tn(summary.runs, '{count} run', '{count} runs'));
  } else {
    items.push(t('No runs'));
  }
  if (summary.planDue > 0) items.push(t('{done}/{due} on plan', { done: summary.planDone, due: summary.planDue }));
  return items.join(' · ');
}

export type HistoryWeek<T extends FeedCard> = {
  weekStart: string;
  rows: T[];
  summary: FeedWeekSummary;
  header: string;
};

/**
 * History grouped by Sunday week, newest week first, rows newest first. The header counts the whole
 * week from `statsCards` (all loaded cards), so tabs and search narrow the rows but not the totals.
 */
export function buildHistoryWeeks<T extends FeedCard>(
  history: readonly T[],
  statsCards: readonly FeedCard[],
  todayKey: string,
): HistoryWeek<T>[] {
  const rowsByWeek = new Map<string, T[]>();
  history.forEach((card) => {
    const weekStart = getWeekStartKey(getWorkoutDayKey(card));
    if (!weekStart) return;
    if (!rowsByWeek.has(weekStart)) rowsByWeek.set(weekStart, []);
    rowsByWeek.get(weekStart)!.push(card);
  });

  const statsByWeek = new Map<string, FeedCard[]>();
  statsCards.forEach((card) => {
    const day = getWorkoutDayKey(card);
    if (!day || day > todayKey) return;
    const weekStart = getWeekStartKey(day);
    if (!rowsByWeek.has(weekStart)) return;
    if (!statsByWeek.has(weekStart)) statsByWeek.set(weekStart, []);
    statsByWeek.get(weekStart)!.push(card);
  });

  return Array.from(rowsByWeek.keys())
    .sort((left, right) => (left < right ? 1 : -1))
    .map((weekStart) => {
      const summary = summarizeFeedWeek(statsByWeek.get(weekStart) ?? []);
      return {
        weekStart,
        rows: rowsByWeek.get(weekStart)!.slice().sort(compareNewestFirst),
        summary,
        header: formatHistoryWeekHeader(weekStart, summary, todayKey),
      };
    });
}

/** Row status word. A run without a plan is a neutral "Unplanned", not a problem. */
export function getFeedStatusLabel(status: ExecutionStatus, detail?: string | null): string {
  if (status === 'unplanned') return t('Unplanned');
  const trimmed = detail?.trim();
  return trimmed || t(EXECUTION_STATUS_LABELS[status]);
}

/** Colour of the row's status bar; the word next to it carries the meaning. */
export const FEED_STATUS_BAR_CLASS: Readonly<Record<ExecutionStatus, string>> = {
  completed: 'bg-actual',
  partial: 'bg-partial',
  missed: 'bg-missed',
  planned: 'bg-planned',
  unplanned: 'bg-g-muted',
  cancelled: 'bg-g-muted',
};

export function getFeedStatusBarClass(status: ExecutionStatus | null | undefined): string {
  return status ? FEED_STATUS_BAR_CLASS[status] : 'bg-g-muted';
}

/** True when a window brought nothing new for its days, e.g. a break in training. */
export function isWindowEmpty(cards: readonly FeedCard[], window: DayWindow): boolean {
  return !cards.some((card) => {
    const day = getWorkoutDayKey(card);
    return day >= window.from && day <= window.to;
  });
}

/** Whole Sunday weeks loaded, from `loadedFrom` through this week, e.g. 8 for the first load. */
export function getLoadedWeekCount(loadedFrom: string, todayKey: string): number {
  if (!ISO_DAY.test(loadedFrom) || !ISO_DAY.test(todayKey)) return 0;
  const toUtc = (dayKey: string) => {
    const { year, month, day } = parts(dayKey);
    return Date.UTC(year, month - 1, day);
  };
  const days = Math.round((toUtc(getWeekStartKey(todayKey)) - toUtc(getWeekStartKey(loadedFrom))) / 86_400_000);
  return Math.max(0, Math.floor(days / 7) + 1);
}

/** "Last 8 weeks" for the summary card when no date range is picked. */
export function getLoadedWeeksTitle(loadedFrom: string, todayKey: string): string {
  const weeks = getLoadedWeekCount(loadedFrom, todayKey);
  return weeks <= 1 ? t('This week') : t('Last {count} weeks', { count: weeks });
}
