import type { AthletePaceAnchors, WorkoutStep } from '../../api/planning-contracts.ts';
import { anchorPace } from '../coach-board/athlete-estimate.ts';
import { formatVdotTargetValue, MAX_VDOT_OFFSET_SECONDS, VDOT_TARGET_OPTIONS } from './vdot-targets.ts';

const FIXED_PACE = /^(\d{1,2}):([0-5]\d)(?::\d{2})?(?:\s*\/km)?$/i;
const OFFSET_STEP_SECONDS = 5;

/** Seconds per km of a fixed "m:ss" target; null for anything else. */
export function readFixedPace(plannedNotes: string | null | undefined): number | null {
  const match = (plannedNotes ?? '').trim().match(FIXED_PACE);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * The Daniels target closest to a fixed pace for this athlete: the nearest anchor, plus an offset rounded to 5 s.
 * "3:50" for an athlete with threshold 3:35 becomes "vdot_threshold+15s". Null when no anchor is within ±60 s.
 */
export function relativeTargetFor(paceSeconds: number, anchors: AthletePaceAnchors): string | null {
  let best: { target: (typeof VDOT_TARGET_OPTIONS)[number]['value']; offset: number } | null = null;
  for (const option of VDOT_TARGET_OPTIONS) {
    const anchor = anchorPace(anchors, option.value);
    if (anchor == null || anchor <= 0) continue;
    const offset = Math.round((paceSeconds - anchor) / OFFSET_STEP_SECONDS) * OFFSET_STEP_SECONDS;
    if (Math.abs(offset) > MAX_VDOT_OFFSET_SECONDS) continue;
    if (!best || Math.abs(offset) < Math.abs(best.offset)) best = { target: option.value, offset };
  }
  return best ? formatVdotTargetValue(best.target, best.offset) : null;
}

/** Every fixed-pace step (repeat children too) rewritten as a Daniels target for this athlete's paces. */
export function convertFixedPaces(
  steps: ReadonlyArray<WorkoutStep>,
  anchors: AthletePaceAnchors,
): { steps: WorkoutStep[]; converted: number; left: number } {
  let converted = 0;
  let left = 0;
  const visit = (step: WorkoutStep): WorkoutStep => {
    const children = step.children?.length ? step.children.map(visit) : step.children;
    const pace = readFixedPace(step.plannedNotes);
    if (pace == null) return { ...step, children };
    const relative = relativeTargetFor(pace, anchors);
    if (!relative) {
      left += 1;
      return { ...step, children };
    }
    converted += 1;
    return { ...step, children, plannedNotes: relative };
  };
  return { steps: steps.map(visit), converted, left };
}

/** True when any step (repeat children too) has a fixed pace. */
export function hasFixedPace(steps: ReadonlyArray<WorkoutStep> | null | undefined): boolean {
  return (steps ?? []).some((step) => readFixedPace(step.plannedNotes) != null || hasFixedPace(step.children));
}
