import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, Check, Search, SlidersHorizontal, X } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { readExecutionStatus, type ExecutionStatus } from '../api/execution-status';
import { GlassCard, GlassEmptyState, GlassLoadingState, PageHeader, ReviewedMark, WorkoutRow } from '../components/glass';
import { WorkoutsFilterSheet, type WorkoutsFilterValue } from '../components/workouts/WorkoutsFilterSheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../components/ui/dropdown-menu';
import { WorkoutsTable, type WorkoutMonthHead, type WorkoutTableRow } from '../components/workouts/WorkoutsTable';
import { formatAvgPace } from '../utils/paceMetrics';
import { useSession } from '../session-provider';
import { EMPTY_METRIC, formatDistanceValue, formatDuration } from '../utils/formatters';
import type { UnifiedWorkoutCardPreview } from './workoutCardTypes';
import { withBackNavigation } from '../navigation/backNavigation';
import { getAthleteWorkoutOrigin, getRunOrigin, isRunningWorkoutSummary, mergeRunningActivities } from '../utils/runningActivities';
import { getComplianceScorePercent, scoreToPercent } from '../utils/workoutCompliance';
import {
  WORKOUTS_TABS,
  getRangePresetLabel,
  getWorkoutDayKey,
  resolveRangePreset,
  summarizeWorkoutsRange,
  type WorkoutsRangePreset,
  type WorkoutsTab,
} from '../utils/workoutsList';
import { getWeekStartKey, toLocalDayKey } from '../utils/weeklySummary';
import { buildCompareHref, withCurrentSearch } from '../utils/urlState';
import {
  MAX_COMPARE_SELECTION,
  readWorkoutsUrlState,
  toggleCompareSelection,
  writeWorkoutsUrlState,
  type WorkoutsUrlState,
} from '../utils/workoutsUrlState';
import {
  DEFAULT_WORKOUT_SORT,
  WORKOUT_KINDS,
  matchesWorkoutKinds,
  nextWorkoutSort,
  paceSecondsPerKm,
  sortWorkoutRows,
  type WorkoutKind,
  type WorkoutSort,
  type WorkoutSortKey,
} from '../utils/workoutKinds';
import {
  buildHistoryWeeks,
  filterFeedCards,
  formatFeedDay,
  formatWeekRange,
  getCoverageGap,
  getEarlierFeedWindow,
  getUpcomingEnd,
  isWindowEmpty,
  mergeAthleteWorkoutItems,
  mergeRunSummaries,
  resolveInitialFeedFrom,
  toFeedRequestRange,
  type DayWindow,
} from '../utils/workoutsFeed';
import { getLocale, t, tn } from '../i18n/i18n.ts';
import { DISTANCE_BANDS, matchesDistanceBand } from '../utils/workoutsUrlState';
import { getMonthLabel } from '../components/training-calendar/calendar-utils';
import { StatusNode, nodeLabel } from '../components/training-calendar/WorkoutsWeek';
import { groupByMonth, monthAccent, nodeKindFromStatus } from '../components/training-calendar/workouts-screen-model';

type UnifiedWorkoutCard = UnifiedWorkoutCardPreview;

function toCompletedCard(workout: WorkoutSummaryListItemDto): UnifiedWorkoutCard {
  return {
    id: workout.activityId,
    title: workout.workoutName,
    date: workout.activityDate,
    status: 'completed',
    type: 'activity',
    distanceMeters: Math.round((workout.totalDistanceKm || 0) * 1000),
    durationSeconds: workout.totalTimeSeconds,
    avgPace: workout.avgPace,
    actualRunAvgPaceSecondsPerKm: workout.actualRunAvgPaceSecondsPerKm ?? null,
    avgHr: workout.avgHr || null,
    targetSummary: '',
    activityId: workout.activityId,
    assignedWorkoutId: workout.assignedWorkoutId ?? null,
    plannedWorkoutKey: workout.plannedWorkoutKey ?? null,
    comparisonAvailable: false,
    source: workout.sport || 'RUNNING',
    origin: getRunOrigin(workout),
    executionStatus: readExecutionStatus(workout),
    localDate: workout.localDate ?? null,
    startTimeUtc: workout.startTimeUtc ?? null,
    complianceScorePercent: scoreToPercent(workout.complianceScore),
    reviewed: Boolean(workout.coachReviewedAtUtc),
  };
}

