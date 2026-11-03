import type { WorkoutDetailsDto, WorkoutStepGroupDto } from '../../api/contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { blockDirection, buildStepBlocks, type StepBlock } from '../../utils/plannedVsActualSummary.ts';
import { floatName } from '../workouts/review/segment-ladder-filters.ts';
import { indexComplianceSteps } from '../../utils/workoutCompliance.ts';

// The fit lens on a workout already run: the actual pace of every step from the laps, coloured against its
// target the way the run's review colours it (in range, faster, slower).

export type ActualLensCell = { pace: number | null; seconds: number | null; meters: number | null; tone: 'good' | 'fast' | 'slow' | null };

function meaningful(group: WorkoutStepGroupDto): boolean {
  return Boolean(group.hasActualData || group.plannedDistanceKm > 0 || group.plannedTimeSeconds > 0 || group.plannedNotes?.trim());
}

function label(block: StepBlock): string {
  if (block.kind === 'warmup') return t('Warm-up');
  if (block.kind === 'cooldown') return t('Cool-down');
  if (block.kind === 'recovery') return block.floatFeel ? floatName(block.floatFeel) : t('Rest');
  return block.repNumber != null ? t('Rep {n}', { n: block.repNumber }) : t('Run');
}

function tone(block: StepBlock): ActualLensCell['tone'] {
  if (block.status === 'in_range') return 'good';
  return blockDirection(block);
}

export function actualLens(details: Pick<WorkoutDetailsDto, 'plannedVsActual' | 'compliance'> | null | undefined): { columns: string[]; cells: ActualLensCell[] } | null {
  const groups = (details?.plannedVsActual?.groups ?? []).filter(meaningful);
  if (groups.length === 0 || !groups.some((group) => group.hasActualData)) return null;
  const blocks = buildStepBlocks(groups, indexComplianceSteps(details?.compliance?.steps));
  return {
    columns: blocks.map(label),
    cells: blocks.map((block) => ({
      pace: block.actualPaceSeconds,
      seconds: block.actualTimeSeconds,
      meters: block.actualDistanceKm != null ? block.actualDistanceKm * 1000 : null,
      tone: block.status === 'not_run' || block.status === 'none' ? null : tone(block),
    })),
  };
}

// The run itself on the workout card: the day it was run (it may differ from the planned day), its distance, time and
// average pace.
export type BoardRunSummary = { date: string; km: number | null; seconds: number | null; pace: number | null };

export function runSummary(
  details: Pick<WorkoutDetailsDto, 'localDate' | 'activityDate' | 'date' | 'totalDistanceKm' | 'totalTimeSeconds'> | null | undefined,
): BoardRunSummary | null {
  if (!details) return null;
  const date = (details.localDate || details.activityDate || details.date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const km = details.totalDistanceKm > 0 ? details.totalDistanceKm : null;
  const seconds = details.totalTimeSeconds > 0 ? details.totalTimeSeconds : null;
  return { date, km, seconds, pace: km != null && seconds != null ? seconds / km : null };
}
