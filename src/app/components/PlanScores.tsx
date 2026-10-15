import { t } from '../i18n/i18n.ts';
import { cn } from './ui/utils';
import { getStatusTone } from '../utils/statusTone';
import {
  ADHERENCE_HINT,
  ADHERENCE_LABEL,
  EXECUTION_HINT,
  EXECUTION_LABEL,
  type PlanScores,
  type PlanScoreTone,
} from '../utils/planScores';

// Colour by meaning (utils/statusTone.ts): on target = green, part = amber, low = red.
export const PLAN_SCORE_TEXT_CLASS: Record<PlanScoreTone, string> = {
  actual: getStatusTone('actual').textClass,
  partial: getStatusTone('partial').textClass,
  missed: getStatusTone('missed').textClass,
};

type PlanScoresInlineProps = {
  scores: PlanScores;
  className?: string;
};

/**
 * "Done 3 of 4 · On target 92%": adherence and execution as two labelled numbers, never one
 * blended percentage. Each number is named in words, so the colour is only a second cue.
 * Renders nothing when both are unknown.
 */
export function PlanScoresInline({ scores, className }: PlanScoresInlineProps) {
  const { adherence, execution } = scores;
  if (!adherence && !execution) return null;
  return (
    <span className={cn('g-small inline-flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1', className)} data-plan-scores="">
      {adherence ? (
        <span className="g-sub whitespace-nowrap" title={t(ADHERENCE_HINT)}>
          {t(ADHERENCE_LABEL)} <span className={cn('g-num', PLAN_SCORE_TEXT_CLASS[adherence.tone])}>{adherence.value}</span>
        </span>
      ) : null}
      {execution ? (
        <span className="g-sub whitespace-nowrap" title={t(EXECUTION_HINT)}>
          {t(EXECUTION_LABEL)} <span className={cn('g-num', PLAN_SCORE_TEXT_CLASS[execution.tone])}>{execution.value}</span>
        </span>
      ) : null}
    </span>
  );
}
