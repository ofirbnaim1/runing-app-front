import { t } from '../../i18n/i18n.ts';
import { formatCoachTargetDisplay, formatDistance, formatDuration } from './workout-step-utils.ts';
import { formatStepTypeTitle } from './step-labels.ts';
import type { StructureSegment } from './builder-structure.ts';

// S7-03: what the structure chart shows when a block is hovered or tapped: the step, its distance
// or time, the target pace (or effort / heart rate) and which repetition it is.

export type SegmentDetails = {
  title: string;
  /** "1.50 km" / "1:30" / "until the lap button"; '' when the step has no length. */
  extent: string;
  /** Target text; '' when none was set. */
  target: string;
  /** "Repetition 3 of 5"; '' outside a repeat. */
  repetition: string;
};

export function describeSegment(segment: StructureSegment): SegmentDetails {
  const value = Number(segment.durationValue);
  const hasValue = Number.isFinite(value) && value > 0;
  let extent = '';
  if (segment.advancementType === 'lap_button_press') {
    extent = t('Until the lap button is pressed');
  } else if (hasValue) {
    switch (segment.durationUnit) {
      case 'meters': extent = formatDistance(value); break;
      case 'km': extent = formatDistance(value * 1000); break;
      case 'seconds': extent = formatDuration(value); break;
      case 'minutes': extent = formatDuration(value * 60); break;
      default: extent = '';
    }
  }
  const notes = (segment.plannedNotes ?? '').trim();
  const isRun = (segment.stepType || '').trim().toLowerCase() === 'run';
  return {
    title: formatStepTypeTitle(segment.stepType),
    extent,
    // Warm-up, recovery and cool-down rarely carry a pace; "No target" would only add noise there.
    target: segment.targetText?.trim() || (notes ? formatCoachTargetDisplay(notes) : isRun ? t('No target') : ''),
    repetition: !segment.repeat
      ? ''
      : segment.folded
        ? t('In each of the {total} repetitions', { total: segment.repeat.total })
        : t('Repetition {index} of {total}', { index: segment.repeat.index, total: segment.repeat.total }),
  };
}

/** One line for screen readers: "Run · 1.50 km · 4:15 /km · Repetition 2 of 5". */
export function segmentSummaryLine(details: SegmentDetails): string {
  return [details.title, details.extent, details.target, details.repetition].filter(Boolean).join(' · ');
}
