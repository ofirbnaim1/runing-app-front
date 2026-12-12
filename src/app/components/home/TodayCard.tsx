import { useRef, type CSSProperties, type ReactNode } from 'react';
import { AlertCircle, ChevronRight, Footprints, Heart, Link2, Loader2, MoonStar, Watch } from 'lucide-react';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import { EMPTY_METRIC, formatDistanceValue, formatDuration, formatPace } from '../../utils/formatters';
import type { DeliveryStatusUi } from '../../utils/garminDelivery';
import { focusStepBar, type StepBarSegment } from '../../utils/homeGlass';
import type { NextUp, TodayOverview, TodayPlanItem, TodayRunRow } from '../../utils/homeToday';
import { buildExecution } from '../../utils/planScores';
import { blockRiseDelay, useElementWidth } from '../planning/WorkoutStructureBar';
import type { StructureSegment } from '../planning/builder-structure';
import { abbreviateChapter, buildStructureChapters, layoutStructure } from '../planning/structure-motif';
import { CardHeader, CardHeaderAction, GlassCard, ReviewedMark, StatusChip } from '../glass';
import { PLAN_SCORE_TEXT_CLASS } from '../PlanScores';
import { cn } from '../ui/utils';
import { t, tn } from '../../i18n/i18n.ts';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';

export type HomeTodayOverview = TodayOverview<AthleteWorkoutListItemDto, WorkoutSummaryListItemDto>;

export type TodayCardLoadState = 'ready' | 'loading' | 'error';

type TodayCardProps = {
  overview: HomeTodayOverview;
  /** Skeleton while the day loads; an error state with a retry when it could not be read. */
  loadState?: TodayCardLoadState;
  onRetry?: () => void;
  /** Step bar of today's planned workout (needs the planned-workout detail; [] until it loads). */
  stepSegments: StepBarSegment[];
  /** The same workout in the structure chart's terms; when given, sets fold into one motif and a row of names sits under it. */
  stepStructure?: StructureSegment[];
  /** Whether today's workout reached Garmin; null when unknown or no longer relevant. */
  delivery: DeliveryStatusUi | null;
  onOpenWorkout: (workout: AthleteWorkoutListItemDto) => void;
  /** Opens a run of the day (the workout details route). */
  onOpenResult: (activityId: string, title: string) => void;
  /** Disabled while the session has no athlete to open the workout for. */
  canOpenWorkout: boolean;
  /** The day shown in the header; defaults to now. */
  date?: Date;
  /** The run the athlete is asked to rate ("How was it?"), when it is one of today's runs. */
  feedbackActivityId?: string | null;
  onRate?: (activityId: string) => void;
  /** A treadmill run of today whose paces were not typed yet: "Treadmill pace calibration" sits next to "How was it?". */
  treadmillActivityId?: string | null;
  onTreadmill?: (activityId: string) => void;
  /** The coach reviewed today's done workout: the mark sits next to the status chip. */
  reviewed?: boolean;
};

/** Numbers and clocks stay left-to-right and isolated inside RTL text. */
function Ltr({ children, className }: { children: ReactNode; className?: string }) {
  return <bdi dir="ltr" className={cn('g-num', className)}>{children}</bdi>;
}

