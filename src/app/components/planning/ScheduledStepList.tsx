import { Fragment } from 'react';
import { cn } from '../ui/utils';
import { t, tn } from '../../i18n/i18n.ts';
import type { ResolvedWorkoutStep } from '../../api/planning-contracts';
import { buildStepChapters, type StepChapterItem } from './scheduled-step-rows.ts';
import { DynamicWarmupChapter } from './DynamicWarmup';
import type { DynamicWarmupPlacement } from './dynamic-warmup.ts';

/** The drills chapter: where it stands, whether it can carry the "new" mark, and the press that opens the player. */
export type StepListWarmup = DynamicWarmupPlacement & { showNew: boolean; onOpen: () => void };

type LinkProps = {
  /** The step lit in the structure chart (hovered or tapped there), lit here too. */
  activeKey?: string | null;
  /** Tapping a line lights its blocks in the chart; tapping it again clears. */
  onSelect?: (linkKey: string | null) => void;
};

function StepLine({ item, active, onSelect }: { item: StepChapterItem; active: boolean; onSelect?: LinkProps['onSelect'] }) {
  const value = item.pace || item.effort;
  return (
    <li className="g-step-line" data-intensity={item.intensity}>
      <button
        type="button"
        className="g-step-line-button"
        data-linked={active ? 'true' : undefined}
        aria-pressed={active}
        disabled={!onSelect}
        onClick={() => onSelect?.(active ? null : item.linkKey)}
      >
        <span className="min-w-0 flex-1 break-words">{item.text}</span>
        {item.delta ? <span className="g-step-delta g-num shrink-0" dir="ltr" data-faster={item.faster ? 'true' : undefined}>{item.delta}</span> : null}
        {value ? (
          <span className={cn('shrink-0 text-end', item.pace ? 'g-num font-semibold text-g-text' : 'g-muted')} dir={item.pace ? 'ltr' : undefined}>
            {item.pace ? <bdi>{item.pace}</bdi> : value}
          </span>
        ) : null}
      </button>
    </li>
  );
}

/**
 * The workout as the athlete runs it, in chapters (warm-up, each set, cool-down) on a timeline: one line per step of a
 * set with its own length and pace, the main part marked like the chart's ruler, with each pace change from the step
 * before it and an estimate of its distance and average pace. Lines and chart blocks light each other.
 */
export function ScheduledStepList({ steps, className, activeKey = null, onSelect, warmup = null }: { steps: ReadonlyArray<ResolvedWorkoutStep>; className?: string; warmup?: StepListWarmup | null } & LinkProps) {
  const chapters = buildStepChapters(steps);
  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)} aria-label={t('Workout step instructions')} data-testid="scheduled-step-list">
      {chapters.map((chapter, index) => (
        <Fragment key={chapter.key}>
        {warmup?.beforeChapter === index ? <DynamicWarmupChapter kind={warmup.kind} showNew={warmup.showNew} onOpen={warmup.onOpen} /> : null}
        <section className="g-step-chapter" data-main={chapter.main ? 'true' : undefined}>
          <header className="g-step-chapter-head">
            <span className="min-w-0 break-words">
              {chapter.title}
              {chapter.strides ? <> <bdi dir="ltr">{chapter.strides}</bdi></> : null}
              {chapter.repeatCount && !chapter.main && !chapter.strides ? ` · ${tn(chapter.repeatCount, '{count} time', '{count} times')}` : ''}
            </span>
            {chapter.duration ? <span className="g-num ms-auto shrink-0" dir="ltr">{chapter.duration}</span> : null}
          </header>
          <ol className="g-step-timeline">
            {chapter.items.map((item) => (
              <StepLine key={item.linkKey} item={item} active={activeKey === item.linkKey} onSelect={onSelect} />
            ))}
          </ol>
          {chapter.estimate ? <p className="g-step-estimate" data-testid="main-estimate">{t('Estimated distance and pace:')} <bdi>{chapter.estimate}</bdi></p> : null}
        </section>
        </Fragment>
      ))}
      {chapters.length > 0 ? <p className="g-small g-muted m-0">{t('Pace per kilometre. Tap a block in the chart or a line to see its details.')}</p> : null}
    </div>
  );
}
