import { t, tn } from '../../i18n/i18n.ts';
import { Activity, ArrowRight, Calendar, ChevronDown, Clock, GitCompareArrows, Heart, ListOrdered, Repeat, StickyNote, TrendingUp } from 'lucide-react';
import type { WorkoutDetailsDto, WorkoutStepGroupDto } from '../../api/contracts';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { getIconSemanticClass } from '../../design/iconSemantics';
import { formatAppDate, formatDistance, formatDistanceValue as formatDistanceNumber, formatDuration } from '../../utils/formatters';
import { MetricCard } from '../MetricCard';
import { getStatusTone } from '../../utils/statusTone';
import { buildAthleteWorkoutStepItems, type AthleteWorkoutStepItem } from './workout-preview';
import { useState } from 'react';
import { StructureStrip } from '../coach-board/StructureStrip';
import { ScheduledStepList } from './ScheduledStepList';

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
      return t('Warmup');
    case 'active':
    case 'main':
      return t('Main');
    case 'recovery':
      return t('Recovery');
    case 'cooldown':
      return t('Cooldown');
    case 'rest':
      return t('Rest');
    default:
      return t('Step');
  }
}

function formatStepTypeLabel(group: WorkoutStepGroupDto) {
  return normalizeStepTypeLabel(group.intensity);
}

function getPlannedVsActualMessage(workout: WorkoutDetailsDto) {
  switch (workout.plannedVsActual.mode) {
    case 'planned_vs_actual':
      return workout.plannedVsActual.hasReliableMapping
        ? t('Planned workout steps matched to the recorded laps from this run.')
        : t('Planned steps were found, but some recorded laps could not be matched confidently.');
    case 'legacy_fallback':
      return t('Planned steps are available, but the saved lap data does not contain reliable step linkage.');
    case 'planned_only':
      return t('Planned workout structure is available, but no recorded laps were saved for this session.');
    default:
      return t('Recorded lap data from the completed workout.');
  }
}

export function formatAssignmentStatusLabel(status: string) {
  switch ((status || '').trim().toLowerCase()) {
    case 'assigned':
      return t('Scheduled');
    case 'completed':
      return t('Completed');
    case 'cancelled':
      return t('Cancelled');
    default:
      return status ? `${status[0].toUpperCase()}${status.slice(1)}` : t('Workout');
  }
}

