import { t, tk, tn } from '../i18n/i18n.ts';
// Two numbers for a week of planned workouts (one athlete, a group or the whole team), never
// blended into one "compliance" percentage:
//   - adherence: were the planned workouts done? done / due, e.g. "3 of 4 done";
//   - execution: how well did the done runs hit their targets? e.g. "92% on target".
// A missed workout lowers adherence only. Backend rules: docs/api-contract.md (D3) in the backend repo.
// Pure, no React, so it runs under `node --test`.

export type PlanScoreTone = 'actual' | 'partial' | 'missed';

export type AdherenceView = {
  /** Done and due counts; null when only the rate is known. */
  done: number | null;
  due: number | null;
  /** Whole percent, 0-100. */
  percent: number;
  /** "3 of 4 done", or "75% done" without the counts. */
  label: string;
  /** "3 of 4", or "75%": for cells and tiles that already say "Done". */
  value: string;
  /** The word that follows `value` in a sentence ("done"), agreeing with the number of done workouts. */
  unit: string;
  tone: PlanScoreTone;
  /** Screen-reader text, e.g. "3 of 4 due workouts done". */
  ariaLabel: string;
};

export type ExecutionView = {
  /** Whole percent, 0-100 (it can go above 100 only if the backend ever sends it). */
  percent: number;
  /** "92% on target". */
  label: string;
  /** "92%": for cells and tiles that already say "On target". */
  value: string;
  /** The words that follow `value` in a sentence ("on target"). */
  unit: string;
  tone: PlanScoreTone;
  /** Screen-reader text, e.g. "Done runs 92 percent on target". */
  ariaLabel: string;
};

export type PlanScores = {
  adherence: AdherenceView | null;
  execution: ExecutionView | null;
};

export type PlanScoresInput = {
  doneCount?: number | null;
  /** Due workouts (done + missed). Missing on older backends: then done + missed is used. */
  dueCount?: number | null;
  missedCount?: number | null;
  /**
   * 0-1. `null` means nothing is due yet (hide adherence); `undefined` means the backend did not
   * send it, so it is worked out from the counts.
   */
  adherenceRate?: number | null;
  /** 0-1 execution: avgComplianceScore, teamCompliance, weekCompliance or a group's compliance. */
  executionScore?: number | null;
};

export const ADHERENCE_LABEL = tk('Done');
export const EXECUTION_LABEL = tk('On target');
export const ADHERENCE_HINT = tk('Planned workouts done out of those due so far.');
export const EXECUTION_HINT = tk('How well the runs that were done hit their targets.');

/** "done" agreeing with how many were done (Hebrew: בוצע / בוצעו). Pass 2 for an unknown count. */
export function doneWord(count: number): string {
  return tn(count, 'done', 'done');
}

// Same thresholds as the backend: below 0.6 flags the athlete, 0.8 is a completed workout.
const LOW_BELOW = 0.6;
const GOOD_FROM = 0.8;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function toneFor(share: number): PlanScoreTone {
  if (share < LOW_BELOW) return 'missed';
  if (share < GOOD_FROM) return 'partial';
  return 'actual';
}

/** Colour of an adherence share (0-1): 80%+ on track, 60-79% partial, below 60% missed. */
export function getAdherenceTone(rate: number | null | undefined): PlanScoreTone | null {
  return isFiniteNumber(rate) ? toneFor(rate) : null;
}

/** Colour of an execution score (0-1), with the same bands as adherence. */
export function getExecutionTone(score: number | null | undefined): PlanScoreTone | null {
  return isFiniteNumber(score) ? toneFor(score) : null;
}

function wholeCount(value: number | null | undefined): number | null {
  return isFiniteNumber(value) && value >= 0 ? Math.round(value) : null;
}

/** Adherence view, or null when nothing is due (or nothing is known). */
export function buildAdherence(input: PlanScoresInput): AdherenceView | null {
  if (input.adherenceRate === null) return null;
  const rate = isFiniteNumber(input.adherenceRate) ? Math.max(0, input.adherenceRate) : null;
  const done = wholeCount(input.doneCount);
  const missed = wholeCount(input.missedCount);
  let due = wholeCount(input.dueCount);
  if (due === null && done !== null && missed !== null) due = done + missed;

  if (due !== null && done !== null) {
    if (due === 0) return null;
    const share = rate ?? done / due;
    const percent = Math.round(share * 100);
    return {
      done,
      due,
      percent,
      label: tn(done, '{done} of {due} done', '{done} of {due} done', { done, due }),
      value: t('{done} of {due}', { done, due }),
      unit: doneWord(done),
      tone: toneFor(share),
      ariaLabel: tn(due, '{done} of {count} due workout done', '{done} of {count} due workouts done', { done }),
    };
  }

  if (rate === null) return null;
  const percent = Math.round(rate * 100);
  return {
    done: null,
    due: null,
    percent,
    label: t('{percent}% done', { percent }),
    value: `${percent}%`,
    unit: doneWord(2),
    tone: toneFor(rate),
    ariaLabel: t('{percent} percent of due workouts done', { percent }),
  };
}

/** Execution view, or null when no workout has a score. */
export function buildExecution(score: number | null | undefined): ExecutionView | null {
  if (!isFiniteNumber(score)) return null;
  const share = Math.max(0, score);
  const percent = Math.round(share * 100);
  return {
    percent,
    label: t('{percent}% on target', { percent }),
    value: `${percent}%`,
    unit: t('on target'),
    tone: toneFor(share),
    ariaLabel: t('Done runs {percent} percent on target', { percent }),
  };
}

export function buildPlanScores(input: PlanScoresInput): PlanScores {
  return { adherence: buildAdherence(input), execution: buildExecution(input.executionScore) };
}

/** "3 of 4 done · 92% on target", leaving out what is unknown; '' when both are. */
export function formatPlanScores(scores: PlanScores): string {
  return [scores.adherence?.label, scores.execution?.label].filter(Boolean).join(' · ');
}

/** Execution from a 0-100 percent (Home averages scores as whole percents). */
export function percentToScore(percent: number | null | undefined): number | null {
  return isFiniteNumber(percent) ? percent / 100 : null;
}
