// Section 02 of the approved sketch: score ring, grade, plan vs actual, the one-line summary and the three pillars.
// v3 (2026-10-19): facts sit under their labels, the planned duration is estimated (~), the badge reads
// "main segment", and a progression run shows "progression" instead of "consistency".
// v4 (2026-10-19): the reps count lives only in the sentence; its fact gives way to average HR and pace, and the
// progression pillar is gone (the sentence already says it).
// v5 (2026-11-22): the consistency pillar is gone too. The score is pace accuracy and completion by segment only.
import { useId, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import { buildReviewSentence, mainSegmentBadge, paceClock, pillarTone, reviewGrade, type ReviewPillars, type ReviewTone } from '../../../utils/workoutReview';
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
  avgHr: number | null;
  maxHr: number | null;
  avgPaceSeconds: number | null;
  /** The distance is the treadmill's, typed by the athlete (the score follows it too). */
  treadmill?: boolean;
  /** The distance / time / HR / pace row; off on the run page, where the run summary card above shows them (2026-12-11). */
  showFacts?: boolean;
};

export function ReviewSummaryCard({ score, blocks, pillars, plannedKm, actualKm, planned, actualSeconds, avgHr, maxHr, avgPaceSeconds, treadmill = false, showFacts = true }: Props) {
  const [scoreInfoOpen, setScoreInfoOpen] = useState(false);
  const scoreInfoId = useId();
  const grade = reviewGrade(score);
  const progression = pillars.progression ?? null;
  const badge = mainSegmentBadge(blocks, progression != null);
  const sentence = buildReviewSentence(blocks, pillars, { plannedKm, actualKm });
  const rounded = score != null ? Math.round(score) : null;
  // Past the plan "12.40 מתוך 11.30" reads as a typo: it says what was planned instead.
  const ofPlan = (value: string, over: boolean) => <>{over ? t('planned value') : t('of')} <bdi dir="ltr">{value}</bdi></>;
  // Timed steps (warm-up, jogs) are counted at an estimated pace, so the planned total is approximate.
  const plannedKmApproximate = blocks.some((block) => block.plannedTimeSeconds != null && block.plannedDistanceKm == null);
  const facts: Array<{ key: string; label: string; actual: string; sub: ReactNode }> = [
    { key: 'distance', label: t('Distance (km)'), actual: formatDistanceValue(actualKm), sub: treadmill ? t('By the treadmill') : plannedKm ?ofPlan(`${plannedKmApproximate ? '~' : ''}${formatDistanceValue(plannedKm)}`, actualKm > plannedKm) : null },
    { key: 'duration', label: t('Duration'), actual: formatDuration(actualSeconds), sub: planned ? ofPlan(`${planned.approximate ? '~' : ''}${formatDuration(planned.seconds)}`, actualSeconds > planned.seconds) : null },
  ];
  if (avgHr) facts.push({ key: 'hr', label: t('Avg HR'), actual: String(Math.round(avgHr)), sub: maxHr ? t('max {value}', { value: Math.round(maxHr) }) : null });
  if (avgPaceSeconds) facts.push({ key: 'pace', label: t('Avg pace'), actual: paceClock(avgPaceSeconds), sub: t('/km') });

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
            sub={t('Workout score')}
            ariaLabel={t('Score {score} of 100', { score: rounded })}
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {grade ? <ToneBadge tone={grade.tone}>{grade.word}</ToneBadge> : null}
            {badge ? <ToneBadge tone="neutral"><bdi>{badge}</bdi></ToneBadge> : null}
            {treadmill ? <ToneBadge tone="brand" plain>{t('From the treadmill')}</ToneBadge> : null}
            {rounded != null ? (
              <InfoButton name={t('Workout score')} open={scoreInfoOpen} controls={scoreInfoId} onToggle={() => setScoreInfoOpen((current) => !current)} testId="score-info" />
            ) : null}
          </div>
          {scoreInfoOpen ? (
            <p id={scoreInfoId} className="t-caption m-0 leading-relaxed text-g-muted" data-testid="score-info-text" data-capture-skip="true">
              {t('A score from 0 to 100 for how well the run matched the plan, by segment: pace accuracy 62.5% and completion 37.5%.')}
            </p>
          ) : null}
          {sentence ? <p className="m-0 text-base leading-relaxed text-g-text-2" data-testid="review-sentence" data-capture-skip="true">{sentence}</p> : null}
        </div>
      </div>
      {/* Each fact is as wide as its own text and the row spreads them edge to edge, so four fit a 360px phone
          without crowding; a row that still runs out of room wraps instead of overlapping. */}
      {showFacts ? (
      <dl className="m-0 flex flex-wrap items-start justify-between gap-x-3 gap-y-3" data-testid="review-facts">
        {facts.map((fact) => (
          <div key={fact.key} className="flex min-w-0 flex-col items-start gap-1 text-start" data-testid={`review-fact-${fact.key}`}>
            <dt className="whitespace-nowrap t-caption leading-tight text-g-muted">{fact.label}</dt>
            <dd className="m-0 g-num whitespace-nowrap text-[17px] font-semibold leading-tight text-g-text">
              <bdi dir="ltr">{fact.actual}</bdi>
            </dd>
            <dd className="m-0 min-h-[1.2em] g-num whitespace-nowrap t-caption leading-tight text-g-muted">{fact.sub}</dd>
          </div>
        ))}
      </dl>
      ) : null}
      <div className="flex flex-col gap-2.5" data-testid="review-pillars">
        <Pillar label={t('Pace accuracy')} value={pillars.pace} info={t('How close you ran to the target pace in each segment. Inside the range is full marks; the further off, the lower.')} />
        <Pillar label={t('Completion')} value={pillars.completion} info={t('How much of the planned segments you ran, by their time or distance.')} />
      </div>
    </GlassCard>
  );
}