// Badge tone by meaning (utils/statusTone): completed good, cancelled neutral, otherwise planned.
function statusBadgeClass(statusLabel: string) {
  if (statusLabel === 'Completed' || statusLabel === t('Completed')) {
    return getStatusTone('good').badgeClass;
  }

  if (statusLabel === 'Cancelled' || statusLabel === t('Cancelled')) {
    return getStatusTone('neutral').badgeClass;
  }

  return getStatusTone('planned').badgeClass;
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
  statusLabel = t('Scheduled'),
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
    <div className="g-tile flex flex-col p-3.5">
      <div className="space-y-2.5">
        <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className={`g-badge ${statusBadgeClass(statusLabel)}`}>
                {statusLabel}
              </span>
            </div>
            <h3 className="mb-1 break-words text-lg font-semibold leading-tight text-g-text sm:text-xl">{title}</h3>
            <p className="text-sm text-g-muted">{formatAppDate(scheduledDate) || t('Date not set')}</p>
          </div>
          {actionLabel && onAction ? (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex w-full shrink-0 items-center justify-center rounded-lg border border-white/[0.16] bg-[var(--g-well)] px-3 py-2 text-sm font-medium text-g-text transition-colors hover:bg-white/[0.08] sm:w-auto"
            >
              {actionLabel}
              <ArrowRight className="ms-2 h-4 w-4 rtl:rotate-180" />
            </button>
          ) : null}
        </div>

        <div className="g-tile">
          <p className="mb-2 t-caption font-semibold tracking-[0.12em] text-g-muted">
            {t('Estimated workout')}
          </p>
          <div className={`grid grid-cols-1 gap-3 ${estimatedFields >= 3 ? 'min-[460px]:grid-cols-3' : 'min-[460px]:grid-cols-2'}`}>
            {estimatedDistanceMeters && estimatedDistanceMeters > 0 ? (
              <div className="min-w-0">
                <div className="flex items-center gap-2 whitespace-nowrap t-caption font-medium tracking-[0.12em] text-g-muted">
                  <Activity className={`h-4 w-4 shrink-0 ${getIconSemanticClass('distance')}`} />
                  <div>{t('Distance')}</div>
                </div>
                <div className="mt-1.5 whitespace-nowrap pe-2 text-base font-semibold leading-tight text-g-text sm:text-lg">
                  {formatEstimatedDistance(estimatedDistanceMeters)}
                </div>
              </div>
            ) : null}
            {estimatedDurationSeconds && estimatedDurationSeconds > 0 ? (
              <div className="min-w-0">
                <div className="flex items-center gap-2 whitespace-nowrap t-caption font-medium tracking-[0.12em] text-g-muted">
                  <Clock className={`h-4 w-4 shrink-0 ${getIconSemanticClass('duration')}`} />
                  <div>{t('Duration')}</div>
                </div>
                <div className="mt-1.5 whitespace-nowrap pe-2 text-base font-semibold leading-tight text-g-text sm:text-lg">
                  {formatEstimatedDuration(estimatedDurationSeconds)}
                </div>
              </div>
            ) : null}
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap t-caption font-medium tracking-[0.12em] text-g-muted">
                <Calendar className={`h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
                <div>{t('Date')}</div>
              </div>
              <div className="mt-1.5 whitespace-nowrap pe-3 text-base font-semibold leading-tight text-g-text sm:text-lg">
                {formatAppDate(scheduledDate) || '-'}
              </div>
            </div>
          </div>
        </div>

        {normalizedSummary ? (
          <div className="g-tile px-4 py-3">
            <p className="mb-1 t-caption font-semibold tracking-[0.12em] text-g-muted">
              {t('Workout preview')}
            </p>
            <p className="break-words text-sm leading-6 text-g-text-2">{normalizedSummary}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function AthleteWorkoutStepCard({ item, nested = false }: { item: AthleteWorkoutStepItem; nested?: boolean }) {
  if (item.isRepeat) {
    return (
      <section aria-label={item.title} className="min-w-0 overflow-hidden rounded-g-lg border border-[rgba(154,170,198,0.3)] bg-[rgba(154,170,198,0.08)]">
        <div className="p-3">
          <div className="flex min-w-0 items-center gap-2">
            <Repeat aria-hidden="true" className="h-4 w-4 shrink-0 text-planned" />
            <h3 className="min-w-0 break-words text-sm font-semibold leading-5 text-g-text">{item.title}</h3>
          </div>
          {item.details ? <p className="mt-1 break-words text-sm leading-5 text-g-muted">{item.details}</p> : null}
        </div>

        {item.children.length > 0 ? (
          <div className="border-t border-g-hair-soft bg-black/30 px-3 py-3">
            <div className="space-y-2 ps-2 sm:ps-3">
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
        nested ? 'border-white/[0.16] bg-white/[0.03]' : 'border-g-hair bg-black/50'
      }`}
    >
      <p className="break-words text-sm font-semibold leading-5 text-g-text">{item.title}</p>
      {item.details ? <p className="mt-1 break-words text-sm leading-5 text-g-muted">{item.details}</p> : null}
    </article>
  );
}

