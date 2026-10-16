import { ArrowRight, Check, ChevronDown, ChevronUp, Plus, Search, X } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DateRangeFields } from '../components/DateRangeFields';
import type { AssignedWorkout } from '../api/planning-contracts';
import { getAthletePlannedWorkoutDetail } from '../api/coach';
import { AssignedWorkoutInlineDetails } from '../components/planning/AssignedWorkoutPresentation';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { fetchAthleteWorkouts, fetchWorkouts } from '../api/runcompare';
import { toApiError } from '../api/client';
import { readExecutionStatus, type ExecutionStatus } from '../api/execution-status';
import {
  ChipDock,
  GlassCard,
  GlassEmptyState,
  GlassLoadingState,
  PageHeader,
  SegmentedControl,
  StatTile,
  StatusBadge,
  ToneBadge,
} from '../components/glass';
import { formatWorkoutOverviewRunPace } from '../components/workouts/workout-overview-metrics';
import { AVG_PACE_LABEL, RUN_PACE_LABEL, formatAvgPace } from '../utils/paceMetrics';
import { useSession } from '../session-provider';
import { EMPTY_METRIC, formatDistanceValue, formatDuration, formatPace } from '../utils/formatters';
import type { UnifiedWorkoutCardPreview } from './workoutCardTypes';
import { withBackNavigation } from '../navigation/backNavigation';
import {
  getAthleteWorkoutOrigin,
  getRunOrigin,
  getRunOriginLabel,
  isRunningWorkoutSummary,
  mergeRunningActivities,
} from '../utils/runningActivities';
import { getComplianceScorePercent, getStatusBadgeDetail, scoreToPercent } from '../utils/workoutCompliance';
import { assignCompareColorSlots, getCompareColor } from '../utils/compareColors';
import {
  WORKOUTS_TABS,
  getRangePresetLabel,
  getRangeSummaryTitle,
  getWorkoutDayKey,
  resolveRangePreset,
  summarizeWorkoutsRange,
  type WorkoutsRangePreset,
  type WorkoutsTab,
} from '../utils/workoutsList';
import { toLocalDayKey } from '../utils/weeklySummary';
import { buildCompareHref, withCurrentSearch } from '../utils/urlState';
import {
  MAX_COMPARE_SELECTION,
  readWorkoutsUrlState,
  toggleCompareSelection,
  writeWorkoutsUrlState,
  type WorkoutsUrlState,
} from '../utils/workoutsUrlState';
import {
  buildHistoryWeeks,
  filterFeedCards,
  formatFeedDay,
  getCoverageGap,
  getEarlierFeedWindow,
  getFeedStatusBarClass,
  getFeedStatusLabel,
  getLoadedWeeksTitle,
  getUpcomingEnd,
  isWindowEmpty,
  mergeAthleteWorkoutItems,
  mergeRunSummaries,
  resolveInitialFeedFrom,
  splitFeed,
  toFeedRequestRange,
  type DayWindow,
} from '../utils/workoutsFeed';
import { getLocale, getTimeLocale, t, tn } from '../i18n/i18n.ts';

const RANGE_PRESETS: WorkoutsRangePreset[] = ['all', 'week', 'month', 'last-month', '90d', 'custom'];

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
    }),
    toCompletedCard,
  );
}

