import { AlertCircle, Check, ChevronRight, Loader2, Watch } from 'lucide-react';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import { formatDistanceValue, formatDuration } from '../../utils/formatters';
import type { DeliveryStatusUi } from '../../utils/garminDelivery';
import type { StepBarSegment } from '../../utils/homeGlass';
import type { NextUp, TodayState } from '../../utils/homeToday';
import { GlassCard, StatusBadge } from '../glass';
import { PLAN_SCORE_TEXT_CLASS } from '../PlanScores';
import { cn } from '../ui/utils';
import { t, tn } from '../../i18n/i18n.ts';

export type HomeTodayState = TodayState<AthleteWorkoutListItemDto, WorkoutSummaryListItemDto>;

type TodayCardProps = {
  state: HomeTodayState;
  /** Step bar of today's planned workout (needs the planned-workout detail; [] until it loads). */
  stepSegments: StepBarSegment[];
  /** Whether today's workout reached Garmin; null when unknown or no longer relevant. */
  delivery: DeliveryStatusUi | null;
  onOpenWorkout: (workout: AthleteWorkoutListItemDto) => void;
  onOpenResult: (activityId: string, title: string) => void;
  /** Disabled while the session has no athlete to open the workout for. */
  canOpenWorkout: boolean;
};

const DELIVERY_ICON_CLASS: Record<DeliveryStatusUi['tone'], string> = {
  planned: 'text-planned',
  neutral: 'text-g-muted',
  missed: 'text-missed',
};

function StepBar({ segments }: { segments: StepBarSegment[] }) {
  if (segments.length === 0) return null;
  return (
    <div className="flex h-9 w-full min-w-0 gap-1" role="img" aria-label={t('Workout structure: {steps}', { steps: segments.map((segment) => segment.label).join(', ') })} data-testid="today-step-bar">
      {segments.map((segment) => (
        <span
          key={segment.key}
          className="min-w-[4px] rounded-md"
          style={{ flexGrow: segment.percent, flexBasis: 0, background: segment.kind === 'work' ? 'var(--g-partial)' : 'rgba(147,164,255,0.28)' }}
          title={segment.label}
        />
      ))}
    </div>
  );
}

function DeliveryLine({ delivery }: { delivery: DeliveryStatusUi }) {
  const Icon = delivery.state === 'failed' ? AlertCircle : delivery.state === 'sending' ? Loader2 : Watch;
  return (
    <div className="flex min-w-0 items-start gap-2" data-delivery-state={delivery.state}>
      <Icon aria-hidden="true" className={cn('mt-0.5 h-4 w-4 shrink-0', DELIVERY_ICON_CLASS[delivery.tone], delivery.state === 'sending' && 'animate-spin')} />
      <p className="g-small m-0 min-w-0 break-words">
        <span className={delivery.tone === 'missed' ? 'text-missed' : 'g-sub'}>{delivery.title}</span>
        {delivery.state === 'failed' && delivery.hint ? <span className="g-muted"> {delivery.hint}</span> : null}
      </p>
    </div>
  );
}

function NextUpLink({ next, onOpen }: { next: NextUp<AthleteWorkoutListItemDto>; onOpen: (workout: AthleteWorkoutListItemDto) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(next.workout)}
      className="g-link inline-flex min-h-[44px] min-w-0 items-center gap-1 self-start bg-transparent p-0 text-start text-sm"
    >
      <span className="truncate">{next.text}</span>
      <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 rtl:rotate-180" />
    </button>
  );
}

/**
 * Home's first card: what to do today. Planned (name, structure, distance, time, the coach's target
 * text, Garmin delivery, "Open workout"), done ("Done ✓", on target, the result and what's next) or a
 * rest day with what's next. A done day never jumps ahead to tomorrow's workout.
 */
