// Cards of the completed-workout review (approved sketch, sections 03-07): step list, insights, the coach's
// suggested recommendation, the athlete's coach note, the data tiles and the one segments table.
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Zap } from 'lucide-react';
import type { WorkoutCommentDto, WorkoutStreamDto } from '../../../api/contracts';
import { fetchWorkoutThread, postWorkoutComment } from '../../../api/workout-threads';
import { toApiError } from '../../../api/client';
import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import type { PlanStepSpan } from '../../../utils/planOverlay';
import {
  findFastestKm,
  hardZoneTime,
  paceClock,
  readRecommendationDismissed,
  segmentStreamStats,
  splitSegmentKms,
  writeRecommendationDismissed,
  type ReviewInsight,
  type ReviewInsights,
} from '../../../utils/workoutReview';
import { formatAppDate, formatDistanceValue, formatDuration } from '../../../utils/formatters';
import { GlassCard, ToneBadge } from '../../glass';
import { cn } from '../../ui/utils';
import { blockName, describeBlockResult, formatBlockTarget } from './ExecutionProfile';
import { t } from '../../../i18n/i18n.ts';

const STATUS_CLASS: Record<StepBlock['status'], string> = {
  in_range: 'g-tone-good',
  slight: 'g-tone-partial',
  big: 'g-tone-bad',
  not_run: 'g-tone-bad',
  none: 'text-g-muted',
};

function actualValue(block: StepBlock): string {
  if (block.status === 'not_run') return '—';
  if (block.targetUnit === 'hr') return block.avgHr != null ? String(Math.round(block.avgHr)) : '—';
  return paceClock(block.actualPaceSeconds);
}

// ---- step list -----------------------------------------------------------------------------------------

/** Warm-up row, one row for the reps (a tile per rep), cool-down row. Recoveries are folded into the reps row. */
export function ExecutionStepList({ blocks }: { blocks: StepBlock[] }) {
  const reps = blocks.filter((block) => block.kind === 'work' && !block.oneSided && block.repNumber != null);
  const repeated = reps.length > 1;
  const rows: Array<{ key: string; block?: StepBlock; reps?: StepBlock[] }> = [];
  let repsPlaced = false;
  for (const block of blocks) {
    if (repeated && (block.kind === 'recovery' || reps.includes(block))) {
      if (!repsPlaced) { rows.push({ key: 'reps', reps }); repsPlaced = true; }
      continue;
    }
    rows.push({ key: block.key, block });
  }
  return (
    <ul className="m-0 flex list-none flex-col p-0" data-testid="execution-step-list">
      {rows.map((row) => (
        <li key={row.key} className="flex min-w-0 items-start justify-between gap-3 border-b border-[var(--g-hair-soft)] py-3 last:border-b-0">
          {row.reps ? <RepsRow reps={row.reps} /> : row.block ? <StepRow block={row.block} /> : null}
        </li>
      ))}
    </ul>
  );
}

function StepRow({ block }: { block: StepBlock }) {
  const target = formatBlockTarget(block);
  const result = describeBlockResult(block);
  return (
    <>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-base font-semibold text-g-text">{blockName(block)}</span>
        <span className="t-small text-g-muted"><bdi dir="ltr">{block.splitLabel}</bdi>{result ? <> · <span className={STATUS_CLASS[block.status]}>{result}</span></> : null}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <span className="g-num text-base font-semibold text-g-text"><bdi dir="ltr">{actualValue(block)}</bdi></span>
        {target ? <span className="t-caption text-g-muted">{t('target {target}', { target })}</span> : null}
      </div>
    </>
  );
}

