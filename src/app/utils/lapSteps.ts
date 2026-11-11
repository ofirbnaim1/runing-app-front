// A structured workout run from the watch without a plan here (owner 2026-11-07, Krispel's 8-8-8 long run): Garmin
// cuts each step into 1 km laps, so the lap list reads 30 flat rows. Its laps carry the step they belong to, so the
// run is shown as its steps, like Garmin's intervals tab.
import type { WorkoutLapDto } from '../api/contracts';
import { t } from '../i18n/i18n.ts';
import { lapSeconds } from './lapTime.ts';

type StepType = 'warmup' | 'run' | 'recover' | 'rest' | 'cooldown';

/** A step of the run: its laps added up, under the first lap's index. */
export type LapStep = WorkoutLapDto & { label: string; laps: ReadonlyArray<WorkoutLapDto> };

const TYPE_BY_INTENSITY: Readonly<Record<string, StepType>> = { warmup: 'warmup', cooldown: 'cooldown', recovery: 'recover', rest: 'rest' };
const TYPE_LABELS: Readonly<Record<StepType, string>> = { warmup: 'Warm-up', run: 'Run', recover: 'Recovery', rest: 'Rest', cooldown: 'Cool-down' };

const typeOf = (lap: WorkoutLapDto): StepType => TYPE_BY_INTENSITY[lap.intensity?.trim().toLowerCase()] ?? 'run';

function addUp(laps: ReadonlyArray<WorkoutLapDto>, label: string): LapStep {
  const exactTimeSeconds = laps.reduce((sum, lap) => sum + lapSeconds(lap), 0);
  const timeSeconds = Math.round(exactTimeSeconds);
  const withHr = laps.filter((lap) => lap.avgHr > 0 && lap.timeSeconds > 0);
  const hrSeconds = withHr.reduce((sum, lap) => sum + lap.timeSeconds, 0);
  return {
    ...laps[0],
    label,
    laps,
    distanceKm: Math.round(laps.reduce((sum, lap) => sum + lap.distanceKm, 0) * 100) / 100,
    timeSeconds,
    exactTimeSeconds: laps.some((lap) => lap.exactTimeSeconds != null && lap.exactTimeSeconds > 0) ? exactTimeSeconds : null,
    time: '',
    // Empty: the pace is worked out from the step's own distance and time.
    avgPace: '',
    avgHr: hrSeconds > 0 ? Math.round(withHr.reduce((sum, lap) => sum + lap.avgHr * lap.timeSeconds, 0) / hrSeconds) : 0,
  };
}

/**
 * The run's steps, or null when it has none: a free run stays on one step however many laps were pressed.
 * Steps are the unbroken runs of laps with one step index and type, so a repeat (1, 2, 1, 2) keeps every pass.
 */
export function lapsByStep(laps: ReadonlyArray<WorkoutLapDto>): LapStep[] | null {
  if (laps.some((lap) => lap.workoutStepIndex == null)) return null;
  const groups: WorkoutLapDto[][] = [];
  for (const lap of laps) {
    const group = groups[groups.length - 1];
    const last = group?.[group.length - 1];
    if (last && last.workoutStepIndex === lap.workoutStepIndex && typeOf(last) === typeOf(lap)) group.push(lap);
    else groups.push([lap]);
  }
  if (groups.length < 2) return null;
  const runs = groups.filter((group) => typeOf(group[0]) === 'run').length;
  let run = 0;
  return groups.map((group) => {
    const type = typeOf(group[0]);
    if (type === 'run') run += 1;
    return addUp(group, type === 'run' && runs > 1 ? `${t('Run')} ${run}` : t(TYPE_LABELS[type]));
  });
}

/** Each step's grade %: its laps' grades weighted by distance, null when none has one. */
export function stepGrades(steps: ReadonlyArray<LapStep>, grades: ReadonlyMap<number, number | null> | undefined): Map<number, number | null> {
  return new Map(steps.map((step) => {
    const graded = step.laps.filter((lap) => grades?.get(lap.lapIndex) != null && lap.distanceKm > 0);
    const distance = graded.reduce((sum, lap) => sum + lap.distanceKm, 0);
    return [step.lapIndex, distance > 0 ? graded.reduce((sum, lap) => sum + grades!.get(lap.lapIndex)! * lap.distanceKm, 0) / distance : null];
  }));
}