function formatListDay(dayKey: string) {
  const match = dayKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dayKey;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString(getLocale(), { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
}

function formatStartTime(startTimeUtc: string | null | undefined) {
  if (!startTimeUtc) return '';
  const parsed = new Date(startTimeUtc);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString(getTimeLocale(), { hour: '2-digit', minute: '2-digit' });
}

function describeWorkoutContext(workout: UnifiedWorkoutCard, status: ExecutionStatus | null) {
  // A free run says so in its status word; no extra "no plan" note that reads like a problem.
  if (status === 'unplanned') return '';
  if (status === 'missed') return t('no matching run synced');
  if (workout.assignedWorkoutId) return t('planned by your coach');
  return '';
}

function hasActualMetrics(workout: UnifiedWorkoutCard) {
  return workout.status === 'completed' && Boolean(workout.activityId);
}

type FeedLoad = { items: AthleteWorkoutListItemDto[]; runs: WorkoutSummaryListItemDto[] };

function readRestoredLoadedFrom(state: unknown): unknown {
  return state && typeof state === 'object' && 'workoutsLoadedFrom' in state
    ? (state as { workoutsLoadedFrom?: unknown }).workoutsLoadedFrom
    : undefined;
}

export function Workouts() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { athleteEmail, authContext } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const clubId = authContext?.club?.clubId?.trim() || '';
  const urlState = readWorkoutsUrlState(searchParams);
  const tab: WorkoutsTab = isAthlete ? urlState.tab : 'all';
  const searchQuery = urlState.query;
  const rangePreset: WorkoutsRangePreset = urlState.range;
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
  const [expandedWorkoutIds, setExpandedWorkoutIds] = useState<Set<string>>(() => new Set());
  const [plannedDetails, setPlannedDetails] = useState<Record<string, AssignedWorkout>>({});
  const [detailLoadingIds, setDetailLoadingIds] = useState<Set<string>>(() => new Set());
  const [detailErrorIds, setDetailErrorIds] = useState<Set<string>>(() => new Set());

  // Filters, the tab and Select mode live in the URL (replace, so they never add history entries);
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
    setExpandedWorkoutIds(new Set());
    setPlannedDetails({});
    setDetailLoadingIds(new Set());
    setDetailErrorIds(new Set());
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
        // One window: the loaded weeks through the next 7 days. Tabs and search filter it on the client.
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

  const filteredWorkouts = useMemo(
    () => filterFeedCards(cards, { tab, query: searchQuery, range: activeRange, todayKey, loadedFrom }),
    [activeRange, cards, loadedFrom, searchQuery, tab, todayKey],
  );
  const feed = useMemo(() => splitFeed(filteredWorkouts, todayKey), [filteredWorkouts, todayKey]);
  const loadedCards = useMemo(
    () => filterFeedCards(cards, { tab: 'all', query: '', range: { start: '', end: '' }, todayKey, loadedFrom }),
    [cards, loadedFrom, todayKey],
  );
  const historyWeeks = useMemo(() => buildHistoryWeeks(feed.history, loadedCards, todayKey), [feed.history, loadedCards, todayKey]);
  const shownCount = feed.upcoming.length + feed.history.length;

  const selectedWorkouts = selectedWorkoutIds
    .map((id) => cards.find((workout) => workout.activityId === id))
    .filter(Boolean) as UnifiedWorkoutCard[];
  // Same colours, in pick order, as the Compare screen gives these runs when it opens.
  const compareColorSlots = assignCompareColorSlots(selectedWorkoutIds);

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

  const setTab = (next: WorkoutsTab) => updateUrl({ tab: next });
  const setSearchQuery = (next: string) => updateUrl({ query: next });
  const setRangePreset = (next: WorkoutsRangePreset) => updateUrl({ range: next, from: '', to: '' });
  const setCustomRange = (from: string, to: string) => updateUrl({ range: 'custom', from, to });

  const clearFilters = () => {
    updateUrl({ query: '', range: 'all', from: '', to: '' });
  };

  const handleGoToCompare = () => {
    // Compare reads ?ids=; the state copy covers the transition until every Compare build reads the URL.
    navigate(buildCompareHref(selectedWorkoutIds), { state: { selectedWorkoutIds } });
  };

  // Back from a run or a plan returns here with the tab, search, range and selection intact.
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

  const handleOpenPlannedVsActual = (workout: UnifiedWorkoutCard) => {
    if (!workout.activityId) return;
    navigate(`/workout/${workout.activityId}`, {
      state: withBackNavigation({
        workoutTitle: workout.title,
        comparisonAvailable: workout.comparisonAvailable,
        plannedWorkoutKey: workout.plannedWorkoutKey,
        focusPlannedVsActual: true,
      }, withCurrentSearch({ to: '/workouts', label: t('Workouts') }, location.search)),
    });
  };

  const toggleWorkoutDetails = async (workout: UnifiedWorkoutCard) => {
    if (expandedWorkoutIds.has(workout.id)) {
      setExpandedWorkoutIds((current) => {
        const next = new Set(current);
        next.delete(workout.id);
        return next;
      });
      return;
    }

    setExpandedWorkoutIds((current) => new Set(current).add(workout.id));
    if (workout.origin === 'garmin' || plannedDetails[workout.id] || detailLoadingIds.has(workout.id)) return;

    if (!workout.assignedWorkoutId || !clubId || !athleteEmail) {
      setDetailErrorIds((current) => new Set(current).add(workout.id));
      return;
    }

    setDetailLoadingIds((current) => new Set(current).add(workout.id));
    setDetailErrorIds((current) => {
      const next = new Set(current);
      next.delete(workout.id);
      return next;
    });
    try {
      const details = await getAthletePlannedWorkoutDetail(workout.assignedWorkoutId, { clubId, athleteEmail });
      setPlannedDetails((current) => ({ ...current, [workout.id]: details }));
    } catch {
      setDetailErrorIds((current) => new Set(current).add(workout.id));
    } finally {
      setDetailLoadingIds((current) => {
        const next = new Set(current);
        next.delete(workout.id);
        return next;
      });
    }
  };

  const hasActiveFilters = Boolean(searchQuery || rangePreset !== 'all' || urlState.from || urlState.to);

  if (!athleteEmail) {
    return (
      <div className="app-screen px-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:px-0 lg:pt-0">
        <GlassEmptyState title={t('Missing athlete context')} description={t('Sign in again before loading your workout library.')} className="mx-auto max-w-md" />
      </div>
    );
  }

  const renderExpandedDetails = (workout: UnifiedWorkoutCard) => {
    if (workout.origin === 'garmin') {
      return <p className="g-small g-sub m-0">{t('No planned workout details. This run was imported from Garmin.')}</p>;
    }
    if (detailLoadingIds.has(workout.id)) {
      return <p className="g-small g-muted m-0" role="status">{t('Loading workout details…')}</p>;
    }
    if (detailErrorIds.has(workout.id)) {
      return <p className="g-small m-0 text-missed">{t('Could not load workout details. Please try again.')}</p>;
    }
    const details = plannedDetails[workout.id];
    return details ? <AssignedWorkoutInlineDetails workout={details} /> : null;
  };

  const renderStatusBadge = (workout: UnifiedWorkoutCard) => {
    const status = readExecutionStatus(workout);
    if (status) {
      return <StatusBadge status={status} label={getFeedStatusLabel(status, getStatusBadgeDetail(status, workout.compliance))} />;
    }
    // Older responses without executionStatus: keep the previous origin / lifecycle label.
    return <ToneBadge tone="neutral">{workout.origin === 'garmin' ? getRunOriginLabel(workout.origin) : workout.status === 'completed' ? t('Completed') : t('Scheduled')}</ToneBadge>;
  };

  const renderRow = (workout: UnifiedWorkoutCard) => {
    const status = readExecutionStatus(workout);
    const canCompare = workout.status === 'completed' && Boolean(workout.activityId);
    const isSelected = Boolean(workout.activityId) && selectedWorkoutIds.includes(workout.activityId!);
    const expanded = expandedWorkoutIds.has(workout.id);
    const canOpen = Boolean((workout.status === 'completed' && workout.activityId) || workout.assignedWorkoutId);
    const showMetrics = hasActualMetrics(workout);
    // Metric columns show recorded values only; planned estimates stay in the expanded plan.
    const distance = showMetrics && (workout.distanceMeters ?? 0) > 0 ? formatDistanceValue((workout.distanceMeters ?? 0) / 1000) : EMPTY_METRIC;
    // The row shows Avg pace, like Home; Run pace (run steps only) joins it in the expanded view.
    const pace = showMetrics ? formatAvgPace(workout.avgPace) : EMPTY_METRIC;
    const runPace = formatWorkoutOverviewRunPace({ hasActualMetrics: showMetrics, actualRunAvgPaceSecondsPerKm: workout.actualRunAvgPaceSecondsPerKm });
    const duration = showMetrics && (workout.durationSeconds ?? 0) > 0 ? formatDuration(workout.durationSeconds) : EMPTY_METRIC;
    const metaParts = [formatListDay(getWorkoutDayKey(workout)), formatStartTime(workout.startTimeUtc), describeWorkoutContext(workout, status)].filter(Boolean);
    const detailsId = `workout-details-${workout.id}`;
    // In Select mode a tap on a run picks it; anything else stays put.
    const pickInstead = selectMode && canCompare;

    return (
      <li
        key={workout.id}
        className={`g-glass g-card g-pad-sm flex min-w-0 flex-col gap-3 ${isSelected ? 'ring-1 ring-[var(--g-accent)]' : ''}`}
        data-origin={workout.origin}
      >
        <div className="flex min-w-0 items-stretch gap-3 lg:items-center">
          <span aria-hidden="true" data-status-bar className={`w-1 shrink-0 self-stretch rounded-full ${getFeedStatusBarClass(status)}`} />
          <button
            type="button"
            className="flex min-h-11 min-w-0 flex-1 flex-col gap-1.5 rounded-[var(--g-r-md)] bg-transparent p-1 text-start text-inherit lg:flex-row lg:items-center lg:gap-4"
            onClick={() => (pickInstead ? toggleCompare(workout.activityId!) : handleOpenWorkout(workout))}
            disabled={selectMode ? !canCompare : !canOpen}
            aria-pressed={pickInstead ? isSelected : undefined}
            aria-label={pickInstead ? (isSelected ? t('Unselect {title}', { title: workout.title || t('run') }) : t('Select {title}', { title: workout.title || t('run') })) : t('Open {title}', { title: workout.title || t('workout') })}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex min-w-0 items-center justify-between gap-2 lg:hidden">
                <span className="g-small g-muted truncate">{metaParts.join(' · ')}</span>
                <span className="shrink-0">{renderStatusBadge(workout)}</span>
              </span>
              <span className="g-h3 truncate">{workout.title || t('Workout')}</span>
              <span className="g-small g-muted hidden truncate lg:block">{metaParts.join(' · ')}</span>
              <span className="g-small g-sub g-num truncate lg:hidden">
                {status === 'missed' || status === 'planned' ? (workout.targetSummary || (status === 'missed' ? t('No matching activity synced') : t('Planned workout'))) : [distance !== EMPTY_METRIC ? `${distance} ${t('km')}` : '', pace !== EMPTY_METRIC ? pace : '', duration !== EMPTY_METRIC ? duration : ''].filter(Boolean).join(' · ') || EMPTY_METRIC}
              </span>
            </span>
            <span className="hidden shrink-0 lg:block">{renderStatusBadge(workout)}</span>
            <span className="g-num hidden w-20 shrink-0 text-end text-sm lg:block">{distance === EMPTY_METRIC ? distance : `${distance} ${t('km')}`}</span>
            <span className="g-num hidden w-24 shrink-0 text-end text-sm lg:block">{pace}</span>
            <span className="g-num g-muted hidden w-16 shrink-0 text-end text-sm lg:block">{duration}</span>
          </button>
          <div className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              className="g-icon-btn"
              aria-label={expanded ? t('Collapse workout details') : t('Expand workout details')}
              aria-expanded={expanded}
              aria-controls={detailsId}
              onClick={(event) => {
                event.stopPropagation();
                void toggleWorkoutDetails(workout);
              }}
            >
              {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
            </button>
            {selectMode ? (
              canCompare && workout.activityId ? (
                <button
                  type="button"
                  className={`g-icon-btn ${isSelected ? 'g-btn-accent' : ''}`}
                  disabled={!isSelected && selectedWorkoutIds.length >= MAX_COMPARE_SELECTION}
                  aria-pressed={isSelected}
                  aria-label={isSelected ? t('Selected for compare') : t('Select for compare')}
                  title={isSelected ? t('Selected for compare') : t('Select for compare')}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleCompare(workout.activityId!);
                  }}
                >
                  {isSelected ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                </button>
              ) : (
                <span aria-hidden="true" data-workout-action-placeholder className="h-11 w-11 shrink-0" />
              )
            ) : null}
          </div>
        </div>
        {expanded ? (
          <div id={detailsId} className="flex min-w-0 flex-col gap-4 border-t border-[var(--g-hair)] px-1 pt-3">
            {showMetrics ? (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <StatTile variant="none" size="sm" label={t('Avg HR')} value={workout.avgHr && workout.avgHr > 0 ? Math.round(workout.avgHr) : EMPTY_METRIC} unit={workout.avgHr && workout.avgHr > 0 ? ` ${t('bpm')}` : undefined} />
                <StatTile variant="none" size="sm" label={t(AVG_PACE_LABEL)} value={pace} />
                {runPace !== EMPTY_METRIC ? <StatTile variant="none" size="sm" label={t(RUN_PACE_LABEL)} value={runPace} /> : null}
                <StatTile variant="none" size="sm" label={t('Duration')} value={duration} />
                {workout.complianceScorePercent != null ? (
                  <StatTile variant="none" size="sm" label={t('Vs plan')} value={`${workout.complianceScorePercent}%`} tone="accent" />
                ) : null}
              </div>
            ) : null}
            {renderExpandedDetails(workout)}
            {showMetrics && workout.activityId ? (
              <div className="flex flex-wrap gap-2">
                <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => handleOpenPlannedVsActual(workout)}>
                  {workout.assignedWorkoutId ? t('Planned vs actual') : t('Workout details')}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </li>
    );
  };

  const selectionCard = selectMode && selectedWorkoutIds.length > 0 ? (
    <GlassCard as="section" aria-labelledby="compare-selection-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="compare-selection-heading" className="g-label m-0">{t('Selected for comparison')}</h2>
        <span className="g-small g-muted g-num">{t('{count} of {max}', { count: selectedWorkoutIds.length, max: MAX_COMPARE_SELECTION })}</span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {selectedWorkouts.map((workout) => {
          const color = getCompareColor(compareColorSlots, workout.activityId!);
          return (
            <li key={workout.activityId} className="flex min-w-0 items-center gap-2.5">
              <span className={`g-dot ${color.dashed ? 'ring-1 ring-white/60' : ''}`} aria-hidden="true" style={{ background: color.color }} />
              <span className="min-w-0 flex-1 truncate text-sm">{workout.title} · {formatListDay(getWorkoutDayKey(workout))}</span>
              <button
                type="button"
                onClick={() => toggleCompare(workout.activityId!)}
                className="g-icon-btn"
                aria-label={t('Remove {title} from comparison', { title: workout.title })}
              >
                <X aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </GlassCard>
  ) : null;

  const summaryTitle = rangePreset === 'all' ? getLoadedWeeksTitle(loadedFrom, todayKey) : getRangeSummaryTitle(rangePreset, today);
  const summaryCard = (
    <GlassCard as="section" aria-labelledby="range-summary-heading" className="flex flex-col gap-4">
      <h2 id="range-summary-heading" className="g-label m-0">{summaryTitle}</h2>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        <StatTile variant="none" label={t('Distance')} value={formatDistanceValue(rangeSummary.distanceKm)} unit={` ${t('km')}`} />
        <StatTile variant="none" label={t('Runs')} value={rangeSummary.runs} />
        <StatTile variant="none" label={t('Duration')} value={formatDuration(rangeSummary.durationSeconds)} />
        <StatTile variant="none" label={t(AVG_PACE_LABEL)} value={formatPace(rangeSummary.avgPaceSecondsPerKm)} />
        {rangeSummary.planDonePercent != null ? (
          <StatTile variant="none" label={t('Plan done')} value={`${rangeSummary.planDonePercent}%`} tone="accent" />
        ) : null}
      </div>
    </GlassCard>
  );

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

  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      <PageHeader
        title={t('Workouts')}
        subtitle={loading ? t('Loading…') : tn(shownCount, '{count} workout', '{count} workouts')}
        actions={isAthlete ? (
          <SegmentedControl
            ariaLabel={t('Workout status')}
            value={tab}
            onChange={setTab}
            options={WORKOUTS_TABS.map((item) => ({ value: item.value, label: t(item.label) }))}
          />
        ) : null}
      />

      {/* Search and filters stay in reach while the feed scrolls. */}
      <div
        className="sticky top-[calc(env(safe-area-inset-top)+4rem)] z-20 -mx-4 flex min-w-0 flex-col gap-3 border-b border-[var(--g-hair)] bg-[rgba(15,14,19,0.86)] px-4 py-3 backdrop-blur-md lg:top-0 lg:mx-0 lg:rounded-[var(--g-r-md)] lg:border lg:px-3"
        data-workouts-filters
      >
        <div className="flex min-w-0 items-center gap-2">
          <label className="g-search min-w-0 flex-1 lg:max-w-md">
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">{t('Search workouts by title')}</span>
            <input
              type="search"
              placeholder={t('Search workouts by title...')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </label>
          {selectMode ? (
            <button type="button" className="g-btn shrink-0" onClick={() => updateUrl({ selection: null })}>{t('Cancel')}</button>
          ) : (
            <button type="button" className="g-btn shrink-0" onClick={() => updateUrl({ selection: [] })} aria-label={t('Select runs to compare')}>{t('Select')}</button>
          )}
        </div>
        <ChipDock
          ariaLabel={t('Date range')}
          size="sm"
          value={rangePreset}
          onChange={setRangePreset}
          className="max-w-full overflow-x-auto"
          items={RANGE_PRESETS.map((preset) => ({ value: preset, label: getRangePresetLabel(preset, today) }))}
        />
        {rangePreset === 'custom' ? (
          <DateRangeFields
            startDate={urlState.from}
            endDate={urlState.to}
            onStartDateChange={(value) => setCustomRange(value, urlState.to)}
            onEndDateChange={(value) => setCustomRange(urlState.from, value)}
            className="w-full min-w-0 max-w-full lg:max-w-xl"
          />
        ) : null}
        {selectMode ? (
          <p className="g-small g-muted m-0" role="status">
            {selectedWorkoutIds.length === 0 ? t('Tap up to {max} runs to compare.', { max: MAX_COMPARE_SELECTION }) : t('{count} of {max} runs selected.', { count: selectedWorkoutIds.length, max: MAX_COMPARE_SELECTION })}
          </p>
        ) : null}
        {hasActiveFilters ? (
          <button type="button" onClick={clearFilters} className="g-link self-start text-xs">
            {t('Clear all filters')}
          </button>
        ) : null}
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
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
                description={hasActiveFilters || tab !== 'all'
                  ? t('Try adjusting your search, status or date filters, or load earlier weeks.')
                  : t('Workouts sent by your coach and completed Garmin activities will appear here.')}
              />
              {loadEarlierBlock}
            </>
          ) : (
            <>
              <div className="lg:hidden">{summaryCard}</div>
              {feed.upcoming.length > 0 ? (
                <section aria-labelledby="workouts-upcoming-heading" className="flex min-w-0 flex-col gap-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 id="workouts-upcoming-heading" className="g-label m-0">{t('Upcoming · next 7 days')}</h2>
                    <Link to="/calendar" className="g-link inline-flex min-h-11 items-center text-xs">{t('Full calendar')}</Link>
                  </div>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label={t('Upcoming workouts')}>
                    {feed.upcoming.map(renderRow)}
                  </ul>
                </section>
              ) : null}
              <section aria-labelledby="workouts-history-heading" className="flex min-w-0 flex-col gap-4">
                <h2 id="workouts-history-heading" className="g-label m-0">{t('History')}</h2>
                {historyWeeks.length === 0 ? (
                  <p className="g-small g-muted m-0">{t('No past workouts in these weeks.')}</p>
                ) : historyWeeks.map((week) => (
                  <section key={week.weekStart} aria-label={week.header} className="flex min-w-0 flex-col gap-2">
                    <h3 className="g-small g-sub g-num m-0">{week.header}</h3>
                    <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label={t('Workouts')}>
                      {week.rows.map(renderRow)}
                    </ul>
                  </section>
                ))}
                {loadEarlierBlock}
              </section>
            </>
          )}

          {selectMode ? (
            <div className="g-glass sticky bottom-28 z-10 flex items-center justify-between gap-3 rounded-full py-2 ps-5 pe-2 lg:bottom-4" role="region" aria-label={t('Comparison selection')}>
              <span className="g-small min-w-0 truncate">
                <strong className="g-num">{t('{count} selected', { count: selectedWorkoutIds.length })}</strong> <span className="g-muted">{t('of {max}', { max: MAX_COMPARE_SELECTION })}</span>
              </span>
              <button
                type="button"
                onClick={handleGoToCompare}
                className="g-btn g-btn-accent shrink-0"
                disabled={selectedWorkoutIds.length < 1}
              >
                {t('Compare ({count})', { count: selectedWorkoutIds.length })}
                <ArrowRight className="rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        <aside className="hidden min-w-0 flex-col gap-4 lg:flex" aria-label={t('Workout summary')}>
          {selectionCard}
          {summaryCard}
        </aside>
      </div>
    </div>
  );
}
