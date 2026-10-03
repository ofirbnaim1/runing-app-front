import type { WorkoutStep } from '../../api/planning-contracts';
import { calculateRunAveragePace } from './run-average-pace';
import { formatPace } from './workout-step-utils';

export function RunAveragePace({ steps, base10kPaceSeconds = null }: {
  steps: WorkoutStep[];
  base10kPaceSeconds?: number | null;
}) {
  const pace = calculateRunAveragePace(steps, { base10kPaceSeconds });
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1 text-xs text-zinc-400" data-testid="run-average-pace">
      <span>Average Run pace:</span>
      <span className="whitespace-nowrap tabular-nums text-zinc-200">{pace === null ? '—' : formatPace(pace)}</span>
    </span>
  );
}
