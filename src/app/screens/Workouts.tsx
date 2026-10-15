import { ArrowRight, Check, ChevronDown, ChevronUp, Plus, Search, X } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { useEffect, useMemo, useState } from 'react';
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
  getActivitySearchFilter,
  getRangePresetLabel,
  getRangeSummaryTitle,
  getWorkoutDayKey,
  getWorkoutsTabFilter,
  isWithinRange,
  parseWorkoutsTab,
  resolveRangePreset,
  summarizeWorkoutsRange,
  type WorkoutsRangePreset,
  type WorkoutsTab,
} from '../utils/workoutsList';

const MAX_COMPARE = 8;

const RANGE_PRESETS: WorkoutsRangePreset[] = ['all', 'week', 'month', 'last-month', '90d', 'custom'];

const LEGEND_STATUSES: ExecutionStatus[] = ['completed', 'partial', 'planned', 'missed', 'unplanned'];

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

function compareDatesDescending(left: string, right: string) {
  const leftValue = Date.parse(left);
  const rightValue = Date.parse(right);

  if (Number.isNaN(leftValue) && Number.isNaN(rightValue)) {
    return 0;
  }

  if (Number.isNaN(leftValue)) {
    return 1;
  }

  if (Number.isNaN(rightValue)) {
    return -1;
  }

  return rightValue - leftValue;
}

function formatListDay(dayKey: string) {
  const match = dayKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dayKey;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).replace(',', '');
}

