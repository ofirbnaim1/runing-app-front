// Cards of the completed-workout review (approved sketch, sections 03-07): insights, the coach's suggested
// recommendation, the athlete's coach note, the data tiles and the segments ladder (sketch E4).
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronDown, ChevronsUpDown, Zap } from 'lucide-react';
import type { WorkoutCommentDto, WorkoutStreamDto } from '../../../api/contracts';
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
import { dotPosition, endBlocks, ladderBlocks, ladderItems, ladderSummary, plannedLengthLabel, restAfter, segmentMark, setLengthLabel, setPartsLabel, setStats, setsName, stridesRows, targetTip, valueTone, wholeSummary, type ExtraRun, type LadderItem } from './segment-ladder';
import { CommentImage } from '../WorkoutThread';
import { effortWord, feelInPlaceOfTarget, floatName, isRestType, segmentTypeOf, typeChips, type SegmentType } from './segment-ladder-filters';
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

// ---- data tiles ----------------------------------------------------------------------------------------

type TilesProps = {
  cadence: number | null;
  elevationGain: number | null;
};

/** Coach only (2026-10-19): pace and HR moved to the summary card and the time in zones to the zones card. */
export function ReviewDataTiles({ cadence, elevationGain }: TilesProps) {
  const tiles: Array<{ key: string; label: string; value: string; unit?: string }> = [];
  if (cadence) tiles.push({ key: 'cad', label: t('Cadence'), value: String(Math.round(cadence)), unit: t('spm') });
  if (elevationGain != null) tiles.push({ key: 'climb', label: t('Climb'), value: String(Math.round(elevationGain)), unit: t('m') });
  if (tiles.length === 0) return null;
  return (
    <GlassCard as="section" padding="sm" className="min-w-0" aria-label={t('Run data')} data-testid="review-data-tiles">
      <dl className="m-0 grid grid-cols-2 gap-3">
        {tiles.map((tile) => (
          <div key={tile.key} className="flex min-w-0 flex-col gap-0.5">
            <dt className="t-caption g-label">{tile.label}</dt>
            <dd className="m-0 g-num whitespace-nowrap text-lg font-semibold leading-tight"><bdi dir="ltr">{tile.value}</bdi></dd>
            {tile.unit ? <dd className="t-caption g-muted m-0 whitespace-nowrap"><bdi dir="ltr">{tile.unit}</bdi></dd> : null}
          </div>
        ))}
      </dl>
    </GlassCard>
  );
}

// ---- segments ladder -----------------------------------------------------------------------------------

/** The name cell of a warm-up, strides or cool-down row: a chevron before the name when the row opens to its splits. */
function EndName({ name, canOpen, isOpen, panelId, onToggle }: { name: ReactNode; canOpen: boolean; isOpen: boolean; panelId: string; onToggle: () => void }) {
  return (
    <span className="g-ladder-end-name">
      {canOpen ? (
        <button type="button" className="g-ladder-chev" aria-expanded={isOpen} aria-controls={panelId} aria-label={typeof name === 'string' ? name : t('Strides')} onClick={(event) => { event.stopPropagation(); onToggle(); }}>
          <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 transition-transform motion-reduce:transition-none', isOpen && 'rotate-180')} />
        </button>
      ) : <span className="g-ladder-chev" aria-hidden="true" />}
      <span className="g-ladder-end-label">{name}</span>
    </span>
  );
}

/** One split inside an open warm-up, strides or cool-down: its number, time, distance, pace and HR, as a segment's km. */
function EndSplit({ index, seconds, km, paceSeconds, hr, testId }: { index: number; seconds: number | null; km: number | null; paceSeconds: number | null; hr: number | null; testId: string }) {
  return (
    <div className="g-ladder-row g-ladder-lap g-ladder-end-split" data-testid={testId}>
      <span className="g-ladder-end-name"><span className="g-ladder-lap-num">{index}</span></span>
      <TimeDistance seconds={seconds} km={km} lead={null} />
      <bdi dir="ltr" className="g-ladder-pace font-semibold text-g-text-2">{paceSeconds != null ? paceClock(paceSeconds) : '—'}</bdi>
      <span className="g-ladder-hr">{hr ?? '—'}</span>
    </div>
  );
}

