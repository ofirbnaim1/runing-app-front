// Cards of the completed-workout review (approved sketch, sections 03-07): insights, the coach's suggested
// recommendation, the athlete's coach note, the data tiles and the segments ladder (sketch E4).
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, ChevronsUpDown, Zap } from 'lucide-react';
import type { ManualSplitsDto, WorkoutCommentDto, WorkoutStreamDto } from '../../../api/contracts';
import { watchKmOver } from '../../../utils/treadmillSplits';
import { fetchWorkoutThread, postWorkoutComment } from '../../../api/workout-threads';
import { toApiError } from '../../../api/client';
import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import type { PlanStepSpan } from '../../../utils/planOverlay';
import {
  paceClock,
  readRecommendationDismissed,
  segmentStreamStats,
  lapSegmentKms,
  splitSegmentKms,
  writeRecommendationDismissed,
  type ReviewInsight,
  type ReviewInsights,
} from '../../../utils/workoutReview';
import { formatAppDate, formatDuration } from '../../../utils/formatters';
import { GlassCard, ToneBadge } from '../../glass';
import { cn } from '../../ui/utils';
import { blockName, describePartial } from './ExecutionProfile';
import { dotPosition, scaleFit, endBlocks, ladderBlocks, ladderItems, ladderSummary, plannedLengthLabel, restAfter, segmentMark, setLengthLabel, setPartsLabel, setStats, setsName, stridesRows, targetTip, valueTone, wholeSummary, type ExtraRun, type LadderItem } from './segment-ladder';
import { CommentImage } from '../WorkoutThread';
import { effortWord, feelInPlaceOfTarget, floatName, isRestType, segmentName, segmentTypeOf, typeChips, type SegmentType } from './segment-ladder-filters';
import { t } from '../../../i18n/i18n.ts';

// ---- insights ------------------------------------------------------------------------------------------

export function InsightsCard({ insights }: { insights: ReviewInsights }) {
  return (
    <GlassCard as="section" padding="md" className="flex min-w-0 flex-col gap-3" aria-labelledby="review-insights-heading" data-testid="review-insights">
      <h2 id="review-insights-heading" className="g-h3 m-0">{t('Insights')}</h2>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <InsightColumn title={t('What went great')} tone="good" items={insights.good} empty={null} />
        <InsightColumn title={t('Where to improve')} tone="partial" items={insights.improve} empty={t('A clean run, no notes')} />
      </div>
    </GlassCard>
  );
}

