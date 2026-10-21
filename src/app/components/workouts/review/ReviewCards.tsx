// Cards of the completed-workout review (approved sketch, sections 03-07): insights, the coach's suggested
// recommendation, the athlete's coach note, the data tiles and the one segments table (with the target pace, v3).
import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Zap } from 'lucide-react';
import type { WorkoutCommentDto, WorkoutStreamDto } from '../../../api/contracts';
import { fetchWorkoutThread, postWorkoutComment } from '../../../api/workout-threads';
import { toApiError } from '../../../api/client';
import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import type { PlanStepSpan } from '../../../utils/planOverlay';
import {
  findFastestKm,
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
import { blockName, blockToneClass, describeBlockResult } from './ExecutionProfile';
import { ACTIVITY_ANCHOR_EVENT } from '../activity-anchors';
import { availableSegmentFilters, matchesSegmentFilter, segmentCountLabel, segmentFilterLabel, setHeadings, type SegmentFilter } from './segment-filters';
import { t } from '../../../i18n/i18n.ts';

/** Target in a table cell: "3:50", "3:35–3:50", "5:00+" for an easy step, "140–150" for heart rate. */
function compactTarget(block: StepBlock): string | null {
  if (block.targetFast == null || block.targetSlow == null) return null;
  if (block.targetUnit === 'hr') return `${Math.round(block.targetFast)}–${Math.round(block.targetSlow)}`;
  if (block.oneSided) return `${paceClock(block.targetFast)}+`;
  return Math.round(block.targetFast) === Math.round(block.targetSlow) ? paceClock(block.targetFast) : `${paceClock(block.targetFast)}–${paceClock(block.targetSlow)}`;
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
  // Folded by default: the execution profile above already shows each segment on tap.
  const [cardOpen, setCardOpen] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  const [filter, setFilter] = useState<SegmentFilter>('all');
  const filters = useMemo(() => availableSegmentFilters(blocks), [blocks]);
  const activeFilter = filters.includes(filter) ? filter : 'all';
  const shownRows = useMemo(() => rows.filter(({ block }) => matchesSegmentFilter(block, activeFilter)), [rows, activeFilter]);
  const headings = useMemo(() => setHeadings(blocks, shownRows.map(({ block }) => block)), [blocks, shownRows]);
  useEffect(() => {
    const onAnchor = (event: Event) => {
      if (sectionId && (event as CustomEvent<string>).detail === sectionId) setCardOpen(true);
    };
    window.addEventListener(ACTIVITY_ANCHOR_EVENT, onAnchor);
    return () => window.removeEventListener(ACTIVITY_ANCHOR_EVENT, onAnchor);
  }, [sectionId]);
  const toggle = (stepIndex: number) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(stepIndex)) next.delete(stepIndex); else next.add(stepIndex);
    return next;
  });
  if (blocks.length === 0) return null;

  // The summary follows the filter: rests have no range to be in, the fastest km belongs to the run and its work.
  const shownBlocks = shownRows.map(({ block }) => block);
  const inRange = shownBlocks.filter((block) => block.status === 'in_range' && !block.partial).length;
  const summary = [
    segmentCountLabel(activeFilter, shownBlocks.length),
    activeFilter === 'recovery' ? null : t('{count} in range', { count: inRange }),
    fastest && (activeFilter === 'all' || activeFilter === 'work') ? t('fastest km {pace}', { pace: paceClock(fastest.paceSeconds) }) : null,
  ].filter(Boolean).join(' · ');
  // The fastest km is marked on the segment it mostly fell in; when that segment is open, on its own km row.
  const fastestKmRow = (stepIndex: number, kms: ReadonlyArray<{ index: number; distanceMeters: number }>) => {
    if (!fastest || fastest.stepIndex !== stepIndex) return null;
    const span = spans?.find((candidate) => candidate.stepIndex === stepIndex);
    if (!span) return null;
    let pick: number | null = null;
    let overlap = 0;
    for (const km of kms) {
      const from = span.startMeters + (km.index - 1) * 1000;
      const shared = Math.min(fastest.endMeters, from + km.distanceMeters) - Math.max(fastest.startMeters, from);
      if (shared > overlap) { overlap = shared; pick = km.index; }
    }
    return pick;
  };
  const fastestTag = <span className="inline-block shrink-0 whitespace-nowrap rounded-[6px] bg-[var(--g-good)] px-1.5 align-[1px] t-caption font-extrabold leading-[1.45] text-[#0d2a1c]" data-testid="review-fastest-km">{t('Fastest km')}</span>;

  return (
    <GlassCard as="section" id={sectionId} padding="md" className="flex min-w-0 scroll-mt-28 flex-col gap-3" aria-labelledby="review-segments-heading" data-testid="review-segments">
      <h2 id="review-segments-heading" className="m-0">
        <button type="button" className="flex w-full min-w-0 items-center gap-3 border-0 bg-transparent p-0 text-start text-g-text" aria-expanded={cardOpen} aria-controls="review-segments-body" onClick={() => setCardOpen((value) => !value)} data-testid="review-segments-toggle">
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="g-h3">{t('Segments')}</span>
            <span className="t-caption font-medium text-g-muted" data-testid="review-segments-summary">{summary}</span>
          </span>
          <span aria-hidden="true" className="ms-auto grid h-9 w-9 shrink-0 place-items-center rounded-g-sm border border-[var(--g-hair)] text-g-text-2">
            <ChevronDown className={cn('h-4 w-4 transition-transform motion-reduce:transition-none', cardOpen && 'rotate-180')} />
          </span>
        </button>
      </h2>
      {cardOpen ? (<div id="review-segments-body" className="flex min-w-0 flex-col gap-3">
      {/* Option C (2026-10-21): quiet words, the chosen one underlined, no boxes. */}
      {filters.length > 0 ? (
        <div className="g-seg-filters" role="group" aria-label={t('Filter segments by type')} data-testid="review-segments-filters">
          {filters.map((option) => (
            <button key={option} type="button" aria-pressed={option === activeFilter} onClick={() => setFilter(option)} data-filter={option}>{segmentFilterLabel(option)}</button>
          ))}
        </div>
      ) : null}
      {/* Desktop: a target-pace column beside the actual pace. Phone: the target as a small line under the pace,
          and no duration column, so the table never scrolls sideways. Numbers are centred under their headers so
          the segment column does not leave a wide gap before them. */}
      <table className="w-full table-fixed border-collapse" data-testid="review-segments-table">
        <thead>
          <tr className="border-b border-[var(--g-hair)] t-caption font-semibold text-g-muted">
            <th className="w-[36%] py-2 pe-2 text-start sm:w-[28%]">{t('Segment')}</th>
            <th className="px-1 py-2 text-center">{t('Distance')}</th>
            <th className="hidden px-1 py-2 text-center sm:table-cell">{t('Duration')}</th>
            <th className="hidden px-1 py-2 text-center sm:table-cell">{t('Target pace')}</th>
            <th className="px-1 py-2 text-center">
              {t('Pace')}
              <span className="block font-normal text-g-accent sm:hidden">{t('Target')}</span>
            </th>
            <th className="w-[17%] py-2 ps-1 text-center sm:w-[12%]">{t('HR')}</th>
          </tr>
        </thead>
        {shownRows.flatMap(({ block, kms, hr }) => {
          const expandable = kms.length >= 2;
          const isOpen = expandable && open.has(block.stepIndex);
          const panelId = `segment-kms-${block.stepIndex}`;
          const pace = block.status === 'not_run' ? '—' : paceClock(block.actualPaceSeconds);
          const target = compactTarget(block);
          const status = block.partial ? t('Partial') : block.status === 'none' ? null : describeBlockResult(block, true);
          const fastestKm = fastestKmRow(block.stepIndex, kms);
          const markRow = fastest?.stepIndex === block.stepIndex && !(isOpen && fastestKm != null);
          const heading = headings.get(block.stepIndex);
          return [
            heading ? (
              <tbody key={`${block.key}-set`}>
                <tr><th scope="rowgroup" colSpan={6} className="g-seg-set" data-testid="review-segments-set"><b>{heading}</b></th></tr>
              </tbody>
            ) : null,
            <tbody key={block.key} className="border-b border-[var(--g-hair-soft)] last:border-b-0">
              <tr className={cn(expandable && 'cursor-pointer hover:bg-[rgba(255,255,255,0.03)]', markRow && 'bg-[rgba(95,212,154,0.12)]')} onClick={expandable ? () => toggle(block.stepIndex) : undefined} data-testid={`review-segment-${block.stepIndex}`} data-fastest-km={markRow ? 'true' : undefined}>
                <th scope="row" className="py-3 pe-2 text-start align-middle font-normal">
                  {expandable ? (
                    <button type="button" className="inline-flex max-w-full items-center gap-1.5 border-0 bg-transparent p-0 text-start text-base font-semibold text-g-text" aria-expanded={isOpen} aria-controls={panelId} onClick={(event) => { event.stopPropagation(); toggle(block.stepIndex); }}>
                      <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-g-muted transition-transform motion-reduce:transition-none', isOpen && 'rotate-180')} />
                      <span className="truncate">{blockName(block)}</span>
                    </button>
                  ) : <span className="block truncate ps-[1.375rem] text-base font-semibold text-g-text">{blockName(block)}</span>}
                  <span className={cn('block ps-[1.375rem] t-caption', blockToneClass(block))}>{status ?? <bdi dir="ltr">{block.splitLabel}</bdi>}</span>
                  {markRow && fastest ? (
                    <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 ps-[1.375rem] t-caption font-bold g-tone-good">
                      {fastestTag}
                      <span className="whitespace-nowrap">{t('Km {number}', { number: fastest.km })} · <bdi dir="ltr">{paceClock(fastest.paceSeconds)}</bdi></span>
                    </span>
                  ) : null}
                </th>
                <td className="whitespace-nowrap px-1 py-3 text-center align-middle t-cell tabular-nums text-g-text-2"><bdi dir="ltr">{block.actualDistanceKm != null ? formatDistanceValue(block.actualDistanceKm) : '—'}</bdi></td>
                <td className="hidden whitespace-nowrap px-1 py-3 text-center align-middle t-cell tabular-nums text-g-text-2 sm:table-cell"><bdi dir="ltr">{block.actualTimeSeconds != null ? formatDuration(block.actualTimeSeconds) : '—'}</bdi></td>
                <td className="hidden whitespace-nowrap px-1 py-3 text-center align-middle t-cell tabular-nums text-g-accent sm:table-cell" data-testid="review-segment-target"><bdi dir="ltr">{target ?? '—'}</bdi></td>
                <td className="whitespace-nowrap px-1 py-3 text-center align-middle tabular-nums">
                  <bdi dir="ltr" className="block t-cell font-semibold text-g-text">{pace}</bdi>
                  {target ? <bdi dir="ltr" className="block t-caption text-g-accent sm:hidden">{target}</bdi> : null}
                </td>
                <td className="whitespace-nowrap ps-1 py-3 text-center align-middle t-cell tabular-nums text-g-text-2">{hr ?? '—'}</td>
              </tr>
              {isOpen ? kms.map((km) => (
                <tr key={km.key} id={km.index === 1 ? panelId : undefined} className={km.index === fastestKm ? 'bg-[rgba(95,212,154,0.12)]' : 'bg-[rgba(255,255,255,0.025)]'} data-fastest-km={km.index === fastestKm ? 'true' : undefined}>
                  <th scope="row" className="py-2 pe-2 ps-[1.375rem] text-start t-small font-normal text-g-muted"><span className="flex flex-wrap items-center gap-x-1.5 gap-y-1"><span className="whitespace-nowrap">{t('Km {number}', { number: km.index })}</span>{km.index === fastestKm ? fastestTag : null}</span></th>
                  <td className="whitespace-nowrap px-1 py-2 text-center t-small tabular-nums text-g-muted"><bdi dir="ltr">{formatDistanceValue(km.distanceMeters / 1000)}</bdi></td>
                  <td className="hidden whitespace-nowrap px-1 py-2 text-center t-small tabular-nums text-g-muted sm:table-cell"><bdi dir="ltr">{formatDuration(km.timeSeconds)}</bdi></td>
                  <td className="hidden px-1 py-2 sm:table-cell" />
                  <td className="whitespace-nowrap px-1 py-2 text-center t-small font-semibold tabular-nums text-g-text-2"><bdi dir="ltr">{paceClock(km.paceSeconds)}</bdi></td>
                  <td className="whitespace-nowrap ps-1 py-2 text-center t-small tabular-nums text-g-muted">{km.avgHr ?? '—'}</td>
                </tr>
              )) : null}
            </tbody>,
          ];
        })}
      </table>
      {rows.some((row) => row.kms.length >= 2) ? <p className="m-0 t-caption text-g-muted">{t('Tap a segment to see its km.')}</p> : null}
      </div>) : null}
    </GlassCard>
  );
}