function toUnifiedCard(workout: AthleteWorkoutListItemDto): UnifiedWorkoutCard {
  return {
    id: workout.id,
    title: workout.title,
    date: workout.scheduledDate,
    status: workout.status === 'scheduled' ? 'scheduled' : 'completed',
    type: workout.type === 'planned' ? 'planned' : 'activity',
    distanceMeters: workout.distanceMeters,
    durationSeconds: workout.durationSeconds,
    avgPace: '',
    actualRunAvgPaceSecondsPerKm: null,
    avgHr: null,
    targetSummary: workout.targetSummary || '',
    activityId: workout.activityId,
    assignedWorkoutId: workout.assignedWorkoutId,
    plannedWorkoutKey: workout.plannedWorkoutKey,
    comparisonAvailable: Boolean(workout.comparisonAvailable && workout.activityId && workout.plannedWorkoutKey),
    source: workout.source || '',
    origin: getAthleteWorkoutOrigin(workout),
    executionStatus: readExecutionStatus(workout),
    compliance: workout.compliance ?? null,
    complianceScorePercent: getComplianceScorePercent(workout.compliance),
    reviewed: Boolean(workout.coachReviewedAtUtc),
  };
}

export function mergeCompletedMetrics(
  workouts: AthleteWorkoutListItemDto[],
  completedLibrary: WorkoutSummaryListItemDto[],
) {
  return mergeRunningActivities(
    workouts.map(toUnifiedCard),
    completedLibrary,
    (workout) => workout.activityId,
    (base, completed) => ({
      ...base,
      distanceMeters: Math.round((completed.totalDistanceKm || 0) * 1000),
      durationSeconds: completed.totalTimeSeconds || base.durationSeconds,
      avgPace: completed.avgPace || '',
      actualRunAvgPaceSecondsPerKm: completed.actualRunAvgPaceSecondsPerKm ?? null,
      avgHr: completed.avgHr || null,
      source: completed.sport || base.source,
      origin: base.origin === 'planned' ? 'planned' : getRunOrigin(completed),
      executionStatus: base.executionStatus ?? readExecutionStatus(completed),
      localDate: completed.localDate ?? base.localDate ?? null,
      startTimeUtc: completed.startTimeUtc ?? null,
      complianceScorePercent: base.complianceScorePercent ?? scoreToPercent(completed.complianceScore),
      reviewed: base.reviewed || Boolean(completed.coachReviewedAtUtc),
    }),
    toCompletedCard,
  );
}

