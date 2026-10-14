import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { CalendarDays, ChevronDown } from 'lucide-react';
import type { WorkoutDetailsDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { Card } from '../components/ui/card';
import { LoadingState } from '../components/LoadingState';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { getIconSemanticClass } from '../design/iconSemantics';
import { useSession } from '../session-provider';
import { formatAppDate, formatDistance, formatDuration, formatDurationText, formatPace, formatPaceRange, formatPaceText } from '../utils/formatters';
import { getRunOrigin, getRunOriginLabel } from '../utils/runningActivities';
import {
  describePaceTargetDelta,
  evaluatePaceAgainstTarget,
  formatWorkoutSplit,
  getActualPaceSecondsForDisplay,
  getPlannedPaceRange,
  getPlannedRestLabel,
  normalizeWorkoutStepType,
  summarizeMainSetPaces,
  summarizeSupportingActuals,
  type PaceTargetDeltaView,
  type PaceTargetStatus,
} from '../utils/workoutDetailsPresentation';

const EXTRA_DISTANCE_TOLERANCE_KM = 0.05;
const EXTRA_DURATION_TOLERANCE_SECONDS = 30;
const NO_PLANNED_STEPS_MESSAGE = 'This workout does not contain planned steps.';

function formatDistanceValue(value: number) {
  return Number.isFinite(value) && value > 0 ? formatDistance(value) : '—';
}

function formatWorkoutLapDuration(lap: WorkoutLapDto) {
  if (lap.timeSeconds > 0) return formatDuration(lap.timeSeconds);
  const source = lap.time?.trim() || '';
  return source && source !== '00:00' && source !== '00:00:00' ? formatDurationText(source) : '—';
}

function formatLapPace(lap: WorkoutLapDto) {
  if (lap.avgPace?.trim()) return formatPaceText(lap.avgPace);
  return formatPace(lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : null);
}

function getPlannedPaceLabel(group: WorkoutStepGroupDto) {
  const target = getPlannedPaceRange(group);
  if (target) return formatPaceRange(target.fastestSeconds, target.slowestSeconds);
  const effort = (group.plannedNotes?.trim() || '').match(/\b(walk|fast|medium|easy)\b/i)?.[1];
  return effort ? `${effort[0].toUpperCase()}${effort.slice(1).toLowerCase()}` : '—';
}

function getActualPaceLabel(group: WorkoutStepGroupDto) {
  return formatPace(getActualPaceSecondsForDisplay(group));
}

function getPaceDeltaLabel(group: WorkoutStepGroupDto, isPlannedOnly: boolean): PaceTargetDeltaView {
  if (isPlannedOnly || !group.hasActualData || !group.hasReliableMapping) return describePaceTargetDelta(null);
  return describePaceTargetDelta(evaluatePaceAgainstTarget(getActualPaceSecondsForDisplay(group), getPlannedPaceRange(group)));
}

const PACE_STATUS_CLASS: Record<PaceTargetStatus, string> = {
  on_target: 'text-status-on-target',
  slow: 'text-status-slow',
  fast: 'text-status-fast',
};

function getPaceStatusClass(status: PaceTargetStatus | null) {
  return status ? PACE_STATUS_CLASS[status] : 'text-zinc-500';
}

// Status is shown by color plus the sign/check symbol, a word on wider screens and a
// screen-reader description, so it never depends on color alone.
function PaceDeltaValue({ delta }: { delta: PaceTargetDeltaView }) {
  return <><span aria-hidden="true">{delta.text}</span>{delta.word ? <span aria-hidden="true" className="hidden text-[0.8em] font-medium sm:inline"> {delta.word}</span> : null}<span className="sr-only">{delta.description}</span></>;
}

function PaceTargetLegend() {
  return <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-500" data-testid="pace-target-legend"><span><span aria-hidden="true" className="font-semibold text-status-on-target">✓</span> within target pace</span><span><span aria-hidden="true" className="font-semibold text-status-slow">+</span> slower than target</span><span><span aria-hidden="true" className="font-semibold text-status-fast">−</span> faster than target</span></p>;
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

function LapDetails({ group }: { group: WorkoutStepGroupDto }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] table-fixed text-xs sm:text-sm" aria-label={`Laps for ${normalizeWorkoutStepType(group.intensity)}, step ${group.stepIndex + 1}`}>
        <thead><tr className="border-b border-white/10 text-[10px] uppercase tracking-[0.1em] text-zinc-600"><th className="w-12 px-2 py-2 text-left font-medium">Lap</th><th className="px-2 py-2 text-left font-medium">Duration</th><th className="px-2 py-2 text-left font-medium">Distance</th><th className="px-2 py-2 text-left font-medium">Pace</th><th className="px-2 py-2 text-right font-medium">HR</th></tr></thead>
        <tbody>{group.actualLaps.map((lap) => <tr key={`lap-${group.stepIndex}-${lap.lapIndex}`} className="border-b border-white/[0.06] last:border-0"><td className="px-2 py-2.5 tabular-nums text-zinc-300">{lap.lapIndex + 1}</td><td className="px-2 py-2.5 tabular-nums text-zinc-400">{formatWorkoutLapDuration(lap)}</td><td className="px-2 py-2.5 tabular-nums text-zinc-400">{formatDistanceValue(lap.distanceKm)}</td><td className="px-2 py-2.5 tabular-nums text-zinc-300">{formatLapPace(lap)}</td><td className="px-2 py-2.5 text-right tabular-nums text-zinc-400">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody>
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
  const [expandedStepIndexes, setExpandedStepIndexes] = useState<number[]>([]);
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
  const allMainSetGroups = useMemo(() => meaningfulStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) === 'Run'), [meaningfulStepGroups]);
  const supportingStepGroups = useMemo(() => meaningfulStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) !== 'Run'), [meaningfulStepGroups]);
  const mainSetSummary = useMemo(() => summarizeMainSetPaces(allMainSetGroups), [allMainSetGroups]);
  const supportingSummary = useMemo(() => summarizeSupportingActuals(supportingStepGroups, meaningfulExtraLaps), [meaningfulExtraLaps, supportingStepGroups]);
  const mainSetTitle = useMemo(() => {
    if (allMainSetGroups.length === 0) return isActualOnly ? 'Recorded laps' : 'Main set';
    const splits = allMainSetGroups.map(formatWorkoutSplit);
    const first = splits[0];
    if (first !== '—' && splits.every((split) => split === first) && splits.length > 1) return `${first} × ${splits.length} · Interval`;
    if (first !== '—' && splits.length === 1) return `${first} · Run`;
    return 'Main set';
  }, [allMainSetGroups, isActualOnly]);
  const displayWorkoutTitle = routeState?.workoutTitle?.trim() || workout?.displayTitle || workout?.workoutName || '';
  const workoutOrigin = workout ? getRunOrigin(workout) : 'garmin';

  useEffect(() => { setExpandedStepIndexes([]); }, [workout?.activityId]);
  useEffect(() => {
    if (!workout || !plannedVsActualRef.current) return;
    if (routeState?.focusPlannedVsActual || location.hash === '#planned-vs-actual') plannedVsActualRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, location.state, routeState?.focusPlannedVsActual, workout]);

  const toggleExpandedStep = (stepIndex: number) => setExpandedStepIndexes((current) => current.includes(stepIndex) ? current.filter((value) => value !== stepIndex) : [...current, stepIndex]);
  const backNavigation = <PageBackNavigation fallback={backFallback} allowedOrigins={[{ to: '/', label: 'Home' }, { to: '/calendar', label: 'Calendar' }, { to: '/planning/athlete-view', label: 'Athlete Workouts' }]} className="mb-5" />;

  if (!athleteEmail) return <div className="app-screen bg-zinc-950 text-white"><div className="app-content px-4 pt-safe pt-5 pb-6">{backNavigation}<Card className="mx-auto max-w-md border-zinc-800 bg-zinc-900/50 p-6"><p className="text-sm text-zinc-300">Missing athlete context.</p></Card></div></div>;
  if (loading) return <LoadingState />;
  if (error || !workout) return <div className="app-screen bg-zinc-950 text-white"><div className="app-content px-4 pt-safe pt-5 pb-6">{backNavigation}<Card className="mx-auto max-w-md border-zinc-800 bg-zinc-900/50 p-6"><p className="text-zinc-300">{error || 'Workout not found'}</p></Card></div></div>;

  return (
    <main className="app-screen min-h-screen overflow-x-hidden bg-[#080a0d] text-zinc-100" data-testid="workout-details-v2">
      <div className="app-content mx-auto w-full max-w-[1520px] px-4 pb-20 pt-safe sm:px-7 lg:px-12 xl:px-16">
        {backNavigation}
        <header className="border-b border-white/10 pb-8 sm:pb-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-300">Workout Details</p>
          <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-white break-words sm:text-5xl">{displayWorkoutTitle}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-zinc-500"><span className="inline-flex items-center gap-2"><CalendarDays className={`h-4 w-4 ${getIconSemanticClass('date')}`} />{formatAppDate(workout.activityDate || workout.date)}</span><span aria-hidden="true" className="h-1 w-1 rounded-full bg-zinc-700" /><span>{workout.sport}</span>{workoutOrigin === 'garmin' ? <><span aria-hidden="true" className="h-1 w-1 rounded-full bg-zinc-700" /><span>{getRunOriginLabel(workoutOrigin)}</span></> : null}</div>
          <dl className="mt-8 grid grid-cols-3 gap-x-2 border-t border-white/10 pt-6 sm:gap-x-8 lg:gap-x-12" data-testid="workout-summary-metrics"><div className="min-w-0"><dt className="whitespace-nowrap text-[11px] font-medium text-zinc-500 sm:text-sm">Distance</dt><dd className="mt-1.5 whitespace-nowrap text-base font-semibold tabular-nums text-zinc-100 sm:text-xl">{formatDistance(workout.totalDistanceKm)}</dd></div><div className="min-w-0"><dt className="whitespace-nowrap text-[11px] font-medium text-zinc-500 sm:text-sm">Duration</dt><dd className="mt-1.5 whitespace-nowrap text-base font-semibold tabular-nums text-zinc-100 sm:text-xl">{formatDuration(workout.totalTimeSeconds)}</dd></div><div className="min-w-0"><dt className="whitespace-nowrap text-[11px] font-medium text-zinc-500 sm:text-sm">Run Avg Pace</dt><dd className="mt-1.5 whitespace-nowrap text-base font-semibold tabular-nums text-zinc-100 sm:text-xl">{formatPaceText(workout.avgPace)}</dd></div></dl>
        </header>

        <section ref={plannedVsActualRef} id="planned-vs-actual" className="pb-14 pt-10 sm:pb-20 sm:pt-14" aria-labelledby="main-set-heading">
          <div className="flex flex-col justify-between gap-7 border-b border-white/15 pb-7 lg:flex-row lg:items-end"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-zinc-500">{isActualOnly ? 'Activity detail' : 'Main set'}</p><h2 id="main-set-heading" className="mt-3 text-2xl font-semibold tracking-[-0.025em] text-white sm:text-4xl">{mainSetTitle}</h2></div>{!isActualOnly && allMainSetGroups.length > 0 ? <dl className="grid grid-cols-3 gap-x-5 sm:gap-x-12"><div><dt className="whitespace-nowrap text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600 sm:text-[11px] sm:tracking-[0.12em]">Planned avg</dt><dd className="mt-2 whitespace-nowrap text-sm font-semibold tabular-nums text-zinc-200 sm:text-lg">{mainSetSummary.plannedLabel}</dd></div><div><dt className="whitespace-nowrap text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600 sm:text-[11px] sm:tracking-[0.12em]">Actual avg</dt><dd className="mt-2 whitespace-nowrap text-sm font-semibold tabular-nums text-white sm:text-lg">{isPlannedOnly ? '—' : mainSetSummary.actualLabel}</dd></div><div><dt className="text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-600 sm:text-[11px] sm:tracking-[0.12em]">Δ</dt><dd className={`mt-2 whitespace-nowrap text-sm font-semibold tabular-nums sm:text-lg ${isPlannedOnly || isLegacyFallback ? 'text-zinc-500' : getPaceStatusClass(mainSetSummary.delta.status)}`}>{isPlannedOnly || isLegacyFallback ? '—' : mainSetSummary.deltaLabel}{isPlannedOnly || isLegacyFallback ? null : <span className="sr-only"> {mainSetSummary.delta.description}</span>}</dd></div></dl> : null}</div>
          {isLegacyFallback ? <p className="mt-5 border-l-2 border-amber-500/50 pl-4 text-sm leading-6 text-amber-100">Reliable step-to-lap linkage is missing for this saved workout. Available planned and recorded data remain separate where a match is uncertain.</p> : null}
          {isPlannedOnly ? <p className="mt-5 border-l-2 border-zinc-700 pl-4 text-sm leading-6 text-zinc-400">Planned workout structure is available, but no recorded laps were saved for this session.</p> : null}
          {isActualOnly ? <RecordedLaps workout={workout} /> : allMainSetGroups.length > 0 ? (
            <><div className="mt-2 w-full overflow-x-hidden sm:overflow-x-auto" data-testid="main-set-table-scroll"><table className="w-full table-fixed border-collapse sm:min-w-[680px]" data-testid="workout-comparison-table" data-layout="v2-main-set"><thead><tr className="border-b border-white/10 text-left text-[9px] font-semibold uppercase tracking-[0.04em] text-zinc-600 sm:text-[11px] sm:tracking-[0.13em]"><th className="w-[18%] px-0.5 py-3 sm:w-[25%] sm:px-1 sm:py-4">Split</th><th className="w-[24%] px-0.5 py-3 sm:w-[21%] sm:px-4 sm:py-4"><span className="sm:hidden">Plan</span><span className="hidden sm:inline">Planned pace</span></th><th className="w-[15%] px-0.5 py-3 sm:w-[17%] sm:px-4 sm:py-4">Rest</th><th className="w-[27%] px-0.5 py-3 sm:w-[25%] sm:px-4 sm:py-4"><span className="sm:hidden">Actual</span><span className="hidden sm:inline">Actual pace</span></th><th className="w-[16%] px-0.5 py-3 text-right sm:w-[12%] sm:px-1 sm:py-4">Δ</th></tr></thead><tbody>{allMainSetGroups.map((group) => {
              const expandable = !isPlannedOnly && group.actualLaps.length > 0;
              const expanded = expandable && expandedStepIndexes.includes(group.stepIndex);
              const delta = getPaceDeltaLabel(group, isPlannedOnly);
              return <Fragment key={`group-${group.stepIndex}`}><tr className="border-b border-white/[0.07] transition-colors hover:bg-white/[0.025]" data-testid={`workout-step-row-${group.stepIndex}`}><td className="px-0.5 py-3 text-[11px] font-semibold text-zinc-100 sm:px-1 sm:py-4 sm:text-base"><div className="flex items-center gap-1 sm:gap-2">{expandable ? <button type="button" onClick={() => toggleExpandedStep(group.stepIndex)} className="inline-flex h-6 w-4 shrink-0 items-center justify-center text-zinc-600 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 sm:h-8 sm:w-8" aria-expanded={expanded} aria-controls={`workout-step-laps-${group.stepIndex}`} aria-label={`${expanded ? 'Collapse' : 'Expand'} lap details for split ${formatWorkoutSplit(group)}`} data-testid={`workout-step-expand-${group.stepIndex}`}><ChevronDown aria-hidden="true" className={`h-3 w-3 transition-transform sm:h-4 sm:w-4 ${expanded ? 'rotate-180' : ''}`} /></button> : <span className="h-6 w-4 sm:h-8 sm:w-8" />}<span className="whitespace-nowrap" data-testid={`workout-step-label-${group.stepIndex}`}>{formatWorkoutSplit(group)}</span></div></td><td className="whitespace-nowrap px-0.5 py-3 text-[11px] tabular-nums text-zinc-400 sm:px-4 sm:py-4 sm:text-base">{getPlannedPaceLabel(group)}</td><td className="whitespace-nowrap px-0.5 py-3 text-[11px] tabular-nums text-zinc-500 sm:px-4 sm:py-4 sm:text-base">{getPlannedRestLabel(meaningfulStepGroups, group)}</td><td className="whitespace-nowrap px-0.5 py-3 text-[11px] font-semibold tabular-nums text-white sm:px-4 sm:py-4 sm:text-base">{getActualPaceLabel(group)}</td><td className={`whitespace-nowrap px-0.5 py-3 text-right text-[11px] font-semibold tabular-nums sm:px-1 sm:py-4 sm:text-base ${getPaceStatusClass(delta.status)}`}><PaceDeltaValue delta={delta} /></td></tr>{expanded ? <tr className="border-b border-white/[0.07] bg-white/[0.015]" id={`workout-step-laps-${group.stepIndex}`} data-testid={`workout-step-laps-${group.stepIndex}`}><td colSpan={5} className="px-3 py-3 sm:px-5"><LapDetails group={group} /></td></tr> : null}</Fragment>;
            })}</tbody></table></div>
            {isPlannedOnly ? null : <PaceTargetLegend />}</>
          ) : <p className="mt-7 text-sm text-zinc-400">{NO_PLANNED_STEPS_MESSAGE}</p>}
        </section>

        <section className="border-t border-white/10 py-8 sm:py-10" aria-label="Other workout summary" data-testid="other-workout-summary">
          <dl className="grid grid-cols-3 gap-x-2 sm:gap-x-8 lg:gap-x-12"><div className="min-w-0"><dt className="whitespace-nowrap text-[11px] font-medium text-zinc-500 sm:text-sm">Other distance</dt><dd className="mt-1.5 whitespace-nowrap text-base font-semibold tabular-nums text-zinc-200 sm:text-xl">{supportingSummary.distanceKm ? formatDistanceValue(supportingSummary.distanceKm) : '—'}</dd></div><div className="min-w-0"><dt className="whitespace-nowrap text-[11px] font-medium text-zinc-500 sm:text-sm">Other duration</dt><dd className="mt-1.5 whitespace-nowrap text-base font-semibold tabular-nums text-zinc-200 sm:text-xl">{supportingSummary.timeSeconds ? formatDuration(supportingSummary.timeSeconds) : '—'}</dd></div><div className="min-w-0"><dt className="whitespace-nowrap text-[11px] font-medium text-zinc-500 sm:text-sm">Other avg pace</dt><dd className="mt-1.5 whitespace-nowrap text-base font-semibold tabular-nums text-zinc-200 sm:text-xl">{formatPace(supportingSummary.avgPaceSeconds)}</dd></div></dl>
        </section>
      </div>
    </main>
  );
}

