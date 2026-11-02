import { useEffect, useMemo, useRef, useState } from 'react';
import { Info, Plus, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import type { WorkoutComparisonResponseDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { toApiError } from '../api/client';
import { compareWorkouts, fetchWorkouts } from '../api/runcompare';
import { WorkoutSelector } from '../components/WorkoutSelector';
import { CompareLineChart, type CompareSeries } from '../components/compare/CompareLineChart';
import { CompareVerdictCard } from '../components/compare/CompareVerdictCard';
import { CompareRepLadder } from '../components/compare/CompareRepLadder';
import { CompareRepTable } from '../components/compare/CompareRepTable';
import { CompareTrendCard } from '../components/compare/CompareTrendCard';
import { CompareStreamChart, type StreamRun } from '../components/compare/CompareStreamChart';
import { useCompareStreams } from '../components/compare/useCompareStreams';
import { useSimilarWorkouts } from '../components/compare/useSimilarWorkouts';
import { CompareQuickAdd } from '../components/compare/CompareQuickAdd';
import { mainSetStartKm, resampleRun } from '../utils/compareStreams.ts';
import { BottomSheet, GlassCard, GlassErrorState, GlassLoadingState, GlassSkeleton, PageHeader, SegmentedControl } from '../components/glass';
import { cn } from '../components/ui/utils';
import type { Workout } from '../data/workoutTypes';
import { useSession } from '../session-provider';
import { compareSearchFor, parseCompareRef, resolveCompareIds, sameIds, suggestComparison, withoutLegacySelection } from '../navigation/compareSelection.ts';
import { formatAppDateShortYear } from '../utils/formatters';
import { getRunOrigin, isRunningWorkoutSummary } from '../utils/runningActivities';
import {
  buildLapSeries,
  buildSeriesLabels,
  describeComparisonStructure,
  getItemPaceSeconds,
} from '../utils/workoutComparisonSummary';
import {
  allHaveMainSet,
  dayMonthOf,
  buildRepRows,
  buildTrend,
  buildVerdict,
  orderNewestFirst,
  pickCompareReferenceId,
  type RepCell,
} from '../utils/compareReps';
import { ltr, t, tk, tn } from '../i18n/i18n.ts';
import { assignCompareColorSlots, getCompareColor, type CompareColorSlots } from '../utils/compareColors';
import { PageBackNavigation } from '../components/PageBackNavigation';

/** The screen compares at most six runs side by side (the backend keeps the first six ids too). */
const MAX_COMPARED_RUNS = 6;

type ChartMetric = 'pace' | 'hr';
type CompareTab = 'reps' | 'chart' | 'trend' | 'table';

const CHART_METRIC_OPTIONS = [
  { value: 'pace', label: tk('Pace') },
  { value: 'hr', label: tk('Heart rate') },
] as const;

const TAB_OPTIONS = [
  { value: 'reps', label: tk('Rep by rep') },
  { value: 'chart', label: tk('Chart') },
  { value: 'trend', label: tk('Trend') },
  { value: 'table', label: tk('Table') },
] as const;

function toSelectorWorkout(workout: WorkoutSummaryListItemDto): Workout {
  const paceParts = workout.avgPace.split(':');
  const minutes = Number.parseInt(paceParts[0] ?? '0', 10);
  const seconds = Number.parseInt(paceParts[1] ?? '0', 10);

  return {
    id: workout.activityId,
    title: workout.workoutName,
    date: workout.activityDate || workout.date,
    localDate: workout.localDate ?? null,
    type: 'easy',
    distance: workout.totalDistanceKm,
    duration: Math.round(workout.totalTimeSeconds / 60),
    avgPace: minutes + seconds / 60,
    avgHeartRate: workout.avgHr,
    calories: 0,
    elevation: 0,
    segments: [],
    splits: [],
    splitType: 'distance',
    detailedSplits: [],
    origin: getRunOrigin(workout),
  };
}

export function WorkoutComparison() {
  const { athleteEmail } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [chartMetric, setChartMetric] = useState<ChartMetric>('pace');
  // Phone only: which section shows under the verdict.
  const [tab, setTab] = useState<CompareTab>('reps');
  // The ladder shows the work reps; warm-up and recoveries join on demand.
  const [includeEasy, setIncludeEasy] = useState(false);
  // The overlay chart starts every run at its first rep (off: at the start of the run).
  const [alignMain, setAlignMain] = useState(false);
  // The selection lives in ?ids=a,b,c; the legacy { selectedWorkoutIds } state is a fallback.
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<string[]>(() => resolveCompareIds(location.search, location.state));
  // The reference run for the differences: ?ref=<id>, else the first selected run.
  const [requestedReferenceId, setRequestedReferenceId] = useState<string | null>(() => parseCompareRef(location.search));
  const [availableWorkouts, setAvailableWorkouts] = useState<WorkoutSummaryListItemDto[]>([]);
  const [comparison, setComparison] = useState<WorkoutComparisonResponseDto | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(() => Boolean(athleteEmail));
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [libraryError, setLibraryError] = useState('');
  const [comparisonError, setComparisonError] = useState('');
  // Bumped by "Try again" to refetch the run list / the comparison.
  const [libraryReload, setLibraryReload] = useState(0);
  const [comparisonReload, setComparisonReload] = useState(0);

  // Another athlete (coach switching who they view) starts from an empty comparison.
  const athleteRef = useRef(athleteEmail);
  useEffect(() => {
    const previous = athleteRef.current;
    athleteRef.current = athleteEmail;
    // The first email to arrive is not a switch: keep the selection from the URL.
    if (previous === athleteEmail || !previous) {
      return;
    }
    setSelectedWorkoutIds([]);
    setRequestedReferenceId(null);
    setAvailableWorkouts([]);
    setComparison(null);
    setLibraryError('');
    setComparisonError('');
  }, [athleteEmail]);

  // A new URL or handoff (nav link, Back, a link with ?ids=) replaces the selection.
  useEffect(() => {
    const ids = resolveCompareIds(location.search, location.state);
    setSelectedWorkoutIds((current) => (sameIds(current, ids) ? current : ids));
    setRequestedReferenceId(parseCompareRef(location.search));
  }, [location.search, location.state]);

  // Write the selection back to the URL without adding history entries.
  useEffect(() => {
    const nextSearch = compareSearchFor(selectedWorkoutIds, location.search, requestedReferenceId);
    if (nextSearch !== location.search) {
      navigate({ pathname: location.pathname, search: nextSearch, hash: location.hash }, { replace: true, state: withoutLegacySelection(location.state) });
    }
    // Only a selection or reference change writes; URL changes are read by the effect above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkoutIds, requestedReferenceId]);

  useEffect(() => {
    if (!athleteEmail) {
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setLibraryLoading(true);
        setLibraryError('');
        const response = await fetchWorkouts({ athleteEmail });
        if (!cancelled) {
          setAvailableWorkouts(response.items.filter(isRunningWorkoutSummary));
        }
      } catch (error) {
        if (!cancelled) {
          setLibraryError(toApiError(error).message);
        }
      } finally {
        if (!cancelled) {
          setLibraryLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, libraryReload]);

  useEffect(() => {
    if (!athleteEmail || selectedWorkoutIds.length < 2) {
      setComparison(null);
      setComparisonError('');
      setComparisonLoading(false);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        setComparisonLoading(true);
        setComparisonError('');
        const response = await compareWorkouts(athleteEmail, selectedWorkoutIds);
        if (!cancelled) {
          setComparison(response);
        }
      } catch (error) {
        if (!cancelled) {
          setComparison(null);
          setComparisonError(toApiError(error).message);
        }
      } finally {
        if (!cancelled) {
          setComparisonLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [athleteEmail, selectedWorkoutIds, comparisonReload]);

  const selectorWorkouts = useMemo(() => availableWorkouts.map(toSelectorWorkout), [availableWorkouts]);

  const selectedWorkouts = useMemo(() => {
    return selectedWorkoutIds
      .map((id) => selectorWorkouts.find((workout) => workout.id === id))
      .filter(Boolean) as Workout[];
  }, [selectedWorkoutIds, selectorWorkouts]);

  const comparedItems = useMemo(() => {
    return (comparison?.items ?? []).map((item, index) => ({
      ...item,
      activityId: item.activityId || selectedWorkoutIds[index] || `comparison-${index}`,
      originalIndex: index,
    }));
  }, [comparison?.items, selectedWorkoutIds]);

  // One colour per run, keyed by activityId, for the chips, picker, chart and metric table. A run keeps
  // its colour when other runs are added, removed or reordered.
  const colorSlotsRef = useRef<CompareColorSlots>({});
  const colorSlots = useMemo(() => {
    const next = assignCompareColorSlots(
      [...selectedWorkoutIds, ...comparedItems.map((item) => item.activityId)],
      colorSlotsRef.current,
    );
    colorSlotsRef.current = next;
    return next;
  }, [comparedItems, selectedWorkoutIds]);

  const handleSelectWorkout = (id: string) => {
    if (selectedWorkoutIds.length < MAX_COMPARED_RUNS && !selectedWorkoutIds.includes(id)) {
      setSelectedWorkoutIds((current) => [...current, id]);
    }
  };

  const handleSetReference = (id: string) => {
    if (selectedWorkoutIds.includes(id)) {
      setRequestedReferenceId(id);
    }
  };

  const handleRemoveWorkout = (id: string) => {
    setSelectedWorkoutIds((current) => current.filter((workoutId) => workoutId !== id));
  };

  const colorFor = (id: string) => getCompareColor(colorSlots, id);
  const seriesLabels = useMemo(() => buildSeriesLabels(comparedItems), [comparedItems]);
  const series: CompareSeries[] = comparedItems.map((item, index) => ({
    activityId: item.activityId,
    label: seriesLabels[index] || item.workoutName || t('Run'),
    ...getCompareColor(colorSlots, item.activityId),
  }));
  // The reference defaults to the run before the latest, so the verdict answers "did the latest run improve?".
  const referenceId = pickCompareReferenceId(comparedItems, requestedReferenceId);
  const referenceItem = comparedItems.find((item) => item.activityId === referenceId) ?? null;
  const referenceDate = referenceItem ? dayMonthOf(referenceItem) : '';
  const newestFirst = useMemo(
    () => orderNewestFirst(comparedItems).map((item) => ({ activityId: item.activityId, date: dayMonthOf(item) })),
    [comparedItems],
  );
  // Runs with different structures are compared on totals only: no per-rep ladder, chart or rows.
  const structure = useMemo(
    () => (comparison ? describeComparisonStructure(comparison) : { comparable: true, message: null }),
    [comparison],
  );
  const verdict = useMemo(() => buildVerdict(comparedItems, referenceId), [comparedItems, referenceId]);
  // Overlay chart: every run's stream on one distance grid, newest first like the rail.
  const streamIds = useMemo(() => comparedItems.map((item) => item.activityId), [comparedItems]);
  const { streams, loading: streamsLoading } = useCompareStreams(athleteEmail, streamIds);
  const mainSetStarts = useMemo(
    () => Object.fromEntries(streamIds.map((id) => [id, comparison && structure.comparable ? mainSetStartKm(comparison, id) : null])),
    [comparison, streamIds, structure.comparable],
  );
  const canAlign = streamIds.length > 0 && streamIds.every((id) => mainSetStarts[id] !== null);
  const aligned = alignMain && canAlign;
  const streamRuns = useMemo<StreamRun[]>(() => newestFirst.flatMap(({ activityId, date }) => {
    const stream = streams[activityId];
    const grid = stream ? resampleRun(activityId, stream.points, aligned ? mainSetStarts[activityId] ?? 0 : 0) : null;
    return grid ? [{ activityId, date, ...getCompareColor(colorSlots, activityId), grid }] : [];
  }), [aligned, colorSlots, mainSetStarts, newestFirst, streams]);
  const ladderRows = useMemo(
    () => (comparison && structure.comparable ? buildRepRows(comparison, includeEasy) : []),
    [comparison, includeEasy, structure.comparable],
  );
  const tableRows = useMemo(
    () => (comparison && structure.comparable ? buildRepRows(comparison, false) : []),
    [comparison, structure.comparable],
  );
  const tableTotals = useMemo(() => {
    const whole = { key: 'whole-run', label: t('Whole run'), values: {} as Record<string, RepCell> };
    const main = { key: 'main-set', label: t('Main set'), values: {} as Record<string, RepCell> };
    comparedItems.forEach((item) => {
      whole.values[item.activityId] = {
        paceSeconds: getItemPaceSeconds(item),
        hr: item.avgHr > 0 ? item.avgHr : null,
        distanceKm: item.totalDistanceKm > 0 ? item.totalDistanceKm : null,
        timeSeconds: item.totalTimeSeconds > 0 ? item.totalTimeSeconds : null,
      };
      if (item.mainSet) {
        main.values[item.activityId] = {
          paceSeconds: item.mainSet.paceSeconds || null,
          hr: item.mainSet.avgHr || null,
          distanceKm: item.mainSet.distanceKm || null,
          timeSeconds: item.mainSet.timeSeconds || null,
        };
      }
    });
    return allHaveMainSet(comparedItems) ? [main, whole] : [whole];
  }, [comparedItems]);
  const trend = useMemo(() => buildTrend(comparedItems), [comparedItems]);
  const lapSeries = useMemo(() => (comparison ? buildLapSeries(comparison) : []), [comparison]);
  const sameWorkout = new Set(comparedItems.map((item) => item.workoutName)).size === 1;
  // Opening Compare empty suggests a pair instead of a bare picker.
  const suggestion = useMemo(
    () => (selectedWorkoutIds.length === 0 ? suggestComparison(availableWorkouts) : null),
    [availableWorkouts, selectedWorkoutIds.length],
  );
  const suggestedRuns = suggestion
    ? suggestion.ids.map((id) => selectorWorkouts.find((workout) => workout.id === id)).filter(Boolean) as Workout[]
    : [];
  // The rail lists the chosen runs newest first, like the table columns.
  const railWorkouts = useMemo(() => orderNewestFirst(selectedWorkouts), [selectedWorkouts]);
  const latestId = railWorkouts[0]?.id ?? null;

  // The picker suggests the reference run's past times and similar runs first.
  const similar = useSimilarWorkouts(athleteEmail, referenceId ?? selectedWorkoutIds[0] ?? null);

  const pickerBody = (
    <>
      <CompareQuickAdd
        similar={similar}
        selectedIds={selectedWorkoutIds}
        canAdd={selectedWorkoutIds.length < MAX_COMPARED_RUNS}
        onAdd={handleSelectWorkout}
      />
      <WorkoutSelector
        workouts={selectorWorkouts}
        selectedIds={selectedWorkoutIds}
        onSelect={handleSelectWorkout}
        onRemove={handleRemoveWorkout}
        maxSelections={MAX_COMPARED_RUNS}
        colorFor={(id) => getCompareColor(colorSlots, id)}
      />
      {libraryLoading ? <GlassLoadingState variant="inline" label={t('Loading your runs...')} /> : null}
      {libraryError && !libraryLoading ? (
        <GlassErrorState variant="inline" title={t('Could not load your runs')} description={libraryError} onRetry={() => setLibraryReload((key) => key + 1)} />
      ) : null}
      {!libraryLoading && !libraryError && selectorWorkouts.length === 0 ? (
        <p className="g-small g-muted m-0">{t('No running workouts are available yet for comparison.')}</p>
      ) : null}
      {!libraryLoading && !libraryError && selectedWorkouts.length < 2 && selectorWorkouts.length > 0 ? (
        <p className="g-small g-muted m-0">{t('Up to 6 runs can be compared side by side.')}</p>
      ) : null}
    </>
  );

  const subtitle = comparison && comparedItems.length >= 2
    ? [
      sameWorkout ? ltr(comparedItems[0].workoutName) : t('Different runs'),
      tn(comparedItems.length, '{count} run', '{count} runs'),
      referenceDate ? t('Reference: {date}', { date: referenceDate }) : '',
    ].filter(Boolean).join(' · ')
    : selectedWorkoutIds.length > 0
      ? tn(selectedWorkoutIds.length, '{count} run selected', '{count} runs selected')
      : t('Pick two or more runs to compare them side by side');

  // Phone: one tab at a time under the verdict. Desktop: everything on one screen, the tabs are hidden.
  // The chart card renders nothing without streams and without a comparable structure: then its tab is hidden too.
  const hasChart = streamRuns.length >= 2 || streamsLoading || structure.comparable;
  const activeTab: CompareTab = tab === 'chart' && !hasChart ? 'reps' : tab;
  const tabOptions = TAB_OPTIONS.filter((option) => option.value !== 'chart' || hasChart);
  const tabClass = (value: CompareTab) => cn('min-w-0', activeTab !== value && 'max-lg:hidden');

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 pt-safe pb-8 lg:gap-5 lg:p-0" data-screen="workout-comparison">
      <PageHeader
        leading={<PageBackNavigation fallback={{ to: '/progress', label: 'Progress' }} />}
        title={t('Run comparison')}
        subtitle={subtitle}
      />

      {suggestion && suggestedRuns.length === 2 ? (
        <GlassCard as="section" aria-labelledby="compare-suggestion-title" className="flex min-w-0 flex-col gap-3" data-testid="compare-suggestion">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="compare-suggestion-title" className="g-h3 m-0">
              {suggestion.sameSession ? t('See how a repeated workout went') : t('Start with your last two runs')}
            </h2>
            <p className="g-small g-muted m-0">
              {suggestedRuns.map((workout) => `${workout.title} · ${formatAppDateShortYear(workout.date)}`).join(` · ${t('versus')} · `)}
            </p>
          </div>
          <button type="button" className="g-btn g-btn-accent self-start" onClick={() => setSelectedWorkoutIds(suggestion.ids)}>
            {t('Compare these two')}
          </button>
        </GlassCard>
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label={t('Selected workouts')} data-testid="compare-run-rail">
        {railWorkouts.map((workout) => {
          const style = getCompareColor(colorSlots, workout.id);
          const isReference = workout.id === referenceId && selectedWorkouts.length >= 2;
          return (
            <span
              key={workout.id}
              className={cn(
                'g-glass inline-flex h-11 min-w-0 max-w-full items-center gap-2 rounded-full ps-1 pe-0 t-small font-semibold text-g-text',
                isReference && 'ring-1 ring-[var(--g-accent)]/60',
              )}
            >
              <button
                type="button"
                className="inline-flex h-11 min-w-0 items-center gap-2 rounded-full ps-2.5 pe-1"
                onClick={() => handleSetReference(workout.id)}
                aria-pressed={isReference}
                aria-label={t('Set {date} as the reference', { date: dayMonthOf(workout) })}
              >
                <span aria-hidden="true" className={cn('h-2.5 w-2.5 shrink-0 rounded-full', style.dashed && 'ring-1 ring-white/60')} style={{ background: style.color }} />
                <span className="min-w-0 truncate">
                  {sameWorkout ? dayMonthOf(workout) : `${ltr(workout.title)} · ${dayMonthOf(workout)}`}
                </span>
                {isReference ? (
                  <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 t-caption font-medium text-g-text-2">{t('Reference')}</span>
                ) : workout.id === latestId && selectedWorkouts.length >= 2 ? (
                  <span className="shrink-0 rounded-full bg-white/5 px-2 py-0.5 t-caption font-medium text-g-muted">{t('Latest')}</span>
                ) : null}
              </button>
              {selectedWorkouts.length > 2 ? (
                <button
                  type="button"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-g-muted hover:bg-white/10 hover:text-g-text"
                  onClick={() => handleRemoveWorkout(workout.id)}
                  aria-label={t('Remove {title} from the comparison', { title: workout.title })}
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              ) : <span className="w-2" aria-hidden="true" />}
            </span>
          );
        })}
        {selectedWorkoutIds.length >= 2 && selectedWorkoutIds.length < MAX_COMPARED_RUNS ? (
          <button
            type="button"
            className="g-btn g-btn-sm"
            onClick={() => setPickerOpen(true)}
            aria-haspopup="dialog"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t('Run')}
          </button>
        ) : null}
      </div>

      {selectedWorkoutIds.length < 2 ? (
        <GlassCard as="section" aria-label={t('Choose workouts')} className="flex min-w-0 flex-col gap-3">
          {pickerBody}
        </GlassCard>
      ) : (
        <BottomSheet open={pickerOpen} onOpenChange={setPickerOpen} title={t('Add a run to the comparison')} size="lg" data-testid="compare-picker-sheet">
          <div className="flex min-w-0 flex-col gap-3">{pickerBody}</div>
        </BottomSheet>
      )}

      {selectedWorkoutIds.length >= 2 ? (
        <>
          {comparisonLoading && !comparison ? (
            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]" aria-busy="true" data-testid="compare-skeleton">
              <span className="sr-only" role="status">{t('Comparing workouts...')}</span>
              <div className="g-glass g-card flex flex-col gap-3"><GlassSkeleton height={14} width="40%" /><GlassSkeleton height={36} width="70%" /><GlassSkeleton height={92} /></div>
              <div className="g-glass g-card flex flex-col gap-3"><GlassSkeleton height={14} width="50%" /><GlassSkeleton height={140} /></div>
            </div>
          ) : null}

          {comparisonError && !comparisonLoading ? (
            <GlassErrorState title={t('Could not load workout comparison')} description={comparisonError} onRetry={() => setComparisonReload((key) => key + 1)} />
          ) : null}

          {comparison ? (
            <>
              {!structure.comparable && structure.message ? (
                <p className="g-tile m-0 flex items-start gap-2.5 px-4 py-3 text-sm text-g-text-2" role="note" data-testid="comparison-structure-note">
                  <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" />
                  <span>{structure.message}</span>
                </p>
              ) : null}

              {verdict ? <CompareVerdictCard verdict={verdict} /> : null}

              <div className="lg:hidden">
                <SegmentedControl
                  ariaLabel={t('Comparison view')}
                  className="g-seg-touch g-seg-fill"
                  options={tabOptions.map((option) => ({ value: option.value, label: t(option.label) }))}
                  value={activeTab}
                  onChange={setTab}
                />
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-5" data-testid="compare-layout">
                <div className="flex min-w-0 flex-col gap-4 lg:gap-5">
                  {streamRuns.length >= 2 ? (
                    <GlassCard as="section" aria-labelledby="compare-chart-title" className={tabClass('chart')}>
                      <CompareStreamChart runs={streamRuns} referenceId={referenceId} align={aligned} canAlign={canAlign} onAlignChange={setAlignMain} />
                    </GlassCard>
                  ) : streamsLoading ? (
                    <div className={cn(tabClass('chart'), 'g-glass g-card flex flex-col gap-3')} role="status" aria-label={t('Loading the runs…')}>
                      <GlassSkeleton height={14} width="40%" />
                      <GlassSkeleton height={200} />
                    </div>
                  ) : structure.comparable ? (
                    // No streams for two runs: the step/lap chart stands in.
                    <GlassCard as="section" aria-labelledby="compare-chart-title" className={cn(tabClass('chart'), 'flex flex-col gap-4')}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="g-label m-0" id="compare-chart-title">
                          {chartMetric === 'pace' ? t('Pace per step or lap') : t('Heart rate per step or lap')}
                        </h2>
                        <SegmentedControl ariaLabel={t('Chart metric')} options={CHART_METRIC_OPTIONS.map((option) => ({ value: option.value, label: t(option.label) }))} value={chartMetric} onChange={setChartMetric} />
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5" aria-hidden="true">
                        {series.map((entry) => (
                          <span key={entry.activityId} className="inline-flex min-w-0 items-center gap-2 t-small text-g-text-2">
                            <span
                              className="h-0.5 w-4 shrink-0"
                              style={{ background: entry.dashed ? `repeating-linear-gradient(90deg, ${entry.color} 0 4px, transparent 4px 7px)` : entry.color }}
                            />
                            <span className="truncate">{entry.label}</span>
                          </span>
                        ))}
                      </div>
                      <CompareLineChart points={lapSeries} series={series} metric={chartMetric} />
                    </GlassCard>
                  ) : null}

                  <div className="grid min-w-0 grid-cols-1 gap-4 lg:gap-5 2xl:grid-cols-2">
                    {structure.comparable ? (
                      <GlassCard as="section" aria-label={t('Pace per rep')} className={tabClass('reps')}>
                        <CompareRepLadder
                          rows={ladderRows}
                          runs={newestFirst}
                          referenceId={referenceId}
                          referenceDate={referenceDate}
                          colorFor={colorFor}
                          includeEasy={includeEasy}
                          onIncludeEasyChange={setIncludeEasy}
                        />
                      </GlassCard>
                    ) : null}
                    <GlassCard
                      as="section"
                      aria-label={t('Table')}
                      // Different structures have no ladder: the phone's "Reps" tab shows the totals table instead.
                      className={cn('min-w-0', activeTab !== 'table' && (structure.comparable || activeTab !== 'reps') && 'max-lg:hidden')}
                    >
                      <CompareRepTable
                        rows={tableRows}
                        totals={tableTotals}
                        runs={newestFirst}
                        referenceId={referenceId}
                        referenceDate={referenceDate}
                        colorFor={colorFor}
                      />
                    </GlassCard>
                  </div>
                </div>

                <aside className="flex min-w-0 flex-col gap-4 lg:gap-5">
                  <GlassCard as="section" aria-label={t('Trend')} className={tabClass('trend')}>
                    <CompareTrendCard points={trend} colorFor={colorFor} onAddRun={() => setPickerOpen(true)} />
                  </GlassCard>
                </aside>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
