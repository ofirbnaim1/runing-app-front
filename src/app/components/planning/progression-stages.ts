// "בנה שלבים": a progression as N stages, each a length (time or distance) at an anchor or a typed pace, slowest first
// or in any order the coach drags. The steps are the catalog's (one run step per stage between the warm-up with Strides
// and the cool-down, like every quality workout), so a saved one lands in the progression family. Pure, no React.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import {
  ANCHOR_NOTES,
  OTHER_PACE,
  OTHER_RUN_METERS,
  OTHER_REP_SECONDS,
  a,
  axis,
  d,
  m,
  run,
  tokenKind,
  tokenNumber,
  tokenSeconds,
  wrapWorkout,
  type CatalogAxis,
  type CatalogCell,
  type CatalogForm,
  type ParamToken,
  type Pace,
} from './workout-catalog.ts';
import { generateWorkoutCode, nominalWorkoutKm } from './workout-code.ts';

export type ProgressionStage = { length: ParamToken; pace: Pace };

export const STAGE_LIMIT = 12;
export const STAGE_MINUTES = [3, 5, 8, 10, 12, 15, 20];
export const STAGE_KM = [1, 2, 3, 4, 5, 6];
/** The anchors a stage picks from, slowest first (I is 5K's neighbour; R is not a progression pace). */
export const STAGE_ANCHORS = ['E', 'M', 'HM', 'T', '10K', '5K', 'I'] as const;

export const stageLengthAxis = (kind: 'time' | 'distance'): CatalogAxis => (kind === 'time'
  ? axis('length', 'Length', 'time', STAGE_MINUTES.map(m), { min: 60, max: OTHER_REP_SECONDS.max })
  : axis('length', 'Length', 'distance', STAGE_KM.map((km) => d(km * 1000)), { min: 200, max: OTHER_RUN_METERS.max }));
export const stageAnchorAxis = (): CatalogAxis => axis('pace', 'Pace', 'anchor', STAGE_ANCHORS.map((anchor) => a(anchor)), OTHER_PACE);

/** The sketch the editor opens with when no cell is chosen: E › M › T. */
export function defaultStages(): ProgressionStage[] {
  return [{ length: m(20), pace: 'E' }, { length: m(15), pace: 'M' }, { length: m(10), pace: 'T' }];
}

export const paceOfToken = (token: ParamToken): Pace => (token.startsWith('a') ? token.slice(1) : token) as Pace;
export const tokenOfPace = (pace: Pace): ParamToken => (pace.startsWith('p') ? pace : a(pace as never));

const NOTE_PACES = new Map(Object.entries(ANCHOR_NOTES).map(([anchor, notes]) => [notes, anchor as Pace]));
const CLOCK = /^(\d{1,2}):(\d{2})/;

function stepToken(step: WorkoutStep): ParamToken | null {
  const value = Number(step.durationValue);
  if (!(value > 0)) return null;
  switch (step.durationUnit) {
    case 'km': return d(Math.round(value * 1000));
    case 'meters': return d(Math.round(value));
    case 'minutes': return `t${Math.round(value * 60)}`;
    case 'seconds': return `t${Math.round(value)}`;
    default: return null;
  }
}

function stepPace(step: WorkoutStep): Pace | null {
  const notes = (step.plannedNotes ?? '').trim();
  const known = NOTE_PACES.get(notes);
  if (known && known !== 'feel') return known;
  const clock = CLOCK.exec(notes);
  return clock ? `p${Number(clock[1]) * 60 + Number(clock[2])}` : null;
}

/**
 * The stages of a saved or catalog progression: its run steps between the warm-up and the cool-down, when every one
 * is a single measured stage (null for reps, recoveries or repeats, which the editor cannot show).
 */