function formatStartTime(startTimeUtc: string | null | undefined) {
  if (!startTimeUtc) return '';
  const parsed = new Date(startTimeUtc);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function describeWorkoutContext(workout: UnifiedWorkoutCard, status: ExecutionStatus | null) {
  if (status === 'unplanned') return 'no plan attached';
  if (status === 'missed') return 'no matching run synced';
  if (workout.assignedWorkoutId) return 'planned by your coach';
  return '';
}

function hasActualMetrics(workout: UnifiedWorkoutCard) {
  return workout.status === 'completed' && Boolean(workout.activityId);
}

export function Workouts() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { athleteEmail, authContext } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const clubId = authContext?.club?.clubId?.trim() || '';
  const tab: WorkoutsTab = isAthlete ? parseWorkoutsTab(searchParams.get('status')) : 'all';
  const [searchQuery, setSearchQuery] = useState('');
  const [rangePreset, setRangePreset] = useState<WorkoutsRangePreset>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>([]);
  const [workouts, setWorkouts] = useState<UnifiedWorkoutCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [expandedWorkoutIds, setExpandedWorkoutIds] = useState<Set<string>>(() => new Set());
  const [plannedDetails, setPlannedDetails] = useState<Record<string, AssignedWorkout>>({});
  const [detailLoadingIds, setDetailLoadingIds] = useState<Set<string>>(() => new Set());
  const [detailErrorIds, setDetailErrorIds] = useState<Set<string>>(() => new Set());
  const today = useMemo(() => new Date(), []);

  useEffect(() => {
    setWorkouts([]);
    setSelectedWorkoutIds([]);
    setError('');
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
        if (isAthlete) {
          // Status tabs use the backend executionStatus filter. Activity search can only return
          // completed / partial / unplanned runs, so Planned and Missed skip it.
          const activityFilter = getActivitySearchFilter(tab);
          const [response, completedResponse] = await Promise.all([
            fetchAthleteWorkouts({ executionStatus: getWorkoutsTabFilter(tab) }),
            activityFilter.skip
              ? Promise.resolve({ items: [] as WorkoutSummaryListItemDto[] })
              : fetchWorkouts({ athleteEmail, executionStatus: activityFilter.executionStatus }),
          ]);
          if (!cancelled) {
            setWorkouts(mergeCompletedMetrics(response.items, completedResponse.items));
          }
          return;
        }

        const response = await fetchWorkouts({ athleteEmail });
        if (!cancelled) {
          setWorkouts(response.items.filter(isRunningWorkoutSummary).map(toCompletedCard));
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
  }, [athleteEmail, isAthlete, tab, reloadToken]);

  const activeRange = useMemo(() => {
    if (rangePreset === 'custom') return { start: startDate, end: endDate };
    return resolveRangePreset(rangePreset, today) ?? { start: '', end: '' };
  }, [endDate, rangePreset, startDate, today]);

  const filteredWorkouts = useMemo(() => {
    return workouts.filter((workout) => {
      const normalizedQuery = searchQuery.trim().toLowerCase();
      const matchesSearch = !normalizedQuery
        || workout.title.toLowerCase().includes(normalizedQuery)
        || workout.targetSummary.toLowerCase().includes(normalizedQuery);

      const matchesRange = isWithinRange(getWorkoutDayKey(workout), activeRange.start, activeRange.end);

      return matchesSearch && matchesRange;
    }).sort((left, right) => compareDatesDescending(left.date, right.date));
  }, [activeRange, searchQuery, workouts]);

  const selectedWorkouts = selectedWorkoutIds
    .map((id) => workouts.find((workout) => workout.activityId === id))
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

  const addToCompare = (workoutId: string) => {
    if (selectedWorkoutIds.includes(workoutId) || selectedWorkoutIds.length >= MAX_COMPARE) {
      return;
    }

    setSelectedWorkoutIds([...selectedWorkoutIds, workoutId]);
  };

  const removeFromSelection = (workoutId: string) => {
    setSelectedWorkoutIds(selectedWorkoutIds.filter((id) => id !== workoutId));
  };

  const setTab = (next: WorkoutsTab) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') params.delete('status');
    else params.set('status', next);
    setSearchParams(params, { replace: true });
  };

  const clearFilters = () => {
    setSearchQuery('');
    setRangePreset('all');
    setStartDate('');
    setEndDate('');
  };

  const handleGoToCompare = () => {
    navigate('/compare', { state: { selectedWorkoutIds } });
  };

  const handleOpenWorkout = (workout: UnifiedWorkoutCard) => {
    if (workout.status === 'completed' && workout.activityId) {
      navigate(`/workout/${workout.activityId}`, {
        state: withBackNavigation({
          workoutTitle: workout.title,
          comparisonAvailable: workout.comparisonAvailable,
          plannedWorkoutKey: workout.plannedWorkoutKey,
        }, { to: '/workouts', label: 'Workouts' }),
      });
      return;
    }

    if (workout.assignedWorkoutId) {
      navigate(`/workouts/scheduled/${workout.assignedWorkoutId}`, {
        state: withBackNavigation({
          preview: workout,
          clubId,
          athleteEmail,
        }, { to: '/workouts', label: 'Workouts' }),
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
      }, { to: '/workouts', label: 'Workouts' }),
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

  const hasActiveFilters = Boolean(searchQuery || rangePreset !== 'all' || startDate || endDate);

  if (!athleteEmail) {
    return (
      <div className="app-screen px-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:px-0 lg:pt-0">
        <GlassEmptyState title="Missing athlete context" description="Log in again before loading your workout library." className="mx-auto max-w-md" />
      </div>
    );
  }

  const renderExpandedDetails = (workout: UnifiedWorkoutCard) => {
    if (workout.origin === 'garmin') {
      return <p className="g-small g-sub m-0">No planned workout details. This run was imported from Garmin.</p>;
    }
    if (detailLoadingIds.has(workout.id)) {
      return <p className="g-small g-muted m-0" role="status">Loading workout details…</p>;
    }
    if (detailErrorIds.has(workout.id)) {
      return <p className="g-small m-0 text-missed">Could not load workout details. Please try again.</p>;
    }
    const details = plannedDetails[workout.id];
    return details ? <AssignedWorkoutInlineDetails workout={details} /> : null;
  };

  const renderStatusBadge = (workout: UnifiedWorkoutCard) => {
    const status = readExecutionStatus(workout);
    if (status) {
      return <StatusBadge status={status} label={getStatusBadgeDetail(status, workout.compliance)} />;
    }
    // Older responses without executionStatus: keep the previous origin / lifecycle label.
    return <ToneBadge tone="neutral">{workout.origin === 'garmin' ? getRunOriginLabel(workout.origin) : workout.status === 'completed' ? 'Completed' : 'Scheduled'}</ToneBadge>;
  };

  const selectionCard = selectedWorkoutIds.length > 0 ? (
    <GlassCard as="section" aria-labelledby="compare-selection-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="compare-selection-heading" className="g-label m-0">Selected for comparison</h2>
        <span className="g-small g-muted g-num">{selectedWorkoutIds.length} of {MAX_COMPARE}</span>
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
                onClick={() => removeFromSelection(workout.activityId!)}
                className="g-icon-btn h-9 w-9"
                aria-label={`Remove ${workout.title} from comparison`}
              >
                <X aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={handleGoToCompare} className="g-btn g-btn-accent g-btn-block" disabled={selectedWorkoutIds.length < 1}>
        Compare {selectedWorkoutIds.length} {selectedWorkoutIds.length === 1 ? 'workout' : 'workouts'}
        <ArrowRight aria-hidden="true" />
      </button>
    </GlassCard>
  ) : null;

  const summaryCard = (
    <GlassCard as="section" aria-labelledby="range-summary-heading" className="flex flex-col gap-4">
      <h2 id="range-summary-heading" className="g-label m-0">{getRangeSummaryTitle(rangePreset, today)}</h2>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        <StatTile variant="none" label="Distance" value={formatDistanceValue(rangeSummary.distanceKm)} unit=" km" />
        <StatTile variant="none" label="Runs" value={rangeSummary.runs} />
        <StatTile variant="none" label="Time" value={formatDuration(rangeSummary.durationSeconds)} />
        <StatTile variant="none" label={AVG_PACE_LABEL} value={formatPace(rangeSummary.avgPaceSecondsPerKm)} />
        {rangeSummary.planDonePercent != null ? (
          <StatTile variant="none" label="Plan done" value={`${rangeSummary.planDonePercent}%`} tone="accent" />
        ) : null}
      </div>
    </GlassCard>
  );

  const legendCard = (
    <GlassCard as="section" aria-labelledby="status-legend-heading" className="flex flex-col gap-3">
      <h2 id="status-legend-heading" className="g-label m-0">Status legend</h2>
      <div className="flex flex-wrap gap-2">
        {LEGEND_STATUSES.map((status) => <StatusBadge key={status} status={status} />)}
      </div>
    </GlassCard>
  );

  return (
    <div className="app-screen flex min-w-0 flex-col gap-4 px-4 pb-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:gap-5 lg:px-0 lg:pb-2 lg:pt-0">
      <PageHeader
        title="Workouts"
        subtitle={`${filteredWorkouts.length} ${filteredWorkouts.length === 1 ? 'workout' : 'workouts'}`}
        actions={isAthlete ? (
          <SegmentedControl
            ariaLabel="Workout status"
            value={tab}
            onChange={setTab}
            options={WORKOUTS_TABS.map((item) => ({ value: item.value, label: item.label }))}
          />
        ) : null}
      />

      <div className="flex min-w-0 flex-col gap-3">
        <label className="g-search w-full lg:max-w-md">
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="sr-only">Search workouts by title</span>
          <input
            type="search"
            placeholder="Search workouts by title..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>
        <ChipDock
          ariaLabel="Date range"
          size="sm"
          value={rangePreset}
          onChange={setRangePreset}
          className="max-w-full overflow-x-auto"
          items={RANGE_PRESETS.map((preset) => ({ value: preset, label: getRangePresetLabel(preset, today) }))}
        />
        {rangePreset === 'custom' ? (
          <DateRangeFields
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={setStartDate}
            onEndDateChange={setEndDate}
            className="w-full min-w-0 max-w-full lg:max-w-xl"
          />
        ) : null}
        {hasActiveFilters ? (
          <button type="button" onClick={clearFilters} className="g-link self-start text-xs">
            Clear all filters
          </button>
        ) : null}
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          {loading ? (
            <GlassLoadingState label="Loading workouts..." />
          ) : error ? (
            <GlassEmptyState
              title="Could not load workouts"
              description={error}
              action={<button type="button" className="g-btn" onClick={() => setReloadToken((value) => value + 1)}>Retry</button>}
            />
          ) : filteredWorkouts.length === 0 ? (
            <GlassEmptyState
              title="No workouts to show yet."
              description={hasActiveFilters || tab !== 'all'
                ? 'Try adjusting your search, status or date filters.'
                : 'Workouts sent by your coach and completed Garmin activities will appear here.'}
            />
          ) : (
            <>
              <div className="lg:hidden">{summaryCard}</div>
              <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Workouts">
                {filteredWorkouts.map((workout) => {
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

                  return (
                    <li
                      key={workout.id}
                      className={`g-glass g-card g-pad-sm flex min-w-0 flex-col gap-3 ${isSelected ? 'ring-1 ring-[var(--g-accent)]' : ''}`}
                      data-origin={workout.origin}
                    >
                      <div className="flex min-w-0 items-start gap-3 lg:items-center">
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-[var(--g-r-md)] bg-transparent p-1 text-left text-inherit lg:flex-row lg:items-center lg:gap-4"
                          onClick={() => handleOpenWorkout(workout)}
                          disabled={!canOpen}
                          aria-label={`Open ${workout.title || 'workout'}`}
                        >
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="flex min-w-0 items-center justify-between gap-2 lg:hidden">
                              <span className="g-small g-muted truncate">{metaParts.join(' · ')}</span>
                              <span className="shrink-0">{renderStatusBadge(workout)}</span>
                            </span>
                            <span className="g-h3 truncate">{workout.title || 'Workout'}</span>
                            <span className="g-small g-muted hidden truncate lg:block">{metaParts.join(' · ')}</span>
                            <span className="g-small g-sub g-num truncate lg:hidden">
                              {status === 'missed' || status === 'planned' ? (workout.targetSummary || (status === 'missed' ? 'No matching activity synced' : 'Planned workout')) : [distance !== EMPTY_METRIC ? `${distance} km` : '', pace !== EMPTY_METRIC ? pace : '', duration !== EMPTY_METRIC ? duration : ''].filter(Boolean).join(' · ') || EMPTY_METRIC}
                            </span>
                          </span>
                          <span className="hidden shrink-0 lg:block">{renderStatusBadge(workout)}</span>
                          <span className="g-num hidden w-20 shrink-0 text-right text-sm lg:block">{distance === EMPTY_METRIC ? distance : `${distance} km`}</span>
                          <span className="g-num hidden w-24 shrink-0 text-right text-sm lg:block">{pace}</span>
                          <span className="g-num g-muted hidden w-16 shrink-0 text-right text-sm lg:block">{duration}</span>
                        </button>
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            className="g-icon-btn"
                            aria-label={expanded ? 'Collapse workout details' : 'Expand workout details'}
                            aria-expanded={expanded}
                            aria-controls={detailsId}
                            onClick={(event) => {
                              event.stopPropagation();
                              void toggleWorkoutDetails(workout);
                            }}
                          >
                            {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                          </button>
                          {canCompare && workout.activityId ? (
                            <button
                              type="button"
                              className={`g-icon-btn ${isSelected ? 'g-btn-accent' : ''}`}
                              disabled={!isSelected && selectedWorkoutIds.length >= MAX_COMPARE}
                              aria-pressed={isSelected}
                              aria-label={isSelected ? 'Added to compare' : 'Add to compare'}
                              title={isSelected ? 'Added to compare' : 'Add to compare'}
                              onClick={(event) => {
                                event.stopPropagation();
                                if (isSelected) removeFromSelection(workout.activityId!);
                                else addToCompare(workout.activityId!);
                              }}
                            >
                              {isSelected ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
                            </button>
                          ) : (
                            <span aria-hidden="true" data-workout-action-placeholder className="h-11 w-11 shrink-0" />
                          )}
                        </div>
                      </div>
                      {expanded ? (
                        <div id={detailsId} className="flex min-w-0 flex-col gap-4 border-t border-[var(--g-hair)] px-1 pt-3">
                          {showMetrics ? (
                            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                              <StatTile variant="none" size="sm" label="Avg HR" value={workout.avgHr && workout.avgHr > 0 ? Math.round(workout.avgHr) : EMPTY_METRIC} unit={workout.avgHr && workout.avgHr > 0 ? ' bpm' : undefined} />
                              <StatTile variant="none" size="sm" label={AVG_PACE_LABEL} value={pace} />
                              {runPace !== EMPTY_METRIC ? <StatTile variant="none" size="sm" label={RUN_PACE_LABEL} value={runPace} /> : null}
                              <StatTile variant="none" size="sm" label="Duration" value={duration} />
                              {workout.complianceScorePercent != null ? (
                                <StatTile variant="none" size="sm" label="Vs plan" value={`${workout.complianceScorePercent}%`} tone="accent" />
                              ) : null}
                            </div>
                          ) : null}
                          {renderExpandedDetails(workout)}
                          {showMetrics && workout.activityId ? (
                            <div className="flex flex-wrap gap-2">
                              <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={() => handleOpenPlannedVsActual(workout)}>
                                {workout.assignedWorkoutId ? 'Planned vs actual' : 'Open run'}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {selectedWorkoutIds.length > 0 ? (
            <div className="g-glass sticky bottom-28 z-10 flex items-center justify-between gap-3 rounded-full py-2 pl-5 pr-2 lg:hidden" role="region" aria-label="Comparison selection">
              <span className="g-small min-w-0 truncate"><strong className="g-num">{selectedWorkoutIds.length} selected</strong> <span className="g-muted">for comparison</span></span>
              <button type="button" onClick={handleGoToCompare} className="g-btn g-btn-accent g-btn-sm shrink-0">Compare</button>
            </div>
          ) : null}
        </div>

        <aside className="hidden min-w-0 flex-col gap-4 lg:flex" aria-label="Workout summary">
          {selectionCard}
          {summaryCard}
          {legendCard}
        </aside>
      </div>
    </div>
  );
}
