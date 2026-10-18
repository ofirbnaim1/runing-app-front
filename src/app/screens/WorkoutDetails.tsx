import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { markCoachWorkoutSeen } from '../api/coach';
import { useLocation, useNavigate, useParams } from 'react-router';
import { CalendarDays, ChevronDown, GitCompareArrows } from 'lucide-react';
import type { WorkoutComplianceStepDto, WorkoutDetailsDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { fetchWorkoutDetails } from '../api/runcompare';
import { toApiError } from '../api/client';
import { readExecutionStatus } from '../api/execution-status';
import { GlassCard, GlassEmptyState, GlassLoadingState, ProgressBar, Ring, StatusBadge, ToneBadge } from '../components/glass';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { compareHref } from '../navigation/compareSelection.ts';
import { ShareRunButton } from '../components/share/ShareComposer';
import { parseIntervalPattern } from '../utils/intervalPattern';
import { inferWorkoutTypeFromName } from '../components/planning/workout-code';
import { WorkoutStreamsSection } from '../components/workouts/WorkoutStreamsSection';
import { PaceByStepChart } from '../components/workouts/PaceByStepChart';
import { useWorkoutStream } from '../components/workouts/useWorkoutStream';
import { buildAltitudeProfile, formatGrade, lapGrades } from '../utils/streamAnalysis';
import { buildPlanSpans } from '../utils/planOverlay';
import { WorkoutThreadSection } from '../components/workouts/WorkoutThreadSection';
import { AthleteFeedbackCard, AthleteFeedbackReadOnlyCard, FEEDBACK_CARD_ID } from '../components/workouts/AthleteFeedback';
import { useSession } from '../session-provider';
import { formatAppDate, formatDistance, formatDistanceValue as formatKm, formatDuration, formatDurationText, formatPace, formatPaceRange, formatPaceText } from '../utils/formatters';
import { AVG_PACE_LABEL, formatAvgPace } from '../utils/paceMetrics';

import { canEditFeedback } from '../utils/athleteFeedback';
import {
  buildComplianceSummaryView,
  buildPaceChart,
  buildPaceChartInputs,
  describeActivityMatchSource,
  describeComplianceResult,
  describeComplianceStepDelta,
  formatEasyTargetLabel,
  getStatusBadgeDetail,
  indexComplianceSteps,
  indexOneSidedPaceTargets,
  type ComplianceTone,
} from '../utils/workoutCompliance';
import {
  EASY_SLOWER_IS_FINE,
  describeOneSidedPaceDelta,
  describePaceTargetDelta,
  evaluateOneSidedPace,
  evaluatePaceAgainstTarget,
  formatWorkoutSplit,
  getActualPaceSecondsForDisplay,
  getPlannedPaceRange,
  getPlannedRestLabel,
  normalizeWorkoutStepType,
  summarizeMainSetPaces,
  summarizeSupportingPhases,
  type OneSidedPaceTarget,
  type PaceTargetDeltaView,
  type PaceTargetStatus,
} from '../utils/workoutDetailsPresentation';
import { getTimeLocale, ltr, t, tk, tn } from '../i18n/i18n.ts';
import { AccuracyInfoPopover } from '../components/workouts/AccuracyInfoPopover';

const NO_PLANNED_STEPS_MESSAGE = tk('This workout does not contain planned steps.');

const EFFORT_WORDS: Record<string, string> = { walk: tk('Walk'), fast: tk('Fast'), medium: tk('Medium'), easy: tk('Easy') };

const TONE_COLOR: Record<ComplianceTone, string> = {
  actual: 'var(--g-actual)',
  partial: 'var(--g-partial)',
  missed: 'var(--g-missed)',
  planned: 'var(--g-planned)',
  neutral: 'var(--g-text-2)',
};

function formatDistanceValue(value: number) {
  return Number.isFinite(value) && value > 0 ? formatDistance(value) : '—';
}

function formatWorkoutLapDuration(lap: WorkoutLapDto) {
  if (lap.timeSeconds > 0) return formatDuration(lap.timeSeconds);
  const source = lap.time?.trim() || '';
  return source && source !== '00:00' && source !== '00:00:00' ? formatDurationText(source) : '—';
}

// On phones the step table drops the pace unit (it is shown in the summary) so columns do not collide.
function CompactPace({ label }: { label: string }) {
  const space = label.lastIndexOf(' ');
  if (space < 0) return <>{label}</>;
  return <><span className="sm:hidden">{label.slice(0, space)}</span><span className="hidden sm:inline">{label}</span></>;
}

function formatLapPace(lap: WorkoutLapDto) {
  if (lap.avgPace?.trim()) return formatPaceText(lap.avgPace);
  return formatPace(lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : null);
}

function getPlannedPaceLabel(group: WorkoutStepGroupDto) {
  const target = getPlannedPaceRange(group);
  if (target) return <CompactPace label={formatPaceRange(target.fastestSeconds, target.slowestSeconds)} />;
  const effort = (group.plannedNotes?.trim() || '').match(/\b(walk|fast|medium|easy)\b/i)?.[1];
  return effort ? t(EFFORT_WORDS[effort.toLowerCase()]) : '—';
}

function getActualPaceLabel(group: WorkoutStepGroupDto) {
  return <CompactPace label={formatPace(getActualPaceSecondsForDisplay(group))} />;
}

function getPaceDeltaLabel(group: WorkoutStepGroupDto, isPlannedOnly: boolean): PaceTargetDeltaView {
  if (isPlannedOnly || !group.hasActualData || !group.hasReliableMapping) return describePaceTargetDelta(null);
  return describePaceTargetDelta(evaluatePaceAgainstTarget(getActualPaceSecondsForDisplay(group), getPlannedPaceRange(group)));
}

// The row delta comes from the backend's per-step result (same range and tolerance as the status badge);
// the client-side comparison is only the fallback for older responses.
function getStepDelta(group: WorkoutStepGroupDto, isPlannedOnly: boolean, easy: OneSidedPaceTarget | null, complianceStep: WorkoutComplianceStepDto | undefined): PaceTargetDeltaView {
  return (!isPlannedOnly && group.hasActualData && group.hasReliableMapping ? describeComplianceStepDelta(complianceStep) : null)
    ?? (easy ? getEasyPaceDeltaLabel(group, isPlannedOnly, easy) : getPaceDeltaLabel(group, isPlannedOnly));
}

// Easy steps are one-sided: only "too fast" is a problem, slower than the easy range reads as fine.
function getEasyPaceDeltaLabel(group: WorkoutStepGroupDto, isPlannedOnly: boolean, easy: OneSidedPaceTarget): PaceTargetDeltaView {
  if (isPlannedOnly || !group.hasActualData || !group.hasReliableMapping) return describePaceTargetDelta(null);
  return describeOneSidedPaceDelta(evaluateOneSidedPace(getActualPaceSecondsForDisplay(group), easy.range, easy.tolerance));
}

// "Easy · 5:20–5:45 /km" with the hint under it on wider screens (the legend repeats it on phones).
function EasyTargetLabel({ easy }: { easy: OneSidedPaceTarget }) {
  return <span className="flex flex-col whitespace-normal sm:block" title={t(EASY_SLOWER_IS_FINE)}><span className="sr-only">{formatEasyTargetLabel(easy)}. {t(EASY_SLOWER_IS_FINE)}.</span><span aria-hidden="true">{t('Easy')}<span className="hidden sm:inline"> · </span></span><span aria-hidden="true" className="whitespace-nowrap">{formatPaceRange(easy.range.fastestSeconds, easy.range.slowestSeconds)}</span><span aria-hidden="true" className="hidden text-[0.8em] text-g-muted sm:block">{t(EASY_SLOWER_IS_FINE)}</span></span>;
}

const PACE_STATUS_CLASS: Record<PaceTargetStatus, string> = {
  on_target: 'text-status-on-target',
  slow: 'text-status-slow',
  fast: 'text-status-fast',
};

function getPaceStatusClass(status: PaceTargetStatus | null) {
  return status ? PACE_STATUS_CLASS[status] : 'text-g-muted';
}

// Status is shown by color plus the sign/check symbol, a word on wider screens and a
// screen-reader description, so it never depends on color alone.
function PaceDeltaValue({ delta }: { delta: PaceTargetDeltaView }) {
  return <><span aria-hidden="true">{delta.text}</span>{delta.word ? <span aria-hidden="true" className="hidden text-[0.8em] font-medium sm:inline"> {delta.word}</span> : null}<span className="sr-only">{delta.description}</span></>;
}

function PaceTargetLegend({ hasEasySteps = false }: { hasEasySteps?: boolean }) {
  return <p className="g-small g-muted mt-4 flex flex-wrap gap-x-5 gap-y-1" data-testid="pace-target-legend"><span><span aria-hidden="true" className="font-semibold text-status-on-target">✓</span> {t('within target pace')}</span><span><span aria-hidden="true" className="font-semibold text-status-slow">+</span> {t('slower than target')}</span><span><span aria-hidden="true" className="font-semibold text-status-fast">−</span> {t('faster than target')}</span>{hasEasySteps ? <span data-testid="pace-target-legend-easy"><span aria-hidden="true" className="font-semibold text-status-on-target">✓</span> {t('Easy steps: {text}', { text: t(EASY_SLOWER_IS_FINE).toLowerCase() })}</span> : null}</p>;
}

function isMeaningfulWorkoutStepGroup(group: WorkoutStepGroupDto) {
  return Boolean(group.hasActualData || group.plannedDistanceKm > 0 || group.plannedTimeSeconds > 0 || group.plannedNotes?.trim() || group.plannedPrimaryDisplay?.trim() || group.plannedPaceDisplay?.trim());
}

type LapGradeMap = ReadonlyMap<number, number | null>;

/** Grade % column cell; the column only exists when the stream gave at least one grade. */
function hasAnyLapGrade(grades: LapGradeMap | undefined, laps: ReadonlyArray<WorkoutLapDto>) {
  return Boolean(grades && laps.some((lap) => grades.get(lap.lapIndex) != null));
}

function LapDetails({ group, grades }: { group: WorkoutStepGroupDto; grades?: LapGradeMap }) {
  const showGrade = hasAnyLapGrade(grades, group.actualLaps);
  return (
    <div className="g-table-scroll">
      <table className="g-table w-full min-w-[34rem] table-fixed text-xs sm:text-sm" aria-label={t('Laps for {type}, step {number}', { type: t(normalizeWorkoutStepType(group.intensity)), number: group.stepIndex + 1 })}>
        <thead><tr><th className="w-12">{t('Lap')}</th><th>{t('Duration')}</th><th>{t('Distance')}</th><th>{t('Pace')}</th>{showGrade ? <th>{t('Grade %')}</th> : null}<th className="text-end">{t('HR')}</th></tr></thead>
        <tbody>{group.actualLaps.map((lap) => <tr key={`lap-${group.stepIndex}-${lap.lapIndex}`}><td className="g-num">{lap.lapIndex + 1}</td><td className="g-num g-sub">{formatWorkoutLapDuration(lap)}</td><td className="g-num g-sub">{formatDistanceValue(lap.distanceKm)}</td><td className="g-num">{formatLapPace(lap)}</td>{showGrade ? <td className="g-num g-sub" data-testid={`lap-grade-${lap.lapIndex}`}>{ltr(formatGrade(grades?.get(lap.lapIndex)))}</td> : null}<td className="g-num g-sub text-end">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

// Phone portrait: one stacked card per step instead of a five-column table, so nothing overlaps at 320-480px.
function MainSetStepCards({ groups, allGroups, easyTargets, complianceSteps, isPlannedOnly, expandedStepIndexes, onToggle, lapGrades }: {
  groups: WorkoutStepGroupDto[];
  allGroups: WorkoutStepGroupDto[];
  easyTargets: ReadonlyMap<number, OneSidedPaceTarget>;
  complianceSteps: ReadonlyMap<number, WorkoutComplianceStepDto>;
  isPlannedOnly: boolean;
  expandedStepIndexes: number[];
  onToggle: (stepIndex: number) => void;
  lapGrades?: LapGradeMap;
}) {
  return (
    <ul className="m-0 mt-4 flex list-none flex-col gap-2.5 p-0 sm:hidden" data-testid="main-set-step-cards">
      {groups.map((group) => {
        const expandable = !isPlannedOnly && group.actualLaps.length > 0;
        const expanded = expandable && expandedStepIndexes.includes(group.stepIndex);
        const easy = easyTargets.get(group.stepIndex) ?? null;
        const delta = getStepDelta(group, isPlannedOnly, easy, complianceSteps.get(group.stepIndex));
        const complianceStep = complianceSteps.get(group.stepIndex);
        const result = describeComplianceResult(complianceStep);
        const rest = getPlannedRestLabel(allGroups, group);
        const header = (
          <>
            {expandable ? <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-g-muted transition-transform ${expanded ? 'rotate-180' : ''}`} /> : null}
            <span className="min-w-0 flex-1 truncate text-start text-base font-semibold text-g-text">{formatWorkoutSplit(group)}</span>
            {result ? <ToneBadge tone={result.tone} title={result.description}>{result.label}</ToneBadge> : null}
            {complianceStep?.tooFast ? <span className="g-small shrink-0 text-partial">{t('too fast')}</span> : null}
          </>
        );
        return (
          <GlassCard as="li" variant="tile" padding="none" key={`card-${group.stepIndex}`} className="px-3 py-2" data-testid={`workout-step-card-${group.stepIndex}`}>
            {expandable ? (
              <button
                type="button"
                className="flex min-h-11 w-full items-center gap-2 rounded-lg border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
                onClick={() => onToggle(group.stepIndex)}
                aria-expanded={expanded}
                aria-controls={`workout-step-card-laps-${group.stepIndex}`}
                aria-label={expanded ? t('Collapse lap details for step {split}', { split: formatWorkoutSplit(group) }) : t('Expand lap details for step {split}', { split: formatWorkoutSplit(group) })}
                data-testid={`workout-step-card-expand-${group.stepIndex}`}
              >
                {header}
              </button>
            ) : (
              <div className="flex min-h-11 items-center gap-2">{header}</div>
            )}
            <dl className="m-0 grid grid-cols-3 gap-x-2 pb-1">
              <div className="min-w-0"><dt className="g-label leading-tight">{t('Plan')}</dt><dd className="m-0 mt-1 text-sm font-semibold tabular-nums text-g-text-2">{easy ? <EasyTargetLabel easy={easy} /> : getPlannedPaceLabel(group)}</dd></div>
              <div className="min-w-0"><dt className="g-label leading-tight">{t('Actual')}</dt><dd className="m-0 mt-1 text-sm font-semibold tabular-nums text-g-text">{getActualPaceLabel(group)}</dd></div>
              <div className="min-w-0"><dt className="g-label leading-tight">Δ</dt><dd className={`m-0 mt-1 text-sm font-semibold tabular-nums ${getPaceStatusClass(delta.status)}`}><PaceDeltaValue delta={delta} /></dd></div>
            </dl>
            {rest !== '—' ? <p className="g-small g-muted m-0 pb-1">{t('Rest')} <span className="g-num">{rest}</span></p> : null}
            {expanded ? <div id={`workout-step-card-laps-${group.stepIndex}`} className="pb-2" data-testid={`workout-step-card-laps-${group.stepIndex}`}><LapDetails group={group} grades={lapGrades} /></div> : null}
          </GlassCard>
        );
      })}
    </ul>
  );
}

function formatStartTime(startTimeUtc: string | null | undefined) {
  if (!startTimeUtc) return '';
  const parsed = new Date(startTimeUtc);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleTimeString(getTimeLocale(), { hour: '2-digit', minute: '2-digit' });
}

/** Garmin sends the sport as an upper-case code ("RUNNING"); show a localized label for the common ones. */
function sportLabel(sport: string | null | undefined) {
  const key = (sport ?? '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
  if (key === 'running' || key === 'run') return t('Running');
  if (key === 'trail running') return t('Trail running');
  return sport ?? '';
}

export function WorkoutDetails() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { athleteEmail: sessionAthleteEmail, authContext } = useSession();
  const routeState = location.state as { athleteEmail?: string | null; workoutTitle?: string | null; comparisonAvailable?: boolean; plannedWorkoutKey?: string | null; focusPlannedVsActual?: boolean; focusFeedback?: boolean } | null;
  const athleteEmail = routeState?.athleteEmail?.trim() || sessionAthleteEmail;
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  // Only the athlete who ran gives feedback (athletes only ever load their own runs); coaches read it.
  const canGiveFeedback = canEditFeedback(authContext?.role);
  const backFallback = isAthlete ? { to: '/workouts', label: t('Workouts') } : { to: '/planning/athlete-view', label: t('Athlete') };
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

  // A coach opening a run clears its "not seen" dot on the training day (idempotent, best-effort).
  useEffect(() => {
    if (isAthlete || !athleteEmail || !id || !routeState?.athleteEmail) return;
    markCoachWorkoutSeen({ athleteEmail, kind: 'activity', id }).catch(() => undefined);
  }, [isAthlete, athleteEmail, id, routeState?.athleteEmail]);

  const comparisonMode = workout?.plannedVsActual.mode ?? 'actual_only';
  const isLegacyFallback = comparisonMode === 'legacy_fallback';
  const isPlannedOnly = comparisonMode === 'planned_only';
  const isActualOnly = comparisonMode === 'actual_only';
  const meaningfulStepGroups = useMemo(() => (workout?.plannedVsActual.groups ?? []).filter(isMeaningfulWorkoutStepGroup), [workout]);
  const allMainSetGroups = useMemo(() => meaningfulStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) === 'Run'), [meaningfulStepGroups]);
  const supportingStepGroups = useMemo(() => meaningfulStepGroups.filter((group) => normalizeWorkoutStepType(group.intensity) !== 'Run'), [meaningfulStepGroups]);
  // Easy (one-sided) steps: their target is the easy range and slower than it is fine.
  const oneSidedTargets = useMemo(() => indexOneSidedPaceTargets(workout?.compliance?.steps), [workout]);
  const hasEasyMainSetSteps = allMainSetGroups.some((group) => oneSidedTargets.has(group.stepIndex));
  const mainSetSummary = useMemo(() => summarizeMainSetPaces(allMainSetGroups, { oneSided: oneSidedTargets }), [allMainSetGroups, oneSidedTargets]);
  const supportingPhases = useMemo(() => summarizeSupportingPhases(supportingStepGroups), [supportingStepGroups]);
  const complianceView = useMemo(() => buildComplianceSummaryView(workout?.compliance), [workout]);
  const complianceSteps = useMemo(() => indexComplianceSteps(workout?.compliance?.steps), [workout]);
  const hasComplianceSteps = complianceSteps.size > 0;
  const fartlekTitle = routeState?.workoutTitle?.trim() || workout?.displayTitle || workout?.workoutName || '';
  // Fartlek: the chart shows every work and rest segment (10×1′/1′ = 10 + 10).
  const isFartlek = inferWorkoutTypeFromName(fartlekTitle) === 'fartlek' || parseIntervalPattern(fartlekTitle) != null;
  const paceChart = useMemo(() => (isActualOnly ? null : buildPaceChart(buildPaceChartInputs(meaningfulStepGroups, complianceSteps, { includeActual: !isPlannedOnly && !isLegacyFallback, includeRecovery: isFartlek }))), [complianceSteps, isActualOnly, isFartlek, isLegacyFallback, isPlannedOnly, meaningfulStepGroups]);
  const { state: streamState, retry: retryStream } = useWorkoutStream(athleteEmail, id);
  // Lap grade % interpolates the stream altitude at the cumulative lap boundaries (empty without a stream).
  const lapGradeMap = useMemo(() => (streamState.status === 'ready' && workout ? lapGrades(workout.laps, buildAltitudeProfile(streamState.stream.points)) : undefined), [streamState, workout]);
  // Planned steps placed on the run by lap boundaries, for the stream chart's plan overlay.
  const planSpans = useMemo(() => {
    if (!workout || isActualOnly || isPlannedOnly || isLegacyFallback) return undefined;
    const inputs = buildPaceChartInputs(meaningfulStepGroups, complianceSteps, { includeActual: true });
    return buildPlanSpans(workout.laps, meaningfulStepGroups, inputs);
  }, [workout, isActualOnly, isPlannedOnly, isLegacyFallback, meaningfulStepGroups, complianceSteps]);
  const mainSetTitle = useMemo(() => {
    if (allMainSetGroups.length === 0) return isActualOnly ? t('Recorded laps') : t('Main set');
    const splits = allMainSetGroups.map(formatWorkoutSplit);
    const first = splits[0];
    if (first !== '—' && splits.every((split) => split === first) && splits.length > 1) return t('{split} × {count} · Interval', { split: first, count: splits.length });
    if (first !== '—' && splits.length === 1) return t('{split} · Run', { split: first });
    return t('Main set');
  }, [allMainSetGroups, isActualOnly]);
  const displayWorkoutTitle = routeState?.workoutTitle?.trim() || workout?.displayTitle || workout?.workoutName || '';

  useEffect(() => { setExpandedStepIndexes([]); }, [workout?.activityId]);
  useEffect(() => {
    if (!workout || !plannedVsActualRef.current) return;
    if (routeState?.focusPlannedVsActual || location.hash === '#planned-vs-actual') plannedVsActualRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, location.state, routeState?.focusPlannedVsActual, workout]);
  // The Home prompt opens the run with focusFeedback; keyed on the run so a save does not scroll again.
  useEffect(() => {
    if (!workout?.activityId) return;
    if (routeState?.focusFeedback || location.hash === `#${FEEDBACK_CARD_ID}`) document.getElementById(FEEDBACK_CARD_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, routeState?.focusFeedback, workout?.activityId]);

  const toggleExpandedStep = (stepIndex: number) => setExpandedStepIndexes((current) => current.includes(stepIndex) ? current.filter((value) => value !== stepIndex) : [...current, stepIndex]);
  const backNavigation = <PageBackNavigation fallback={backFallback} allowedOrigins={[{ to: '/', label: t('Home') }, { to: '/calendar', label: t('Calendar') }, { to: '/week', label: t('My week') }, { to: '/planning/athlete-view', label: t('Athlete') }, { to: '/planning/assignments', label: t('Scheduled workouts') }]} className="self-start" />;

  if (!athleteEmail) return <div className="app-screen flex flex-col gap-4 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pt-0">{backNavigation}<GlassEmptyState title={t('Missing athlete context.')} className="mx-auto w-full max-w-md" /></div>;
  if (loading) return <GlassLoadingState label={t('Loading workout...')} />;
  if (error || !workout) return <div className="app-screen flex flex-col gap-4 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pt-0">{backNavigation}<GlassEmptyState title={error || t('Workout not found')} className="mx-auto w-full max-w-md" /></div>;

  const executionStatus = readExecutionStatus(workout);
  const matchSourceLabel = describeActivityMatchSource(workout.activityMatchSource);
  const startTime = formatStartTime(workout.startTimeUtc);
  const progressTone = executionStatus === 'partial' ? 'partial' : 'actual';
  const canCompare = Boolean(workout.activityId);
  const statusColumnClass = 'hidden w-[15%] px-0.5 py-3 text-end sm:table-cell sm:px-1 sm:py-4';

  return (
    <main className="app-screen min-w-0 overflow-x-hidden px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)] lg:px-0 lg:pb-2 lg:pt-0" data-testid="workout-details-v2">
      <div className="app-content mx-auto flex w-full max-w-[1520px] flex-col gap-4 lg:gap-5">
        {backNavigation}
        <header className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="g-h1 m-0 break-words">{displayWorkoutTitle}</h1>
              {executionStatus ? <StatusBadge status={executionStatus} label={getStatusBadgeDetail(executionStatus, workout.compliance)} /> : null}
            </div>
            <div className="g-small g-sub flex flex-wrap items-center gap-x-2.5 gap-y-1"><span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden="true" className="h-4 w-4 text-g-muted" />{formatAppDate(workout.localDate || workout.activityDate || workout.date)}{startTime ? ` · ${startTime}` : ''}</span><span aria-hidden="true" className="g-dot h-1 w-1" /><span>{sportLabel(workout.sport)}</span>{matchSourceLabel ? <><span aria-hidden="true" className="g-dot h-1 w-1" /><span>{matchSourceLabel}</span></> : null}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          <ShareRunButton workout={workout} athleteEmail={athleteEmail} title={displayWorkoutTitle} dateText={formatAppDate(workout.localDate || workout.activityDate || workout.date)} />
          {canCompare ? (
            <button type="button" className="g-btn g-btn-sm" onClick={() => navigate(compareHref([workout.activityId]))}>
              <GitCompareArrows aria-hidden="true" />
              {t('Add to compare')}
            </button>
          ) : null}
          </div>
        </header>

        {complianceView?.percent != null ? (
          <GlassCard variant="solid" className="flex items-center gap-5 lg:hidden" role="group" aria-label={t('Plan compliance')}>
            <Ring value={complianceView.percent} size={128} strokeWidth={11} tone={progressTone} label={`${complianceView.percent}%`} sub={t('compliance')} ariaLabel={t('{percent} percent plan compliance', { percent: complianceView.percent })} />
            <dl className="m-0 flex min-w-0 flex-col gap-2">
              <div><dt className="sr-only">{t('Distance')}</dt><dd className="m-0 g-num text-lg">{formatKm(workout.totalDistanceKm)}<span className="g-unit">{complianceView.plannedDistanceKm ? ` / ${formatKm(complianceView.plannedDistanceKm)} ${t('km')}` : ` ${t('km')}`}</span></dd></div>
              {complianceView.stepsHitLabel ? <div><dt className="sr-only">{t('Steps hit')}</dt><dd className="m-0 g-num text-lg">{complianceView.stepsHitLabel}<span className="g-unit"> {t('steps hit')}</span></dd></div> : null}
              {workout.avgHr > 0 ? <div><dt className="sr-only">{t('Avg HR')}</dt><dd className="m-0 g-num text-lg">{Math.round(workout.avgHr)}<span className="g-unit"> {t('avg bpm')}</span></dd></div> : null}
            </dl>
          </GlassCard>
        ) : null}

        <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="workout-summary-metrics">
          <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t('Distance')}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{formatKm(workout.totalDistanceKm)}<span className="g-unit"> {t('km')}</span></dd>{complianceView?.plannedDistanceKm ? <dd className="m-0 g-small g-muted">{t('plan {km} km', { km: formatKm(complianceView.plannedDistanceKm) })}</dd> : null}</div>
          <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t('Duration')}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{formatDuration(workout.totalTimeSeconds)}</dd></div>
          <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t(AVG_PACE_LABEL)}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{formatAvgPace(workout.avgPace)}</dd></div>
          {workout.avgHr > 0 ? <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t('Avg HR')}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{Math.round(workout.avgHr)}<span className="g-unit"> {t('bpm')}</span></dd></div> : null}
          {complianceView?.stepsHitLabel ? <div className="g-glass g-card g-pad-sm flex min-w-0 flex-col gap-1.5"><dt className="g-label">{t('Steps hit')}</dt><dd className="m-0 g-mid g-num whitespace-nowrap">{complianceView.stepsHit}<span className="g-unit">/{complianceView.stepsTotal}</span></dd>{complianceView.missedSteps > 0 ? <dd className="m-0 g-small text-partial">{tn(complianceView.missedSteps, '{count} step missed', '{count} steps missed')}</dd> : complianceView.stepsCompletedLabel ? <dd className="m-0 g-small g-muted">{t('{count} steps completed', { count: complianceView.stepsCompletedLabel })}</dd> : null}</div> : null}
          {complianceView?.percent != null ? <div className="g-glass g-card g-pad-sm hidden min-w-0 flex-col gap-2 lg:flex"><dt className="g-label">{t('Compliance')}</dt><dd className="m-0 g-mid g-num">{complianceView.percent}%</dd><dd className="m-0"><ProgressBar value={complianceView.percent} tone={progressTone} ariaLabel={t('Plan compliance')} /></dd></div> : null}
        </dl>

        {complianceView && (complianceView.paceAccuracyPercent != null || complianceView.distanceAccuracyPercent != null || complianceView.tooFastSteps > 0) ? (
          <div className="flex flex-wrap items-center gap-2" aria-label={t('Compliance details')}>
            {complianceView.paceAccuracyPercent != null ? <ToneBadge tone="planned" plain>{t('Pace accuracy {percent}%', { percent: complianceView.paceAccuracyPercent })}</ToneBadge> : null}
            {complianceView.distanceAccuracyPercent != null ? <ToneBadge tone="planned" plain>{t('Distance accuracy {percent}%', { percent: complianceView.distanceAccuracyPercent })}</ToneBadge> : null}
            {complianceView.paceAccuracyPercent != null || complianceView.distanceAccuracyPercent != null ? <AccuracyInfoPopover /> : null}
            {complianceView.tooFastSteps > 0 ? <ToneBadge tone="partial">{tn(complianceView.tooFastSteps, '{count} easy step run too fast', '{count} easy steps run too fast')}</ToneBadge> : null}
          </div>
        ) : null}

        {canGiveFeedback ? (
          <AthleteFeedbackCard
            activityId={workout.activityId}
            feedback={workout.athleteFeedback}
            onSaved={(saved) => setWorkout((current) => (current ? { ...current, athleteFeedback: saved } : current))}
          />
        ) : (
          <AthleteFeedbackReadOnlyCard feedback={workout.athleteFeedback} />
        )}

        <WorkoutThreadSection kind="activity" id={workout.activityId} athleteEmail={athleteEmail} />

        <div className={`grid min-w-0 grid-cols-1 gap-4 ${paceChart ? 'xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]' : ''}`}>
          {paceChart ? (
            <GlassCard as="section" aria-labelledby="pace-chart-heading" className="flex min-w-0 flex-col gap-4">
              <h2 id="pace-chart-heading" className="g-label m-0">{t('Pace by step · planned target vs actual')}</h2>
              <PaceByStepChart chart={paceChart} />
            </GlassCard>
          ) : null}

          <section ref={plannedVsActualRef} id="planned-vs-actual" className="g-glass g-card g-pad-md min-w-0" aria-labelledby="main-set-heading">
            <div className="flex flex-col justify-between gap-5 border-b border-[var(--g-hair)] pb-5 lg:flex-row lg:items-end"><div><p className="g-label m-0">{isActualOnly ? t('Activity detail') : t('Main set')}</p>{isActualOnly ? <h2 id="main-set-heading" className="sr-only">{mainSetTitle}</h2> : <h2 id="main-set-heading" className="g-h2 mt-2">{mainSetTitle}</h2>}</div>{!isActualOnly && allMainSetGroups.length > 0 ? <dl className="m-0 grid min-w-0 grid-cols-3 gap-x-3 sm:gap-x-10" data-testid="main-set-summary"><div className="min-w-0"><dt className="g-label leading-tight">{t('Planned avg')}</dt><dd className="m-0 mt-2 whitespace-nowrap text-sm font-semibold tabular-nums text-g-text-2 sm:text-lg"><CompactPace label={mainSetSummary.plannedLabel} /></dd></div><div className="min-w-0"><dt className="g-label leading-tight">{t('Actual avg')}</dt><dd className="m-0 mt-2 whitespace-nowrap text-sm font-semibold tabular-nums text-g-text sm:text-lg">{isPlannedOnly ? '—' : <CompactPace label={mainSetSummary.actualLabel} />}</dd></div><div className="min-w-0"><dt className="g-label leading-tight">Δ</dt><dd className={`m-0 mt-2 whitespace-nowrap text-sm font-semibold tabular-nums sm:text-lg ${isPlannedOnly || isLegacyFallback ? 'text-g-muted' : getPaceStatusClass(mainSetSummary.delta.status)}`}>{isPlannedOnly || isLegacyFallback ? '—' : mainSetSummary.deltaLabel}{isPlannedOnly || isLegacyFallback ? null : <span className="sr-only"> {mainSetSummary.delta.description}</span>}</dd></div></dl> : null}</div>
            {isLegacyFallback ? <p className="g-small mt-5 border-s-2 border-[var(--g-partial)] ps-4 leading-6 text-g-text-2">{t('Reliable step-to-lap linkage is missing for this saved workout. Available planned and recorded data remain separate where a match is uncertain.')}</p> : null}
            {isPlannedOnly ? <p className="g-small g-muted mt-5 border-s-2 border-[var(--g-hair-strong)] ps-4 leading-6">{t('Planned workout structure is available, but no recorded laps were saved for this session.')}</p> : null}
            {isActualOnly ? <RecordedLaps workout={workout} grades={lapGradeMap} /> : allMainSetGroups.length > 0 ? (
              <><MainSetStepCards groups={allMainSetGroups} allGroups={meaningfulStepGroups} easyTargets={oneSidedTargets} complianceSteps={complianceSteps} isPlannedOnly={isPlannedOnly} expandedStepIndexes={expandedStepIndexes} onToggle={toggleExpandedStep} lapGrades={lapGradeMap} /><div className="mt-2 hidden w-full overflow-x-hidden sm:block sm:overflow-x-auto" data-testid="main-set-table-scroll"><table className="w-full table-fixed border-collapse sm:min-w-[680px]" data-testid="workout-comparison-table" data-layout="v2-main-set"><thead><tr className="border-b border-[var(--g-hair)] text-start text-xs font-semibold uppercase tracking-[0.03em] text-g-muted sm:tracking-[0.12em]"><th className="w-[18%] px-0.5 py-3 sm:w-[25%] sm:px-1 sm:py-4">{t('Step')}</th><th className="w-[24%] px-0.5 py-3 sm:w-[21%] sm:px-4 sm:py-4"><span className="sm:hidden">{t('Plan')}</span><span className="hidden sm:inline">{t('Planned pace')}</span></th><th className="w-[15%] px-0.5 py-3 sm:w-[17%] sm:px-4 sm:py-4">{t('Rest')}</th><th className="w-[27%] px-0.5 py-3 sm:w-[25%] sm:px-4 sm:py-4"><span className="sm:hidden">{t('Actual')}</span><span className="hidden sm:inline">{t('Actual pace')}</span></th><th className="w-[16%] px-0.5 py-3 text-end sm:w-[12%] sm:px-1 sm:py-4">Δ</th>{hasComplianceSteps ? <th className={statusColumnClass}>{t('Status')}</th> : null}</tr></thead><tbody>{allMainSetGroups.map((group) => {
              const expandable = !isPlannedOnly && group.actualLaps.length > 0;
              const expanded = expandable && expandedStepIndexes.includes(group.stepIndex);
              const easy = oneSidedTargets.get(group.stepIndex) ?? null;
              const complianceStep = complianceSteps.get(group.stepIndex);
              const delta = getStepDelta(group, isPlannedOnly, easy, complianceStep);
              const result = describeComplianceResult(complianceStep);
              return <Fragment key={`group-${group.stepIndex}`}><tr className={`border-b border-[var(--g-hair-soft)] transition-colors hover:bg-white/[0.025]${expandable ? ' cursor-pointer' : ''}`} onClick={expandable ? () => toggleExpandedStep(group.stepIndex) : undefined} data-testid={`workout-step-row-${group.stepIndex}`}><td className="px-0.5 py-3 text-xs font-semibold text-g-text sm:px-1 sm:py-4 sm:text-base"><div className="flex items-center gap-1 sm:gap-2">{expandable ? <button type="button" onClick={(event) => { event.stopPropagation(); toggleExpandedStep(group.stepIndex); }} className="-my-2.5 inline-flex h-11 w-5 shrink-0 items-center justify-center rounded-md text-g-muted hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)] sm:-my-1.5 sm:w-8" aria-expanded={expanded} aria-controls={`workout-step-laps-${group.stepIndex}`} aria-label={expanded ? t('Collapse lap details for step {split}', { split: formatWorkoutSplit(group) }) : t('Expand lap details for step {split}', { split: formatWorkoutSplit(group) })} data-testid={`workout-step-expand-${group.stepIndex}`}><ChevronDown aria-hidden="true" className={`h-3 w-3 transition-transform sm:h-4 sm:w-4 ${expanded ? 'rotate-180' : ''}`} /></button> : <span className="w-5 shrink-0 sm:w-8" />}{result ? <span className="g-dot h-1.5 w-1.5 sm:hidden" style={{ background: TONE_COLOR[result.tone] }} title={result.label} aria-hidden="true" /> : null}<span className="whitespace-nowrap" data-testid={`workout-step-label-${group.stepIndex}`}>{formatWorkoutSplit(group)}</span>{result ? <span className="sr-only sm:hidden">, {result.label}</span> : null}</div></td><td className="whitespace-nowrap px-0.5 py-3 text-xs tabular-nums text-g-text-2 sm:px-4 sm:py-4 sm:text-base">{easy ? <EasyTargetLabel easy={easy} /> : getPlannedPaceLabel(group)}</td><td className="whitespace-nowrap px-0.5 py-3 text-xs tabular-nums text-g-muted sm:px-4 sm:py-4 sm:text-base">{getPlannedRestLabel(meaningfulStepGroups, group)}</td><td className="whitespace-nowrap px-0.5 py-3 text-xs font-semibold tabular-nums text-g-text sm:px-4 sm:py-4 sm:text-base">{getActualPaceLabel(group)}</td><td className={`whitespace-nowrap px-0.5 py-3 text-end text-xs font-semibold tabular-nums sm:px-1 sm:py-4 sm:text-base ${getPaceStatusClass(delta.status)}`}><PaceDeltaValue delta={delta} /></td>{hasComplianceSteps ? <td className={statusColumnClass}>{result ? <span className="inline-flex flex-col items-end gap-1"><ToneBadge tone={result.tone} title={result.description}>{result.label}</ToneBadge>{complianceStep?.tooFast ? <span className="g-small text-partial">{t('too fast')}</span> : null}</span> : null}</td> : null}</tr>{expanded ? <tr className="border-b border-[var(--g-hair-soft)] bg-white/[0.015]" id={`workout-step-laps-${group.stepIndex}`} data-testid={`workout-step-laps-${group.stepIndex}`}><td colSpan={hasComplianceSteps ? 6 : 5} className="px-3 py-3 sm:px-5"><LapDetails group={group} grades={lapGradeMap} /></td></tr> : null}</Fragment>;
            })}</tbody></table></div>
            {isPlannedOnly ? null : <PaceTargetLegend hasEasySteps={hasEasyMainSetSteps} />}</>
            ) : <p className="g-small g-muted mt-7">{t(NO_PLANNED_STEPS_MESSAGE)}</p>}
          </section>
        </div>

        {id ? <WorkoutStreamsSection state={streamState} onRetry={retryStream} plan={planSpans} progression={inferWorkoutTypeFromName(displayWorkoutTitle) === 'progression'} /> : null}

        {!isActualOnly && supportingPhases.length > 0 ? (
          <GlassCard as="section" aria-labelledby="supporting-phases-heading" data-testid="supporting-phases-summary">
            <h2 id="supporting-phases-heading" className="g-label m-0">{t('Warm-up, rests and cool-down')}</h2>
            <table className="mt-3 w-full table-fixed border-collapse" data-testid="supporting-phases-table">
              <thead><tr className="border-b border-[var(--g-hair)] text-start text-xs font-semibold uppercase tracking-[0.08em] text-g-muted"><th className="w-[28%] py-2 pe-2">{t('Part')}</th><th className="py-2 pe-2">{t('Distance')}</th><th className="py-2 pe-2">{t('Duration')}</th><th className="py-2 text-end">{t('Avg pace')}</th></tr></thead>
              <tbody>{supportingPhases.map((phase) => <tr key={phase.key} className="border-b border-[var(--g-hair-soft)] last:border-b-0" data-testid={`supporting-phase-${phase.key}`}><th scope="row" className="py-3 pe-2 text-start text-sm font-semibold text-g-text sm:text-base">{phase.label}</th><td className="whitespace-nowrap py-3 pe-2 text-sm tabular-nums text-g-text-2 sm:text-base">{phase.distanceKm ? formatDistanceValue(phase.distanceKm) : '—'}</td><td className="whitespace-nowrap py-3 pe-2 text-sm tabular-nums text-g-text-2 sm:text-base">{phase.timeSeconds ? formatDuration(phase.timeSeconds) : '—'}</td><td className="whitespace-nowrap py-3 text-end text-sm font-semibold tabular-nums text-g-text sm:text-base">{formatPace(phase.avgPaceSeconds)}</td></tr>)}</tbody>
            </table>
          </GlassCard>
        ) : null}
      </div>
    </main>
  );
}

function RecordedLaps({ workout, grades }: { workout: WorkoutDetailsDto; grades?: LapGradeMap }) {
  const showGrade = hasAnyLapGrade(grades, workout.laps);
  if (workout.laps.length === 0) return <p className="g-small g-muted mt-7">{t('No recorded laps are available for this Garmin run.')}</p>;
  return <div className="g-table-scroll mt-5" data-testid="recorded-laps-scroll"><table className="g-table min-w-[36rem]" data-testid="recorded-laps-table"><thead><tr><th>{t('Lap')}</th><th>{t('Distance')}</th><th>{t('Duration')}</th><th>{t('Pace')}</th>{showGrade ? <th>{t('Grade %')}</th> : null}<th className="text-end">{t('HR')}</th></tr></thead><tbody>{workout.laps.map((lap) => <tr key={`actual-lap-${lap.lapIndex}`}><td className="g-num">{lap.lapIndex + 1}</td><td className="g-num g-sub">{formatDistanceValue(lap.distanceKm)}</td><td className="g-num g-sub">{formatWorkoutLapDuration(lap)}</td><td className="g-num font-semibold">{formatLapPace(lap)}</td>{showGrade ? <td className="g-num g-sub" data-testid={`lap-grade-${lap.lapIndex}`}>{ltr(formatGrade(grades?.get(lap.lapIndex)))}</td> : null}<td className="g-num g-sub text-end">{lap.avgHr > 0 ? lap.avgHr : '—'}</td></tr>)}</tbody></table></div>;
}