export function stagesFromSteps(steps: ReadonlyArray<WorkoutStep> | null | undefined): ProgressionStage[] | null {
  const main = (steps ?? []).filter((step) => step.stepType !== 'warmup' && step.stepType !== 'cooldown');
  // The Strides after the warm-up are a repeat of their own; they come back with the warm-up.
  const body = steps?.[0]?.stepType === 'warmup' && main[0]?.stepType === 'repeat' ? main.slice(1) : main;
  if (body.length < 2 || body.length > STAGE_LIMIT) return null;
  const stages = body.map((step) => {
    if (step.stepType !== 'run' && step.stepType !== 'active') return null;
    const length = stepToken(step);
    const pace = stepPace(step);
    return length && pace ? { length, pace } : null;
  });
  return stages.every(Boolean) ? (stages as ProgressionStage[]) : null;
}

const STAGE_FORM = { type: 'progression' } as CatalogForm;

/** The workout's steps: one run per stage, wrapped like the catalog's progressions. */
export function stagesToSteps(stages: ReadonlyArray<ProgressionStage>): WorkoutStep[] {
  return wrapWorkout(STAGE_FORM, {}, stages.map((stage) => run(stage.length, stage.pace)));
}

export function stagesCode(stages: ReadonlyArray<ProgressionStage>): string {
  return generateWorkoutCode('progression', stagesToSteps(stages));
}

/** The stages as a cell of the progression family, so the flow saves and assigns it like any matrix cell. */
export function stagesCell(form: CatalogForm, stages: ReadonlyArray<ProgressionStage>): CatalogCell {
  const steps = stagesToSteps(stages);
  const code = generateWorkoutCode('progression', steps);
  return {
    form,
    params: {},
    steps,
    code,
    km: nominalWorkoutKm(steps),
    mainKm: nominalWorkoutKm(stages.map((stage) => run(stage.length, stage.pace))),
    cap: null,
    key: `stages:${code}`,
  };
}

/** Minutes of the main part and of the whole session at the nominal paces, and the km of the session. */
export function stagesSummary(stages: ReadonlyArray<ProgressionStage>) {
  const steps = stagesToSteps(stages);
  const mainSeconds = stages.reduce((sum, stage) => sum + tokenSeconds(stage.length, stage.pace), 0);
  const wrapped = steps.length > stages.length;
  // Warm-up 20′, 4 × (100 m + 60″) ≈ 5′, cool-down 10′.
  const totalSeconds = mainSeconds + (wrapped ? 35 * 60 : 0);
  return {
    mainMinutes: Math.round(mainSeconds / 60),
    totalMinutes: Math.round(totalSeconds / 60),
    km: nominalWorkoutKm(steps),
    wrapped,
  };
}

/** Each stage's height in the staircase, 0–1: its pace against the slowest and fastest stage. */
export function stairHeights(stages: ReadonlyArray<ProgressionStage>): number[] {
  const paces = stages.map((stage) => 1000 / Math.max(1, tokenSeconds(d(1000), stage.pace)));
  const low = Math.min(...paces);
  const high = Math.max(...paces);
  return paces.map((pace) => (high > low ? 0.25 + 0.75 * ((pace - low) / (high - low)) : 0.6));
}

export const isTimeStage = (stage: ProgressionStage) => tokenKind(stage.length) === 't';
export const stageSeconds = (stage: ProgressionStage) => (isTimeStage(stage) ? tokenNumber(stage.length) : tokenSeconds(stage.length, stage.pace));

/** Moves a stage from one place to another (drag or the ↑ ↓ buttons). */
export function moveStage<T>(list: ReadonlyArray<T>, from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** A new stage after the last one: the same length, a gear faster when there is one. */
export function nextStage(stages: ReadonlyArray<ProgressionStage>): ProgressionStage {
  const last = stages.at(-1) ?? { length: m(10), pace: 'E' as Pace };
  const at = STAGE_ANCHORS.indexOf(last.pace as (typeof STAGE_ANCHORS)[number]);
  const pace = at >= 0 && at < STAGE_ANCHORS.length - 1 ? STAGE_ANCHORS[at + 1] : last.pace;
  return { length: last.length, pace };
}