function paceClock(secondsPerKm: number | null) {
  if (!secondsPerKm || !Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return EMPTY_METRIC;
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function waveLabel(segments: StepBarSegment[]) {
  const minutes = Math.round(segments.reduce((sum, segment) => sum + segment.seconds, 0) / 60);
  const hard = segments.filter((segment) => segment.intensity === 'hard').length;
  return hard > 0
    ? t('Workout structure: {hard} hard parts in {minutes}m', { hard, minutes })
    : t('Workout structure: an easy run of {minutes}m', { minutes });
}

/**
 * The workout as step blocks, one block a step in the app's block language (`.g-step-fill`): amber and full height when
 * hard, lilac at 40% when easy, periwinkle at 18% for recovery, as wide as the step is long. After the run the same
 * blocks are "played" (lilac). A rest day gets a calm, breathing line instead.
 */
function TodayBlocks({ segments, structure, played = false }: { segments: StepBarSegment[]; structure?: StructureSegment[]; played?: boolean }) {
  if (structure && structure.length > 0) return <TodayStructure segments={structure} label={waveLabel(segments)} played={played} />;
  const steps = segments.filter((segment) => segment.seconds > 0);
  if (steps.length === 0) return null;
  const focus = focusStepBar(steps);
  return (
    <div className="g-today-blocks" data-dense={steps.length > 24 ? 'true' : undefined} data-played={played ? 'true' : undefined} role="img" aria-label={waveLabel(segments)} data-testid="today-step-bar">
      {steps.map((segment, index) => (
        <span key={segment.key} data-strip={focus[index].strip ? 'true' : undefined} style={focus[index].strip ? undefined : { flexGrow: focus[index].grow }}>
          <span className="g-step-fill" data-intensity={segment.intensity} style={{ '--d': `${blockRiseDelay(index, steps.length)}ms` } as CSSProperties} />
        </span>
      ))}
    </div>
  );
}

// Rough width of a 12px name under the blocks, to tell when it no longer fits its chapter.
const NAME_CHAR_PX = 6.6;

/**
 * The structure chart's own layout without its text above: a set of three or more repetitions is one motif (one
 * repetition at full size), and a single row under the blocks names each chapter ("Warmup", "4 × (400 m + 1K)").
 * A chapter too narrow for its name shortens it; the full name is in its title.
 */
function TodayStructure({ segments, label, played }: { segments: StructureSegment[]; label: string; played: boolean }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const width = useElementWidth(wrapRef);
  const items = layoutStructure(segments);
  const chapters = buildStructureChapters(segments);
  const count = items.reduce((total, item) => total + (item.kind === 'motif' ? item.steps.length : 1), 0);
  const dense = count > 24 ? 'true' : undefined;
  const rawTotal = chapters.reduce((total, chapter) => total + Math.max(chapter.weight, 1), 0) || 1;
  // A one-step chapter outside the main part (an open warm-up or cool-down, weighed as one minute in a two-hour
  // session) still gets room for its own name, so "Warm-up" is not cut to one letter at the card's edge
  // (owner 2026-12-11). Its block grows with it, so blocks and names stay aligned.
  const floors = new Map<string, number>();
  if (width > 0) {
    // A one-step chapter carries its step's key; a set's chapter carries the set's group key.
    const stepKeys = new Set(segments.filter((segment) => !segment.groupKey).map((segment) => segment.key));
    // Each such chapter needs a share s of the width; with the others weighing O, the total becomes O / (1 − Σs).
    const shares = new Map<string, number>();
    for (const chapter of chapters) {
      if (chapter.main || !stepKeys.has(chapter.key)) continue;
      const share = (chapter.label.length * NAME_CHAR_PX + 20) / width;
      if (Math.max(chapter.weight, 1) / rawTotal < share) shares.set(chapter.key, share);
    }
    const shareSum = [...shares.values()].reduce((total, value) => total + value, 0);
    if (shares.size > 0 && shareSum <= 0.35) {
      const others = chapters.reduce((total, chapter) => total + (shares.has(chapter.key) ? 0 : Math.max(chapter.weight, 1)), 0);
      const total = others / (1 - shareSum);
      for (const [key, share] of shares) floors.set(key, share * total);
    }
  }
  const weightOf = (key: string, weight: number) => floors.get(key) ?? Math.max(weight, 1);
  const chapterTotal = chapters.reduce((total, chapter) => total + weightOf(chapter.key, chapter.weight), 0) || 1;
  // A main part without a set (a progression of single steps) is drawn by pace too: faster = taller, as in the chart.
  const runHeights: Record<string, number> = Object.assign({}, ...chapters.map((chapter) => chapter.heights ?? {}));
  let index = 0;
  const block = (segment: StructureSegment, heightPercent?: number) => {
    const delay = blockRiseDelay(index, count);
    index += 1;
    return (
      <span key={segment.key} style={{ flexGrow: weightOf(segment.key, segment.weight) }}>
        <span className="g-step-fill" data-intensity={segment.intensity} style={{ '--d': `${delay}ms`, ...(heightPercent ? { height: `${heightPercent}%` } : {}) } as CSSProperties} />
      </span>
    );
  };
  return (
    <div ref={wrapRef} className="flex min-w-0 flex-col" data-played={played ? 'true' : undefined}>
      <div className="g-today-blocks" data-dense={dense} data-played={played ? 'true' : undefined} role="img" aria-label={label} data-testid="today-step-bar">
        {items.map((item) =>
          item.kind === 'step' ? (
            block(item.segment, runHeights[item.segment.key])
          ) : (
            <div key={item.key} className="g-motif" data-compact="true" style={{ flexGrow: Math.max(item.weight, 1), flexBasis: 0 }}>
              {item.steps.map((step) => block(step.segment, step.heightPercent))}
            </div>
          ),
        )}
      </div>
      {chapters.length > 0 ? (
        <div className="g-structure-ruler g-today-names mt-1.5 flex w-full min-w-0" data-dense={dense} data-played={played ? 'true' : undefined} aria-hidden="true" data-testid="today-step-names">
          {chapters.map((chapter) => {
            const room = (weightOf(chapter.key, chapter.weight) / chapterTotal) * width;
            const narrow = width > 0 && chapter.label.length * NAME_CHAR_PX + 8 > room;
            const name = narrow ? abbreviateChapter(chapter.label) : chapter.label;
            // A strides sliver is narrower than its word: "Strides" sits centred over it and its neighbours' edges.
            const spill = narrow && name === 'Strides' && name.length * NAME_CHAR_PX + 8 > room;
            return (
              <span key={chapter.key} data-main={chapter.main ? 'true' : undefined} data-spill={spill ? 'true' : undefined} style={{ flexGrow: weightOf(chapter.key, chapter.weight), flexBasis: 0 }}>
                <span className="g-ruler-name">{name}</span>
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function CalmWave() {
  return (
    <div className="g-wave g-wave-calm" aria-hidden="true">
      {Array.from({ length: 48 }, (_, index) => <span key={index} style={{ '--i': index } as CSSProperties} />)}
    </div>
  );
}

/** One big light number on the end side: the distance before the run, the score after it. */
function BigNumber({ value, unit, className }: { value: string; unit?: string; className?: string }) {
  return (
    <span className="g-today-big" data-testid="today-big-number">
      <Ltr className={className}>{value}</Ltr>
      {unit ? <span className="g-today-big-unit">{unit}</span> : null}
    </span>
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

/** "Today" at the top-right; at the top-left the status (or the watch). The whole card is the tap target, so no chevron. */
function Header({ chip }: { chip?: ReactNode }) {
  return (
    <CardHeader id="today-heading" title={t('Today')}>
      {chip}
    </CardHeader>
  );
}

/** "15.00 km · 1:20:00 · 5:20 /km · 142 ♥" on one line under the title; the heart rate only when the watch had one. */
function Totals({ overview }: { overview: HomeTodayOverview }) {
  const { totals } = overview;
  // The clip hides the dot of a number that wraps to the start of a line, so no line starts or ends with a dot.
  return (
    <div className="g-today-nums-clip">
    <dl className="g-today-nums" data-testid="today-totals">
      <div><dt className="sr-only">{t('Distance')}</dt><dd><Ltr>{formatDistanceValue(totals.distanceKm)}</Ltr><span className="g-today-big-unit">{t('km')}</span></dd></div>
      <div><dt className="sr-only">{t('Time')}</dt><dd><Ltr>{formatDuration(totals.movingSeconds)}</Ltr></dd></div>
      <div><dt className="sr-only">{t('Avg pace')}</dt><dd><Ltr>{paceClock(totals.paceSeconds)}</Ltr><span className="g-today-big-unit">{t('/km')}</span></dd></div>
      {totals.avgHr ? (
        <div data-testid="today-totals-hr"><dt className="sr-only">{t('Avg HR')}</dt><dd><Ltr>{String(totals.avgHr)}</Ltr><Heart aria-hidden="true" className="g-today-hr-icon" /><span className="sr-only">{t('bpm')}</span></dd></div>
      ) : null}
    </dl>
    </div>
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
          <FitOneLine className="text-sm" minPx={11} dir="auto">{breakAtJoints(title)}</FitOneLine>
          {run.linked ? (
            <span className="inline-flex shrink-0 items-center gap-1 t-caption g-tone-planned" title={t('Linked to a planned workout')}>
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

type PlanRowProps = {
  item: TodayPlanItem<AthleteWorkoutListItemDto>;
  primary: boolean;
  stepSegments: StepBarSegment[];
  stepStructure?: StructureSegment[];
  onOpenWorkout: (workout: AthleteWorkoutListItemDto) => void;
  canOpenWorkout: boolean;
};

/** "about 52 min"; the distance too unless it is the big number. No pace target: the card stays a glance. */
function PlanNumbers({ workout, withDistance }: { workout: AthleteWorkoutListItemDto; withDistance: boolean }) {
  const distanceKm = (workout.distanceMeters ?? 0) / 1000;
  const durationSeconds = workout.durationSeconds ?? 0;
  const parts: ReactNode[] = [];
  if (withDistance && distanceKm > 0) parts.push(<span key="d"><Ltr>{formatDistanceValue(distanceKm)}</Ltr><span className="g-unit"> {t('km')}</span></span>);
  if (durationSeconds > 0) parts.push(<span key="t">{t('About {time}', { time: formatDuration(durationSeconds) })}</span>);
  if (parts.length === 0) return null;
  return (
    <p className="t-small g-sub m-0 flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5" data-testid="today-plan-numbers">
      {parts.map((part, index) => <span key={index} className="inline-flex items-baseline gap-1.5">{index > 0 ? <span className="g-muted" aria-hidden="true">·</span> : null}{part}</span>)}
    </p>
  );
}

/** Whether the workout reached the watch: one quiet word with an icon in the header, not a chip of its own. */
function DeliveryNote({ delivery }: { delivery: DeliveryStatusUi }) {
  const Icon = delivery.state === 'failed' ? AlertCircle : delivery.state === 'sending' ? Loader2 : Watch;
  return (
    <span
      className={cn('g-today-watch', delivery.tone === 'missed' ? 'g-tone-bad' : delivery.tone === 'neutral' ? 'g-muted' : 'g-tone-planned')}
      data-delivery-state={delivery.state}
    >
      <Icon aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0', delivery.state === 'sending' && 'animate-spin')} />
      {delivery.title}
    </span>
  );
}

function PlanRow({ item, primary, stepSegments, stepStructure, onOpenWorkout, canOpenWorkout }: PlanRowProps) {
  const { workout } = item;
  const title = workout.title?.trim() || t('Planned workout');
  const distanceKm = (workout.distanceMeters ?? 0) / 1000;
  if (primary) {
    return (
      <div className="flex min-w-0 flex-col gap-2.5" data-testid="today-plan" data-plan-state={item.state}>
        <div className="flex min-w-0 items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="g-today-title"><FitOneLine minPx={11} dir="auto">{breakAtJoints(title)}</FitOneLine></h3>
            <PlanNumbers workout={workout} withDistance={distanceKm <= 0} />
          </div>
          {distanceKm > 0 ? <BigNumber value={formatDistanceValue(distanceKm)} unit={t('km')} /> : null}
        </div>
        <TodayBlocks segments={stepSegments} structure={stepStructure} />
      </div>
    );
  }
  // A second plan on the same day: one compact row with its own details link.
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 border-t border-[var(--g-hair)] pt-2.5" data-testid="today-plan" data-plan-state={item.state}>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <h3 className="g-h3 m-0 min-w-0"><FitOneLine minPx={11} dir="auto">{breakAtJoints(title)}</FitOneLine></h3>
          {item.state === 'missed' ? <StatusChip status="missed" className="shrink-0" /> : null}
        </span>
        <PlanNumbers workout={workout} withDistance />
      </div>
      <CardHeaderAction onClick={() => onOpenWorkout(workout)} disabled={!canOpenWorkout}>{t('Workout details')}</CardHeaderAction>
    </div>
  );
}

function statusLineOf(overview: HomeTodayOverview) {
  const runCount = overview.runs.length;
  if (runCount > 0) return tn(runCount, 'One run done today', '{count} runs done today');
  return t('Nothing planned today');
}

/** The status chip of a finished day: Done, Partial, or Unplanned when there was no plan. One tag only. */
function resultStatus(overview: HomeTodayOverview): 'completed' | 'partial' | 'unplanned' {
  const runs = overview.runs;
  if (runs.length === 0) return 'completed';
  if (runs.every((run) => !run.linked)) return 'unplanned';
  if (runs.some((run) => run.status === 'partial') && !runs.some((run) => run.status === 'completed')) return 'partial';
  return 'completed';
}

export function TodayCardSkeleton() {
  return (
    <GlassCard as="section" aria-busy="true" aria-label={t('Loading...')} className="relative flex min-w-0 flex-col gap-4 overflow-hidden" data-today-state="loading" data-testid="today-card-skeleton">
      <span className="g-skeleton" style={{ height: 12, width: '30%' }} />
      <span className="g-skeleton" style={{ height: 24, width: '55%' }} />
      <span className="g-skeleton" style={{ height: 36 }} />
      <span className="g-skeleton" style={{ height: 32, width: '35%' }} />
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
 * Home's one "Today" card; it changes with the day and the whole card opens the workout (or the run):
 *   - before the run: name, time and target, the distance as the one big number, and the wave of the
 *     workout's structure; whether it reached the watch sits in the header;
 *   - after the run: the result (Done / Partial / Unplanned), the numbers on one line, the score as the
 *     big number, the "played" wave, "How was it?" and what comes next;
 *   - a rest day, or no plan at all, as a calm card with what comes next.
 */
export function TodayCard({
  overview,
  loadState = 'ready',
  onRetry,
  stepSegments,
  stepStructure,
  delivery,
  onOpenWorkout,
  onOpenResult,
  canOpenWorkout,
  feedbackActivityId,
  onRate,
  treadmillActivityId,
  onTreadmill,
  reviewed = false,
}: TodayCardProps) {
  if (loadState === 'loading') return <TodayCardSkeleton />;
  if (loadState === 'error') return <TodayCardError onRetry={onRetry} />;

  const hasRuns = overview.runs.length > 0;
  const openPlans = overview.plans.filter((item) => item.state !== 'done');
  const donePlans = overview.plans.filter((item) => item.state === 'done');
  const kind = openPlans.length > 0 ? 'planned' : hasRuns || donePlans.length > 0 ? 'done' : 'rest';
  const singleRun = overview.runs.length === 1 ? overview.runs[0] : null;
  const result = resultStatus(overview);
  const resultTitle = singleRun
    ? (singleRun.planTitle || singleRun.name || '')
    : donePlans[0]?.workout.title?.trim() || '';
  const rateId = feedbackActivityId && overview.runs.some((run) => run.activityId === feedbackActivityId) ? feedbackActivityId : null;
  const treadmillId = treadmillActivityId && overview.runs.some((run) => run.activityId === treadmillActivityId) ? treadmillActivityId : null;
  const rateButton = rateId && onRate
    ? <button type="button" className="g-btn g-btn-sm g-btn-accent" onClick={() => onRate(rateId)}>{t('How was it?')}</button>
    : null;
  const treadmillButton = treadmillId && onTreadmill
    ? <button type="button" className="g-btn g-btn-sm" onClick={() => onTreadmill(treadmillId)} data-testid="today-treadmill">{t('Treadmill pace calibration')}</button>
    : null;
  const detailsRun = singleRun ?? overview.runs[0] ?? null;
  const onOpenCard = kind === 'planned' && openPlans[0]
    ? () => onOpenWorkout(openPlans[0].workout)
    : kind === 'done' && detailsRun
      ? () => onOpenResult(detailsRun.activityId, resultTitle || detailsRun.name || t('Run'))
      : undefined;
  const cardDisabled = kind === 'planned' && !canOpenWorkout;
  const score = kind === 'done' && singleRun?.linked ? buildExecution(singleRun.score) : null;

  const chip = kind === 'done'
    ? (reviewed ? <span className="flex shrink-0 items-center gap-2"><StatusChip status={result} /><ReviewedMark /></span> : <StatusChip status={result} />)
    : kind === 'planned' && openPlans[0]?.state === 'missed'
      ? <StatusChip status="missed" />
      : kind === 'planned' && delivery
        ? <DeliveryNote delivery={delivery} />
        : undefined;

  return (
    <GlassCard as="section" padding="none" aria-labelledby="today-heading" className="g-milky g-today-card" data-today-state={kind} data-testid="today-card">
      {/* The whole card opens the workout; the buttons inside sit above this layer. */}
      {onOpenCard ? (
        <button type="button" className="g-stretch" onClick={onOpenCard} disabled={cardDisabled} aria-label={t('Workout details')} data-testid="today-open" />
      ) : null}
      <div className="g-stretch-body flex min-w-0 flex-col gap-2.5">
        <Header chip={chip} />
        {/* Why the workout did not reach the watch: written out, since a phone has no hover for the title. */}
        {kind === 'planned' && delivery?.hint ? (
          <p className={cn('t-small m-0 min-w-0', delivery.state === 'failed' ? 'g-tone-bad' : 'g-muted')} data-testid="today-delivery-hint">{delivery.hint}</p>
        ) : null}

        {kind === 'planned' ? (
          <div className="flex min-w-0 flex-col gap-2.5" data-testid="today-plans">
            {openPlans.map((item, index) => (
              <PlanRow
                key={item.workout.id}
                item={item}
                primary={index === 0}
                stepSegments={stepSegments}
                stepStructure={stepStructure}
                onOpenWorkout={onOpenWorkout}
                canOpenWorkout={canOpenWorkout}
              />
            ))}
          </div>
        ) : null}

        {kind === 'done' ? (
          <div className="flex min-w-0 flex-col gap-2.5" data-testid="today-result">
            {/* The name takes the whole width (one line, shrinking only when it must); the numbers and the score share the row under it. */}
            <h3 className="g-today-title min-w-0" data-testid="today-status-line">
              {singleRun || (!hasRuns && resultTitle)
                ? <FitOneLine minPx={11} dir="auto">{breakAtJoints(resultTitle || t('Unplanned'))}</FitOneLine>
                : statusLineOf(overview)}
            </h3>
            {hasRuns || score ? (
              <div className="flex min-w-0 items-end justify-between gap-3">
                {hasRuns ? <Totals overview={overview} /> : <span />}
                {score ? <BigNumber value={score.value} unit={score.unit} className={PLAN_SCORE_TEXT_CLASS[score.tone]} /> : null}
              </div>
            ) : null}
            {singleRun ? <TodayBlocks segments={stepSegments} structure={stepStructure} played /> : null}
            {overview.runs.length > 1 ? <RunTimeline runs={overview.runs} onOpen={onOpenResult} /> : null}
            {rateButton || treadmillButton || overview.next ? (
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                {rateButton || treadmillButton
                  ? <span className="flex min-w-0 flex-wrap items-center gap-2" data-testid="today-actions">{rateButton}{treadmillButton}</span>
                  : <span />}
                {overview.next ? <NextUpLink next={overview.next} onOpen={onOpenWorkout} /> : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {kind === 'rest' ? (
          <>
            <div className="flex min-w-0 items-center justify-between gap-3" data-testid="today-empty">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h3 className="g-today-title">{overview.next ? t('Rest day') : t('Nothing planned today')}</h3>
                <p className="t-small g-sub m-0 break-words">
                  {overview.next ? t('Recovery is part of the plan. Enjoy the rest.') : t('No upcoming workouts from your coach yet.')}
                </p>
              </div>
              <span aria-hidden="true" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(147,164,255,0.13)', color: 'var(--g-planned)' }}>
                {overview.next ? <MoonStar className="h-[19px] w-[19px]" /> : <Footprints className="h-[19px] w-[19px]" />}
              </span>
            </div>
            <CalmWave />
          </>
        ) : null}

        {kind === 'planned' && hasRuns ? <RunTimeline runs={overview.runs} onOpen={onOpenResult} /> : null}

        {kind === 'rest' && overview.next ? <NextUpLink next={overview.next} onOpen={onOpenWorkout} /> : null}
      </div>
    </GlassCard>
  );
}
