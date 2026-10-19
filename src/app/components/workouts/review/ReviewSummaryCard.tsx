// Section 02 of the approved sketch: score ring, grade, plan vs actual, the one-line summary and the three pillars.
// v3 (2026-10-19): facts sit under their labels, the planned duration is estimated (~), the badge reads
// "main segment", and a progression run shows "progression" instead of "consistency".
import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import { summarizeReps } from '../../../utils/plannedVsActualSummary';
import { buildReviewSentence, mainSegmentBadge, pillarTone, reviewGrade, type ReviewPillars, type ReviewTone } from '../../../utils/workoutReview';
import { formatDistanceValue, formatDuration } from '../../../utils/formatters';
import { GlassCard, Ring, ToneBadge } from '../../glass';
import { cn } from '../../ui/utils';
import { t } from '../../../i18n/i18n.ts';

const PILLAR_FILL: Record<ReviewTone, string> = {
  good: 'var(--g-good-soft)',
  partial: 'var(--g-partial)',
  missed: 'var(--g-bad-soft)',
};

type Props = {
  score: number | null;
  blocks: StepBlock[];
  pillars: ReviewPillars;
  plannedKm: number | null;
  actualKm: number;
  /** Estimated planned duration; `approximate` adds "~". */
  planned: { seconds: number; approximate: boolean } | null;
  actualSeconds: number;
};

export function ReviewSummaryCard({ score, blocks, pillars, plannedKm, actualKm, planned, actualSeconds }: Props) {
  const grade = reviewGrade(score);
  const reps = summarizeReps(blocks);
  const progression = pillars.progression ?? null;
  const badge = mainSegmentBadge(blocks, progression != null);
  const sentence = buildReviewSentence(blocks, pillars, { plannedKm, actualKm });
  const rounded = score != null ? Math.round(score) : null;
  const segments = blocks.some((block) => block.kind === 'work' && block.workLabel === 'segment');
  const facts: Array<{ label: string; actual: string; planned: string | null }> = [
    { label: t('Distance (km)'), actual: formatDistanceValue(actualKm), planned: plannedKm ? formatDistanceValue(plannedKm) : null },
    { label: t('Duration'), actual: formatDuration(actualSeconds), planned: planned ? `${planned.approximate ? '~' : ''}${formatDuration(planned.seconds)}` : null },
  ];
  if (reps.total > 1 && reps.judged > 0) {
    facts.push({ label: segments ? t('Segments in range') : t('Reps in range'), actual: String(reps.inRange), planned: String(reps.total) });
  }

  return (
    <GlassCard as="section" padding="md" className="flex min-w-0 flex-col gap-4" aria-label={t('Workout score')} data-testid="review-summary">
      <div className="flex min-w-0 items-center gap-4">
        {rounded != null ? (
          <Ring
            value={rounded}
            max={100}
            size={112}
            strokeWidth={7}
            tone={grade?.tone === 'good' ? 'good' : grade?.tone === 'partial' ? 'partial' : 'missed'}
            label={String(rounded)}
            sub={t('of 100')}
            ariaLabel={t('Score {score} of 100', { score: rounded })}
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {grade ? <ToneBadge tone={grade.tone}>{grade.word}</ToneBadge> : null}
            {badge ? <ToneBadge tone="neutral"><bdi>{badge}</bdi></ToneBadge> : null}
          </div>
          {sentence ? <p className="m-0 text-base leading-relaxed text-g-text-2" data-testid="review-sentence">{sentence}</p> : null}
        </div>
      </div>
      <dl className="m-0 grid grid-cols-3 gap-3" data-testid="review-facts">
        {facts.map((fact) => (
          <div key={fact.label} className="flex min-w-0 flex-col items-start gap-0.5 text-start">
            <dt className="whitespace-nowrap t-caption text-g-muted">{fact.label}</dt>
            <dd className="m-0 g-num whitespace-nowrap text-[17px] font-semibold leading-tight text-g-text">
              <bdi dir="ltr">{fact.actual}</bdi>
            </dd>
            {fact.planned ? (
              <dd className="m-0 g-num whitespace-nowrap t-caption text-g-muted">
                {t('of')} <bdi dir="ltr">{fact.planned}</bdi>
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2.5" data-testid="review-pillars">
        <Pillar label={t('Pace accuracy')} value={pillars.pace} />
        <Pillar label={t('Completion')} value={pillars.completion} />
        {progression ? (
          <Pillar
            label={t('Pace progression')}
            value={progression.total > 0 ? (progression.done / progression.total) * 100 : null}
            display={`${progression.done}/${progression.total}`}
          />
        ) : (
          <Pillar label={t('Consistency')} value={pillars.consistency} display={pillars.consistencySeconds != null ? `±${pillars.consistencySeconds}″` : undefined} />
        )}
      </div>
    </GlassCard>
  );
}

function Pillar({ label, value, display }: { label: string; value: number | null; display?: string }) {
  if (value == null) return null;
  const tone = pillarTone(value);
  return (
    <div className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3">
      <span className="t-small text-g-text-2">{label}</span>
      <span className="h-2 overflow-hidden rounded-full bg-[var(--g-hair)]" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: PILLAR_FILL[tone] }} />
      </span>
      <span className={cn('g-num min-w-[3.2rem] text-end t-small font-semibold', tone === 'good' ? 'g-tone-good' : tone === 'partial' ? 'g-tone-partial' : 'g-tone-bad')}>
        <bdi dir="ltr">{display ?? Math.round(value)}</bdi>
      </span>
    </div>
  );
}