function InsightColumn({ title, tone, items, empty }: { title: string; tone: 'good' | 'partial'; items: ReviewInsight[]; empty: string | null }) {
  if (items.length === 0 && !empty) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-g-md border border-g-hair bg-[rgba(255,255,255,0.03)] p-3">
      <span className={cn('t-small font-semibold', tone === 'good' ? 'g-tone-good' : 'g-tone-partial')}>{title}</span>
      {items.length === 0 ? <p className="m-0 text-base text-g-text-2">{empty}</p> : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((item) => (
            <li key={item.id} className="text-base leading-relaxed text-g-text-2"><strong className="font-semibold text-g-text">{item.title}</strong> {item.text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- coach recommendation (coach only) ------------------------------------------------------------------

type RecommendationProps = {
  activityId: string;
  athleteEmail: string;
  suggestion: string;
  onSent: () => void;
};

export function CoachRecommendationCard({ activityId, athleteEmail, suggestion, onSent }: RecommendationProps) {
  const [dismissed, setDismissed] = useState(() => readRecommendationDismissed(activityId));
  const [text, setText] = useState(suggestion);
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setText(suggestion); }, [suggestion]);
  if (dismissed) return null;
  if (sent) {
    return (
      <GlassCard as="section" padding="md" className="min-w-0" data-testid="coach-recommendation-sent">
        <p className="m-0 text-base g-tone-good">{t('✓ Sent to the athlete')}</p>
      </GlassCard>
    );
  }
  const send = async () => {
    const value = text.trim();
    if (!value) return;
    setSending(true);
    setError('');
    try {
      await postWorkoutComment('activity', activityId, athleteEmail, value);
      setSent(true);
      onSent();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSending(false);
    }
  };
  return (
    <GlassCard as="section" padding="md" className="flex min-w-0 flex-col gap-3" aria-labelledby="coach-recommendation-heading" data-testid="coach-recommendation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="coach-recommendation-heading" className="g-h3 m-0">{t('Recommendation for the athlete')}</h2>
        <ToneBadge tone="brand"><Zap aria-hidden="true" className="h-3.5 w-3.5" />{t('Automatic suggestion')}</ToneBadge>
      </div>
      {editing ? (
        <textarea
          className="g-input min-h-[7rem] w-full resize-y text-base leading-relaxed"
          value={text}
          maxLength={2000}
          onChange={(event) => setText(event.target.value)}
          aria-label={t('Recommendation for the athlete')}
        />
      ) : (
        <p className="m-0 whitespace-pre-line text-base leading-relaxed text-g-text-2">{text}</p>
      )}
      {error ? <p className="m-0 t-small g-tone-bad" role="alert">{error}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="g-btn g-btn-accent g-btn-sm" onClick={send} disabled={sending || !text.trim()}>{sending ? t('Sending...') : t('Send to the athlete')}</button>
        {editing ? null : <button type="button" className="g-btn g-btn-sm" onClick={() => setEditing(true)}>{t('Edit')}</button>}
        <button type="button" className="g-btn g-btn-sm" onClick={() => { writeRecommendationDismissed(activityId); setDismissed(true); }}>{t('Dismiss')}</button>
      </div>
    </GlassCard>
  );
}

// ---- athlete: the coach's latest note --------------------------------------------------------------------

export function CoachNoteCard({ activityId, athleteEmail }: { activityId: string; athleteEmail: string }) {
  const [comment, setComment] = useState<WorkoutCommentDto | null>(null);
  // The coach's newest screenshot, when it came in a message of its own before the latest note.
  const [imageComment, setImageComment] = useState<WorkoutCommentDto | null>(null);
  useEffect(() => {
    let cancelled = false;
    setComment(null);
    setImageComment(null);
    fetchWorkoutThread('activity', activityId, athleteEmail)
      .then((thread) => {
        if (cancelled) return;
        const coach = thread.comments.filter((item) => item.authorRole === 'coach');
        setComment(coach.length > 0 ? coach[coach.length - 1] : null);
        setImageComment([...coach].reverse().find((item) => item.image) ?? null);
      })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [activityId, athleteEmail]);
  if (!comment) return null;
  return (
    <GlassCard as="section" padding="md" className="flex min-w-0 flex-col gap-2" aria-labelledby="coach-note-heading" data-testid="coach-note">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="coach-note-heading" className="g-h3 m-0">{t('Note from the coach')}</h2>
        <span className="t-caption text-g-muted">{comment.authorName}{comment.createdAt ? ` · ${formatAppDate(comment.createdAt)}` : ''}</span>
      </div>
      <div className="flex min-w-0 items-start gap-3">
        {comment.text ? <p className="m-0 min-w-0 flex-1 whitespace-pre-line text-base leading-relaxed text-g-text">{comment.text}</p> : null}
        {imageComment ? <CommentImage message={imageComment} now={new Date()} attachment /> : null}
      </div>
    </GlassCard>
  );
}

// ---- segments ladder -----------------------------------------------------------------------------------

type Opener = { isOpen: boolean; panelId: string; label: string; onToggle: () => void };

/** A row's name ("Warm-up", "Strides", "Run", "Recovery"), with the chevron after it when the row opens. */
function NameCell({ name, opener = null }: { name: ReactNode; opener?: Opener | null }) {
  return (
    <span className="g-ladder-name">
      <bdi className="g-ladder-name-text">{name}</bdi>
      {opener ? (
        <button type="button" className="g-ladder-chev" aria-expanded={opener.isOpen} aria-controls={opener.panelId} aria-label={opener.label} onClick={(event) => { event.stopPropagation(); opener.onToggle(); }}>
          <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 transition-transform motion-reduce:transition-none', opener.isOpen && 'rotate-180')} />
        </button>
      ) : null}
    </span>
  );
}

/** A row inside an open one: a km of a segment or warm-up, a stride or the recovery after it, with every column. */
function SubRow({ name, seconds, km, paceSeconds, hr, track = null, testId, rest = false }: {
  name: ReactNode; seconds: number | null; km: number | null; paceSeconds: number | null; hr: number | null; track?: ReactNode; testId?: string; rest?: boolean;
}) {
  return (
    <div className={cn('g-ladder-row g-ladder-lap', rest && 'g-ladder-lap-rest')} data-testid={testId}>
      <span className="g-ladder-num" aria-hidden="true" />
      <NameCell name={name} />
      <TimeDistance seconds={seconds} km={km} lead={null} />
      {track ?? <span className="g-ladder-track" aria-hidden="true" />}
      <bdi dir="ltr" className="g-ladder-pace font-semibold text-g-text-2">{paceClock(paceSeconds)}</bdi>
      <span className="g-ladder-hr">{hr ?? '—'}</span>
    </div>
  );
}

const roundHr = (hr: number | null | undefined) => (hr != null && Number.isFinite(hr) ? Math.round(hr) : null);

type SegmentsProps = {
  blocks: StepBlock[];
  spans?: PlanStepSpan[];
  stream?: WorkoutStreamDto | null;
  sectionId?: string;
  /** Running after the workout ended, shown under the cool-down. */
  extra?: ExtraRun | null;
  /** Under the heading: the treadmill paces button, or the treadmill / watch switch. */
  headerExtra?: ReactNode;
  /** Treadmill distances the athlete typed, applied: each changed row shows the watch's km struck through under it. */
  manualSplits?: ManualSplitsDto | null;
};

// The typed treadmill splits, read by every distance cell of the table without threading them through each row.
const WatchSplitsContext = createContext<ManualSplitsDto | null>(null);

const DOT_FILL = { good: 'var(--g-good)', fast: 'var(--g-fast)', slow: 'var(--g-slow)' } as const;
const PACE_TONE = { good: 'text-g-text', fast: 'g-tone-fast', slow: 'g-tone-slow' } as const;

/** A segment's time in whole seconds ("0:45", "5:05"); no tenths (owner 2026-11-23). */
function segmentClock(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '—';
  return formatDuration(seconds);
}

function finiteSum(values: ReadonlyArray<number | null | undefined>): number | null {
  const known = values.filter((value): value is number => value != null && Number.isFinite(value) && value > 0);
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) : null;
}

const setTime = (blocks: ReadonlyArray<StepBlock>) => finiteSum(blocks.filter((block) => block.status !== 'not_run').map((block) => block.actualTimeSeconds));
const setDistance = (blocks: ReadonlyArray<StepBlock>) => finiteSum(blocks.filter((block) => block.status !== 'not_run').map((block) => block.actualDistanceKm));

/**
 * The time and distance columns of a row (owner 2026-11-18, as Garmin lists its laps): every segment shows both. The
 * one the plan set (1 km → distance, 3 min → time) stands out; a short note (the effort word, a float's feel, a set's
 * length, the plan of a segment not run) sits under it.
 */
/** A set is bold on the side all its steps were planned by; a mixed set stays plain. */
function setLead(blocks: StepBlock[]): 'time' | 'distance' | null {
  if (blocks.length && blocks.every((b) => (b.plannedDistanceKm ?? 0) > 0)) return 'distance';
  if (blocks.length && blocks.every((b) => (b.plannedTimeSeconds ?? 0) > 0)) return 'time';
  return null;
}

/** True when a planned amount exists and the done amount fell short of it (by more than the rounding slack). */
export function shortOf(done: number | null | undefined, planned: number | null | undefined, slack: number): boolean {
  if (planned == null || !Number.isFinite(planned) || planned <= 0) return false;
  return done == null || !Number.isFinite(done) || done < planned - slack;
}

function TimeDistance(props: {
  block?: StepBlock;
  seconds?: number | null;
  km?: number | null;
  lead?: 'time' | 'distance' | null;
  note?: string | null;
  timeTestId?: string;
  distanceTestId?: string;
  /** Warm-up, strides and cool-down show "done/planned" (owner 2026-11-22: "10:00/25:00"), so a cut-short end reads at a glance. */
  plannedSeconds?: number | null;
  plannedKm?: number | null;
}) {
  const { block, note, timeTestId, distanceTestId } = props;
  const ran = block ? block.status !== 'not_run' : true;
  const seconds = block ? (ran ? block.actualTimeSeconds : null) : props.seconds;
  const km = block ? (ran ? block.actualDistanceKm : null) : props.km;
  // A completed part shows only what was done (owner 2026-11-22: "4", not "4/4"); the plan shows only when it fell short.
  const plannedClock = shortOf(seconds, props.plannedSeconds, 1) ? formatDuration(Math.round(props.plannedSeconds!)) : null;
  const plannedKm = shortOf(km, props.plannedKm, 0.005) ? props.plannedKm!.toFixed(2) : null;
  const lead = props.lead !== undefined ? props.lead
    : block && block.plannedDistanceKm != null && block.plannedDistanceKm > 0 ? 'distance'
    : block && block.plannedTimeSeconds != null && block.plannedTimeSeconds > 0 ? 'time'
    : null;
  const noteUnder = note ? <span className="g-ladder-cell-note"><bdi>{note}</bdi></span> : null;
  // A treadmill row whose distance the athlete changed keeps the watch's km under it, struck through.
  const manual = useContext(WatchSplitsContext);
  const watchKm = block && ran && km != null ? watchKmOver(block.laps, manual) : null;
  const was = watchKm != null && Math.abs(watchKm - km!) >= 0.005 ? watchKm.toFixed(2) : null;
  return (
    <>
      {/* An hour-long time ("1:20:19") widens the whole column (glass.css); shorter ones keep it narrow. */}
      <span className={cn('g-ladder-time', lead === 'time' && 'is-lead', ((seconds ?? 0) >= 3599.5 || (plannedClock != null && props.plannedSeconds! >= 3599.5)) && 'is-hours')} data-testid={timeTestId}>
        <bdi dir="ltr">{segmentClock(seconds)}{plannedClock ? <span className="g-ladder-of">/{plannedClock}</span> : null}</bdi>
        {lead !== 'distance' ? noteUnder : null}
      </span>
      <span className={cn('g-ladder-dist', lead === 'distance' && 'is-lead')} data-testid={distanceTestId}>
        <bdi dir="ltr">{km != null && Number.isFinite(km) && km > 0 ? km.toFixed(2) : '—'}{plannedKm ? <span className="g-ladder-of">/{plannedKm}</span> : null}</bdi>
        {was ? <bdi dir="ltr" className="g-tm-was" data-testid={`review-watch-km-${block!.stepIndex}`}>{was}</bdi> : null}
        {lead === 'distance' ? noteUnder : null}
      </span>
    </>
  );
}
/**
 * The segments card: ONE table in the order the workout was run (owner 2026-11-30, sketch v5): warm-up, Strides, the
 * main part with each rep followed by its recovery (as Garmin lists its laps), cool-down, and any running after the
 * workout last. Every row has the same columns: name, time, distance, the target track, pace and heart rate. A rep's
 * dot sits against its own target band, the fast side on the left; the target and its range show only on hover or tap
 * of the band. A row without a pace target names its effort there ("Easy"). Only the main reps carry a number. A
 * chevron after the name opens a row: a segment or warm-up to its km, the Strides to each stride and its recovery.
 */
export function SegmentsTable({ blocks, spans, stream, sectionId, extra = null, headerExtra = null, manualSplits = null }: SegmentsProps) {
  const points = stream?.points ?? [];
  const ladder = useMemo(() => ladderBlocks(blocks), [blocks]);
  const ends = useMemo(() => endBlocks(blocks), [blocks]);
  const strides = useMemo(() => stridesRows(blocks), [blocks]);
  const endRows = useMemo(() => [
    ...ends.map((block) => ({ kind: 'end' as const, stepIndex: block.stepIndex, block })),
    ...strides.map((row) => ({ kind: 'strides' as const, stepIndex: row.stepIndex, row })),
  ].sort((left, right) => left.stepIndex - right.stepIndex), [ends, strides]);
  const items = useMemo(() => ladderItems(ladder), [ladder]);
  const rows = useMemo(() => new Map(ladder.map((block) => {
    const span = spans?.find((candidate) => candidate.stepIndex === block.stepIndex);
    // The watch's km laps when the step has them (exactly what Garmin shows); the stream's km otherwise.
    const kms = block.status === 'not_run' ? [] : lapSegmentKms(block.laps) ?? (span ? splitSegmentKms(points, span) : []);
    const stats = segmentStreamStats(points, span, stream?.zones);
    const rest = restAfter(blocks, block);
    return [block.stepIndex, { block, kms, rest: rest && rest.status !== 'not_run' ? rest : null, hr: block.avgHr != null ? Math.round(block.avgHr) : stats.avgHr }] as const;
  })), [ladder, blocks, spans, points, stream?.zones]);
  // The km inside a warm-up or cool-down, read like a segment's (owner 2026-11-30: the row opens to its splits).
  const endKms = useMemo(() => new Map(ends.map((block) => {
    const span = spans?.find((candidate) => candidate.stepIndex === block.stepIndex);
    const kms = block.status === 'not_run' ? [] : lapSegmentKms(block.laps) ?? (span ? splitSegmentKms(points, span) : []);
    return [block.stepIndex, kms.length >= 2 ? kms : []] as const;
  })), [ends, spans, points]);
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [tip, setTip] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<SegmentType | null>(null);
  const toggle = (key: string) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  if (blocks.length === 0) return null;

  const ranStrides = (row: (typeof strides)[number]) => row.blocks.filter((block) => block.status !== 'not_run' && block.status !== 'none');
  const expandable = (block: StepBlock) => (rows.get(block.stepIndex)?.kms.length ?? 0) >= 2;
  // Every row that opens, for "open all"; with all types shown, also the warm-up, Strides and cool-down.
  const endOpenKeys = typeFilter != null ? [] : endRows.flatMap((entry) => (entry.kind === 'strides'
    ? (ranStrides(entry.row).length >= 1 ? [`end-${entry.row.key}`] : [])
    : ((endKms.get(entry.block.stepIndex) ?? []).length > 0 ? [`end-${entry.block.key}`] : [])));
  const openKeys = [...items.flatMap((item) => (item.kind === 'single'
    ? (expandable(item.block) ? [`segment-${item.block.stepIndex}`] : [])
    : [item.key, ...item.blocks.filter(expandable).map((block) => `segment-${block.stepIndex}`)])), ...endOpenKeys];
  const allOpen = openKeys.length > 0 && openKeys.every((key) => open.has(key));
  // Step types as Garmin lists them (owner 2026-11-02): a run shows the reps, a recovery or rest lists those rests
  // under the number of the segment they follow, a warm-up, Strides or cool-down shows only its row.
  const rests = ladder.map((block) => rows.get(block.stepIndex)?.rest).filter((rest): rest is StepBlock => rest != null);
  const strideBlocks = strides.flatMap((row) => row.blocks);
  const typeOptions = typeChips([...ladder, ...rests, ...ends], strideBlocks.length);
  const restView = isRestType(typeFilter);
  // The running after the workout belongs to no step type: it shows only under "All".
  const shownEnds = typeFilter == null ? endRows : endRows.filter((entry) => (entry.kind === 'strides'
    ? typeFilter === 'strides'
    : segmentTypeOf(entry.block) === typeFilter));

  // One neutral line under the title, following the picked chip (owner 2026-11-21):
  // "All" the whole workout as listed: "8/10 segments in target · 14.20 km · avg 5:10 · total time 1:13:20";
  // "Run" the main part (title "Segments, main part"): "800 m · 8/10 segments in target · 8.00 km · avg 5:38 · …";
  // a rest type its rests: "6 × 90 sec · 0.60 km · avg 7:30 · total time 9:00"; a warm-up or cool-down itself.
  // Without chips (one type only) the ladder is the whole list, so "All" sums it as before.
  const picked = typeFilter === 'run' || typeOptions.length === 0 ? ladder
    : restView ? rests.filter((rest) => segmentTypeOf(rest) === typeFilter)
    : typeFilter === 'strides' ? strideBlocks
    : ends.filter((block) => segmentTypeOf(block) === typeFilter);
  const main = ladderSummary(ladder);
  // Every segment by feel: no target bar on any row, so the in/fast/slow legend has nothing to explain.
  const allByFeel = ladder.length > 0 && ladder.every((block) => feelInPlaceOfTarget(block) != null);
  const ofMain = typeFilter === 'run' || typeOptions.length === 0;
  const own = typeFilter == null && typeOptions.length > 0 ? wholeSummary(blocks, extra) : ladderSummary(picked);
  const isMainPart = typeFilter === 'run' && (ends.length > 0 || blocks.some((block) => block.kind === 'recovery'));
  const restLead = () => {
    const lengths = new Set(picked.map(plannedLengthLabel));
    const [length] = [...lengths];
    if (picked.length === 1) return length || null;
    return lengths.size === 1 && length ? `${picked.length} × ${length}` : t('{count} segments', { count: picked.length });
  };
  const lead = ofMain ? setsName(items) || main.name || null : restView && picked.length > 0 ? restLead() : null;
  const summary = [
    lead,
    (typeFilter == null || ofMain) && main.hits ? t('{hits} segments in target', { hits: main.hits }) : null,
    // To the hundredth, as the rows and Garmin sum it (owner 2026-11-18: 8 × 1.00 + 4 × 0.51 is 10.04, not 10.0).
    own.distanceKm != null ? t('{value} km', { value: own.distanceKm.toFixed(2) }) : null,
    own.avgPace ? t('avg {pace}', { pace: own.avgPace }) : null,
    own.timeSeconds != null ? t('total time {time}', { time: `⁦${formatDuration(own.timeSeconds)}⁩` }) : null,
  ].filter(Boolean).join(' · ');
  const showOpenAll = openKeys.length > 1 && (typeFilter == null || typeFilter === 'run');
  // The in/fast/slow legend explains the dots; a list of rests, Strides, warm-up or cool-down has none.
  const showLegend = !allByFeel && (typeFilter == null || typeFilter === 'run' || (restView && typeFilter?.startsWith('float-') === true));

  // The target column of a row: its dot against its band, or the effort word when the step has no pace target.
  const track = (block: StepBlock, value: number | null | undefined, tipKey: string, lap = false) => {
    const feel = feelInPlaceOfTarget(block);
    if (feel) return <span className="g-ladder-track g-ladder-track-word"><bdi>{feel}</bdi></span>;
    const ran = block.status !== 'not_run';
    const mark = ran ? segmentMark(value, block) : null;
    return (
      <LadderTrack
        lap={lap}
        position={lap ? dotPosition(value, block) : mark?.position ?? null}
        tone={lap ? valueTone(value, block) : mark?.tone ?? null}
        tip={targetTip(block)}
        tipOpen={tip === tipKey}
        onTip={(show) => setTip(show ? tipKey : null)}
      />
    );
  };
  const toneOf = (block: StepBlock, value: number | null | undefined) => (block.status !== 'not_run' ? segmentMark(value, block)?.tone ?? null : null);
  const opener = (key: string, panelId: string, label: string): Opener => ({ isOpen: open.has(key), panelId, label, onToggle: () => toggle(key) });

  // The rest after a segment: its own row right under it in "All", numbered as its segment when the rests are filtered.
  const restRow = (block: StepBlock, rest: StepBlock, number: number | null) => {
    const ran = rest.status !== 'not_run';
    // A float run at a feel ("1m Medium") is run to a pace, so it looks like a segment (owner 2026-11-02): named by its
    // feel, with its target bar and toned pace.
    if (rest.floatFeel) {
      const value = rest.targetUnit === 'hr' ? rest.avgHr : rest.actualPaceSeconds;
      const tone = toneOf(rest, value);
      return (
        <div key={`rest-${block.key}`} className="g-ladder-row g-ladder-rest g-ladder-float" data-testid={`review-segment-${block.stepIndex}-rest`}>
          <span className="g-ladder-num">{number != null ? <span>{number}</span> : null}</span>
          <NameCell name={floatName(rest.floatFeel)} />
          <TimeDistance block={rest} />
          {track(rest, value, `rest-${rest.key}`)}
          <bdi dir="ltr" className={cn('g-ladder-pace font-bold', tone ? PACE_TONE[tone] : 'text-g-text')}>{ran ? paceClock(rest.actualPaceSeconds) : '—'}</bdi>
          <span className="g-ladder-hr">{roundHr(rest.avgHr) ?? '—'}</span>
        </div>
      );
    }
    // A plain recovery: "Recovery" (or "Rest" when the plan stands still), its effort word where a segment has its bar.
    const word = rest.restKind === 'rest' ? null : effortWord(rest);
    return (
      <div key={`rest-${block.key}`} className="g-ladder-row g-ladder-rest" data-testid={`review-segment-${block.stepIndex}-rest`}>
        <span className="g-ladder-num">{number != null ? <span>{number}</span> : null}</span>
        <NameCell name={rest.restKind === 'rest' ? t('Rest') : t('Recovery')} />
        <TimeDistance block={rest} timeTestId={`review-segment-${block.stepIndex}-rest-actual`} />
        <span className="g-ladder-track g-ladder-track-word">{word ? <bdi>{word}</bdi> : null}</span>
        <bdi dir="ltr" className="g-ladder-pace font-medium text-g-muted">{paceClock(rest.actualPaceSeconds)}</bdi>
        <span className="g-ladder-hr">{roundHr(rest.avgHr) ?? '—'}</span>
      </div>
    );
  };
  const inlineRest = (block: StepBlock | undefined) => {
    const rest = block && typeFilter == null ? rows.get(block.stepIndex)?.rest : null;
    return block && rest ? restRow(block, rest, null) : null;
  };

  // A segment row; inside an open set it has no number of its own. It opens to its km (2 km or more).
  const segmentRow = (block: StepBlock, number: number | null) => {
    const { kms, hr } = rows.get(block.stepIndex)!;
    const laps = kms.length >= 2 ? kms : [];
    const canOpen = laps.length > 0;
    const openKey = `segment-${block.stepIndex}`;
    const isOpen = canOpen && open.has(openKey);
    const panelId = `segment-more-${block.stepIndex}`;
    const ran = block.status !== 'not_run';
    const value = block.targetUnit === 'hr' ? hr : block.actualPaceSeconds;
    const tone = toneOf(block, value);
    const feel = feelInPlaceOfTarget(block);
    return (
      <div key={block.key} className={cn('g-ladder-group', isOpen && 'is-open', number == null && 'is-inner')}>
        <div
          className={cn('g-ladder-row g-ladder-rep', canOpen && 'is-expandable')}
          onClick={canOpen ? () => toggle(openKey) : undefined}
          data-testid={`review-segment-${block.stepIndex}`}
        >
          <span className="g-ladder-num">{number != null ? <span>{number}</span> : null}</span>
          <NameCell name={block.kind === 'work' ? segmentName(block) : blockName(block)} opener={canOpen ? opener(openKey, panelId, blockName(block)) : null} />
          {/* By feel the word moves from under the time to where the target bar stands, so it is not said twice. */}
          <TimeDistance block={block} note={feel ? null : ran ? effortWord(block) : plannedLengthLabel(block)} />
          {track(block, value, block.key)}
          <bdi dir="ltr" className={cn('g-ladder-pace font-bold', tone ? PACE_TONE[tone] : 'text-g-text')}>{ran ? paceClock(block.actualPaceSeconds) : '—'}</bdi>
          <span className="g-ladder-hr">{hr ?? '—'}</span>
        </div>
        {block.endedByLap ? <p className="g-ladder-note" data-testid={`review-segment-${block.stepIndex}-skipped`}>{describePartial(block)}</p> : null}
        {isOpen ? (
          <div id={panelId}>
            {laps.map((km) => (
              <SubRow
                key={km.key}
                name={`${t('km')} ${km.index}`}
                seconds={km.timeSeconds}
                km={km.distanceMeters / 1000}
                paceSeconds={km.paceSeconds}
                hr={km.avgHr}
                track={feel ? null : track(block, block.targetUnit === 'hr' ? km.avgHr : km.paceSeconds, `${block.key}-${km.key}`, true)}
                testId={`review-segment-${block.stepIndex}-km-${km.index}`}
              />
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  // A set pass: one row with a small dot per segment, opening to the segment rows and the rests between them.
  const setRow = (item: Exclude<LadderItem, { kind: 'single' }>, number: number) => {
    const isOpen = open.has(item.key);
    const panelId = `segment-set-${item.key}`;
    const stats = setStats(item.blocks, (block) => rows.get(block.stepIndex)?.hr ?? null);
    const marks = item.blocks.map((block) => {
      const value = block.targetUnit === 'hr' ? rows.get(block.stepIndex)?.hr : block.actualPaceSeconds;
      return { block, mark: block.status !== 'not_run' ? segmentMark(value, block) : null };
    });
    const allGood = marks.every(({ mark }) => mark?.tone === 'good');
    const label = setLengthLabel(item.blocks);
    const parts = setPartsLabel(item.blocks);
    return (
      <div key={item.key} className={cn('g-ladder-group g-ladder-set', isOpen && 'is-open')}>
        <div className="g-ladder-row g-ladder-rep is-expandable" onClick={() => toggle(item.key)} data-testid={`review-segment-${item.key}`}>
          <span className="g-ladder-num"><span>{number}</span></span>
          <NameCell name={t('Run')} opener={opener(item.key, panelId, `${label} · ${parts}`)} />
          {/* A set shows its time and distance only (owner 2026-11-27: "2.0 km" under "2.00" said it twice); its steps
              (2+1+1+1) are behind the chevron. */}
          <TimeDistance seconds={setTime(item.blocks)} km={setDistance(item.blocks)} lead={setLead(item.blocks)} />
          <span className="g-ladder-track">
            <span className="g-ladder-line" aria-hidden="true" />
            <span className="g-ladder-band" aria-hidden="true" />
            {marks.map(({ block, mark }) => {
              if (mark == null) return null;
              const tipText = targetTip(block);
              const tipKey = `set-dot-${block.key}`;
              return (
                <button
                  key={block.key}
                  type="button"
                  className="g-ladder-set-dot"
                  aria-label={tipText || plannedLengthLabel(block)}
                  style={{ left: `${mark.position}%`, background: DOT_FILL[mark.tone] }}
                  onMouseEnter={() => setTip(tipKey)}
                  onMouseLeave={() => setTip(null)}
                  onFocus={() => setTip(tipKey)}
                  onBlur={() => setTip(null)}
                  onClick={(event) => { event.stopPropagation(); setTip(tip === tipKey ? null : tipKey); }}
                >
                  {tip === tipKey && tipText ? <span className="g-ladder-tip" role="tooltip"><bdi>{tipText}</bdi></span> : null}
                </button>
              );
            })}
          </span>
          <bdi dir="ltr" className={cn('g-ladder-pace font-bold', allGood ? PACE_TONE.good : 'text-g-text')}>{stats.paceSeconds != null ? paceClock(stats.paceSeconds) : '—'}</bdi>
          <span className="g-ladder-hr">{stats.hr ?? '—'}</span>
        </div>
        {isOpen ? (
          <div id={panelId} className="g-ladder-set-body">
            {item.blocks.map((block, index) => [segmentRow(block, null), index < item.blocks.length - 1 ? inlineRest(block) : null])}
          </div>
        ) : null}
      </div>
    );
  };

  // A warm-up or cool-down: every column, its effort word (or its dot when it has a target); it opens to its km.
  const endRow = (block: StepBlock) => {
    const kms = endKms.get(block.stepIndex) ?? [];
    const openKey = `end-${block.key}`;
    const panelId = `end-more-${block.key}`;
    const canOpen = kms.length > 0;
    const isOpen = canOpen && open.has(openKey);
    const ran = block.status !== 'not_run';
    const value = block.targetUnit === 'hr' ? block.avgHr : block.actualPaceSeconds;
    const tone = toneOf(block, value);
    const feel = feelInPlaceOfTarget(block);
    return (
      <div key={block.key} className={cn('g-ladder-group', isOpen && 'is-open')}>
        <div className={cn('g-ladder-row g-ladder-end', canOpen && 'is-expandable')} onClick={canOpen ? () => toggle(openKey) : undefined} data-testid={`review-segment-${block.stepIndex}`}>
          <span className="g-ladder-num" aria-hidden="true" />
          <NameCell name={blockName(block)} opener={canOpen ? opener(openKey, panelId, blockName(block)) : null} />
          <TimeDistance seconds={ran ? block.actualTimeSeconds : null} km={ran ? block.actualDistanceKm : null} lead={null} plannedSeconds={block.plannedTimeSeconds} plannedKm={block.plannedDistanceKm} timeTestId={`review-segment-time-${block.stepIndex}`} distanceTestId={`review-segment-distance-${block.stepIndex}`} />
          {track(block, value, block.key)}
          <bdi dir="ltr" className={cn('g-ladder-pace font-bold', tone ? PACE_TONE[tone] : 'text-g-text')}>{ran ? paceClock(block.actualPaceSeconds) : '—'}</bdi>
          <span className="g-ladder-hr">{roundHr(block.avgHr) ?? '—'}</span>
        </div>
        {isOpen ? (
          <div id={panelId}>
            {kms.map((km) => (
              <SubRow key={km.key} name={`${t('km')} ${km.index}`} seconds={km.timeSeconds} km={km.distanceMeters / 1000} paceSeconds={km.paceSeconds} hr={km.avgHr} track={feel ? <span className="g-ladder-track g-ladder-track-word"><bdi>{feel}</bdi></span> : null} testId={`review-segment-${block.stepIndex}-km-${km.index}`} />
            ))}
          </div>
        ) : null}
      </div>
    );
  };

  // The Strides: their own time, distance and pace however fast (owner 2026-11-30), opening to each stride and the
  // recovery after it, each with its pace. No target: they are judged on completion only.
  const stridesRow = (row: (typeof strides)[number]) => {
    const splits = ranStrides(row);
    const openKey = `end-${row.key}`;
    const panelId = `end-more-${row.key}`;
    const canOpen = splits.length >= 1;
    const isOpen = canOpen && open.has(openKey);
    const pace = row.timeSeconds != null && row.distanceKm != null && row.distanceKm > 0 ? row.timeSeconds / row.distanceKm : null;
    return (
      <div key={row.key} className={cn('g-ladder-group', isOpen && 'is-open')}>
        <div className={cn('g-ladder-row g-ladder-end', canOpen && 'is-expandable')} onClick={canOpen ? () => toggle(openKey) : undefined} data-testid={`review-strides-${row.stepIndex}`}>
          <span className="g-ladder-num" aria-hidden="true" />
          <NameCell name={t('Strides')} opener={canOpen ? opener(openKey, panelId, t('Strides')) : null} />
          <TimeDistance seconds={row.timeSeconds} km={row.distanceKm} lead={null} plannedKm={finiteSum(row.blocks.map((block) => block.plannedDistanceKm))} timeTestId={`review-strides-time-${row.stepIndex}`} distanceTestId={`review-strides-distance-${row.stepIndex}`} />
          <span className="g-ladder-track" aria-hidden="true" />
          <bdi dir="ltr" className="g-ladder-pace font-bold text-g-text" data-testid={`review-strides-pace-${row.stepIndex}`}>{paceClock(pace)}</bdi>
          <span className="g-ladder-hr" data-testid={`review-strides-hr-${row.stepIndex}`}>{row.avgHr ?? '—'}</span>
        </div>
        {isOpen ? (
          <div id={panelId}>
            {splits.flatMap((block, index) => {
              const rest = restAfter(blocks, block);
              return [
                <SubRow key={block.key} name={t('Strides')} seconds={block.actualTimeSeconds} km={block.actualDistanceKm} paceSeconds={block.actualPaceSeconds} hr={roundHr(block.avgHr)} testId={`review-strides-${row.stepIndex}-split-${index + 1}`} />,
                rest && rest.status !== 'not_run' && rest.status !== 'none'
                  ? <SubRow key={rest.key} rest name={t('Recovery')} seconds={rest.actualTimeSeconds} km={rest.actualDistanceKm} paceSeconds={rest.actualPaceSeconds} hr={roundHr(rest.avgHr)} testId={`review-strides-${row.stepIndex}-rest-${index + 1}`} />
                  : null,
              ];
            })}
          </div>
        ) : null}
      </div>
    );
  };

  const extraRow = extra ? (
    <div key="extra" className="g-ladder-row g-ladder-end" data-testid="review-segment-extra">
      <span className="g-ladder-num" aria-hidden="true" />
      <NameCell name={t('After the workout')} />
      <TimeDistance seconds={extra.paceSeconds != null ? extra.paceSeconds * extra.distanceKm : null} km={extra.distanceKm} lead={null} />
      <span className="g-ladder-track" aria-hidden="true" />
      <bdi dir="ltr" className="g-ladder-pace font-bold text-g-text">{paceClock(extra.paceSeconds)}</bdi>
      <span className="g-ladder-hr">{extra.avgHr ?? '—'}</span>
    </div>
  ) : null;

  const endNode = (entry: (typeof endRows)[number]) => (entry.kind === 'strides' ? stridesRow(entry.row) : endRow(entry.block));
  const body: ReactNode[] = restView
    ? items.flatMap((item, position) => (item.kind === 'single' ? [item.block] : item.blocks).flatMap((block) => {
      const rest = rows.get(block.stepIndex)?.rest;
      return rest && segmentTypeOf(rest) === typeFilter ? [restRow(block, rest, position + 1)] : [];
    }))
    : typeFilter === 'run'
      ? items.map((item, position) => (item.kind === 'single' ? segmentRow(item.block, position + 1) : setRow(item, position + 1)))
      : typeFilter != null
        ? shownEnds.map(endNode)
        // "All": every row in the order it was run, each rep followed by its recovery, the running after it last.
        : [
          ...[
            ...endRows.map((entry) => ({ at: entry.stepIndex, nodes: [endNode(entry)] })),
            ...items.map((item, position) => (item.kind === 'single'
              ? { at: item.block.stepIndex, nodes: [segmentRow(item.block, position + 1), inlineRest(item.block)] }
              : { at: item.blocks[0].stepIndex, nodes: [setRow(item, position + 1), inlineRest(item.blocks[item.blocks.length - 1])] })),
          ].sort((left, right) => left.at - right.at).flatMap((entry) => entry.nodes),
          extraRow,
        ];

  return (
    <WatchSplitsContext.Provider value={manualSplits}>
    <GlassCard as="section" id={sectionId} padding="md" className="g-segments-card flex min-w-0 scroll-mt-28 flex-col gap-3" aria-labelledby="review-segments-heading" data-testid="review-segments">
      {/* Always open (user 2026-10-25): the segments are the point of the page, no fold. */}
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 id="review-segments-heading" className="g-h3 m-0">{isMainPart ? t('Segments, main part') : t('Segments')}</h2>
        <span className="t-caption font-medium text-g-muted" data-testid="review-segments-summary">{summary}</span>
        {headerExtra}
      </div>
      {typeOptions.length > 0 ? (
        // The type chips on an even grid, equal widths in full rows (owner 2026-11-17: a loose wrap left one chip
        // hanging). They wrap and never scroll (owner 2026-11-04): a scrolling row also dragged up and down.
        <div className="g-ladder-chips" style={chipColumns(typeOptions.length + 1)} role="group" aria-label={t('Show segments')} data-testid="review-segments-type-filter">
          <button type="button" className="g-ladder-chip" aria-pressed={typeFilter == null} onClick={() => setTypeFilter(null)}>{t('All')}</button>
          {typeOptions.map((chip) => (
            <button key={chip.key} type="button" className="g-ladder-chip" aria-pressed={typeFilter === chip.key} onClick={() => {
              const next = typeFilter === chip.key ? null : chip.key;
              setTypeFilter(next);
              // A warm-up, Strides or cool-down picked alone opens to its splits: the one summary row says little on its own.
              const endKeys = next == null ? [] : endRows.flatMap((entry) => (entry.kind === 'strides'
                ? (next === 'strides' ? [`end-${entry.row.key}`] : [])
                : (segmentTypeOf(entry.block) === next ? [`end-${entry.block.key}`] : [])));
              if (endKeys.length > 0) setOpen((current) => new Set([...current, ...endKeys]));
            }}>
              <bdi>{chip.label}</bdi><span className="g-ladder-chip-count">{chip.count}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div id="review-segments-body" className="flex min-w-0 flex-col gap-3">
        <div className="g-ladder" data-testid="review-segments-table">
          <div className="g-ladder-row g-ladder-head" data-testid="review-segments-head">
            <span className="g-ladder-num" aria-hidden="true" />
            <span className="g-ladder-name">
              <span aria-hidden="true">{t('Segment')}</span>
              {/* "Open all" heads the name column whose chevrons it works on (owner 2026-11-17). */}
              {showOpenAll ? (
                <button
                  type="button"
                  className={cn('g-ladder-chev g-ladder-open-all', allOpen && 'is-open')}
                  aria-pressed={allOpen}
                  aria-label={allOpen ? t('Close all') : t('Open all')}
                  title={allOpen ? t('Close all') : t('Open all')}
                  onClick={() => setOpen(allOpen ? new Set() : new Set(openKeys))}
                  data-testid="review-segments-open-all"
                >
                  <ChevronsUpDown aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </span>
            {/* Time and distance of every segment, as Garmin Connect lists its laps (owner 2026-11-18). */}
            <span className="g-ladder-time" aria-hidden="true">{t('Time')}</span>
            <span className="g-ladder-dist" aria-hidden="true">{t('Distance')}<span className="g-ladder-cell-note">{t('km')}</span></span>
            <LadderScaleHead />
            <span className="g-ladder-pace" aria-hidden="true">{t('Pace')}</span>
            <span className="g-ladder-hr" aria-hidden="true">{t('HR')}</span>
          </div>
          {body}
        </div>
        {showLegend ? <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--g-hair)] pt-2.5 t-caption text-g-text-2" data-testid="review-segments-legend">
          <span><span aria-hidden="true" style={{ color: DOT_FILL.good }}>● </span>{t('In target')}</span>
          <span><span aria-hidden="true" style={{ color: DOT_FILL.fast }}>● </span>{t('Faster than the target')}</span>
          <span><span aria-hidden="true" style={{ color: DOT_FILL.slow }}>● </span>{t('Slower than the target')}</span>
        </div> : null}
      </div>
    </GlassCard>
    </WatchSplitsContext.Provider>
  );
}

/**
 * Columns of the type chips: one row on a computer; on a phone full rows only (4 → 2+2, 5 → 3+2, 6 → 3+3), since
 * "התאוששות 6" needs a third of the card.
 */
/**
 * The bar's header, "Fast · Target · Slow" (physical order: fast on the left in either text direction). One line when
 * the three words fit the bar; two lines only when they don't (an hour-long time widens its column, a narrow phone);
 * "Target" alone when even that doesn't fit (owner 2026-11-30). Measured, so it follows the real width and font.
 */
function LadderScaleHead() {
  const ref = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState<'one' | 'two' | 'target'>('one');
  useLayoutEffect(() => {
    const scale = ref.current;
    if (!scale) return undefined;
    const textWidth = (node: Element | undefined) => {
      if (!node) return 0;
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().width;
    };
    const measure = () => {
      const [fast, target, slow] = Array.from(scale.children);
      setFit(scaleFit({ fast: textWidth(fast), target: textWidth(target), slow: textWidth(slow) }, scale.clientWidth));
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(scale);
    void document.fonts?.ready.then(measure);
    return () => observer?.disconnect();
  }, []);
  return (
    <span ref={ref} className="g-ladder-scale" data-fit={fit} dir="ltr" aria-hidden="true">
      <span>{t('Fast')}</span><span className="text-g-accent">{t('Target')}</span><span>{t('Slow')}</span>
    </span>
  );
}

function chipColumns(count: number): CSSProperties {
  const phone = count <= 3 ? count : count === 4 ? 2 : 3;
  return { '--chip-cols': phone, '--chip-cols-wide': count } as CSSProperties;
}

/**
 * The track of one row: the target band in the middle, the dot where the value fell, measured from the left (the fast
 * side) in either text direction; the band shows the target and its range on hover or tap.
 */
function LadderTrack({ position, tone, tip, tipOpen, onTip, lap = false }: {
  position: number | null;
  tone: 'good' | 'fast' | 'slow' | null;
  tip: string;
  tipOpen: boolean;
  onTip: (show: boolean) => void;
  lap?: boolean;
}) {
  return (
    <span className={cn('g-ladder-track', lap && 'is-lap')}>
      <span className="g-ladder-line" aria-hidden="true" />
      {tip ? (
        <button
          type="button"
          className="g-ladder-band"
          aria-label={tip}
          onMouseEnter={() => onTip(true)}
          onMouseLeave={() => onTip(false)}
          onFocus={() => onTip(true)}
          onBlur={() => onTip(false)}
          onClick={(event) => { event.stopPropagation(); onTip(!tipOpen); }}
        />
      ) : <span className="g-ladder-band" aria-hidden="true" />}
      {position != null && tone ? <span className="g-ladder-dot" aria-hidden="true" style={{ left: `${position}%`, background: DOT_FILL[tone], boxShadow: `0 0 10px ${DOT_FILL[tone]}` }} /> : null}
      {tipOpen && tip ? <span className="g-ladder-tip" role="tooltip"><bdi>{tip}</bdi></span> : null}
    </span>
  );
}