export function AssignedWorkoutInlineDetails({ workout }: { workout: AssignedWorkout }) {
  const notes = normalizeBlockText(workout.notes);
  const description = normalizeBlockText(workout.description);
  const steps = workout.resolvedSteps ?? [];
  // Same structure view as the workout page (rules: viewing a workout looks the same everywhere):
  // the block strip, then the step timeline; tapping a line lights its blocks.
  const [linkedStep, setLinkedStep] = useState<string | null>(null);

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="inline-workout-details">
      {description ? (
        <div className="g-tile" data-testid="workout-description">
          <p className="mb-1 text-xs font-medium text-g-muted">{t('About this workout')}</p>
          <p className="whitespace-pre-line text-sm leading-6 text-g-text-2">{description}</p>
        </div>
      ) : null}
      {notes ? (
        <div className="g-tile">
          <p className="mb-1 text-xs font-medium text-g-muted">{t('Coach notes')}</p>
          <p className="whitespace-pre-line text-sm leading-6 text-g-text-2">{notes}</p>
        </div>
      ) : null}
      {steps.length > 0 ? (
        <section className="flex min-w-0 flex-col gap-3" aria-label={t('Planned workout details')}>
          <StructureStrip steps={steps} />
          <ScheduledStepList steps={steps} activeKey={linkedStep} onSelect={setLinkedStep} />
        </section>
      ) : (
        <p className="text-sm text-g-muted">{t('No planned workout steps are available.')}</p>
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
  const description = normalizeBlockText(workout.description);
  const sections = workout.resolvedSteps ?? [];
  const stepItems = buildAthleteWorkoutStepItems(sections);

  return (
    <div className="space-y-4">
      <div className="g-tile flex flex-col p-3.5">
        <div className="mb-2.5">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className={`g-badge ${statusBadgeClass(statusLabel)}`}>
              {statusLabel}
            </span>
          </div>
          <h2 className="mb-1 text-lg font-semibold leading-tight text-g-text sm:text-xl">{workout.name}</h2>
          <p className="text-sm text-g-muted">{formatAppDate(workout.scheduledDate) || t('Date not set')}</p>
        </div>
        <div className="g-tile">
          <p className="mb-2 t-caption font-semibold tracking-[0.12em] text-g-muted">
            {t('Estimated workout')}
          </p>
          <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap t-caption font-medium tracking-[0.12em] text-g-muted">
                <Activity className={`h-4 w-4 shrink-0 ${getIconSemanticClass('distance')}`} />
                <div>{t('Distance')}</div>
              </div>
              <div className="mt-1.5 whitespace-nowrap pe-2 text-base font-semibold leading-tight text-g-text sm:text-lg">
                {formatEstimatedDistance(workout.estimatedDistanceMeters)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap t-caption font-medium tracking-[0.12em] text-g-muted">
                <Clock className={`h-4 w-4 shrink-0 ${getIconSemanticClass('duration')}`} />
                <div>{t('Duration')}</div>
              </div>
              <div className="mt-1.5 whitespace-nowrap pe-2 text-base font-semibold leading-tight text-g-text sm:text-lg">
                {formatEstimatedDuration(workout.estimatedDurationSeconds)}
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 whitespace-nowrap t-caption font-medium tracking-[0.12em] text-g-muted">
                <Calendar className={`h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
                <div>{t('Date')}</div>
              </div>
              <div className="mt-1.5 whitespace-nowrap pe-3 text-sm font-semibold leading-tight text-g-text sm:text-lg">
                {formatAppDate(workout.scheduledDate) || '-'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {description ? (
        <div className="g-tile flex flex-col p-3.5" data-testid="workout-description">
          <div className="mb-1.5 flex items-center gap-1 text-xs tracking-[0.12em] text-g-muted">
            <StickyNote className={`h-3.5 w-3.5 ${getIconSemanticClass('action')}`} />
            {t('About this workout')}
          </div>
          <p className="whitespace-pre-line text-sm leading-6 text-g-text-2">{description}</p>
        </div>
      ) : null}

      {notes ? (
        <div className="g-tile flex flex-col p-3.5">
          <div className="mb-1.5 flex items-center gap-1 text-xs tracking-[0.12em] text-g-muted">
            <StickyNote className={`h-3.5 w-3.5 ${getIconSemanticClass('action')}`} />
            {t('Coach notes')}
          </div>
          <p className="whitespace-pre-line text-sm leading-6 text-g-text-2">{notes}</p>
        </div>
      ) : null}

      <div className="g-tile flex flex-col p-3.5">
        <div className="mb-2 flex items-center gap-1 text-xs tracking-[0.12em] text-g-muted">
          <ListOrdered className={`h-3.5 w-3.5 ${getIconSemanticClass('action')}`} />
          {t('Workout steps')}
        </div>
        {sections.length > 0 ? (
          <div className="space-y-3" aria-label={t('Workout step instructions')}>
            {stepItems.map((item, index) => (
              <AthleteWorkoutStepCard key={`${item.stepKey}-${index}`} item={item} />
            ))}
          </div>
        ) : (
          <div className="g-tile px-3 py-4 text-sm text-g-muted">
            {t('No planned steps were returned for this scheduled workout.')}
          </div>
        )}
      </div>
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
      <div className="g-tile flex flex-col p-4">
        <div className="mb-3">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <span className={`g-badge ${getStatusTone('good').badgeClass}`}>
              {t('Completed')}
            </span>
          </div>
          <h2 className="mb-1 text-xl font-semibold leading-tight text-g-text">{workout.workoutName}</h2>
          <p className="text-sm text-g-muted">{dateLabel || t('Completed workout')}</p>
        </div>
        <h3 className="mb-3 font-semibold text-g-text">{t('Overview')}</h3>
        <div className="grid grid-cols-2 gap-3">
          <MetricCard icon={Activity} iconSemantic="distance" label={t('Distance')} value={formatDistanceNumber(workout.totalDistanceKm)} unit={t('km')} compact />
          <MetricCard icon={TrendingUp} iconSemantic="pace" label={t('Avg Pace')} value={workout.avgPace} unit={t('/km')} compact />
          <MetricCard icon={Clock} iconSemantic="duration" label={t('Duration')} value={formatDuration(workout.totalTimeSeconds)} compact />
          <MetricCard icon={Heart} iconSemantic="heartRate" label={t('Avg Heart Rate')} value={workout.avgHr > 0 ? workout.avgHr.toString() : '-'} unit={t('bpm')} compact />
        </div>
      </div>

      <div className="g-tile flex flex-col p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs tracking-[0.12em] text-g-muted">
              <GitCompareArrows className={`h-3.5 w-3.5 ${getIconSemanticClass('action')}`} />
              {t('Planned vs Actual')}
            </div>
            <h3 className="font-semibold text-g-text">{t('Workout Steps')}</h3>
          </div>
          {hasGroupedComparison ? (
            <div className="g-badge g-badge-neutral g-badge-plain gap-2">
              <GitCompareArrows className="h-3.5 w-3.5" />
              {t('Planned vs Actual')}
            </div>
          ) : null}
        </div>
        <p className="mb-4 text-sm leading-6 text-g-muted">{summaryMessage}</p>

        {groups.length > 0 ? (
          <div className="g-tile g-pad-none overflow-hidden">
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="border-b border-g-hair bg-white/[0.03] t-caption uppercase tracking-[0.14em] text-g-muted">
                  <th className="w-8 px-2 py-2 text-start font-medium">#</th>
                  <th className="w-[18%] px-2 py-2 text-start font-medium">{t('Type')}</th>
                  <th className="w-[22%] px-2.5 py-2 text-start font-medium">{t('Planned')}</th>
                  <th className="w-[16%] px-2.5 py-2 text-start font-medium">{t('Actual')}</th>
                  <th className="w-[14%] px-2 py-2 text-center font-medium">{t('Delta')}</th>
                  <th className="w-[12%] px-1.5 py-2 text-start font-medium">{t('Avg Pace')}</th>
                  <th className="w-7 px-0.5 py-2 text-end font-medium">
                    <ChevronDown className="ms-auto h-3.5 w-3.5 text-g-muted/70" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <tr key={`group-${group.stepIndex}`} className="border-b border-g-hair-soft last:border-0 hover:bg-white/[0.03]">
                    <td className="whitespace-nowrap px-2 py-2.5 text-sm font-semibold text-g-text">
                      {group.stepIndex + 1}
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="whitespace-nowrap text-sm font-medium text-g-text">
                        {formatStepTypeLabel(group)}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <div className="truncate whitespace-nowrap text-sm text-g-text">
                        {group.plannedPrimaryDisplay || formatDistanceValue(group.plannedDistanceKm)}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5">
                      <div className="truncate whitespace-nowrap text-sm text-g-text">
                        {group.actualPrimaryDisplay || formatDistanceValue(group.actualSummary.distanceKm)}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <div className={`whitespace-nowrap text-sm font-semibold ${group.primaryDeltaIsReliable ? 'text-g-text' : 'text-g-muted'}`}>
                        {group.primaryDeltaIsReliable ? group.primaryDeltaDisplay || t('On target') : t('Unavailable')}
                      </div>
                    </td>
                    <td className="px-1.5 py-2.5">
                      <div className="truncate whitespace-nowrap text-sm text-g-text-2">
                        {group.actualPaceDisplay || group.actualSummary.avgPace || '—'}
                      </div>
                    </td>
                    <td className="px-0.5 py-2.5 text-end text-xs text-g-muted">
                      {group.actualSummary.lapCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="g-tile px-3 py-4 text-sm text-g-muted">
            {isPlannedOnly
              ? t('No recorded laps were saved for this workout yet.')
              : isLegacyFallback
                ? t('Planned steps are available, but reliable step-to-lap linkage is missing for this completed workout.')
                : t('No planned step groups were returned for this completed workout.')}
          </div>
        )}
      </div>

      {unassignedLapCount > 0 ? (
        <div className="g-tile flex flex-col p-4">
          <div className="t-caption font-medium tracking-[0.12em] text-g-muted">{t('Extra laps')}</div>
          <p className="mt-1 text-sm text-g-text-2">
            {tn(unassignedLapCount, '{count} recorded lap was saved outside the planned step mapping.', '{count} recorded laps were saved outside the planned step mapping.')}
          </p>
        </div>
      ) : null}
    </div>
  );
}
