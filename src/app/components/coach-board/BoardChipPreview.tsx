import type { AssignedWorkout } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatDuration, formatPace, formatPlannedDistance } from '../../utils/formatters';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { liveWorkoutCode } from '../planning/workout-code';
import { StepsStructureBar, formatWorkoutMeta } from '../planning/WorkoutStructureBar';

// S7-06: the preview a workout on the board shows on hover: its structure, totals and notes.

export function BoardChipPreview({ assignment, athleteName, statusLabel }: { assignment: AssignedWorkout; athleteName: string; statusLabel: string }) {
  const steps = assignment.resolvedSteps ?? [];
  const meters = assignment.estimatedDistanceMeters;
  const seconds = assignment.estimatedDurationSeconds;
  const pace = assignment.estimatedAvgPaceSecondsPerKm;
  const totals = [
    meters && meters > 0 ? formatPlannedDistance(meters / 1000) : '',
    seconds && seconds > 0 ? formatDuration(seconds) : '',
    pace && pace > 0 ? formatPace(pace) : '',
  ].filter(Boolean).join(' · ');
  const notes = (assignment.description || assignment.notes || '').trim();
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="board-chip-preview">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 break-words font-semibold text-g-text">{assignment.name}</span>
          <WorkoutCodeChip code={liveWorkoutCode({ ...assignment, steps })} />
        </span>
        <span className="g-small g-muted break-words">{athleteName} · {statusLabel}</span>
      </div>
      {steps.length > 0 ? <StepsStructureBar steps={steps} height={24} /> : <p className="g-small g-muted m-0">{t('No steps yet')}</p>}
      <span className="g-num text-sm text-g-text-2">{totals || formatWorkoutMeta(steps)}</span>
      {notes ? <p className="g-small g-muted m-0 line-clamp-3 break-words">{notes}</p> : null}
    </div>
  );
}
