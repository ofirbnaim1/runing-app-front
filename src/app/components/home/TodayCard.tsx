import type { ReactNode } from 'react';
import { AlertCircle, ChevronRight, Footprints, Heart, Link2, Loader2, MoonStar, Watch } from 'lucide-react';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import { EMPTY_METRIC, formatDistanceValue, formatDuration, formatPace } from '../../utils/formatters';
import type { DeliveryStatusUi } from '../../utils/garminDelivery';
import type { StepBarSegment } from '../../utils/homeGlass';
import type { NextUp, TodayOverview, TodayPlanItem, TodayRunRow } from '../../utils/homeToday';
import { buildExecution } from '../../utils/planScores';
import { GlassCard, StatusBadge, ToneBadge } from '../glass';
import { PLAN_SCORE_TEXT_CLASS } from '../PlanScores';
import { cn } from '../ui/utils';
import { getLocale, t, tn } from '../../i18n/i18n.ts';

export type HomeTodayOverview = TodayOverview<AthleteWorkoutListItemDto, WorkoutSummaryListItemDto>;

export type TodayCardLoadState = 'ready' | 'loading' | 'error';

type TodayCardProps = {
  overview: HomeTodayOverview;
  /** Skeleton while the day loads; an error state with a retry when it could not be read. */
  loadState?: TodayCardLoadState;
  onRetry?: () => void;
  /** Step bar of today's planned workout (needs the planned-workout detail; [] until it loads). */
  stepSegments: StepBarSegment[];
  /** Whether today's workout reached Garmin; null when unknown or no longer relevant. */
  delivery: DeliveryStatusUi | null;
  onOpenWorkout: (workout: AthleteWorkoutListItemDto) => void;
  /** Opens a run of the day (the workout details route). */
  onOpenResult: (activityId: string, title: string) => void;
  /** Disabled while the session has no athlete to open the workout for. */
  canOpenWorkout: boolean;
  /** The day shown in the header; defaults to now. */
  date?: Date;
};

const DELIVERY_ICON_CLASS: Record<DeliveryStatusUi['tone'], string> = {
  planned: 'text-planned',
  neutral: 'text-g-muted',
  missed: 'text-missed',
};

// Soft accent glow behind the hero; decorative only, so it never carries meaning or text.
const HERO_GLOW = 'radial-gradient(120% 90% at 100% 0%, rgba(193,119,255,0.20) 0%, rgba(193,119,255,0) 60%), radial-gradient(90% 70% at 0% 100%, rgba(147,164,255,0.12) 0%, rgba(147,164,255,0) 65%)';

const TILE_STYLE = { background: 'var(--g-surface-tile)', boxShadow: 'inset 0 0 0 1px var(--g-hair-soft)' } as const;

/** Numbers and clocks stay left-to-right and isolated inside RTL text. */
function Ltr({ children, className }: { children: ReactNode; className?: string }) {
  return <bdi dir="ltr" className={cn('g-num', className)}>{children}</bdi>;
}