// A small "i" next to the label opens one short line under the bar: what the measure means, in plain words.
function Pillar({ label, value, display, info }: { label: string; value: number | null; display?: string; info: string }) {
  const [open, setOpen] = useState(false);
  const infoId = useId();
  if (value == null) return null;
  const tone = pillarTone(value);
  return (
    <div className="flex flex-col gap-1">
    <div className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3">
      <span className="t-small inline-flex min-w-0 items-center gap-1 text-g-text-2">
        <span className="truncate">{label}</span>
        <InfoButton name={label} open={open} controls={infoId} onToggle={() => setOpen((current) => !current)} testId="pillar-info" />
      </span>
      <span className="h-2 overflow-hidden rounded-full bg-[var(--g-hair)]" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: PILLAR_FILL[tone] }} />
      </span>
      <span className={cn('g-num min-w-[3.2rem] text-end t-small font-semibold', tone === 'good' ? 'g-tone-good' : tone === 'partial' ? 'g-tone-partial' : 'g-tone-bad')}>
        <bdi dir="ltr">{display ?? Math.round(value)}</bdi>
      </span>
    </div>
    {open ? <p id={infoId} className="t-caption m-0 leading-relaxed text-g-muted" data-testid="pillar-info-text" data-capture-skip="true">{info}</p> : null}
    </div>
  );
}

// The small "i": opens (and closes) one plain line explaining the number next to it.
function InfoButton({ name, open, controls, onToggle, testId }: { name: string; open: boolean; controls: string; onToggle: () => void; testId: string }) {
  return (
    <button
      type="button"
      className="-m-2.5 inline-flex shrink-0 items-center justify-center rounded-full p-2.5 text-g-muted transition-colors hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
      aria-label={t('What is {name}?', { name })}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      data-testid={testId}
      /* Not part of a shared image of the card (cards from the screen). */
      data-capture-skip="true"
    >
      <Info aria-hidden="true" className="h-3.5 w-3.5" />
    </button>
  );
}
