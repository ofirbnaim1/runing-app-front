import type { WeekProposalSeason, WorkoutStep } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { easy, m, measured, recovery, repeat, s } from '../planning/workout-catalog.ts';
import { liveWorkoutCode, normalizeWorkoutType } from '../planning/workout-code.ts';
import { LADDER_STEPS, ladderStepText, minutesText, phaseLabel as seasonPhaseLabel } from '../../utils/seasonPlan.ts';
import { addDays, dayIndex, type QualityCustom } from './week-autofill.ts';

// A season plan for a goal with no race (the walk-run ladder, sketch P1sSCTmG…): the week is its sessions only,
// in minutes. In the ladder every step has three sessions: a regular one, a variety one (a pyramid in steps 4–9)
// and a long one (from step 3). After the ladder: easy runs non-stop and the long run, by the plan's minutes.
// Every session opens with 3 minutes of brisk walking, not counted in the minutes. Pure and tested.

export type LadderSessionKind = 'regular' | 'variety' | 'long';

export type LadderSession = { kind: LadderSessionKind; custom: QualityCustom; minutes: number; why: string };

const WARMUP_WALK_MINUTES = 3;

/** Steps 4–9: the run segments of the variety session, a walk of the step's length after each one. */
export const LADDER_PYRAMIDS: Readonly<Record<number, readonly number[]>> = {
  4: [1, 1.5, 2, 1.5, 1, 1, 1.5, 2, 1.5, 1],
  5: [1, 2, 3, 2, 1, 2, 3, 2],
  6: [2, 3, 4, 4, 4, 3, 2],
  7: [3, 4, 5, 5, 4, 3],
  8: [3, 5, 8, 5, 3],
  9: [6, 12, 6],
};

/** The long session of a step: whole reps of the step, plus a short run at the end when there are few of them. */
const LADDER_LONG: Readonly<Record<number, { reps: number; then?: number }>> = {
  3: { reps: 11 }, 4: { reps: 10 }, 5: { reps: 7 }, 6: { reps: 7 }, 7: { reps: 6 }, 8: { reps: 3, then: 6 }, 9: { reps: 2, then: 6 },
};
/** Steps 10–12: run, walk a minute, run. */
const LADDER_LONG_SPLIT: Readonly<Record<number, [number, number]>> = { 10: [16, 16], 11: [22, 12], 12: [30, 6] };

const sec = (minutes: number) => Math.round(minutes * 60);
const runFor = (minutes: number) => easy(s(sec(minutes)));
const walkFor = (minutes: number) => recovery(`w${sec(minutes)}`)!;
const warmup = () => measured('warmup', m(WARMUP_WALK_MINUTES), 'walk');

function session(kind: LadderSessionKind, name: string, steps: WorkoutStep[], why: string, type = 'runwalk'): LadderSession {
  const minutes = Math.round(steps.slice(1).reduce((sum, step) => sum + stepMinutes(step), 0) * 10) / 10;
  return { kind, minutes, why, custom: { name, code: liveWorkoutCode({ workoutType: type, steps, name }), steps } };
}

function stepMinutes(step: WorkoutStep): number {
  if (step.stepType === 'repeat') return (step.repeatCount ?? 1) * (step.children ?? []).reduce((sum, child) => sum + stepMinutes(child), 0);
  const value = Number(step.durationValue) || 0;
  return step.durationUnit === 'minutes' ? value : value / 60;
}

/** The regular session of a step: the step's reps, or run-walk-run from step 10. */
export function ladderRegular(step: number): LadderSession | null {
  const row = LADDER_STEPS.find((item) => item.step === step);
  if (!row) return null;
  const main = row.walk === 0
    ? [runFor(row.run)]
    : row.reps === 1
      ? [runFor(row.run), walkFor(row.walk), runFor(row.regular - row.run - row.walk)]
      : [repeat(row.reps, [runFor(row.run), walkFor(row.walk)])];
  return session('regular', ladderStepText(step), [warmup(), ...main], t('Ladder step {step}: the regular session', { step }));
}

/** The variety session: a pyramid no harder than the step in steps 4–9, the regular session otherwise. */
export function ladderVariety(step: number): LadderSession | null {
  const row = LADDER_STEPS.find((item) => item.step === step);
  const pyramid = LADDER_PYRAMIDS[step];
  if (!row || !pyramid) {
    const regular = ladderRegular(step);
    return regular && { ...regular, kind: 'variety', why: t('Ladder step {step}: the regular session again', { step }) };
  }
  const main = pyramid.flatMap((run) => [runFor(run), walkFor(row.walk)]);
  const name = t('Pyramid {segments}', { segments: pyramid.map((run) => String(run)).join('-') });
  return session('variety', name, [warmup(), ...main], t('Ladder step {step}: a pyramid, the same load in another shape', { step }));
}

/** The long session: 17–25% more than the regular one, from step 3; before it, the regular session. */
export function ladderLong(step: number): LadderSession | null {
  const row = LADDER_STEPS.find((item) => item.step === step);
  if (!row) return null;
  const reps = LADDER_LONG[step];
  const split = LADDER_LONG_SPLIT[step];
  if (!reps && !split) {
    const regular = ladderRegular(step);
    return regular && { ...regular, kind: 'long', why: t('Ladder step {step}: no long session yet', { step }) };
  }
  const main = split
    ? [runFor(split[0]), walkFor(1), runFor(split[1])]
    : [repeat(reps!.reps, [runFor(row.run), walkFor(row.walk)]), ...(reps!.then ? [runFor(reps!.then)] : [])];
  const minutes = main.reduce((sum, item) => sum + stepMinutes(item), 0);
  return session('long', t('Long session · {minutes}', { minutes: minutesText(minutes) }), [warmup(), ...main], t('Ladder step {step}: the long session, {minutes}', { step, minutes: minutesText(minutes) }));
}

