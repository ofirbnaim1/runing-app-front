import { familyOf } from '../coach/proposal-review/proposal-debrief.ts';
import { weekStartOf } from '../coach/proposal-review/proposal-review.ts';

/** The suggestion the coach has just rejected: a quality session or the long run (the ones the debrief measures). */
export interface RejectReasonTarget {
  athleteId: string;
  athleteName: string;
  date: string;
  /** The suggestion's code as the week's snapshot saved it; the long run may have none. */
  code: string | null;
}

/**
 * The debrief key of a rejected suggestion: the same key the debrief gives its entry (noteKeyOf on the proposed side),
 * so the reason shows under "ההערה שלי" in the proposals debrief and is read by the daily notes analysis.
 */
export function rejectReasonKey(target: Pick<RejectReasonTarget, 'date' | 'code'>): { weekStart: string; itemKey: string } {
  return { weekStart: weekStartOf(target.date), itemKey: `p:${target.date}:${familyOf(target.code) || '-'}` };
}