type SegmentsProps = {
  blocks: StepBlock[];
  spans?: PlanStepSpan[];
  stream?: WorkoutStreamDto | null;
  sectionId?: string;
  /** Running after the workout ended, shown under the cool-down. */
  extra?: ExtraRun | null;
};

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
  return (
    <>
      <span className={cn('g-ladder-time', lead === 'time' && 'is-lead')} data-testid={timeTestId}>
        <bdi dir="ltr">{segmentClock(seconds)}{plannedClock ? <span className="g-ladder-of">/{plannedClock}</span> : null}</bdi>
        {lead !== 'distance' ? noteUnder : null}
      </span>
      <span className={cn('g-ladder-dist', lead === 'distance' && 'is-lead')} data-testid={distanceTestId}>
        <bdi dir="ltr">{km != null && Number.isFinite(km) && km > 0 ? km.toFixed(2) : '—'}{plannedKm ? <span className="g-ladder-of">/{plannedKm}</span> : null}</bdi>
        {lead === 'distance' ? noteUnder : null}
      </span>
    </>
  );
}

/**
 * The segments card (sketches E4 + R4, 2026-10-21): a row per work segment with its number, its planned length and a
 * dot against that segment's own target band, the fast side on the left; the target and its range show only on hover
 * or tap of the band. A chevron on the right opens a row when there is something in it: its km laps (2 km or more) and
 * the rest that follows it. Warm-up and cool-down sit in a list below, with any running after the workout last.
 */