/** After the ladder: an easy run non-stop of `minutes`. */
export function nonStopRun(minutes: number, long: boolean): LadderSession {
  // An easy or long run is named by its code, as in the library ("EASY·…", "LONG·…"), never a Hebrew name (owner 2026-12-02).
  const built = session(long ? 'long' : 'regular', '', [warmup(), runFor(minutes)], long
    ? t('Long session {minutes} from the season plan', { minutes: minutesText(minutes) })
    : t('Easy run {minutes} non-stop, from the season plan', { minutes: minutesText(minutes) }), long ? 'long' : 'easy');
  return { ...built, custom: { ...built.custom, name: built.custom.code } };
}

/** The week's sessions in order, the long one last; the weakest ones go first when the week is lighter. */
export function ladderWeekSessions(season: Pick<WeekProposalSeason, 'ladderStep' | 'sessions' | 'sessionMinutes' | 'longMinutes'>, light = false): LadderSession[] {
  const count = Math.min(4, Math.max(2, season.sessions ?? 3));
  if (season.ladderStep != null) {
    const step = season.ladderStep;
    const kinds: LadderSessionKind[] = count === 2 ? ['regular', 'variety'] : count === 3 ? ['regular', 'variety', 'long'] : ['regular', 'variety', 'regular', 'long'];
    // A session that falls away: the long one first, the regular one last.
    const kept = light && kinds.includes('long') ? kinds.filter((kind) => kind !== 'long') : kinds;
    return kept.map((kind) => (kind === 'regular' ? ladderRegular(step) : kind === 'variety' ? ladderVariety(step) : ladderLong(step))).filter((item): item is LadderSession => item != null);
  }
  const easyMinutes = season.sessionMinutes ?? 30;
  const longMinutes = !light && season.longMinutes != null && season.longMinutes > easyMinutes ? season.longMinutes : null;
  const easies = Array.from({ length: longMinutes ? count - 1 : count }, () => nonStopRun(easyMinutes, false));
  return longMinutes ? [...easies, nonStopRun(longMinutes, true)] : easies;
}

/** Preferred days per session count (0 = Sunday): a rest day between every two, the long one at the end of the week. */
const LADDER_DAYS: Readonly<Record<number, readonly number[]>> = { 2: [1, 4], 3: [1, 3, 6], 4: [0, 2, 4, 6] };

/**
 * The days of the week's sessions: the preferred days when free, else the nearest free day that keeps a rest day
 * from every other session and from the coach's own sessions. Fewer days when the week has no room.
 */
export function ladderDates(input: { weekStart: string; free: readonly string[]; hardDates: ReadonlySet<string>; count: number }): string[] {
  const wanted = LADDER_DAYS[input.count] ?? LADDER_DAYS[3];
  const picked: string[] = [];
  const clear = (date: string) => [addDays(date, -1), date, addDays(date, 1)].every((day) => !input.hardDates.has(day) && !picked.includes(day));
  for (const day of wanted) {
    const target = addDays(input.weekStart, day);
    const date = input.free.includes(target) && clear(target)
      ? target
      : [...input.free].filter(clear).sort((a, b) => Math.abs(dayIndex(a) - day) - Math.abs(dayIndex(b) - day) || a.localeCompare(b))[0];
    if (date) picked.push(date);
  }
  return picked.sort();
}

/** The "why" lines of a ladder week. */
export function ladderWhyLines(season: WeekProposalSeason, sessions: readonly LadderSession[], mode: string): string[] {
  const lines = [t('{phase}: week {n} of {total} in the season plan', { phase: seasonPhaseLabel(season.phase as never), n: season.weekNumber, total: season.totalWeeks })];
  if (season.ladderStep != null) lines.push(t('Step {step}: {text}', { step: season.ladderStep, text: ladderStepText(season.ladderStep) }));
  const minutes = Math.round(sessions.reduce((sum, item) => sum + item.minutes, 0) * 10) / 10;
  lines.push(t('{minutes} in {count} sessions, a rest day between every two', { minutes: minutesText(minutes), count: sessions.length }));
  if (season.repeat) lines.push(t('The coach repeats the week before'));
  if (mode === 'light') lines.push(t('A light week, as you chose: no long session'));
  return lines;
}

/** The template a ladder session is assigned from: a run-walk one for the ladder, an easy one after it. */
export function ladderTemplateId<T extends { templateId: string; workoutType: string; runwalkStep?: number }>(templates: readonly T[], kind: 'runwalk' | 'easy' | 'long'): string | null {
  const ladder = templates.filter((item) => item.runwalkStep != null).sort((a, b) => a.runwalkStep! - b.runwalkStep!);
  if (kind === 'runwalk') return ladder[0]?.templateId ?? templates.find((item) => normalizeWorkoutType(item.workoutType) === 'runwalk')?.templateId ?? null;
  return templates.find((item) => normalizeWorkoutType(item.workoutType) === kind)?.templateId ?? ladder[0]?.templateId ?? null;
}