function paceClock(secondsPerKm: number | null) {
  if (!secondsPerKm || !Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return EMPTY_METRIC;
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function StepBar({ segments }: { segments: StepBarSegment[] }) {
  if (segments.length === 0) return null;
  return (
    <div className="flex h-9 w-full min-w-0 max-w-full gap-1 overflow-hidden" role="img" aria-label={t('Workout structure: {steps}', { steps: segments.map((segment) => segment.label).join(', ') })} data-testid="today-step-bar">
      {segments.map((segment) => (
        <span
          key={segment.key}
          className="min-w-[2px] rounded-md"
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

function formatTodayDate(date: Date) {
  return date.toLocaleDateString(getLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

function Header({ date, statusLine }: { date: Date; statusLine: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h2 id="today-heading" className="g-label m-0">{t('Today')}</h2>
        <p className="g-small g-muted m-0 min-w-0 truncate" data-testid="today-date"><bdi>{formatTodayDate(date)}</bdi></p>
      </div>
      <p className="g-h2 m-0 break-words" data-testid="today-status-line">{statusLine}</p>
    </div>
  );
}

function Kpi({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-[var(--g-r-md)] px-2.5 py-2.5 sm:px-3" style={TILE_STYLE}>
      <dt className="g-label truncate" style={{ letterSpacing: '0.08em' }}>{label}</dt>
      <dd className="m-0 flex min-w-0 items-baseline whitespace-nowrap">
        <Ltr className="text-[clamp(19px,5.6vw,30px)] font-light leading-none tracking-tight">{value}</Ltr>
        {unit ? <span className="g-unit" style={{ marginInlineStart: 3 }}>{unit}</span> : null}
      </dd>
    </div>
  );
}

function Totals({ overview }: { overview: HomeTodayOverview }) {
  const { totals } = overview;
  return (
    <dl className="m-0 grid min-w-0 grid-cols-3 gap-2" data-testid="today-totals">
      <Kpi label={t('Distance')} value={formatDistanceValue(totals.distanceKm)} unit={t('km')} />
      <Kpi label={t('Time')} value={formatDuration(totals.movingSeconds)} />
      <Kpi label={t('Avg pace')} value={paceClock(totals.paceSeconds)} unit={t('/km')} />
    </dl>
  );
}

function RunRow({ run, index, onOpen }: { run: TodayRunRow; index: number; onOpen: (activityId: string, title: string) => void }) {
  const title = run.planTitle || run.name || t('Run');
  const execution = run.linked ? buildExecution(run.score) : null;
  const widthPercent = Math.max(6, Math.round(run.share * 100));
  return (
    <li className="relative" data-testid="today-run" data-activity-id={run.activityId}>
      <span aria-hidden="true" className="absolute top-[22px] h-2 w-2 -translate-y-1/2 rounded-full" style={{ insetInlineStart: -3.5, background: 'var(--g-actual)', boxShadow: '0 0 0 3px rgba(229,139,255,0.18)' }} />
      <button
        type="button"
        onClick={() => onOpen(run.activityId, title)}
        className="grid min-h-[44px] w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-[var(--g-r-sm)] bg-transparent py-2 ps-4 pe-1 text-start text-inherit"
        aria-label={t('Open run {n}: {title}', { n: index + 1, title })}
      >
        <span className="flex min-w-0 items-center gap-2">
          {run.startTime ? <Ltr className="g-small g-muted shrink-0">{run.startTime}</Ltr> : null}
          <span className="min-w-0 truncate text-sm" dir="auto">{title}</span>
          {run.linked ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-[12px] g-tone-planned" title={t('Linked to a planned workout')}>
              <Link2 aria-hidden="true" className="h-3.5 w-3.5" />
              {execution ? <span className={PLAN_SCORE_TEXT_CLASS[execution.tone]}><Ltr>{execution.value}</Ltr></span> : <span className="sr-only">{t('Linked to a planned workout')}</span>}
            </span>
          ) : null}
        </span>
        <span className="flex items-baseline justify-end whitespace-nowrap">
          <Ltr className="text-base">{formatDistanceValue(run.distanceKm)}</Ltr>
          <span className="g-unit">{t('km')}</span>
        </span>
        <span className="col-span-2 flex min-w-0 flex-col gap-1.5">
          <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--g-well)' }}>
            <span className="block h-full rounded-full" style={{ width: `${widthPercent}%`, background: 'var(--g-grad)' }} data-testid="today-run-bar" />
          </span>
          <span className="g-small g-muted flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
            <Ltr>{formatDuration(run.durationSeconds)}</Ltr>
            {run.paceSeconds ? <span>{formatPace(run.paceSeconds)}</span> : null}
            {run.avgHr ? (
              <span className="inline-flex items-center gap-1"><Heart aria-hidden="true" className="h-3 w-3" /><Ltr>{String(run.avgHr)}</Ltr><span className="sr-only">{t('bpm')}</span></span>
            ) : null}
          </span>
        </span>
      </button>
    </li>
  );
}

function RunTimeline({ runs, onOpen }: { runs: TodayRunRow[]; onOpen: (activityId: string, title: string) => void }) {
  return (
    <ul className="relative m-0 flex list-none flex-col p-0" data-testid="today-runs" aria-label={t('Runs today')}>
      <li aria-hidden="true" className="pointer-events-none absolute bottom-[22px] top-[22px] w-px" style={{ insetInlineStart: 0, background: 'var(--g-hair)' }} />
      {runs.map((run, index) => <RunRow key={run.activityId} run={run} index={index} onOpen={onOpen} />)}
    </ul>
  );
}

function PlanChip({ item }: { item: TodayPlanItem<AthleteWorkoutListItemDto> }) {
  if (item.state === 'done') {
    return item.status === 'partial' ? <StatusBadge status="partial" /> : <ToneBadge tone="good">{t('Done')}</ToneBadge>;
  }
  if (item.state === 'missed') return <ToneBadge tone="bad">{t('Workout missed')}</ToneBadge>;
  return <ToneBadge tone="planned">{t('Planned')}</ToneBadge>;
}

type PlanRowProps = {
  item: TodayPlanItem<AthleteWorkoutListItemDto>;
  primary: boolean;
  stepSegments: StepBarSegment[];
  delivery: DeliveryStatusUi | null;
  onOpenWorkout: (workout: AthleteWorkoutListItemDto) => void;
  onOpenResult: (activityId: string, title: string) => void;
  canOpenWorkout: boolean;
};

function PlanRow({ item, primary, stepSegments, delivery, onOpenWorkout, onOpenResult, canOpenWorkout }: PlanRowProps) {
  const { workout } = item;
  const title = workout.title?.trim() || t('Planned workout');
  const distanceKm = (workout.distanceMeters ?? 0) / 1000;
  const durationSeconds = workout.durationSeconds ?? 0;
  const target = workout.targetSummary?.trim() || '';
  const open = item.state !== 'done';
  const activityId = workout.activityId?.trim() || '';
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-[var(--g-r-md)] p-3" style={TILE_STYLE} data-testid="today-plan" data-plan-state={item.state}>
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="g-body m-0 break-words font-medium">{title}</p>
          {distanceKm > 0 || durationSeconds > 0 ? (
            <p className="g-small g-muted m-0">
              {distanceKm > 0 ? <><Ltr>{formatDistanceValue(distanceKm)}</Ltr><span className="g-unit">{t('km')}</span></> : null}
              {distanceKm > 0 && durationSeconds > 0 ? ' · ' : null}
              {durationSeconds > 0 ? <Ltr>{formatDuration(durationSeconds)}</Ltr> : null}
            </p>
          ) : null}
        </div>
        <span className="shrink-0"><PlanChip item={item} /></span>
      </div>
      {open && primary ? <StepBar segments={stepSegments} /> : null}
      {open && target ? <p className="g-small m-0 break-words"><span className="g-muted">{t('Target')} </span><span className="g-sub">{target}</span></p> : null}
      {open && primary && delivery ? <DeliveryLine delivery={delivery} /> : null}
      {open ? (
        <button type="button" className="g-btn g-btn-sm g-btn-accent self-start" onClick={() => onOpenWorkout(workout)} disabled={!canOpenWorkout}>
          {t('Workout details')}
        </button>
      ) : activityId ? (
        <button type="button" onClick={() => onOpenResult(activityId, title)} className="g-link inline-flex min-h-[44px] items-center gap-1 self-start bg-transparent p-0 text-sm">
          {t('Workout details')}
          <ChevronRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
        </button>
      ) : null}
    </div>
  );
}

function statusLineOf(overview: HomeTodayOverview) {
  const runCount = overview.runs.length;
  const open = overview.plans.some((item) => item.state !== 'done');
  if (runCount > 0) return tn(runCount, 'One run done today', '{count} runs done today');
  if (open) return t('Your workout is waiting');
  return overview.next ? t('Rest day') : t('Nothing planned today');
}

export function TodayCardSkeleton() {
  return (
    <GlassCard as="section" aria-busy="true" aria-label={t('Loading...')} className="relative flex min-w-0 flex-col gap-4 overflow-hidden" data-today-state="loading" data-testid="today-card-skeleton">
      <span className="g-skeleton" style={{ height: 12, width: '30%' }} />
      <span className="g-skeleton" style={{ height: 24, width: '55%' }} />
      <div className="grid grid-cols-3 gap-2">
        <span className="g-skeleton" style={{ height: 64 }} />
        <span className="g-skeleton" style={{ height: 64 }} />
        <span className="g-skeleton" style={{ height: 64 }} />
      </div>
      <span className="g-skeleton" style={{ height: 52 }} />
    </GlassCard>
  );
}

function TodayCardError({ onRetry }: { onRetry?: () => void }) {
  return (
    <GlassCard as="section" aria-labelledby="today-heading" className="flex min-w-0 flex-col gap-3" data-today-state="error" role="alert">
      <h2 id="today-heading" className="g-label m-0">{t('Today')}</h2>
      <p className="g-h3 m-0">{t('Could not load today')}</p>
      <p className="g-small g-sub m-0">{t('Your runs and workouts for today are not available right now.')}</p>
      {onRetry ? <button type="button" className="g-btn self-start" onClick={onRetry}>{t('Try again')}</button> : null}
    </GlassCard>
  );
}

/**
 * Home's hero card for the athlete's local day: the day totals as big numerals, today's planned workouts
 * (status chip, structure, "Open workout"), and a timeline of every run of the day (time, distance,
 * duration, pace, HR, a bar relative to the longest run, the linked-plan badge). A rest day or a day
 * without runs still reads as a calm hero with what comes next.
 */
export function TodayCard({
  overview,
  loadState = 'ready',
  onRetry,
  stepSegments,
  delivery,
  onOpenWorkout,
  onOpenResult,
  canOpenWorkout,
  date,
}: TodayCardProps) {
  if (loadState === 'loading') return <TodayCardSkeleton />;
  if (loadState === 'error') return <TodayCardError onRetry={onRetry} />;

  const day = date ?? new Date();
  const hasRuns = overview.runs.length > 0;
  const hasPlans = overview.plans.length > 0;
  const firstOpen = overview.plans.find((item) => item.state !== 'done') ?? null;
  const kind = hasRuns ? 'done' : hasPlans ? 'planned' : 'rest';

  return (
    <GlassCard as="section" aria-labelledby="today-heading" className="relative flex min-w-0 flex-col gap-4 overflow-hidden" data-today-state={kind} data-testid="today-card">
      <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: HERO_GLOW }} />
      <div className="relative flex min-w-0 flex-col gap-4">
        <Header date={day} statusLine={statusLineOf(overview)} />

        {hasRuns ? <Totals overview={overview} /> : null}

        {hasPlans ? (
          <div className="flex min-w-0 flex-col gap-2" data-testid="today-plans">
            {overview.plans.map((item) => (
              <PlanRow
                key={item.workout.id}
                item={item}
                primary={item === firstOpen}
                stepSegments={stepSegments}
                delivery={delivery}
                onOpenWorkout={onOpenWorkout}
                onOpenResult={onOpenResult}
                canOpenWorkout={canOpenWorkout}
              />
            ))}
          </div>
        ) : null}

        {hasRuns ? <RunTimeline runs={overview.runs} onOpen={onOpenResult} /> : null}

        {!hasRuns && !hasPlans ? (
          <div className="flex min-w-0 items-center gap-3 rounded-[var(--g-r-md)] p-3" style={TILE_STYLE} data-testid="today-empty">
            <span aria-hidden="true" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(147,164,255,0.14)', color: 'var(--g-planned)' }}>
              {overview.next ? <MoonStar className="h-5 w-5" /> : <Footprints className="h-5 w-5" />}
            </span>
            <p className="g-small g-sub m-0 min-w-0 break-words">
              {overview.next ? t('Recovery is part of the plan. Enjoy the rest.') : t('No upcoming workouts from your coach yet.')}
            </p>
          </div>
        ) : null}

        {overview.next ? <NextUpLink next={overview.next} onOpen={onOpenWorkout} /> : null}
      </div>
    </GlassCard>
  );
}
