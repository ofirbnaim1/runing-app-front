import { Activity, ArrowRight, Calendar, ChevronDown, Clock, GitCompareArrows, Heart, ListOrdered, Repeat, StickyNote, TrendingUp } from 'lucide-react';
import type { WorkoutDetailsDto, WorkoutStepGroupDto } from '../../api/contracts';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { getIconSemanticClass } from '../../design/iconSemantics';
import { formatAppDate, formatDistance, formatDistanceValue as formatDistanceNumber, formatDuration } from '../../utils/formatters';
import { MetricCard } from '../MetricCard';
import { Card } from '../ui/card';
import { buildAthleteWorkoutStepItems, type AthleteWorkoutStepItem } from './workout-preview';

function normalizeStepText(value: string | null | undefined) {
  const normalized = (value || '').trim().replace(/\s+/g, ' ');
  if (!normalized || normalized.toLowerCase() === 'empty') {
    return '';
  }

  return normalized;
}

function normalizeBlockText(value: string | null | undefined) {
  const normalized = (value || '')
    .replace(/\r\n/g, '\n')
    .trim()
    .replace(/\n{2,}/g, '\n')
    .replace(/[ \t]+\n/g, '\n');

  if (!normalized || normalized.toLowerCase() === 'empty') {
    return '';
  }

  return normalized;
}

function formatDistanceValue(value: number) {
  return Number.isFinite(value) && value > 0 ? formatDistance(value) : '—';
}

function formatEstimatedDistance(meters: number | null | undefined) {
  return meters && meters > 0 ? formatDistance(meters / 1000) : '—';
}

function formatEstimatedDuration(seconds: number | null | undefined) {
  return seconds && seconds > 0 ? formatDuration(seconds) : '—';
}

function normalizeStepTypeLabel(intensity: string) {
  switch ((intensity || '').trim().toLowerCase()) {
    case 'warmup':
      return 'Warmup';
    case 'active':
    case 'main':
      return 'Main';
    case 'recovery':
      return 'Recovery';
    case 'cooldown':
      return 'Cooldown';
    case 'rest':
      return 'Rest';
    default:
      return 'Step';
  }
}

function formatStepTypeLabel(group: WorkoutStepGroupDto) {
  return normalizeStepTypeLabel(group.intensity);
}

function getPlannedVsActualMessage(workout: WorkoutDetailsDto) {
  switch (workout.plannedVsActual.mode) {
    case 'planned_vs_actual':
      return workout.plannedVsActual.hasReliableMapping
        ? 'Planned workout steps matched to the recorded laps from this run.'
        : 'Planned steps were found, but some recorded laps could not be matched confidently.';
    case 'legacy_fallback':
      return 'Planned steps are available, but the saved lap data does not contain reliable step linkage.';
    case 'planned_only':
      return 'Planned workout structure is available, but no recorded laps were saved for this session.';
    default:
      return 'Recorded lap data from the completed workout.';
  }
}

export function formatAssignmentStatusLabel(status: string) {
  switch ((status || '').trim().toLowerCase()) {
    case 'assigned':
      return 'Scheduled';
    case 'completed':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status ? `${status[0].toUpperCase()}${status.slice(1)}` : 'Workout';
  }
}

function statusBadgeClass(statusLabel: string) {
  if (statusLabel === 'Completed') {
    return 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200';
  }

  if (statusLabel === 'Cancelled') {
    return 'border-zinc-700 bg-zinc-800/70 text-zinc-200';
  }

  return 'border-sky-400/30 bg-sky-500/15 text-sky-200';
}

type ScheduledWorkoutSummaryCardProps = {
  title: string;
  scheduledDate: string;
  statusLabel?: string;
  estimatedDistanceMeters?: number | null;
  estimatedDurationSeconds?: number | null;
  targetSummary?: string | null;
  actionLabel?: string;
  onAction?: () => void;
};