export function SegmentsTable({ blocks, spans, stream, sectionId, extra = null }: SegmentsProps) {
  const points = stream?.points ?? [];
  const ladder = useMemo(() => ladderBlocks(blocks), [blocks]);
  const ends = useMemo(() => endBlocks(blocks), [blocks]);
  // Strides sit under the ladder with the warm-up and cool-down, in the order they were run.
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

  const expandable = (block: StepBlock) => {
    const row = rows.get(block.stepIndex);
    return row != null && (row.kms.length >= 2 || (typeFilter == null && row.rest != null));
  };
  // Every row that opens, sets and the segments inside them alike, for "open all"; with all types shown, also the
  // warm-up, strides and cool-down (owner 2026-11-30: the button opens and closes everything).
  const endOpenKeys = typeFilter != null ? [] : endRows.flatMap((entry) => (entry.kind === 'strides'
    ? (entry.row.blocks.filter((block) => block.status !== 'not_run' && block.status !== 'none').length >= 2 ? [`end-${entry.row.key}`] : [])
    : ((endKms.get(entry.block.stepIndex) ?? []).length > 0 ? [`end-${entry.block.key}`] : [])));
  const openKeys = [...items.flatMap((item) => (item.kind === 'single'
    ? (expandable(item.block) ? [`segment-${item.block.stepIndex}`] : [])
    : [item.key, ...item.blocks.filter(expandable).map((block) => `segment-${block.stepIndex}`)])), ...endOpenKeys];
  const allOpen = openKeys.length > 0 && openKeys.every((key) => open.has(key));
  // Step types as Garmin lists them (owner 2026-11-02): a run shows the ladder, a recovery or rest lists those rests
  // under the number of the segment they follow, a warm-up or cool-down shows only its row below.
  const rests = ladder.map((block) => rows.get(block.stepIndex)?.rest).filter((rest): rest is StepBlock => rest != null);
  const strideBlocks = strides.flatMap((row) => row.blocks);
  const typeOptions = typeChips([...ladder, ...rests, ...ends], strideBlocks.length);
  const restView = isRestType(typeFilter);
  const showLadder = typeFilter == null || typeFilter === 'run' || restView;
  const showEnds = typeFilter == null || typeFilter === 'warmup' || typeFilter === 'strides' || typeFilter === 'cooldown';
  // The running after the workout belongs to no step type: it shows only under "All".
  const shownEnds = typeFilter == null ? endRows : endRows.filter((entry) => (entry.kind === 'strides'
    ? typeFilter === 'strides'
    : segmentTypeOf(entry.block) === typeFilter));
  const shownExtra = typeFilter == null ? extra : null;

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

  // The rest after a segment: inside its open row, or a numbered row of its own when the rests are filtered.
  const restRow = (block: StepBlock, rest: StepBlock, number: number | null) => {
    // A float run at a feel ("1m Medium") is run to a pace, so it looks exactly like a segment (owner 2026-11-02):
    // same name, target bar and toned pace.
    if (rest.floatFeel) {
      const ran = rest.status !== 'not_run';
      const mark = ran ? segmentMark(rest.targetUnit === 'hr' ? rest.avgHr : rest.actualPaceSeconds, rest) : null;
      const tone = mark?.tone ?? null;
      const tipKey = `rest-${rest.key}`;
      const feel = feelInPlaceOfTarget(rest);
      return (
        <div key={`rest-${block.key}`} className="g-ladder-row g-ladder-rep g-ladder-float" data-testid={`review-segment-${block.stepIndex}-rest`}>
          <span className="g-ladder-chev" aria-hidden="true" />
          <span className="g-ladder-num">{number != null ? <span>{number}</span> : null}</span>
          <TimeDistance block={rest} note={feel ? null : floatName(rest.floatFeel)} />
          {feel ? <span className="g-ladder-track g-ladder-track-word" data-testid={`review-segment-${block.stepIndex}-rest-feel`}><bdi>{feel}</bdi></span> : <LadderTrack
            position={mark?.position ?? null}
            tone={tone}
            tip={targetTip(rest)}
            tipOpen={tip === tipKey}
            onTip={(show) => setTip(show ? tipKey : null)}
          />}
          <bdi dir="ltr" className={cn('g-ladder-pace font-bold', tone ? PACE_TONE[tone] : 'text-g-text')}>{ran ? paceClock(rest.actualPaceSeconds) : '—'}</bdi>
          <span className="g-ladder-hr">{rest.avgHr != null ? Math.round(rest.avgHr) : '—'}</span>
        </div>
      );
    }
    // A plain rest: its time and distance in their columns, the word "Rest" where a segment has its target bar.
    return (
    <div key={`rest-${block.key}`} className={cn('g-ladder-row g-ladder-rest', number == null ? 'g-ladder-lap' : 'g-ladder-rep')} data-testid={`review-segment-${block.stepIndex}-rest`}>
      <span className="g-ladder-chev" aria-hidden="true" />
      <span className="g-ladder-num">{number != null ? <span>{number}</span> : null}</span>
      <TimeDistance block={rest} timeTestId={`review-segment-${block.stepIndex}-rest-actual`} />
      <span className="g-ladder-track g-ladder-track-word"><bdi>{t('Rest')}</bdi></span>
      <bdi dir="ltr" className="g-ladder-pace font-medium text-g-muted">{rest.actualPaceSeconds != null ? paceClock(rest.actualPaceSeconds) : '—'}</bdi>
      <span className="g-ladder-hr">{rest.avgHr != null ? Math.round(rest.avgHr) : '—'}</span>
    </div>
    );
  };

  // A segment row; inside an open set or strides row it has no number of its own.
  const segmentRow = (block: StepBlock, number: number | null) => {
    const { kms, hr } = rows.get(block.stepIndex)!;
    // The rest after a segment opens under it only in "All"; a picked type shows that type alone.
    const rest = typeFilter == null ? rows.get(block.stepIndex)!.rest : null;
    const laps = kms.length >= 2 ? kms : [];
    const expandable = laps.length > 0 || rest != null;
    const openKey = `segment-${block.stepIndex}`;
    const isOpen = expandable && open.has(openKey);
    const panelId = `segment-more-${block.stepIndex}`;
    const ran = block.status !== 'not_run';
    const value = block.targetUnit === 'hr' ? hr : block.actualPaceSeconds;
    const mark = ran ? segmentMark(value, block) : null;
    const tone = mark?.tone ?? null;
    const tipText = targetTip(block);
    const tipKey = `${block.key}`;
    const feel = feelInPlaceOfTarget(block);
    return (
      <div key={block.key} className={cn('g-ladder-group', isOpen && 'is-open', number == null && 'is-inner')}>
        <div
          className={cn('g-ladder-row g-ladder-rep', expandable && 'is-expandable')}
          onClick={expandable ? () => toggle(openKey) : undefined}
          data-testid={`review-segment-${block.stepIndex}`}
        >
          {expandable ? (
            <button type="button" className="g-ladder-chev" aria-expanded={isOpen} aria-controls={panelId} aria-label={blockName(block)} onClick={(event) => { event.stopPropagation(); toggle(openKey); }}>
              <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 transition-transform motion-reduce:transition-none', isOpen && 'rotate-180')} />
            </button>
          ) : <span className="g-ladder-chev" aria-hidden="true" />}
          <span className="g-ladder-num">{number != null ? <span>{number}</span> : null}</span>
          {/* By feel the word moves from under the time to where the target bar stands, so it is not said twice. */}
          <TimeDistance block={block} note={feel ? null : ran ? effortWord(block) : plannedLengthLabel(block)} />
          {feel ? <span className="g-ladder-track g-ladder-track-word" data-testid={`review-segment-${block.stepIndex}-feel`}><bdi>{feel}</bdi></span> : <LadderTrack
            position={mark?.position ?? null}
            tone={tone}
            tip={tipText}
            tipOpen={tip === tipKey}
            onTip={(show) => setTip(show ? tipKey : null)}
          />}
          <bdi dir="ltr" className={cn('g-ladder-pace font-bold', tone ? PACE_TONE[tone] : 'text-g-text')}>{ran ? paceClock(block.actualPaceSeconds) : '—'}</bdi>
          <span className="g-ladder-hr">{hr ?? '—'}</span>
        </div>
        {block.endedByLap ? <p className="g-ladder-note" data-testid={`review-segment-${block.stepIndex}-skipped`}>{describePartial(block)}</p> : null}
        {isOpen ? (
          <div id={panelId}>
            {laps.map((km) => {
              const lapValue = block.targetUnit === 'hr' ? km.avgHr : km.paceSeconds;
              const lapTipKey = `${block.key}-${km.key}`;
              return (
                <div key={km.key} className="g-ladder-row g-ladder-lap" data-testid={`review-segment-${block.stepIndex}-km-${km.index}`}>
                  <span className="g-ladder-chev" aria-hidden="true" />
                  <span className="g-ladder-num g-ladder-lap-num">{km.index}</span>
                  <TimeDistance seconds={km.timeSeconds} km={km.distanceMeters / 1000} lead={null} />
                  <LadderTrack
                    lap
                    position={dotPosition(lapValue, block)}
                    tone={valueTone(lapValue, block)}
                    tip={tipText}
                    tipOpen={tip === lapTipKey}
                    onTip={(show) => setTip(show ? lapTipKey : null)}
                  />
                  <bdi dir="ltr" className="g-ladder-pace font-semibold text-g-text-2">{paceClock(km.paceSeconds)}</bdi>
                  <span className="g-ladder-hr">{km.avgHr ?? '—'}</span>
                </div>
              );
            })}
            {rest ? restRow(block, rest, null) : null}
          </div>
        ) : null}
      </div>
    );
  };

  // A set pass: one row with a small dot per segment, opening to the segment rows.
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
          <button type="button" className="g-ladder-chev" aria-expanded={isOpen} aria-controls={panelId} aria-label={`${label} · ${parts}`} onClick={(event) => { event.stopPropagation(); toggle(item.key); }}>
            <ChevronDown aria-hidden="true" className={cn('h-3.5 w-3.5 transition-transform motion-reduce:transition-none', isOpen && 'rotate-180')} />
          </button>
          <span className="g-ladder-num"><span>{number}</span></span>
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
        {isOpen ? <div id={panelId} className="g-ladder-set-body">{item.blocks.map((block) => segmentRow(block, null))}</div> : null}
      </div>
    );
  };

  return (
    <GlassCard as="section" id={sectionId} padding="md" className="flex min-w-0 scroll-mt-28 flex-col gap-3" aria-labelledby="review-segments-heading" data-testid="review-segments">
      {/* Always open (user 2026-10-25): the segments are the point of the page, no fold. */}
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 id="review-segments-heading" className="g-h3 m-0">{isMainPart ? t('Segments, main part') : t('Segments')}</h2>
        <span className="t-caption font-medium text-g-muted" data-testid="review-segments-summary">{summary}</span>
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
              // A warm-up, strides or cool-down picked alone opens to its splits: the one summary row says little on its own.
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
          {showLadder ? (<>
          <div className="g-ladder" data-testid="review-segments-table">
            <div className="g-ladder-row g-ladder-head">
              {/* "Open all" heads the chevron column it works on (owner 2026-11-17: in the chips row it broke their order). */}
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
              ) : <span className="g-ladder-chev" aria-hidden="true" />}
              <span className="g-ladder-num" aria-hidden="true" />
              {/* Time and distance of every segment, as Garmin Connect lists its laps (owner 2026-11-18). */}
              <span className="g-ladder-time" aria-hidden="true">{t('Time')}</span>
              <span className="g-ladder-dist" aria-hidden="true">{t('Distance')}<span className="g-ladder-cell-note">{t('km')}</span></span>
              {/* Physical order: fast on the left, slow on the right, in either text direction. */}
              <span className="g-ladder-scale" dir="ltr" aria-hidden="true"><span>{t('Fast')}</span><span className="text-g-accent">{t('Target')}</span><span>{t('Slow')}</span></span>
              <span className="g-ladder-pace" aria-hidden="true">{t('Pace')}</span>
              <span className="g-ladder-hr" aria-hidden="true">{t('HR')}</span>
            </div>
            {restView
              ? items.flatMap((item, position) => (item.kind === 'single' ? [item.block] : item.blocks).flatMap((block) => {
                const rest = rows.get(block.stepIndex)?.rest;
                return rest && segmentTypeOf(rest) === typeFilter ? [restRow(block, rest, position + 1)] : [];
              }))
              : items.map((item, position) => (item.kind === 'single' ? segmentRow(item.block, position + 1) : setRow(item, position + 1)))}
          </div>
          {typeFilter === 'recover' || typeFilter === 'rest' || allByFeel ? null : <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--g-hair)] pt-2.5 t-caption text-g-text-2" data-testid="review-segments-legend">
            <span><span aria-hidden="true" style={{ color: DOT_FILL.good }}>● </span>{t('In target')}</span>
            <span><span aria-hidden="true" style={{ color: DOT_FILL.fast }}>● </span>{t('Faster than the target')}</span>
            <span><span aria-hidden="true" style={{ color: DOT_FILL.slow }}>● </span>{t('Slower than the target')}</span>
          </div>}
          </>) : null}
          {showEnds && (shownEnds.length > 0 || shownExtra) ? (
            <ul className="g-ladder-ends m-0 flex list-none flex-col p-0" data-testid="review-segments-ends">
              {/* A small table of its own (owner 2026-11-22): the part's name first, then time and distance as done/planned, pace, heart rate. */}
              <li className="g-ladder-row g-ladder-head g-ladder-ends-head" aria-hidden="true" data-testid="review-segments-ends-head">
                <span className="g-ladder-end-name">{t('Segment')}</span>
                <span className="g-ladder-time">{t('Time')}<span className="g-ladder-cell-note">{t('done/planned')}</span></span>
                <span className="g-ladder-dist">{t('Distance')}<span className="g-ladder-cell-note">{t('km')}</span></span>
                <span className="g-ladder-pace">{t('Pace')}</span>
                <span className="g-ladder-hr">{t('HR')}</span>
              </li>
              {shownEnds.map((entry) => entry.kind === 'strides' ? (() => {
                const { row } = entry;
                // Each stride a row of its own once opened (owner 2026-11-30), with its time, distance, pace and HR.
                const splits = row.blocks.filter((block) => block.status !== 'not_run' && block.status !== 'none');
                const openKey = `end-${row.key}`;
                const canOpen = splits.length >= 2;
                const isOpen = canOpen && open.has(openKey);
                return (
                  <li key={row.key} className={cn('g-ladder-end-group', isOpen && 'is-open')}>
                    {/* The word "strides" with their total distance and time (owner 2026-11-02) and heart rate (2026-11-17); no count or pace. */}
                    <div className={cn('g-ladder-row g-ladder-end', canOpen && 'is-expandable')} onClick={canOpen ? () => toggle(openKey) : undefined} data-testid={`review-strides-${row.stepIndex}`}>
                      <EndName name={<bdi>{t('Strides')}</bdi>} canOpen={canOpen} isOpen={isOpen} panelId={`end-more-${row.key}`} onToggle={() => toggle(openKey)} />
                      <TimeDistance seconds={row.timeSeconds} km={row.distanceKm} lead={null} plannedKm={finiteSum(row.blocks.map((block) => block.plannedDistanceKm))} timeTestId={`review-strides-time-${row.stepIndex}`} distanceTestId={`review-strides-distance-${row.stepIndex}`} />
                      <span className="g-ladder-pace" aria-hidden="true" />
                      <span className="g-ladder-hr" data-testid={`review-strides-hr-${row.stepIndex}`}>{row.avgHr ?? '—'}</span>
                    </div>
                    {isOpen ? (
                      <div id={`end-more-${row.key}`}>
                        {splits.map((block, index) => (
                          <EndSplit key={block.key} index={index + 1} seconds={block.actualTimeSeconds} km={block.actualDistanceKm} paceSeconds={block.actualPaceSeconds} hr={block.avgHr != null ? Math.round(block.avgHr) : null} testId={`review-strides-${row.stepIndex}-split-${index + 1}`} />
                        ))}
                      </div>
                    ) : null}
                  </li>
                );
              })() : (() => {
                const { block } = entry;
                const kms = endKms.get(block.stepIndex) ?? [];
                const openKey = `end-${block.key}`;
                const canOpen = kms.length > 0;
                const isOpen = canOpen && open.has(openKey);
                return (
                <li key={block.key} className={cn('g-ladder-end-group', isOpen && 'is-open')}>
                  <div className={cn('g-ladder-row g-ladder-end', canOpen && 'is-expandable')} onClick={canOpen ? () => toggle(openKey) : undefined} data-testid={`review-segment-${block.stepIndex}`}>
                    <EndName name={blockName(block)} canOpen={canOpen} isOpen={isOpen} panelId={`end-more-${block.key}`} onToggle={() => toggle(openKey)} />
                    <TimeDistance seconds={block.status === 'not_run' ? null : block.actualTimeSeconds} km={block.status === 'not_run' ? null : block.actualDistanceKm} lead={null} plannedSeconds={block.plannedTimeSeconds} plannedKm={block.plannedDistanceKm} timeTestId={`review-segment-time-${block.stepIndex}`} distanceTestId={`review-segment-distance-${block.stepIndex}`} />
                    <bdi dir="ltr" className="g-ladder-pace font-bold text-g-text">{block.status === 'not_run' ? '—' : paceClock(block.actualPaceSeconds)}</bdi>
                    <span className="g-ladder-hr">{block.avgHr != null ? Math.round(block.avgHr) : '—'}</span>
                  </div>
                  {isOpen ? (
                    <div id={`end-more-${block.key}`}>
                      {kms.map((km) => (
                        <EndSplit key={km.key} index={km.index} seconds={km.timeSeconds} km={km.distanceMeters / 1000} paceSeconds={km.paceSeconds} hr={km.avgHr} testId={`review-segment-${block.stepIndex}-km-${km.index}`} />
                      ))}
                    </div>
                  ) : null}
                </li>
              ); })())}
              {shownExtra ? (
                <li className="g-ladder-row g-ladder-end" data-testid="review-segment-extra">
                  <span className="g-ladder-end-name">{t('After the workout')}</span>
                  <TimeDistance seconds={shownExtra.paceSeconds != null ? shownExtra.paceSeconds * shownExtra.distanceKm : null} km={shownExtra.distanceKm} lead={null} />
                  <bdi dir="ltr" className="g-ladder-pace font-bold text-g-text">{paceClock(shownExtra.paceSeconds)}</bdi>
                  <span className="g-ladder-hr">{shownExtra.avgHr ?? '—'}</span>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
    </GlassCard>
  );
}

/**
 * Columns of the type chips: one row on a computer; on a phone full rows only (4 → 2+2, 5 → 3+2, 6 → 3+3), since
 * "התאוששות 6" needs a third of the card.
 */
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