function RepsRow({ reps }: { reps: StepBlock[] }) {
  const target = formatBlockTarget(reps[0]);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <span className="text-base font-semibold text-g-text"><bdi dir="ltr">{`${reps.length}× ${reps[0].splitLabel}`}</bdi></span>
        {target ? <span className="t-caption text-g-muted">{t('target {target}', { target })}</span> : null}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1.5">
        {reps.map((block) => (
          <div key={block.key} className="flex flex-col items-center rounded-g-sm border border-g-hair bg-[rgba(255,255,255,0.04)] px-1 py-1.5" aria-label={`${blockName(block)}: ${actualValue(block)}, ${describeBlockResult(block)}`}>
            <span className="t-caption text-g-muted">{block.repNumber}</span>
            <span className={cn('g-num text-[15px] font-semibold', STATUS_CLASS[block.status])}><bdi dir="ltr">{actualValue(block)}</bdi></span>
          </div>
        ))}
      </div>
    </div>
  );
}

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
  useEffect(() => {
    let cancelled = false;
    setComment(null);
    fetchWorkoutThread('activity', activityId, athleteEmail)
      .then((thread) => {
        if (cancelled) return;
        const coach = thread.comments.filter((item) => item.authorRole === 'coach');
        setComment(coach.length > 0 ? coach[coach.length - 1] : null);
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
      <p className="m-0 whitespace-pre-line text-base leading-relaxed text-g-text">{comment.text}</p>
    </GlassCard>
  );
}

// ---- data tiles ----------------------------------------------------------------------------------------

type TilesProps = {
  avgPaceSeconds: number | null;
  avgHr: number | null;
  maxHr: number | null;
  cadence: number | null;
  elevationGain: number | null;
  zoneSeconds?: number[] | null;
};

export function ReviewDataTiles({ avgPaceSeconds, avgHr, maxHr, cadence, elevationGain, zoneSeconds }: TilesProps) {
  const hard = hardZoneTime(zoneSeconds);
  const tiles: Array<{ key: string; label: string; value: string; unit?: string }> = [];
  if (avgPaceSeconds) tiles.push({ key: 'pace', label: t('Avg pace'), value: paceClock(avgPaceSeconds), unit: t('/km') });
  if (avgHr) tiles.push({ key: 'hr', label: t('Avg / max HR'), value: maxHr ? `${Math.round(avgHr)} / ${Math.round(maxHr)}` : String(Math.round(avgHr)), unit: t('bpm') });
  if (cadence) tiles.push({ key: 'cad', label: t('Cadence'), value: String(Math.round(cadence)), unit: t('spm') });
  if (elevationGain != null) tiles.push({ key: 'climb', label: t('Climb'), value: String(Math.round(elevationGain)), unit: t('m') });
  if (hard) tiles.push({ key: 'z4', label: t('Time in Z4+'), value: formatDuration(hard.seconds), unit: `${hard.percent}%` });
  if (tiles.length === 0) return null;
  return (
    <GlassCard as="section" padding="sm" className="min-w-0" aria-label={t('Run data')} data-testid="review-data-tiles">
      <dl className="m-0 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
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

// ---- segments table ------------------------------------------------------------------------------------

type SegmentsProps = {
  blocks: StepBlock[];
  spans?: PlanStepSpan[];
  stream?: WorkoutStreamDto | null;
  sectionId?: string;
};

/** One table: a row per planned segment; a segment that holds 2 km or more opens to the km inside it. */
export function SegmentsTable({ blocks, spans, stream, sectionId }: SegmentsProps) {
  const points = stream?.points ?? [];
  const rows = useMemo(() => blocks.map((block) => {
    const span = spans?.find((candidate) => candidate.stepIndex === block.stepIndex);
    const kms = span && block.status !== 'not_run' ? splitSegmentKms(points, span) : [];
    const stats = segmentStreamStats(points, span, stream?.zones);
    return { block, kms, hr: block.avgHr != null ? Math.round(block.avgHr) : stats.avgHr };
  }), [blocks, spans, points, stream?.zones]);
  const fastest = useMemo(() => (stream ? findFastestKm(stream.splits, spans) : null), [stream, spans]);
  const fastestBlock = fastest?.stepIndex != null ? blocks.find((block) => block.stepIndex === fastest.stepIndex) : null;
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  const toggle = (stepIndex: number) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(stepIndex)) next.delete(stepIndex); else next.add(stepIndex);
    return next;
  });
  if (blocks.length === 0) return null;

  return (
    <GlassCard as="section" id={sectionId} padding="md" className="flex min-w-0 scroll-mt-28 flex-col gap-3" aria-labelledby="review-segments-heading" data-testid="review-segments">
      <h2 id="review-segments-heading" className="g-h3 m-0">{t('Segments')}</h2>
      <div className="g-table-scroll">
        <table className="w-full table-fixed border-collapse" data-testid="review-segments-table">
          <thead>
            <tr className="border-b border-[var(--g-hair)] t-caption font-semibold text-g-muted">
              <th className="w-[38%] py-2 pe-2 text-start sm:w-[34%]">{t('Segment')}</th>
              <th className="py-2 pe-2 text-end">{t('Distance')}</th>
              <th className="hidden py-2 pe-2 text-end sm:table-cell">{t('Duration')}</th>
              <th className="py-2 pe-2 text-end">{t('Pace')}</th>
              <th className="w-[16%] py-2 text-end sm:w-[14%]">{t('HR')}</th>
            </tr>
          </thead>
          {rows.map(({ block, kms, hr }) => {
            const expandable = kms.length >= 2;
            const isOpen = expandable && open.has(block.stepIndex);
            const panelId = `segment-kms-${block.stepIndex}`;
            const pace = paceClock(block.actualPaceSeconds);
            return (
              <tbody key={block.key} className="border-b border-[var(--g-hair-soft)] last:border-b-0">
                <tr className={cn(expandable && 'cursor-pointer hover:bg-[rgba(255,255,255,0.03)]')} onClick={expandable ? () => toggle(block.stepIndex) : undefined} data-testid={`review-segment-${block.stepIndex}`}>
                  <th scope="row" className="py-3 pe-2 text-start font-normal">
                    {expandable ? (
                      <button type="button" className="inline-flex max-w-full items-center gap-1.5 border-0 bg-transparent p-0 text-start text-base font-semibold text-g-text" aria-expanded={isOpen} aria-controls={panelId} onClick={(event) => { event.stopPropagation(); toggle(block.stepIndex); }}>
                        <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-g-muted transition-transform motion-reduce:transition-none', isOpen && 'rotate-180')} />
                        <span className="truncate">{blockName(block)}</span>
                      </button>
                    ) : <span className="block truncate ps-[1.375rem] text-base font-semibold text-g-text">{blockName(block)}</span>}
                    <span className={cn('block ps-[1.375rem] t-caption', STATUS_CLASS[block.status])}>{block.status === 'none' ? <bdi dir="ltr">{block.splitLabel}</bdi> : describeBlockResult(block)}</span>
                  </th>
                  <td className="whitespace-nowrap py-3 pe-2 text-end t-cell tabular-nums text-g-text-2"><bdi dir="ltr">{block.actualDistanceKm != null ? formatDistanceValue(block.actualDistanceKm) : '—'}</bdi></td>
                  <td className="hidden whitespace-nowrap py-3 pe-2 text-end t-cell tabular-nums text-g-text-2 sm:table-cell"><bdi dir="ltr">{block.actualTimeSeconds != null ? formatDuration(block.actualTimeSeconds) : '—'}</bdi></td>
                  <td className="whitespace-nowrap py-3 pe-2 text-end t-cell font-semibold tabular-nums text-g-text"><bdi dir="ltr">{pace}</bdi></td>
                  <td className="whitespace-nowrap py-3 text-end t-cell tabular-nums text-g-text-2">{hr ?? '—'}</td>
                </tr>
                {isOpen ? kms.map((km) => (
                  <tr key={km.key} id={km.index === 1 ? panelId : undefined} className="bg-[rgba(255,255,255,0.025)]">
                    <th scope="row" className="py-2 pe-2 ps-[1.375rem] text-start t-small font-normal text-g-muted">{t('Km {number}', { number: km.index })}</th>
                    <td className="whitespace-nowrap py-2 pe-2 text-end t-small tabular-nums text-g-muted"><bdi dir="ltr">{formatDistanceValue(km.distanceMeters / 1000)}</bdi></td>
                    <td className="hidden whitespace-nowrap py-2 pe-2 text-end t-small tabular-nums text-g-muted sm:table-cell"><bdi dir="ltr">{formatDuration(km.timeSeconds)}</bdi></td>
                    <td className="whitespace-nowrap py-2 pe-2 text-end t-small font-semibold tabular-nums text-g-text-2"><bdi dir="ltr">{paceClock(km.paceSeconds)}</bdi></td>
                    <td className="whitespace-nowrap py-2 text-end t-small tabular-nums text-g-muted">{km.avgHr ?? '—'}</td>
                  </tr>
                )) : null}
              </tbody>
            );
          })}
        </table>
      </div>
      {fastest ? (
        <div className="flex min-w-0 flex-col gap-2 rounded-g-md border border-[rgba(95,212,154,0.35)] bg-[rgba(95,212,154,0.07)] p-3" data-testid="review-fastest-km">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-base font-semibold g-tone-good">{t('Fastest km: km {number}', { number: fastest.km })}</span>
            {fastestBlock ? <span className="t-caption text-g-muted">{t('during {segment}', { segment: blockName(fastestBlock) })}</span> : null}
          </div>
          <dl className="m-0 grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
            <Fact label={t('Pace')} value={paceClock(fastest.paceSeconds)} />
            <Fact label={t('Duration')} value={formatDuration(fastest.timeSeconds)} />
            {fastest.avgHr != null ? <Fact label={t('Avg HR')} value={String(fastest.avgHr)} /> : null}
            {fastest.elevationGainMeters != null ? <Fact label={t('Climb')} value={`${fastest.elevationGainMeters} ${t('m')}`} /> : null}
          </dl>
        </div>
      ) : null}
      {rows.some((row) => row.kms.length >= 2) ? <p className="m-0 t-caption text-g-muted">{t('Tap a segment to see its km.')}</p> : null}
    </GlassCard>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="t-caption text-g-muted">{label}</dt>
      <dd className="m-0 g-num text-[15px] font-semibold text-g-text"><bdi dir="ltr">{value}</bdi></dd>
    </div>
  );
}