export function TodayCard({ state, stepSegments, delivery, onOpenWorkout, onOpenResult, canOpenWorkout }: TodayCardProps) {
  if (state.kind === 'planned') {
    const { workout } = state;
    const distanceKm = (workout.distanceMeters ?? 0) / 1000;
    const durationSeconds = workout.durationSeconds ?? 0;
    const target = workout.targetSummary?.trim() || '';
    return (
      <GlassCard variant="solid" as="section" aria-labelledby="today-heading" className="flex min-w-0 flex-col gap-4" data-today-state="planned">
        <div className="flex items-center justify-between gap-3">
          <h2 id="today-heading" className="g-label m-0">{t('Today')}</h2>
          {state.status === 'missed' ? <StatusBadge status="missed" /> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="g-h2 m-0 break-words">{workout.title || t('Planned workout')}</p>
          {state.doneToday > 0 ? <p className="g-small g-muted m-0">{tn(state.doneToday, 'One workout already done today', '{count} workouts already done today')}</p> : null}
        </div>
        <StepBar segments={stepSegments} />
        {distanceKm > 0 || durationSeconds > 0 ? (
          <dl className="m-0 flex flex-wrap gap-x-6 gap-y-2">
            {distanceKm > 0 ? <div><dt className="g-label">{t('Est. distance')}</dt><dd className="m-0 g-mid g-num">{formatDistanceValue(distanceKm)}<span className="g-unit"> {t('km')}</span></dd></div> : null}
            {durationSeconds > 0 ? <div><dt className="g-label">{t('Est. time')}</dt><dd className="m-0 g-mid g-num">{formatDuration(durationSeconds)}</dd></div> : null}
          </dl>
        ) : null}
        {target ? (
          <p className="g-small m-0 break-words"><span className="g-muted">{t('Target')} </span><span className="g-sub">{target}</span></p>
        ) : null}
        {delivery ? <DeliveryLine delivery={delivery} /> : null}
        <button type="button" className="g-btn g-btn-accent self-start" onClick={() => onOpenWorkout(workout)} disabled={!canOpenWorkout}>
          {t('Open workout')}
        </button>
      </GlassCard>
    );
  }

  if (state.kind === 'done') {
    const { execution, activityId, next } = state;
    return (
      <GlassCard variant="solid" as="section" aria-labelledby="today-heading" className="flex min-w-0 flex-col gap-3" data-today-state="done">
        <div className="flex items-center justify-between gap-3">
          <h2 id="today-heading" className="g-label m-0">{t('Today')}</h2>
          {state.status === 'partial' || !state.workout ? <StatusBadge status={state.status === 'partial' ? 'partial' : 'unplanned'} /> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="g-h2 m-0 inline-flex items-center gap-2 g-tone-good">
            {t('Done')}
            <Check aria-hidden="true" className="h-5 w-5" />
          </p>
          <p className="g-body g-sub m-0 break-words">{state.title}</p>
        </div>
        {execution ? (
          <p className="g-mid g-num m-0" aria-label={execution.ariaLabel}>
            <span className={PLAN_SCORE_TEXT_CLASS[execution.tone]}>{execution.value}</span>
            <span className="g-unit"> {t('on target')}</span>
          </p>
        ) : state.workout ? (
          <p className="g-small g-muted m-0">{t('The comparison with your plan appears once the run is checked.')}</p>
        ) : null}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
          {activityId ? (
            <button
              type="button"
              onClick={() => onOpenResult(activityId, state.title)}
              className="g-link inline-flex min-h-[44px] items-center gap-1 bg-transparent p-0 text-sm"
            >
              {state.workout ? t('See result') : t('See run')}
              <ChevronRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
            </button>
          ) : null}
          {next ? <NextUpLink next={next} onOpen={onOpenWorkout} /> : null}
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard variant="solid" as="section" aria-labelledby="today-heading" className="flex min-w-0 flex-col gap-2" data-today-state="rest">
      <h2 id="today-heading" className="g-label m-0">{t('Today')}</h2>
      <p className="g-h2 m-0">{state.next ? t('Rest day') : t('Nothing planned today')}</p>
      {state.next ? (
        <NextUpLink next={state.next} onOpen={onOpenWorkout} />
      ) : (
        <p className="g-small g-sub m-0">{t('No upcoming workouts from your coach yet.')}</p>
      )}
    </GlassCard>
  );
}
