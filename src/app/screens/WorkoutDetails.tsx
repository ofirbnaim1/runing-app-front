import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { WorkoutDetailsDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { Card } from '../components/ui/card';
import { ChartPaginationControls } from '../components/ChartPaginationControls';
import { LoadingState } from '../components/LoadingState';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { ViewToggle } from '../components/ViewToggle';
import { DEFAULT_AXIS_LABEL_STYLE, DEFAULT_CHART_MARGIN } from '../components/chartDefaults';
import { getIconSemanticClass } from '../design/iconSemantics';
import { useSession } from '../session-provider';
import { formatAppDate, formatDistanceKm, formatDistanceKmValue, formatDurationHms } from '../utils/formatters';
import { getRunOrigin, getRunOriginLabel } from '../utils/runningActivities';
import { formatWorkoutStepActualMetric } from '../utils/workoutStepMetrics';
import {
  formatPaceDelta,
  formatPacePerKm,
  formatWorkoutSplit,
  getActualPaceSecondsForDisplay,
  getPlannedPaceSeconds,
  getPlannedRestLabel,
  normalizeWorkoutStepType,
  summarizeMainSetPaces,
} from '../utils/workoutDetailsPresentation';

type ChartView = 'chart' | 'table';
type PaceChartRow = { index: number; plannedLabel: string; plannedPaceSeconds: number | null; actualLabel: string; actualPaceSeconds: number | null; deltaLabel: string };
type UnassignedLapRow = { lapIndex: number; distanceKm: number; timeLabel: string; paceLabel: string; avgHr: number };

const STEP_TYPE_ORDER = ['Warmup', 'Run', 'Recovery', 'Cooldown', 'Rest'] as const;
const EXTRA_KM_FILTER = 'Extra KM';
const NOT_PLANNED_FILTER = 'Not planned';
const EXTRA_DISTANCE_TOLERANCE_KM = 0.05;
const EXTRA_DURATION_TOLERANCE_SECONDS = 30;
const NO_PLANNED_STEPS_MESSAGE = 'This workout does not contain planned steps.';

function formatDistanceValue(value: number) {
  return Number.isFinite(value) && value > 0 ? formatDistanceKm(value) : '—';
}

function formatWorkoutLapDuration(lap: WorkoutLapDto) {
  if (lap.timeSeconds > 0) return formatDurationHms(lap.timeSeconds);
  const source = lap.time?.trim() || '';
  return source && source !== '00:00' && source !== '00:00:00' ? source : '—';
}

function getPlannedPaceLabel(group: WorkoutStepGroupDto) {
  const numericPace = getPlannedPaceSeconds(group);
  if (numericPace) return formatPacePerKm(numericPace);
  const effort = (group.plannedNotes?.trim() || '').match(/\b(walk|fast|medium|easy)\b/i)?.[1];
  return effort ? `${effort[0].toUpperCase()}${effort.slice(1).toLowerCase()}` : '—';
}

function getActualPaceLabel(group: WorkoutStepGroupDto) {
  return formatPacePerKm(getActualPaceSecondsForDisplay(group));
}

function getActualHeartRateLabel(group: WorkoutStepGroupDto) {
  return group.hasActualData && group.actualSummary.avgHr > 0 ? `${Math.round(group.actualSummary.avgHr)} bpm` : '—';
}

function getPaceDeltaLabel(group: WorkoutStepGroupDto, isPlannedOnly: boolean) {
  if (isPlannedOnly || !group.hasActualData || !group.hasReliableMapping) return '—';
  return formatPaceDelta(getActualPaceSecondsForDisplay(group), getPlannedPaceSeconds(group));
}

function isMeaningfulWorkoutStepGroup(group: WorkoutStepGroupDto) {
  return Boolean(group.hasActualData || group.plannedDistanceKm > 0 || group.plannedTimeSeconds > 0 || group.plannedNotes?.trim() || group.plannedPrimaryDisplay?.trim() || group.plannedPaceDisplay?.trim());
}

function isMeaningfulExtraLap(lap: WorkoutLapDto) {
  const distanceKm = Number(lap.distanceKm);
  const timeSeconds = Number(lap.timeSeconds);
  return (Number.isFinite(distanceKm) && distanceKm > EXTRA_DISTANCE_TOLERANCE_KM)
    || (Number.isFinite(timeSeconds) && timeSeconds > EXTRA_DURATION_TOLERANCE_SECONDS);
}

function buildUnassignedLapRows(laps: WorkoutLapDto[]): UnassignedLapRow[] {
  return laps.map((lap) => ({
    lapIndex: lap.lapIndex + 1,
    distanceKm: lap.distanceKm,
    timeLabel: formatWorkoutLapDuration(lap),
    paceLabel: lap.avgPace || formatPacePerKm(lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : null),
    avgHr: lap.avgHr,
  }));
}

function buildPaceChartRows(groups: WorkoutStepGroupDto[], isPlannedOnly: boolean): PaceChartRow[] {
  return groups.map((group, index) => ({
    index: index + 1,
    plannedLabel: getPlannedPaceLabel(group),
    plannedPaceSeconds: getPlannedPaceSeconds(group),
    actualLabel: getActualPaceLabel(group),
    actualPaceSeconds: getActualPaceSecondsForDisplay(group),
    deltaLabel: getPaceDeltaLabel(group, isPlannedOnly),
  }));
}

function buildSummaryFromLaps(laps: WorkoutLapDto[]) {
  const distanceKm = laps.reduce((sum, lap) => sum + (lap.distanceKm || 0), 0);
  const timeSeconds = laps.reduce((sum, lap) => sum + (lap.timeSeconds || 0), 0);
  return {
    distance: formatDistanceValue(distanceKm),
    duration: timeSeconds > 0 ? formatDurationHms(timeSeconds) : '—',
    pace: formatPacePerKm(distanceKm > 0 && timeSeconds > 0 ? timeSeconds / distanceKm : null),
  };
}

function LapDetails({ group }: { group: WorkoutStepGroupDto }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] table-fixed text-xs sm:text-sm" aria-label={`Laps for ${normalizeWorkoutStepType(group.intensity)}, step ${group.stepIndex + 1}`}>
        <thead><tr className="border-b border-white/10 text-[10px] uppercase tracking-[0.1em] text-zinc-600"><th className="w-12 px-2 py-2 text-left font-medium">Lap</th><th className="px-2 py-2 text-left font-medium">Duration</th><th className="px-2 py-2 text-left font-medium">Distance</th><th className="px-2 py-2 text-left font-medium">Pace</th><th className="px-2 py-2 text-right font-medium">HR</th></tr></thead>
        <tbody>{group.actualLaps.map((lap) => <tr key={`lap-${group.stepIndex}-${lap.lapIndex}`} className="border-b border-white/[0.06] last:border-0"><td className="px-2 py-2.5 tabular-nums text-zinc-300">{lap.lapIndex + 1}</td><td className="px-2 py-2.5 tabular-nums text-zinc-400">{formatWorkoutLapDuration(lap)}</td><td className="px-2 py-2.5 tabular-nums text-zinc-400">{formatDistanceValue(lap.distanceKm)}</td><td className="px-2 py-2.5 tabular-nums text-zinc-300">{lap.avgPace || formatPacePerKm(lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : null)}</td><td className="px-2 py-2.5 text-right tabular-nums text-zinc-400">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export function WorkoutDetails() {
  const { id } = useParams();
  const location = useLocation();
  const { athleteEmail: sessionAthleteEmail, authContext } = useSession();
  const routeState = location.state as { athleteEmail?: string | null; workoutTitle?: string | null; comparisonAvailable?: boolean; plannedWorkoutKey?: string | null; focusPlannedVsActual?: boolean } | null;
  const athleteEmail = routeState?.athleteEmail?.trim() || sessionAthleteEmail;
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const backFallback = isAthlete ? { to: '/workouts', label: 'Workouts' } : { to: '/planning/athlete-view', label: 'Athlete Workouts' };
  const [workout, setWorkout] = useState<WorkoutDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stepsView, setStepsView] = useState<ChartView>('table');
  const [stepsPage, setStepsPage] = useState(0);
  const [stepsPageSize, setStepsPageSize] = useState(10);
  const [expandedStepIndexes, setExpandedStepIndexes] = useState<number[]>([]);
  const [unassignedExpanded, setUnassignedExpanded] = useState(false);
  const [selectedStepFilter, setSelectedStepFilter] = useState('All');
  const plannedVsActualRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setWorkout(null);
    setError('');
    if (!athleteEmail || !id) { setLoading(false); return; }
    let cancelled = false;
    const load = async () => {
      try {
        setLoading(true);
        const next = await fetchWorkoutDetails(athleteEmail, id);
        if (!cancelled) setWorkout(next);
      } catch (err) {
        if (!cancelled) setError(toApiError(err).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [athleteEmail, id]);

  const comparisonMode = workout?.plannedVsActual.mode ?? 'actual_only';
  const isLegacyFallback = comparisonMode === 'legacy_fallback';
  const isPlannedOnly = comparisonMode === 'planned_only';
  const isActualOnly = comparisonMode === 'actual_only';
  const meaningfulStepGroups = useMemo(() => (workout?.plannedVsActual.groups ?? []).filter(isMeaningfulWorkoutStepGroup), [workout]);
  const meaningfulExtraLaps = useMemo(() => (workout?.plannedVsActual.unassignedActualLaps ?? []).filter(isMeaningfulExtraLap), [workout]);
  const availableStepFilters = useMemo(() => {
    const present = new Set(meaningfulStepGroups.map((group) => normalizeWorkoutStepType(group.intensity)));
    return ['All', ...STEP_TYPE_ORDER.filter((label) => present.has(label)), ...(meaningfulExtraLaps.length > 0 ? [EXTRA_KM_FILTER, NOT_PLANNED_FILTER] : [])];
  }, [meaningfulExtraLaps.length, meaningfulStepGroups]);
  const filteredStepGroups = useMemo(() => {
    if (selectedStepFilter === 'All') return meaningfulStepGroups;
    if (selectedStepFilter === EXTRA_KM_FILTER || selectedStepFilter === NOT_PLANNED_FILTER) return [];
    return meaningfulStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) === selectedStepFilter);
  }, [meaningfulStepGroups, selectedStepFilter]);
  const allMainSetGroups = useMemo(() => meaningfulStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) === 'Run'), [meaningfulStepGroups]);
  const mainSetGroups = useMemo(() => filteredStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) === 'Run'), [filteredStepGroups]);
  const supportingStepGroups = useMemo(() => filteredStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) !== 'Run'), [filteredStepGroups]);
  const showExtra = selectedStepFilter === 'All' || selectedStepFilter === EXTRA_KM_FILTER || selectedStepFilter === NOT_PLANNED_FILTER;
  const visibleExtraLaps = showExtra ? meaningfulExtraLaps : [];
  const unassignedRows = useMemo(() => buildUnassignedLapRows(visibleExtraLaps), [visibleExtraLaps]);
  const extraSummary = useMemo(() => buildSummaryFromLaps(visibleExtraLaps), [visibleExtraLaps]);
  const mainSetSummary = useMemo(() => summarizeMainSetPaces(allMainSetGroups), [allMainSetGroups]);
  const mainSetTitle = useMemo(() => {
    if (allMainSetGroups.length === 0) return isActualOnly ? 'Recorded laps' : 'Main set';
    const splits = allMainSetGroups.map(formatWorkoutSplit);
    const first = splits[0];
    if (first !== '—' && splits.every((split) => split === first) && splits.length > 1) return `${first} × ${splits.length} · Interval`;
    if (first !== '—' && splits.length === 1) return `${first} · Run`;
    return 'Main set';
  }, [allMainSetGroups, isActualOnly]);
  const pagedMainSetGroups = useMemo(() => { const start = stepsPage * stepsPageSize; return mainSetGroups.slice(start, start + stepsPageSize); }, [mainSetGroups, stepsPage, stepsPageSize]);
  const paceChartRows = useMemo(() => buildPaceChartRows(pagedMainSetGroups, isPlannedOnly), [isPlannedOnly, pagedMainSetGroups]);
  const displayWorkoutTitle = routeState?.workoutTitle?.trim() || workout?.displayTitle || workout?.workoutName || '';
  const workoutOrigin = workout ? getRunOrigin(workout) : 'garmin';

  useEffect(() => { if (!availableStepFilters.includes(selectedStepFilter)) setSelectedStepFilter('All'); }, [availableStepFilters, selectedStepFilter]);
  useEffect(() => { setStepsPage(0); setExpandedStepIndexes([]); setUnassignedExpanded(false); }, [mainSetGroups.length, selectedStepFilter, stepsPageSize]);
  useEffect(() => { setSelectedStepFilter('All'); }, [workout?.activityId]);
  useEffect(() => {
    if (!workout || !plannedVsActualRef.current) return;
    if (routeState?.focusPlannedVsActual || location.hash === '#planned-vs-actual') plannedVsActualRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, location.state, routeState?.focusPlannedVsActual, workout]);

  const toggleExpandedStep = (stepIndex: number) => setExpandedStepIndexes((current) => current.includes(stepIndex) ? current.filter((value) => value !== stepIndex) : [...current, stepIndex]);
  const backNavigation = <PageBackNavigation fallback={backFallback} allowedOrigins={[{ to: '/', label: 'Home' }, { to: '/calendar', label: 'Calendar' }, { to: '/planning/athlete-view', label: 'Athlete Workouts' }]} className="mb-5" />;

  if (!athleteEmail) return <div className="app-screen bg-zinc-950 text-white"><div className="app-content px-4 pt-safe pt-5 pb-6">{backNavigation}<Card className="mx-auto max-w-md border-zinc-800 bg-zinc-900/50 p-6"><p className="text-sm text-zinc-300">Missing athlete context.</p></Card></div></div>;
  if (loading) return <LoadingState />;
  if (error || !workout) return <div className="app-screen bg-zinc-950 text-white"><div className="app-content px-4 pt-safe pt-5 pb-6">{backNavigation}<Card className="mx-auto max-w-md border-zinc-800 bg-zinc-900/50 p-6"><p className="text-zinc-300">{error || 'Workout not found'}</p></Card></div></div>;

  const hasSupportingContent = supportingStepGroups.length > 0 || visibleExtraLaps.length > 0;

  return (
    <main className="app-screen min-h-screen overflow-x-hidden bg-[#080a0d] text-zinc-100" data-testid="workout-details-v2">
      <div className="app-content mx-auto w-full max-w-[1520px] px-4 pb-20 pt-safe sm:px-7 lg:px-12 xl:px-16">
        {backNavigation}
        <header className="border-b border-white/10 pb-8 sm:pb-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-300">Workout Details</p>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-white break-words sm:text-5xl">{displayWorkoutTitle}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-500"><span className="inline-flex items-center gap-2"><CalendarDays className={`h-4 w-4 ${getIconSemanticClass('date')}`} />{formatAppDate(workout.activityDate || workout.date)}</span><span aria-hidden="true" className="h-1 w-1 rounded-full bg-zinc-700" /><span>{workout.sport}</span>{workoutOrigin === 'garmin' ? <><span aria-hidden="true" className="h-1 w-1 rounded-full bg-zinc-700" /><span>{getRunOriginLabel(workoutOrigin)}</span></> : null}</div>
          <dl className="mt-8 grid grid-cols-3 gap-x-2 border-t border-white/10 pt-6 sm:gap-x-8 lg:gap-x-12" data-testid="workout-summary-metrics"><div className="min-w-0"><dt className="whitespace-nowrap text-[10px] font-medium text-zinc-500 sm:text-xs">Distance</dt><dd className="mt-1.5 whitespace-nowrap text-sm font-semibold tabular-nums text-zinc-100 sm:text-xl">{formatDistanceKmValue(workout.totalDistanceKm)} km</dd></div><div className="min-w-0"><dt className="whitespace-nowrap text-[10px] font-medium text-zinc-500 sm:text-xs">Duration</dt><dd className="mt-1.5 whitespace-nowrap text-sm font-semibold tabular-nums text-zinc-100 sm:text-xl">{formatDurationHms(workout.totalTimeSeconds)}</dd></div><div className="min-w-0"><dt className="whitespace-nowrap text-[10px] font-medium text-zinc-500 sm:text-xs">Run Avg Pace</dt><dd className="mt-1.5 whitespace-nowrap text-sm font-semibold tabular-nums text-zinc-100 sm:text-xl">{workout.avgPace ? `${workout.avgPace}${workout.avgPace.includes('/km') ? '' : '/km'}` : '—'}</dd></div></dl>
        </header>

        <section ref={plannedVsActualRef} id="planned-vs-actual" className="pb-14 pt-10 sm:pb-20 sm:pt-14" aria-labelledby="main-set-heading">
          {!isActualOnly && availableStepFilters.length > 1 ? <div className="mb-8 flex flex-wrap gap-2" aria-label="Filter workout steps by type" data-testid="workout-step-type-filter">{availableStepFilters.map((filter) => <button key={filter} type="button" onClick={() => setSelectedStepFilter(filter)} aria-pressed={selectedStepFilter === filter} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${selectedStepFilter === filter ? 'border-zinc-500 bg-zinc-200 text-zinc-950' : 'border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'}`}>{filter}</button>)}</div> : null}
          <div className="flex flex-col justify-between gap-7 border-b border-white/15 pb-7 lg:flex-row lg:items-end"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">{isActualOnly ? 'Activity detail' : 'Main set'}</p><h2 id="main-set-heading" className="mt-3 text-2xl font-semibold tracking-[-0.025em] text-white sm:text-4xl">{mainSetTitle}</h2></div>{!isActualOnly && allMainSetGroups.length > 0 ? <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-end"><dl className="grid grid-cols-3 gap-x-5 sm:gap-x-12"><div><dt className="whitespace-nowrap text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600 sm:text-[11px] sm:tracking-[0.12em]">Planned avg</dt><dd className="mt-2 whitespace-nowrap text-sm font-semibold tabular-nums text-zinc-200 sm:text-lg">{mainSetSummary.plannedLabel}</dd></div><div><dt className="whitespace-nowrap text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600 sm:text-[11px] sm:tracking-[0.12em]">Actual avg</dt><dd className="mt-2 whitespace-nowrap text-sm font-semibold tabular-nums text-white sm:text-lg">{isPlannedOnly ? '—' : mainSetSummary.actualLabel}</dd></div><div><dt className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600 sm:text-[11px] sm:tracking-[0.12em]">Δ</dt><dd className="mt-2 whitespace-nowrap text-sm font-semibold tabular-nums text-cyan-300 sm:text-lg">{isPlannedOnly || isLegacyFallback ? '—' : mainSetSummary.deltaLabel}</dd></div></dl><ViewToggle view={stepsView} onViewChange={setStepsView} /></div> : null}</div>
          {isLegacyFallback ? <p className="mt-5 border-l-2 border-amber-500/50 pl-4 text-sm leading-6 text-amber-100">Reliable step-to-lap linkage is missing for this saved workout. Available planned and recorded data remain separate where a match is uncertain.</p> : null}
          {isPlannedOnly ? <p className="mt-5 border-l-2 border-zinc-700 pl-4 text-sm leading-6 text-zinc-400">Planned workout structure is available, but no recorded laps were saved for this session.</p> : null}
          {!isActualOnly && mainSetGroups.length > 0 ? <div className="mt-6"><ChartPaginationControls page={stepsPage} pageSize={stepsPageSize} totalCount={mainSetGroups.length} onPageChange={setStepsPage} onPageSizeChange={setStepsPageSize} label="rows" /></div> : null}

          {isActualOnly ? <RecordedLaps workout={workout} /> : stepsView === 'chart' ? <MainSetChart rows={paceChartRows} /> : pagedMainSetGroups.length > 0 ? (
            <div className="mt-2 w-full overflow-x-hidden sm:overflow-x-auto" data-testid="main-set-table-scroll"><table className="w-full table-fixed border-collapse sm:min-w-[680px]" data-testid="workout-comparison-table" data-layout="v2-main-set"><thead><tr className="border-b border-white/10 text-left text-[9px] font-semibold uppercase tracking-[0.04em] text-zinc-600 sm:text-[11px] sm:tracking-[0.13em]"><th className="w-[18%] px-0.5 py-3 sm:w-[25%] sm:px-1 sm:py-4">Split</th><th className="w-[24%] px-0.5 py-3 sm:w-[21%] sm:px-4 sm:py-4"><span className="sm:hidden">Plan</span><span className="hidden sm:inline">Planned pace</span></th><th className="w-[15%] px-0.5 py-3 sm:w-[17%] sm:px-4 sm:py-4">Rest</th><th className="w-[27%] px-0.5 py-3 sm:w-[25%] sm:px-4 sm:py-4"><span className="sm:hidden">Actual</span><span className="hidden sm:inline">Actual pace</span></th><th className="w-[16%] px-0.5 py-3 text-right sm:w-[12%] sm:px-1 sm:py-4">Δ</th></tr></thead><tbody>{pagedMainSetGroups.map((group) => {
              const expandable = !isPlannedOnly && group.actualLaps.length > 0;
              const expanded = expandable && expandedStepIndexes.includes(group.stepIndex);
              const delta = getPaceDeltaLabel(group, isPlannedOnly);
              return <Fragment key={`group-${group.stepIndex}`}><tr className="border-b border-white/[0.07] transition-colors hover:bg-white/[0.025]" data-testid={`workout-step-row-${group.stepIndex}`}><td className="px-0.5 py-3 text-[11px] font-semibold text-zinc-100 sm:px-1 sm:py-4 sm:text-base"><div className="flex items-center gap-1 sm:gap-2">{expandable ? <button type="button" onClick={() => toggleExpandedStep(group.stepIndex)} className="inline-flex h-6 w-4 shrink-0 items-center justify-center text-zinc-600 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:h-8 sm:w-8" aria-expanded={expanded} aria-controls={`workout-step-laps-${group.stepIndex}`} aria-label={`${expanded ? 'Collapse' : 'Expand'} lap details for split ${formatWorkoutSplit(group)}`} data-testid={`workout-step-expand-${group.stepIndex}`}><ChevronDown aria-hidden="true" className={`h-3 w-3 transition-transform sm:h-4 sm:w-4 ${expanded ? 'rotate-180' : ''}`} /></button> : <span className="h-6 w-4 sm:h-8 sm:w-8" />}<span className="whitespace-nowrap" data-testid={`workout-step-label-${group.stepIndex}`}>{formatWorkoutSplit(group)}</span></div></td><td className="whitespace-nowrap px-0.5 py-3 text-[11px] tabular-nums text-zinc-400 sm:px-4 sm:py-4 sm:text-base">{getPlannedPaceLabel(group)}</td><td className="whitespace-nowrap px-0.5 py-3 text-[11px] tabular-nums text-zinc-500 sm:px-4 sm:py-4 sm:text-base">{getPlannedRestLabel(meaningfulStepGroups, group)}</td><td className="whitespace-nowrap px-0.5 py-3 text-[11px] font-semibold tabular-nums text-white sm:px-4 sm:py-4 sm:text-base">{getActualPaceLabel(group)}</td><td className={`whitespace-nowrap px-0.5 py-3 text-right text-[11px] font-semibold tabular-nums sm:px-1 sm:py-4 sm:text-base ${delta === '—' ? 'text-zinc-500' : 'text-cyan-300'}`}>{delta}</td></tr>{expanded ? <tr className="border-b border-white/[0.07] bg-white/[0.015]" id={`workout-step-laps-${group.stepIndex}`} data-testid={`workout-step-laps-${group.stepIndex}`}><td colSpan={5} className="px-3 py-3 sm:px-5"><LapDetails group={group} /></td></tr> : null}</Fragment>;
            })}</tbody></table></div>
          ) : <p className="mt-7 text-sm text-zinc-400">{selectedStepFilter === 'All' || selectedStepFilter === 'Run' ? NO_PLANNED_STEPS_MESSAGE : `No Main Set rows match ${selectedStepFilter}.`}</p>}
        </section>

        {hasSupportingContent ? <SupportingParts groups={supportingStepGroups} visibleExtraLaps={visibleExtraLaps} unassignedRows={unassignedRows} extraSummary={extraSummary} expandedStepIndexes={expandedStepIndexes} toggleExpandedStep={toggleExpandedStep} unassignedExpanded={unassignedExpanded} setUnassignedExpanded={setUnassignedExpanded} isPlannedOnly={isPlannedOnly} /> : null}
      </div>
    </main>
  );
}

function RecordedLaps({ workout }: { workout: WorkoutDetailsDto }) {
  if (workout.laps.length === 0) return <p className="mt-7 text-sm text-zinc-400">No recorded laps are available for this Garmin run.</p>;
  return <div className="mt-7 w-full overflow-x-auto" data-testid="recorded-laps-scroll"><table className="w-full min-w-[42rem] border-collapse text-sm" data-testid="recorded-laps-table"><thead><tr className="border-b border-white/10 text-left text-[11px] uppercase tracking-[0.13em] text-zinc-600"><th className="px-1 py-4">Lap</th><th className="px-4 py-4">Distance</th><th className="px-4 py-4">Duration</th><th className="px-4 py-4">Pace</th><th className="px-1 py-4 text-right">HR</th></tr></thead><tbody>{workout.laps.map((lap) => <tr key={`actual-lap-${lap.lapIndex}`} className="border-b border-white/[0.07]"><td className="px-1 py-4 text-zinc-200">{lap.lapIndex + 1}</td><td className="px-4 py-4 text-zinc-400">{formatDistanceValue(lap.distanceKm)}</td><td className="px-4 py-4 text-zinc-400">{formatWorkoutLapDuration(lap)}</td><td className="px-4 py-4 font-semibold text-zinc-100">{lap.avgPace || formatPacePerKm(lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : null)}</td><td className="px-1 py-4 text-right text-zinc-400">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody></table></div>;
}

function MainSetChart({ rows }: { rows: PaceChartRow[] }) {
  if (rows.length === 0) return <p className="mt-7 text-sm text-zinc-400">No numeric pace targets are available for the selected Main Set.</p>;
  return <div className="mt-8" data-testid="main-set-chart"><ResponsiveContainer width="100%" height={260}><BarChart data={rows} margin={DEFAULT_CHART_MARGIN}><XAxis dataKey="index" interval={0} stroke="#71717a" fontSize={11} tickLine={false} label={{ value: 'Split', position: 'bottom', offset: 10, style: DEFAULT_AXIS_LABEL_STYLE }} /><YAxis stroke="#71717a" fontSize={11} tickLine={false} tickFormatter={(value) => formatPacePerKm(Number(value)).replace('/km', '')} label={{ value: 'Pace', angle: -90, position: 'insideLeft', style: DEFAULT_AXIS_LABEL_STYLE }} /><Tooltip contentStyle={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', fontSize: '12px' }} content={({ active, payload }) => { if (!active || !payload?.length) return null; const point = payload[0]?.payload as PaceChartRow; return <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-200"><p className="font-semibold text-white">Split {point.index}</p><p className="mt-2">Planned: {point.plannedLabel}</p><p>Actual: {point.actualLabel}</p><p>Δ: {point.deltaLabel}</p></div>; }} /><Bar dataKey="plannedPaceSeconds" name="Planned pace" fill="#3b82f6" radius={[4, 4, 0, 0]} /><Bar dataKey="actualPaceSeconds" name="Actual pace" fill="#10b981" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>;
}

type SupportingPartsProps = {
  groups: WorkoutStepGroupDto[];
  visibleExtraLaps: WorkoutLapDto[];
  unassignedRows: UnassignedLapRow[];
  extraSummary: ReturnType<typeof buildSummaryFromLaps>;
  expandedStepIndexes: number[];
  toggleExpandedStep: (stepIndex: number) => void;
  unassignedExpanded: boolean;
  setUnassignedExpanded: (value: boolean | ((current: boolean) => boolean)) => void;
  isPlannedOnly: boolean;
};

function SupportingParts({ groups, visibleExtraLaps, unassignedRows, extraSummary, expandedStepIndexes, toggleExpandedStep, unassignedExpanded, setUnassignedExpanded, isPlannedOnly }: SupportingPartsProps) {
  return <section className="border-t border-white/10 pt-7" aria-labelledby="supporting-parts-heading" data-testid="supporting-workout-parts"><div className="py-3"><h2 id="supporting-parts-heading" className="text-base font-semibold text-zinc-300">Other workout parts</h2><p className="mt-1 text-sm text-zinc-600">Warmup · Recovery · Cooldown · Extra running</p></div><div className="mt-4 border-t border-white/[0.07]">
    {groups.map((group) => {
      const expanded = expandedStepIndexes.includes(group.stepIndex);
      const expandable = group.actualLaps.length > 0;
      return <Fragment key={`support-${group.stepIndex}`}><div className="grid grid-cols-[1fr_auto] gap-4 border-b border-white/[0.07] py-5 sm:grid-cols-[1.1fr_0.8fr_1.5fr_auto] sm:items-center"><div className="flex items-center gap-2">{expandable ? <button type="button" onClick={() => toggleExpandedStep(group.stepIndex)} className="inline-flex h-8 w-8 items-center justify-center text-zinc-600 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400" aria-expanded={expanded} aria-controls={`support-step-laps-${group.stepIndex}`} aria-label={`${expanded ? 'Collapse' : 'Expand'} ${normalizeWorkoutStepType(group.intensity)} details`}><ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} /></button> : <span className="h-8 w-8" />}<div><p className="font-medium text-zinc-300">{normalizeWorkoutStepType(group.intensity)}</p><p className="mt-1 text-xs text-zinc-600">{formatWorkoutSplit(group)}</p></div></div><p className="text-right text-sm text-zinc-500 sm:text-left">{getPlannedPaceLabel(group)}</p><p className="col-span-2 text-sm tabular-nums text-zinc-400 sm:col-span-1">{formatWorkoutStepActualMetric(group, 'distance')} · {formatWorkoutStepActualMetric(group, 'duration')} · {getActualPaceLabel(group)} · HR {getActualHeartRateLabel(group)}</p><p className="hidden text-right text-sm tabular-nums text-zinc-500 sm:block">{getPaceDeltaLabel(group, isPlannedOnly)}</p></div>{expanded ? <div id={`support-step-laps-${group.stepIndex}`} className="border-b border-white/[0.07] px-3 py-3 sm:px-5"><LapDetails group={group} /></div> : null}</Fragment>;
    })}
    {visibleExtraLaps.length > 0 ? <><div className="grid grid-cols-[1fr_auto] gap-4 border-b border-white/[0.07] py-5 sm:grid-cols-[1.1fr_0.8fr_1.5fr_auto] sm:items-center"><div className="flex items-center gap-2"><button type="button" onClick={() => setUnassignedExpanded((current) => !current)} className="inline-flex h-8 w-8 items-center justify-center text-zinc-600 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400" aria-expanded={unassignedExpanded} aria-controls="workout-extra-laps" aria-label={unassignedExpanded ? 'Collapse extra laps' : 'Expand extra laps'} data-testid="workout-extra-expand"><ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${unassignedExpanded ? 'rotate-180' : ''}`} /></button><div><p className="font-medium text-zinc-300">Extra KM</p><p className="mt-1 text-xs text-zinc-600">Not planned</p></div></div><p className="text-right text-sm text-zinc-600 sm:text-left">—</p><p className="col-span-2 text-sm tabular-nums text-zinc-400 sm:col-span-1">{extraSummary.distance} · {extraSummary.duration} · {extraSummary.pace}</p><p className="hidden text-right text-sm text-zinc-600 sm:block">—</p></div>{unassignedExpanded ? <div id="workout-extra-laps" data-testid="workout-extra-laps" className="overflow-x-auto border-b border-white/[0.07] px-3 py-3 sm:px-5"><table className="w-full min-w-[32rem] text-xs sm:text-sm" aria-label="Extra KM laps"><thead><tr className="border-b border-white/10 text-zinc-600"><th className="px-2 py-2 text-left font-medium">Lap</th><th className="px-2 py-2 text-left font-medium">Duration</th><th className="px-2 py-2 text-left font-medium">Distance</th><th className="px-2 py-2 text-left font-medium">Pace</th><th className="px-2 py-2 text-right font-medium">HR</th></tr></thead><tbody>{unassignedRows.map((lap) => <tr key={`unassigned-${lap.lapIndex}`} className="border-b border-white/[0.06] last:border-0"><td className="px-2 py-2.5 text-zinc-300">{lap.lapIndex}</td><td className="px-2 py-2.5 text-zinc-400">{lap.timeLabel}</td><td className="px-2 py-2.5 text-zinc-400">{formatDistanceValue(lap.distanceKm)}</td><td className="px-2 py-2.5 text-zinc-300">{lap.paceLabel}</td><td className="px-2 py-2.5 text-right text-zinc-400">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody></table></div> : null}</> : null}
  </div></section>;
}