export function ScheduledWorkoutSummaryCard({
  title,
  scheduledDate,
  statusLabel = 'Scheduled',
  estimatedDistanceMeters = null,
  estimatedDurationSeconds = null,
  targetSummary = '',
  actionLabel,
  onAction,
}: ScheduledWorkoutSummaryCardProps) {
  const normalizedSummary = normalizeBlockText(targetSummary);
  const estimatedFields = [
    estimatedDistanceMeters && estimatedDistanceMeters > 0 ? 'distance' : null,
    estimatedDurationSeconds && estimatedDurationSeconds > 0 ? 'duration' : null,
    scheduledDate ? 'date' : null,
  ].filter(Boolean).length;

  return (
    <Card className="border-zinc-800 bg-zinc-900/60 p-3.5">
      <div className="space-y-2.5">
        <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(statusLabel)}`}>
                {statusLabel}
              </span>
            </div>
            <h3 className="mb-1 break-words text-lg font-semibold leading-tight text-white sm:text-xl">{title}</h3>
            <p className="text-sm text-zinc-400">{formatAppDate(scheduledDate) || 'Date not set'}</p>
          </div>
          {actionLabel && onAction ? (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex w-full shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-100 transition-colors hover:bg-zinc-800 sm:w-auto"
            >
              {actionLabel}
              <ArrowRight className="ml-2 h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
          <p className="mb-2 text-[11px] font-semibold tracking-[0.12em] text-zinc-500">
            Estimated workout
          </p>
          <div className={`grid grid-cols-1 gap-3 ${estimatedFields >= 3 ? 'min-[460px]:grid-cols-3' : 'min-[460px]:grid-cols-2'}`}>
            {estimatedDistanceMeters && estimatedDistanceMeters > 0 ? (
              <div className="min-w-0">
                <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-zinc-500">
                  <Activity className={`h-4 w-4 shrink-0 ${getIconSemanticClass('distance')}`} />
                  <div>Distance</div>
                </div>
                <div className="mt-1.5 whitespace-nowrap pr-2 text-base font-semibold leading-tight text-white sm:text-lg">
                  {formatEstimatedDistance(estimatedDistanceMeters)}
                </div>
              </div>
            ) : null}
            {estimatedDurationSeconds && estimatedDurationSeconds > 0 ? (
              <div className="min-w-0">
                <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-zinc-500">
                  <Clock className={`h-4 w-4 shrink-0 ${getIconSemanticClass('duration')}`} />
                  <div>Time</div>
                </div>
                <div className="mt-1.5 whitespace-nowrap pr-2 text-base font-semibold leading-tight text-white sm:text-lg">
                  {formatEstimatedDuration(estimatedDurationSeconds)}
                </div>
              </div>
            ) : null}
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-zinc-500">
                <Calendar className={`h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
                <div>Date</div>
              </div>
              <div className="mt-1.5 whitespace-nowrap pr-3 text-base font-semibold leading-tight text-white sm:text-lg">
                {formatAppDate(scheduledDate) || '-'}
              </div>
            </div>
          </div>
        </div>

        {normalizedSummary ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/50 px-4 py-3">
            <p className="mb-1 text-[11px] font-semibold tracking-[0.12em] text-zinc-500">
              Workout preview
            </p>
            <p className="break-words text-sm leading-6 text-zinc-300">{normalizedSummary}</p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function AthleteWorkoutStepCard({ item, nested = false }: { item: AthleteWorkoutStepItem; nested?: boolean }) {
  if (item.isRepeat) {
    return (
      <section aria-label={item.title} className="min-w-0 overflow-hidden rounded-2xl border border-sky-400/30 bg-sky-500/10">
        <div className="p-3">
          <div className="flex min-w-0 items-center gap-2">
            <Repeat className="h-4 w-4 shrink-0 text-sky-300" />
            <h3 className="min-w-0 break-words text-sm font-semibold leading-5 text-sky-100">{item.title}</h3>
          </div>
          {item.details ? <p className="mt-1 break-words text-sm leading-5 text-zinc-400">{item.details}</p> : null}
        </div>

        {item.children.length > 0 ? (
          <div className="border-t border-sky-400/20 bg-zinc-950/35 px-3 py-3">
            <div className="space-y-2 pl-2 sm:pl-3">
              {item.children.map((child, index) => (
                <div key={`${child.stepKey}-${index}`}>
                  <AthleteWorkoutStepCard item={child} nested />
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <article
      className={`min-w-0 rounded-xl border p-3 ${
        nested ? 'border-zinc-700/80 bg-zinc-900/75' : 'border-zinc-800 bg-zinc-950/50'
      }`}
    >
      <p className="break-words text-sm font-semibold leading-5 text-zinc-100">{item.title}</p>
      {item.details ? <p className="mt-1 break-words text-sm leading-5 text-zinc-400">{item.details}</p> : null}
    </article>
  );
}

export function AssignedWorkoutInlineDetails({ workout }: { workout: AssignedWorkout }) {
  const notes = normalizeBlockText(workout.notes);
  const stepItems = buildAthleteWorkoutStepItems(workout.resolvedSteps ?? []);

  return (
    <div className="space-y-3">
      {notes ? (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
          <p className="mb-1 text-xs font-medium text-zinc-500">Coach notes</p>
          <p className="whitespace-pre-line text-sm leading-6 text-zinc-300">{notes}</p>
        </div>
      ) : null}
      {stepItems.length > 0 ? (
        <div className="space-y-2" aria-label="Planned workout details">
          {stepItems.map((item, index) => (
            <AthleteWorkoutStepCard key={`${item.stepKey}-${index}`} item={item} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-zinc-400">No planned workout steps are available.</p>
      )}
    </div>
  );
}

export function AssignedWorkoutPlanView({
  workout,
  statusLabel = formatAssignmentStatusLabel(workout.status),
}: {
  workout: AssignedWorkout;
  statusLabel?: string;
}) {
  const notes = normalizeBlockText(workout.notes);
  const sections = workout.resolvedSteps ?? [];
  const stepItems = buildAthleteWorkoutStepItems(sections);

  return (
    <div className="space-y-4">
      <Card className="border-zinc-800 bg-zinc-900/60 p-3.5">
        <div className="mb-2.5">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(statusLabel)}`}>
              {statusLabel}
            </span>
          </div>
          <h2 className="mb-1 text-lg font-semibold leading-tight text-white sm:text-xl">{workout.name}</h2>
          <p className="text-sm text-zinc-400">{formatAppDate(workout.scheduledDate) || 'Date not set'}</p>
        </div>
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-3">
          <p className="mb-2 text-[11px] font-semibold tracking-[0.12em] text-zinc-500">
            Estimated workout
          </p>
          <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-zinc-500">
                <Activity className={`h-4 w-4 shrink-0 ${getIconSemanticClass('distance')}`} />
                <div>Distance</div>
              </div>
              <div className="mt-1.5 whitespace-nowrap pr-2 text-base font-semibold leading-tight text-white sm:text-lg">
                {formatEstimatedDistance(workout.estimatedDistanceMeters)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-zinc-500">
                <Clock className={`h-4 w-4 shrink-0 ${getIconSemanticClass('duration')}`} />
                <div>Time</div>
              </div>
              <div className="mt-1.5 whitespace-nowrap pr-2 text-base font-semibold leading-tight text-white sm:text-lg">
                {formatEstimatedDuration(workout.estimatedDurationSeconds)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap text-[11px] font-medium tracking-[0.12em] text-zinc-500">
                <Calendar className={`h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
                <div>Date</div>
              </div>
              <div className="mt-1.5 whitespace-nowrap pr-3 text-sm font-semibold leading-tight text-white sm:text-lg">
                {formatAppDate(workout.scheduledDate) || '-'}
              </div>
            </div>
          </div>
        </div>
      </Card>

      {notes ? (
        <Card className="border-zinc-800 bg-zinc-900/60 p-3.5">
          <div className="mb-1.5 flex items-center gap-1 text-xs tracking-[0.12em] text-zinc-500">
            <StickyNote className={`h-3.5 w-3.5 ${getIconSemanticClass('action')}`} />
            Coach notes
          </div>
          <p className="whitespace-pre-line text-sm leading-6 text-zinc-300">{notes}</p>
        </Card>
      ) : null}

      <Card className="border-zinc-800 bg-zinc-900/60 p-3.5">
        <div className="mb-2 flex items-center gap-1 text-xs tracking-[0.12em] text-zinc-500">
          <ListOrdered className={`h-3.5 w-3.5 ${getIconSemanticClass('action')}`} />
          Workout steps
        </div>
        {sections.length > 0 ? (
          <div className="space-y-3" aria-label="Workout step instructions">
            {stepItems.map((item, index) => (
              <AthleteWorkoutStepCard key={`${item.stepKey}-${index}`} item={item} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-3 py-4 text-sm text-zinc-400">
            No planned steps were returned for this scheduled workout.
          </div>
        )}
      </Card>
    </div>
  );
}

export function CompletedWorkoutActualView({
  workout,
  fallbackDate,
}: {
  workout: WorkoutDetailsDto;
  fallbackDate?: string;
}) {
  const groups = workout.plannedVsActual.groups ?? [];
  const unassignedLapCount = workout.plannedVsActual.unassignedActualLaps.length;
  const summaryMessage = getPlannedVsActualMessage(workout);
  const dateLabel = formatAppDate(workout.activityDate || workout.date || fallbackDate || '');
  const hasGroupedComparison = workout.plannedVsActual.mode === 'planned_vs_actual' && groups.length > 0;
  const isLegacyFallback = workout.plannedVsActual.mode === 'legacy_fallback';
  const isPlannedOnly = workout.plannedVsActual.mode === 'planned_only';

  return (
    <div className="space-y-4">
      <Card className="border-zinc-800 bg-zinc-900/60 p-4">
        <div className="mb-3">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-200">
              Completed
            </span>
          </div>
          <h2 className="mb-1 text-xl font-semibold leading-tight text-white">{workout.workoutName}</h2>
          <p className="text-sm text-zinc-400">{dateLabel || 'Completed workout'}</p>
        </div>
        <h3 className="mb-3 font-semibold text-white">Overview</h3>
        <div className="grid grid-cols-2 gap-3">
          <MetricCard icon={Activity} iconSemantic="distance" label="Distance" value={formatDistanceNumber(workout.totalDistanceKm)} unit="km" compact />
          <MetricCard icon={TrendingUp} iconSemantic="pace" label="Avg Pace" value={workout.avgPace} unit="/km" compact />
          <MetricCard icon={Clock} iconSemantic="duration" label="Duration" value={formatDuration(workout.totalTimeSeconds)} compact />
          <MetricCard icon={Heart} iconSemantic="heartRate" label="Avg Heart Rate" value={workout.avgHr > 0 ? workout.avgHr.toString() : '-'} unit="bpm" compact />
        </div>
      </Card>

      <Card className="border-zinc-800 bg-zinc-900/60 p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs tracking-[0.12em] text-zinc-500">
              <GitCompareArrows className={`h-3.5 w-3.5 ${getIconSemanticClass('action')}`} />
              Planned vs Actual
            </div>
            <h3 className="font-semibold text-white">Workout Steps</h3>
          </div>
          {hasGroupedComparison ? (
            <div className="inline-flex items-center gap-2 rounded-xl border border-purple-400/20 bg-purple-500/10 px-3 py-1.5 text-xs font-medium text-purple-200">
              <GitCompareArrows className="h-3.5 w-3.5" />
              Planned vs Actual
            </div>
          ) : null}
        </div>
        <p className="mb-4 text-sm leading-6 text-zinc-400">{summaryMessage}</p>

        {groups.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/50">
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-900/40 text-[11px] uppercase tracking-[0.14em] text-zinc-500">
                  <th className="w-8 px-2 py-2 text-left font-medium">#</th>
                  <th className="w-[18%] px-2 py-2 text-left font-medium">Type</th>
                  <th className="w-[22%] px-2.5 py-2 text-left font-medium">Planned</th>
                  <th className="w-[16%] px-2.5 py-2 text-left font-medium">Actual</th>
                  <th className="w-[14%] px-2 py-2 text-center font-medium">Delta</th>
                  <th className="w-[12%] px-1.5 py-2 text-left font-medium">Avg Pace</th>
                  <th className="w-7 px-0.5 py-2 text-right font-medium">
                    <ChevronDown className="ml-auto h-3.5 w-3.5 text-zinc-600" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <tr key={`group-${group.stepIndex}`} className="border-b border-zinc-800/70 last:border-0 hover:bg-zinc-900/25">
                    <td className="whitespace-nowrap px-2 py-2.5 text-sm font-semibold text-white">
                      {group.stepIndex + 1}
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="whitespace-nowrap text-sm font-medium text-zinc-200">
                        {formatStepTypeLabel(group)}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <div className="truncate whitespace-nowrap text-sm text-zinc-100">
                        {group.plannedPrimaryDisplay || formatDistanceValue(group.plannedDistanceKm)}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <div className="truncate whitespace-nowrap text-sm text-zinc-100">
                        {group.actualPrimaryDisplay || formatDistanceValue(group.actualSummary.distanceKm)}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <div className={`whitespace-nowrap text-sm font-semibold ${group.primaryDeltaIsReliable ? 'text-zinc-100' : 'text-zinc-500'}`}>
                        {group.primaryDeltaIsReliable ? group.primaryDeltaDisplay || 'On target' : 'Unavailable'}
                      </div>
                    </td>
                    <td className="px-1.5 py-2.5">
                      <div className="truncate whitespace-nowrap text-sm text-zinc-300">
                        {group.actualPaceDisplay || group.actualSummary.avgPace || '—'}
                      </div>
                    </td>
                    <td className="px-0.5 py-2.5 text-right text-xs text-zinc-500">
                      {group.actualSummary.lapCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/50 px-3 py-4 text-sm text-zinc-400">
            {isPlannedOnly
              ? 'No recorded laps were saved for this workout yet.'
              : isLegacyFallback
                ? 'Planned steps are available, but reliable step-to-lap linkage is missing for this completed workout.'
                : 'No planned step groups were returned for this completed workout.'}
          </div>
        )}
      </Card>

      {unassignedLapCount > 0 ? (
        <Card className="border-zinc-800 bg-zinc-900/60 p-4">
          <div className="text-[11px] font-medium tracking-[0.12em] text-zinc-500">Extra laps</div>
          <p className="mt-1 text-sm text-zinc-300">
            {unassignedLapCount} recorded lap{unassignedLapCount === 1 ? '' : 's'} were saved outside the planned step mapping.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