function RecordedLaps({ workout }: { workout: WorkoutDetailsDto }) {
  if (workout.laps.length === 0) return <p className="mt-7 text-sm text-zinc-400">No recorded laps are available for this Garmin run.</p>;
  return <div className="mt-7 w-full overflow-x-auto" data-testid="recorded-laps-scroll"><table className="w-full min-w-[42rem] border-collapse text-sm" data-testid="recorded-laps-table"><thead><tr className="border-b border-white/10 text-left text-[11px] uppercase tracking-[0.13em] text-zinc-600"><th className="px-1 py-4">Lap</th><th className="px-4 py-4">Distance</th><th className="px-4 py-4">Duration</th><th className="px-4 py-4">Pace</th><th className="px-1 py-4 text-right">HR</th></tr></thead><tbody>{workout.laps.map((lap) => <tr key={`actual-lap-${lap.lapIndex}`} className="border-b border-white/[0.07]"><td className="px-1 py-4 text-zinc-200">{lap.lapIndex + 1}</td><td className="px-4 py-4 text-zinc-400">{formatDistanceValue(lap.distanceKm)}</td><td className="px-4 py-4 text-zinc-400">{formatWorkoutLapDuration(lap)}</td><td className="px-4 py-4 font-semibold text-zinc-100">{formatLapPace(lap)}</td><td className="px-1 py-4 text-right text-zinc-400">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody></table></div>;
}