function formatRowDay(dayKey: string, withMonth = true) {
  const match = dayKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dayKey;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (!withMonth) return `${date.toLocaleDateString(getLocale(), { weekday: 'short' })} ${date.getDate()}`;
  return date.toLocaleDateString(getLocale(), { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
}

function hasActualMetrics(workout: UnifiedWorkoutCard) {
  return workout.status === 'completed' && Boolean(workout.activityId);
}

function fallbackStatus(workout: UnifiedWorkoutCard): ExecutionStatus {
  const status = readExecutionStatus(workout);
  if (status) return status;
  return workout.status === 'completed' ? 'unplanned' : 'planned';
}

/** Hours and minutes, no seconds: "12:40 hr". */
function formatHoursMinutes(totalSeconds: number) {
  const minutes = Math.round(totalSeconds / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} ${t('hr')}`;
}

type FeedLoad = { items: AthleteWorkoutListItemDto[]; runs: WorkoutSummaryListItemDto[] };

function readRestoredLoadedFrom(state: unknown): unknown {
  return state && typeof state === 'object' && 'workoutsLoadedFrom' in state
    ? (state as { workoutsLoadedFrom?: unknown }).workoutsLoadedFrom
    : undefined;
}

const LONG_PRESS_MS = 480;
const LONG_PRESS_SLOP = 10;

/** Long press on a row starts Select mode; the click that follows a long press is swallowed. */
function useLongPress(onLongPress: (id: string) => void) {
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  };
  useEffect(() => cancel, []);

  return (id: string, enabled: boolean) => ({
    onPointerDown: (event: ReactPointerEvent) => {
      fired.current = false;
      if (!enabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
      origin.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(() => {
        timer.current = null;
        fired.current = true;
        onLongPress(id);
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(12);
      }, LONG_PRESS_MS);
    },
    onPointerMove: (event: ReactPointerEvent) => {
      if (origin.current && Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > LONG_PRESS_SLOP) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (event: { preventDefault: () => void }) => { if (enabled) event.preventDefault(); },
    onClickCapture: (event: { stopPropagation: () => void; preventDefault: () => void }) => {
      if (fired.current) {
        fired.current = false;
        event.stopPropagation();
        event.preventDefault();
      }
    },
  });
}

type WorkoutsProps = {
  /**
   * The "רשימה" view of the athlete אימונים screen: a quiet history of completed runs only, grouped by
   * month, with no page header and no status filter (the plan lives in the week and month views).
   */
  embedded?: boolean;
};

export function Workouts({ embedded = false }: WorkoutsProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { athleteEmail, authContext } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const clubId = authContext?.club?.clubId?.trim() || '';
  const urlState = readWorkoutsUrlState(searchParams);
  const tab: WorkoutsTab = isAthlete && !embedded ? urlState.tab : 'all';
  const distance = urlState.distance;
  const searchQuery = urlState.query;
  const rangePreset: WorkoutsRangePreset = urlState.range;
  const kinds = urlState.kinds;
  const selectMode = urlState.selection !== null;
  const selectedWorkoutIds = urlState.selection ?? [];
  const today = useMemo(() => new Date(), []);
  const todayKey = toLocalDayKey(today);

  const activeRange = useMemo(() => {
    if (rangePreset === 'custom') return { start: urlState.from, end: urlState.to };
    return resolveRangePreset(rangePreset, today) ?? { start: '', end: '' };
  }, [rangePreset, today, urlState.from, urlState.to]);

  // History loads in 8-week date windows. Back from a run restores the weeks loaded before.
  const [loadedFrom, setLoadedFrom] = useState(() => resolveInitialFeedFrom(todayKey, readRestoredLoadedFrom(location.state), activeRange.start));
  const loadedFromRef = useRef(loadedFrom);
  loadedFromRef.current = loadedFrom;
  const [rawItems, setRawItems] = useState<AthleteWorkoutListItemDto[]>([]);
  const [rawRuns, setRawRuns] = useState<WorkoutSummaryListItemDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierError, setEarlierError] = useState('');
  const [emptyWindow, setEmptyWindow] = useState<DayWindow | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sort, setSort] = useState<WorkoutSort>(DEFAULT_WORKOUT_SORT);

  // Filters and Select mode live in the URL (replace, so they never add history entries);
  // the loaded weeks ride along in the entry's state so Back keeps them.
  const updateUrl = (patch: Partial<WorkoutsUrlState>, nextLoadedFrom = loadedFromRef.current) => {
    setSearchParams((current) => writeWorkoutsUrlState(current, patch), { replace: true, state: { workoutsLoadedFrom: nextLoadedFrom } });
  };

  const fetchWindow = async (window: DayWindow): Promise<FeedLoad> => {
    const range = toFeedRequestRange(window);
    if (isAthlete) {
      const [response, completedResponse] = await Promise.all([
        fetchAthleteWorkouts(range),
        fetchWorkouts({ athleteEmail, ...range }),
      ]);
      return { items: response.items, runs: completedResponse.items };
    }
    const response = await fetchWorkouts({ athleteEmail, ...range });
    return { items: [], runs: response.items };
  };

  useEffect(() => {
    setRawItems([]);
    setRawRuns([]);
    setError('');
    setEmptyWindow(null);
    setEarlierError('');
  }, [athleteEmail]);

  useEffect(() => {
    if (!athleteEmail) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        // One window: the loaded weeks through today. Filters and search narrow it on the client.
        const result = await fetchWindow({ from: loadedFromRef.current, to: getUpcomingEnd(todayKey) });
        if (!cancelled) {
          setRawItems(result.items);
          setRawRuns(result.runs);
        }
      } catch (err) {
        if (!cancelled) {
          setError(toApiError(err).message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [athleteEmail, isAthlete, reloadToken, todayKey]);

  const cards = useMemo(
    () => (isAthlete
      ? mergeCompletedMetrics(rawItems, rawRuns)
      : rawRuns.filter(isRunningWorkoutSummary).map(toCompletedCard)),
    [isAthlete, rawItems, rawRuns],
  );

  const loadEarlierWindow = async (window: DayWindow) => {
    if (loadingEarlier) return;
    setLoadingEarlier(true);
    setEarlierError('');
    try {
      const result = await fetchWindow(window);
      const items = mergeAthleteWorkoutItems(rawItems, result.items);
      const runs = mergeRunSummaries(rawRuns, result.runs);
      setRawItems(items);
      setRawRuns(runs);
      const nextCards = isAthlete ? mergeCompletedMetrics(items, runs) : runs.filter(isRunningWorkoutSummary).map(toCompletedCard);
      setEmptyWindow(isWindowEmpty(nextCards, window) ? window : null);
      setLoadedFrom(window.from);
      loadedFromRef.current = window.from;
      updateUrl({}, window.from);
    } catch (err) {
      setEarlierError(toApiError(err).message || t('Could not load earlier weeks.'));
    } finally {
      setLoadingEarlier(false);
    }
  };

  // A date range that starts before the loaded weeks loads the missing weeks once.
  const coverageGap = loading || error ? null : getCoverageGap(loadedFrom, activeRange.start);
  useEffect(() => {
    if (coverageGap && !loadingEarlier) void loadEarlierWindow(coverageGap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverageGap?.from, coverageGap?.to, loadingEarlier]);

  // The list is the past through today; what is still ahead lives in the calendar.
  const filteredWorkouts = useMemo(
    () => filterFeedCards(cards, { tab, query: searchQuery, range: activeRange, todayKey, loadedFrom })
      .filter((card) => getWorkoutDayKey(card) <= todayKey
        && matchesWorkoutKinds(card.title || card.targetSummary, kinds)
        && matchesDistanceBand(card.distanceMeters, distance)
        && (!embedded || hasActualMetrics(card))),
    [activeRange, cards, distance, embedded, kinds, loadedFrom, searchQuery, tab, todayKey],
  );
  const loadedCards = useMemo(
    () => filterFeedCards(cards, { tab: 'all', query: '', range: { start: '', end: '' }, todayKey, loadedFrom }),
    [cards, loadedFrom, todayKey],
  );
  const historyWeeks = useMemo(() => buildHistoryWeeks(filteredWorkouts, loadedCards, todayKey), [filteredWorkouts, loadedCards, todayKey]);
  const shownCount = filteredWorkouts.length;
  const thisWeekStart = getWeekStartKey(todayKey);

  const rangeSummary = useMemo(() => summarizeWorkoutsRange(filteredWorkouts.map((workout) => ({
    activityId: workout.activityId,
    assignedWorkoutId: workout.assignedWorkoutId,
    distanceMeters: workout.distanceMeters,
    durationSeconds: workout.durationSeconds,
    executionStatus: readExecutionStatus(workout),
    hasActualMetrics: hasActualMetrics(workout),
  }))), [filteredWorkouts]);

  const toggleCompare = (workoutId: string) => {
    updateUrl({ selection: toggleCompareSelection(selectedWorkoutIds, workoutId) });
  };
  const startSelecting = (workoutId: string) => {
    if (workoutId && !selectedWorkoutIds.includes(workoutId)) updateUrl({ selection: toggleCompareSelection(selectedWorkoutIds, workoutId) });
  };

  const setSearchQuery = (next: string) => updateUrl({ query: next });
  const applyFilters = (value: WorkoutsFilterValue) => updateUrl({
    range: value.range,
    from: value.range === 'custom' ? value.from : '',
    to: value.range === 'custom' ? value.to : '',
    kinds: value.kinds,
    tab: value.tab,
    distance: value.distance,
  });
  const clearFilters = () => updateUrl({ query: '', range: 'all', from: '', to: '', kinds: [], tab: 'all', distance: 'all' });

  const handleGoToCompare = () => {
    // Compare reads ?ids=; the state copy covers the transition until every Compare build reads the URL.
    navigate(buildCompareHref(selectedWorkoutIds), { state: { selectedWorkoutIds } });
  };

  // Back from a run or a plan returns here with the filters and selection intact.
  const handleOpenWorkout = (workout: UnifiedWorkoutCard) => {
    if (workout.status === 'completed' && workout.activityId) {
      navigate(`/workout/${workout.activityId}`, {
        state: withBackNavigation({
          workoutTitle: workout.title,
          comparisonAvailable: workout.comparisonAvailable,
          plannedWorkoutKey: workout.plannedWorkoutKey,
        }, withCurrentSearch({ to: '/workouts', label: t('Workouts') }, location.search)),
      });
      return;
    }

    if (workout.assignedWorkoutId) {
      navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
        state: withBackNavigation({
          preview: workout,
          clubId,
          athleteEmail,
        }, withCurrentSearch({ to: '/workouts', label: t('Workouts') }, location.search)),
      });
    }
  };

  const longPress = useLongPress(startSelecting);

  // Active filters, always visible as removable chips.
  const rangeChipLabel = rangePreset === 'custom'
    ? [urlState.from && formatFeedDay(urlState.from, todayKey), urlState.to && formatFeedDay(urlState.to, todayKey)].filter(Boolean).join(' – ') || getRangePresetLabel('custom', today)
    : getRangePresetLabel(rangePreset, today);
  const filterChips: Array<{ key: string; label: string; remove: () => void }> = [];
  if (rangePreset !== 'all') filterChips.push({ key: 'range', label: rangeChipLabel, remove: () => updateUrl({ range: 'all', from: '', to: '' }) });
  kinds.forEach((kind: WorkoutKind) => filterChips.push({
    key: `kind-${kind}`,
    label: t(WORKOUT_KINDS.find((item) => item.value === kind)?.label ?? 'Other'),
    remove: () => updateUrl({ kinds: kinds.filter((item) => item !== kind) }),
  }));
  if (distance !== 'all') filterChips.push({
    key: 'distance',
    label: t(DISTANCE_BANDS.find((band) => band.value === distance)?.label ?? 'Any distance'),
    remove: () => updateUrl({ distance: 'all' }),
  });
  if (tab !== 'all') filterChips.push({ key: 'status', label: t(WORKOUTS_TABS.find((item) => item.value === tab)?.label ?? 'All'), remove: () => updateUrl({ tab: 'all' }) });
  if (searchQuery) filterChips.push({ key: 'query', label: `“${searchQuery}”`, remove: () => updateUrl({ query: '' }) });
  const filterCount = filterChips.filter((chip) => chip.key !== 'query').length;
  const hasActiveFilters = filterChips.length > 0;

  if (!athleteEmail) {
    return (
      <div className="app-screen px-4 pt-safe lg:px-0 lg:pt-0">
        <GlassEmptyState title={t('Missing athlete context')} description={t('Sign in again before loading your workout library.')} className="mx-auto max-w-md" />
      </div>
    );
  }

  const describe = (workout: UnifiedWorkoutCard) => {
    const status = fallbackStatus(workout);
    const showMetrics = hasActualMetrics(workout);
    const distanceKm = (workout.distanceMeters ?? 0) / 1000;
    const pace = showMetrics ? formatAvgPace(workout.avgPace) : '';
    return {
      status,
      showMetrics,
      distanceText: showMetrics && distanceKm > 0 ? `${formatDistanceValue(distanceKm)} ${t('km')}` : '',
      paceText: pace && pace !== EMPTY_METRIC ? pace : '',
      canCompare: workout.status === 'completed' && Boolean(workout.activityId),
      canOpen: Boolean((workout.status === 'completed' && workout.activityId) || workout.assignedWorkoutId),
    };
  };

  const renderRow = (workout: UnifiedWorkoutCard) => {
    const info = describe(workout);
    const isSelected = Boolean(workout.activityId) && selectedWorkoutIds.includes(workout.activityId!);
    const planNote = info.status === 'missed' || info.status === 'planned' ? workout.targetSummary : '';
    const pressHandlers = longPress(workout.activityId ?? '', info.canCompare && !selectMode);
    return (
      <li
        key={workout.id}
        data-origin={workout.origin}
        data-selected={isSelected ? 'true' : undefined}
        className={`min-w-0 touch-manipulation select-none rounded-[var(--g-r-md)] [-webkit-touch-callout:none] ${isSelected ? 'bg-[var(--g-accent)]/12 ring-1 ring-[var(--g-accent)]' : ''}`}
        {...pressHandlers}
      >
        <WorkoutRow
          status={info.status}
          name={workout.title}
          distanceText={info.distanceText}
          paceText={info.paceText}
          metaFirst
          meta={[formatRowDay(getWorkoutDayKey(workout), false), planNote].filter(Boolean).join(' · ')}
          onClick={() => {
            if (selectMode) {
              if (info.canCompare) toggleCompare(workout.activityId!);
              return;
            }
            handleOpenWorkout(workout);
          }}
          trailing={selectMode && info.canCompare && workout.activityId ? (
            <button
              type="button"
              className={`g-icon-btn ${isSelected ? 'g-btn-accent' : ''}`}
              disabled={!isSelected && selectedWorkoutIds.length >= MAX_COMPARE_SELECTION}
              aria-pressed={isSelected}
              aria-label={isSelected ? t('Selected for compare') : t('Select for compare')}
              onClick={() => toggleCompare(workout.activityId!)}
            >
              {isSelected ? <Check className="h-4 w-4" aria-hidden="true" /> : <span aria-hidden="true" className="h-4 w-4 rounded-full border border-[var(--g-muted)]" />}
            </button>
          ) : undefined}
        />
      </li>
    );
  };

  // Embedded history row: date | name with "km · pace" | the empty status circle. No card, no tags.
  const renderQuietRow = (workout: UnifiedWorkoutCard) => {
    const info = describe(workout);
    const dayKey = getWorkoutDayKey(workout);
    const date = new Date(`${dayKey}T12:00:00`);
    // History holds only completed runs, so a run that was not on the plan is still a done one (✓).
    const kind = info.status === 'unplanned' ? 'done' : nodeKindFromStatus(info.status);
    const isSelected = Boolean(workout.activityId) && selectedWorkoutIds.includes(workout.activityId!);
    const seconds = info.showMetrics && (workout.durationSeconds ?? 0) > 0 ? workout.durationSeconds! : null;
    const hr = workout.avgHr && workout.avgHr > 0 ? Math.round(workout.avgHr) : null;
    const facts = [info.distanceText, info.paceText, seconds ? formatDuration(seconds) : '', hr ? `${hr} ${t('bpm (short)')}` : ''].filter(Boolean).join(' · ');
    return (
      <li
        key={workout.id}
        data-origin={workout.origin}
        data-selected={isSelected ? 'true' : undefined}
        className="min-w-0 touch-manipulation select-none [-webkit-touch-callout:none]"
        {...longPress(workout.activityId ?? '', info.canCompare && !selectMode)}
      >
        <button
          type="button"
          className="g-lr"
          aria-pressed={selectMode ? isSelected : undefined}
          data-testid="history-row"
          onClick={() => {
            if (selectMode) {
              if (info.canCompare) toggleCompare(workout.activityId!);
              return;
            }
            handleOpenWorkout(workout);
          }}
        >
          <span className="g-lr-date">
            <b>{date.getDate()}</b>
            <span>{date.toLocaleDateString(getLocale(), { weekday: 'short' })}</span>
          </span>
          <span className="g-lr-name">
            <b>{workout.title || t('Run')}</b>
            {facts ? <span dir="auto">{facts}</span> : null}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {workout.reviewed && !selectMode ? <ReviewedMark /> : null}
            {selectMode && info.canCompare
              ? <StatusNode kind={isSelected ? 'done' : 'planned'} label={isSelected ? t('Selected for compare') : t('Select for compare')} />
              : <StatusNode kind={kind} label={nodeLabel(kind)} />}
          </span>
        </button>
      </li>
    );
  };
  const historyMonths = embedded
    ? groupByMonth(filteredWorkouts, getWorkoutDayKey, (workout) => (hasActualMetrics(workout) ? (workout.distanceMeters ?? 0) / 1000 : 0))
    : [];
  // One text for a month's totals on both sides: the phone's month header and the computer table's group row.
  const monthSummaryText = (group: { items: readonly unknown[]; km: number }) => [
    tn(group.items.length, '{count} run', '{count} runs'),
    group.km > 0 ? `${Math.round(group.km * 10) / 10} ${t('km')}` : '',
  ].filter(Boolean).join(' · ');
  const monthHeads: Record<string, WorkoutMonthHead> = Object.fromEntries(historyMonths.map((group) => [
    group.monthKey,
    { label: getMonthLabel(new Date(`${group.monthKey}-01T12:00:00`)), summary: monthSummaryText(group) },
  ]));

  const statusOrder: Record<ExecutionStatus, number> = { completed: 0, partial: 1, missed: 2, planned: 3, unplanned: 4, cancelled: 5 };
  const tableRows = filteredWorkouts.map((workout) => {
    const info = describe(workout);
    const dayKey = getWorkoutDayKey(workout);
    const hr = workout.avgHr && workout.avgHr > 0 ? Math.round(workout.avgHr) : null;
    const seconds = info.showMetrics && (workout.durationSeconds ?? 0) > 0 ? workout.durationSeconds! : null;
    const sortValues: Record<WorkoutSortKey, number | string | null> = {
      date: `${dayKey}${workout.startTimeUtc ?? ''}`,
      name: workout.title || '',
      distance: info.showMetrics && (workout.distanceMeters ?? 0) > 0 ? workout.distanceMeters : null,
      duration: seconds,
      pace: info.showMetrics ? paceSecondsPerKm(workout.distanceMeters, workout.durationSeconds) : null,
      hr,
      status: statusOrder[info.status],
    };
    const row: WorkoutTableRow = {
      id: workout.id,
      activityId: workout.activityId,
      name: workout.title,
      status: info.status,
      dayLabel: formatRowDay(dayKey),
      distanceText: info.distanceText,
      durationText: seconds ? formatDuration(seconds) : '',
      paceText: info.paceText,
      hrText: hr ? String(hr) : '',
      canOpen: info.canOpen,
      canCompare: info.canCompare,
      reviewed: workout.reviewed,
      monthKey: dayKey.slice(0, 7),
    };
    return { row, card: workout, sortValues };
  });
  const sortedTableRows = sortWorkoutRows(tableRows, sort, (item, key) => item.sortValues[key]);
  const cardByRowId = new Map(tableRows.map((item) => [item.row.id, item.card]));

  // One sort for both sides: the computer's column headers and this chip use the same keys and the same function.
  const SORT_CHIP_KEYS: ReadonlyArray<{ key: WorkoutSortKey; label: string }> = [
    { key: 'date', label: 'Date' },
    { key: 'distance', label: 'Distance' },
    { key: 'duration', label: 'Duration' },
    { key: 'pace', label: 'Avg pace' },
    { key: 'hr', label: 'Heart rate' },
  ];
  const sortChipLabel = SORT_CHIP_KEYS.find((option) => option.key === sort.key)?.label ?? 'Date';
  const sortMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="g-chip g-chip-sm g-glass" aria-label={t('Sort: {sort}', { sort: t(sortChipLabel) })} data-testid="workouts-sort">
          <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
          {t(sortChipLabel)}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6} className="z-[60] min-w-48">
        <DropdownMenuLabel>{t('Sort')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sort.key} onValueChange={(value) => setSort((current) => (current.key === value ? current : nextWorkoutSort(current, value as WorkoutSortKey)))}>
          {SORT_CHIP_KEYS.map((option) => (
            <DropdownMenuRadioItem key={option.key} value={option.key}>{t(option.label)}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-11 cursor-pointer" onSelect={() => setSort((current) => ({ ...current, dir: current.dir === 'asc' ? 'desc' : 'asc' }))} data-testid="workouts-sort-reverse">
          {sort.dir === 'asc' ? <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />}
          {t('Reverse order')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const selectionBar = selectMode ? (
    <div className="g-glass sticky bottom-28 z-10 flex items-center justify-between gap-3 rounded-full py-2 ps-5 pe-2 lg:bottom-4" role="region" aria-label={t('Comparison selection')}>
      <span className="g-small min-w-0 truncate">
        <strong className="g-num">{t('{count} selected', { count: selectedWorkoutIds.length })}</strong> <span className="g-muted">{t('of {max}', { max: MAX_COMPARE_SELECTION })}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <button type="button" className="g-btn" onClick={() => updateUrl({ selection: null })}>{t('Cancel')}</button>
        <button type="button" onClick={handleGoToCompare} className="g-btn g-btn-accent" disabled={selectedWorkoutIds.length < 1}>
          {t('Compare ({count})', { count: selectedWorkoutIds.length })}
          <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
        </button>
      </span>
    </div>
  ) : null;

  const loadEarlierBlock = (
    <div className="flex flex-col items-stretch gap-2">
      {emptyWindow ? (
        <p className="g-small g-muted m-0 text-center" role="status">
          {t('Nothing between {from} and {to}.', { from: formatFeedDay(emptyWindow.from, todayKey), to: formatFeedDay(emptyWindow.to, todayKey) })}
        </p>
      ) : null}
      {earlierError ? <p className="g-small m-0 text-center text-missed" role="alert">{t('Could not load earlier weeks.')} {earlierError}</p> : null}
      <button
        type="button"
        className="g-btn g-btn-block"
        onClick={() => void loadEarlierWindow(getEarlierFeedWindow(loadedFrom))}
        disabled={loadingEarlier}
        aria-busy={loadingEarlier}
      >
        {loadingEarlier ? t('Loading earlier weeks…') : t('Load earlier weeks')}
      </button>
    </div>
  );

  const summaryText = rangeSummary.runs > 0
    ? [
      tn(rangeSummary.runs, '{count} run', '{count} runs'),
      `${formatDistanceValue(rangeSummary.distanceKm)} ${t('km')}`,
      rangeSummary.durationSeconds > 0 ? formatHoursMinutes(rangeSummary.durationSeconds) : '',
    ].filter(Boolean).join(' · ')
    : tn(shownCount, '{count} workout', '{count} workouts');

  return (
    <div
      className={embedded
        ? 'flex min-w-0 flex-col gap-[var(--g-space-section)]'
        : 'app-screen g-page-stack flex min-w-0 flex-col px-4 pb-6 pt-safe lg:px-0 lg:pb-2 lg:pt-0'}
      data-testid={embedded ? 'workouts-history' : undefined}
    >
      {embedded ? null : <PageHeader title={t('Workouts')} />}

      {/* Search and the one Filter button stay in reach while the list scrolls. */}
      <div
        className={embedded
          ? 'flex min-w-0 flex-col gap-3'
          : 'sticky top-[calc(env(safe-area-inset-top)+4rem)] z-20 -mx-4 flex min-w-0 flex-col gap-3 border-b border-[var(--g-hair)] bg-[rgba(15,14,19,0.86)] px-4 py-3 backdrop-blur-md lg:top-0 lg:mx-0 lg:rounded-[var(--g-r-md)] lg:border lg:px-3'}
        data-workouts-filters
      >
        <div className="flex min-w-0 items-center gap-2">
          <label className="g-search min-w-0 flex-1 lg:max-w-md">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t('Search a run or a workout')}</span>
            <input
              type="search"
              placeholder={t('Search a run or a workout')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>
          <button type="button" className="g-btn shrink-0" onClick={() => setFilterOpen(true)} aria-haspopup="dialog" data-testid="workouts-filter-button">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            {filterCount > 0 ? t('Filter · {count}', { count: filterCount }) : t('Filter')}
          </button>
        </div>
        {hasActiveFilters ? (
          <ul className="m-0 flex min-w-0 list-none flex-wrap items-center gap-2 p-0" aria-label={t('Active filters')} data-testid="active-filters">
            {filterChips.map((chip) => (
              <li key={chip.key}>
                <button type="button" className="g-chip g-chip-sm g-filter-chip gap-1.5" onClick={chip.remove} aria-label={t('Remove filter {label}', { label: chip.label })}>
                  {chip.label}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
            {filterChips.length > 1 ? (
              <li><button type="button" onClick={clearFilters} className="g-link t-small">{t('Clear all filters')}</button></li>
            ) : null}
          </ul>
        ) : null}
      </div>

      <WorkoutsFilterSheet
        open={filterOpen}
        onOpenChange={setFilterOpen}
        today={today}
        value={{ range: rangePreset, from: urlState.from, to: urlState.to, kinds, tab, distance }}
        onApply={applyFilters}
        showStatus={!embedded}
      />

      <div className="flex min-w-0 flex-col gap-4">
        {loading ? (
          <GlassLoadingState label={t('Loading workouts...')} />
        ) : error ? (
          <GlassEmptyState
            title={t('Could not load workouts')}
            description={error}
            action={<button type="button" className="g-btn" onClick={() => setReloadToken((value) => value + 1)}>{t('Retry')}</button>}
          />
        ) : shownCount === 0 ? (
          <>
            <GlassEmptyState
              title={t('No workouts to show yet.')}
              description={hasActiveFilters
                ? t('Try adjusting your search, status or date filters, or load earlier weeks.')
                : t('Workouts sent by your coach and completed Garmin activities will appear here.')}
              action={hasActiveFilters ? <button type="button" className="g-btn" onClick={clearFilters}>{t('Clear all filters')}</button> : undefined}
            />
            {loadEarlierBlock}
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-col gap-1">
              <p className="t-body g-num m-0 font-semibold" data-testid="workouts-summary" role="status">{summaryText}</p>
              {!selectMode ? <p className="g-small g-muted m-0 lg:hidden">{t('Long press a run to select runs for comparison.')}</p> : null}
            </div>

            {embedded ? (
              <div className="flex min-w-0 flex-col lg:hidden" data-testid="workouts-months">
                <div className="flex min-w-0 items-center gap-2 pb-2">{sortMenu}</div>
                {sort.key !== 'date' || sort.dir !== 'desc' ? (
                  <ul className="g-lr-weekrows m-0 list-none p-0" aria-label={t('Workouts')} data-testid="workouts-sorted">
                    {sortedTableRows.map((item) => renderQuietRow(item.card))}
                  </ul>
                ) : null}
                {(sort.key === 'date' && sort.dir === 'desc' ? historyMonths : []).map((group) => (
                  <section
                    key={group.monthKey}
                    aria-label={getMonthLabel(new Date(`${group.monthKey}-01T12:00:00`))}
                    className="min-w-0"
                    style={{ '--mc': monthAccent(group.monthKey) } as CSSProperties}
                  >
                    <h2 className="g-lr-month">
                      <b>{getMonthLabel(new Date(`${group.monthKey}-01T12:00:00`))}</b>
                      <span className="g-num">{monthSummaryText(group)}</span>
                    </h2>
                    {group.weeks.map((week) => (
                      <div key={week.weekStart} className="min-w-0">
                        <h3 className="g-lr-week">
                          <span>
                            {week.weekStart === thisWeekStart ? <><b>{t('This week')}</b> · </> : null}
                            {formatWeekRange(week.weekStart, todayKey)}
                            {week.km > 0 ? <> · <span className="g-num">{Math.round(week.km * 10) / 10}</span> {t('km')}</> : null}
                          </span>
                        </h3>
                        <ul className="g-lr-weekrows m-0 list-none p-0" aria-label={t('Workouts')}>
                          {week.items.map(renderQuietRow)}
                        </ul>
                      </div>
                    ))}
                  </section>
                ))}
              </div>
            ) : (
            <div className="flex min-w-0 flex-col gap-4 lg:hidden" data-testid="workouts-weeks">
              {historyWeeks.map((week) => (
                <section key={week.weekStart} aria-label={week.header} className="flex min-w-0 flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3 px-1">
                    <h2 className="g-label m-0">
                      {week.weekStart === thisWeekStart ? `${t('This week')} · ` : ''}{formatWeekRange(week.weekStart, todayKey)}
                    </h2>
                    {week.summary.runs > 0 ? <span className="g-small g-muted g-num">{formatDistanceValue(week.summary.distanceKm)} {t('km')}</span> : null}
                  </div>
                  <GlassCard padding="sm" className="min-w-0">
                    <ul className="g-list m-0 list-none p-0" aria-label={t('Workouts')}>
                      {week.rows.map(renderRow)}
                    </ul>
                  </GlassCard>
                </section>
              ))}
            </div>
            )}

            <GlassCard padding="none" className="hidden min-w-0 lg:block" data-testid="workouts-desktop">
              <WorkoutsTable
                rows={sortedTableRows.map((item) => item.row)}
                sort={sort}
                onSort={(key) => setSort((current) => nextWorkoutSort(current, key))}
                selectMode={selectMode}
                selectedIds={selectedWorkoutIds}
                maxSelection={MAX_COMPARE_SELECTION}
                onOpen={(row) => { const card = cardByRowId.get(row.id); if (card) handleOpenWorkout(card); }}
                onToggle={(row) => (selectMode ? toggleCompare(row.activityId!) : updateUrl({ selection: [row.activityId!] }))}
                showStatus={!embedded}
                monthHeads={embedded ? monthHeads : undefined}
              />
            </GlassCard>
            {loadEarlierBlock}
          </>
        )}
        {selectionBar}
      </div>
    </div>
  );
}
