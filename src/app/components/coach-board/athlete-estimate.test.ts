import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthletePaceAnchors, WorkoutStep } from '../../api/planning-contracts.ts';
import { athletesKmText, estimateWorkoutForAthlete, feelWordOf, resolveTargetPace, runsByFeel, splitWorkoutParts, valueRange } from './athlete-estimate.ts';

// Paces in the shape of the server's paceAnchors (around VDOT 50).
const vdot50: AthletePaceAnchors = {
  vdot: 50, isProvisional: false, easy: 325, easyFast: 292, marathon: 257, half: 260, tenK: 248, fiveK: 240,
  threshold: 244, interval: 224, repetition: 208,
};
const context = { anchors: vdot50, thresholdPaceSeconds: 250 };

let counter = 0;
function step(overrides: Partial<WorkoutStep>): WorkoutStep {
  counter += 1;
  return {
    stepKey: `s${counter}`, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1,
    durationUnit: 'km', plannedNotes: '', repeatCount: null, children: [], ...overrides,
  };
}

test('targets resolve like the server: Daniels anchors with offsets, threshold-relative, effort words, walk', () => {
  assert.equal(resolveTargetPace('vdot_marathon', context), 257);
  assert.equal(resolveTargetPace('vdot_marathon+10s', context), 267);
  assert.equal(resolveTargetPace('vdot_10k-15s', context), 233);
  assert.equal(resolveTargetPace('vdot_5k', context), 240);
  assert.equal(resolveTargetPace('4:30', context), 270);
  assert.equal(resolveTargetPace('pace -10s', context), 240);
  assert.equal(resolveTargetPace('10% easier', context), 275);
  assert.equal(resolveTargetPace('pace intensity 50%', context), 500);
  assert.equal(resolveTargetPace('easy', context), 325);
  assert.equal(resolveTargetPace('medium', context), 257);
  assert.equal(resolveTargetPace('fast', context), 244);
  assert.equal(resolveTargetPace('walk', { anchors: null }), 600);
  assert.equal(resolveTargetPace('hr 150 bpm', context), null);
  assert.equal(resolveTargetPace('vdot_threshold', { anchors: null }), null);
  // Below VDOT 30 there is no E column: easy is T × 1.25, vdot_easy stays unresolved.
  const low = { anchors: { ...vdot50, easy: null, threshold: 400 } };
  assert.equal(resolveTargetPace('easy', low), 500);
  assert.equal(resolveTargetPace('vdot_easy', low), null);
});

test('an interval session: totals, warm-up / main / cool-down and the pace of the running in the main part', () => {
  const steps = [
    step({ stepType: 'warmup', durationKind: 'time', durationValue: 15, durationUnit: 'minutes', plannedNotes: 'vdot_easy' }),
    step({
      stepType: 'repeat', repeatCount: 5, durationKind: '', durationValue: null, durationUnit: '',
      children: [
        step({ durationKind: 'distance', durationValue: 1500, durationUnit: 'meters', plannedNotes: 'vdot_threshold' }),
        step({ stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds', plannedNotes: 'walk' }),
      ],
    }),
    step({ stepType: 'cooldown', durationKind: 'distance', durationValue: 2, durationUnit: 'km', plannedNotes: 'easy' }),
  ];
  const estimate = estimateWorkoutForAthlete(steps, context);
  assert.equal(estimate.status, 'complete');
  // Warm-up 900 s / 2769 m; set 5 × (1500 m in 366 s + 90 s / 150 m); cool-down 2000 m in 650 s.
  assert.equal(estimate.parts.warmup?.meters, 2769);
  assert.equal(estimate.parts.main?.meters, 8250);
  assert.equal(estimate.parts.main?.seconds, 2280);
  assert.equal(estimate.parts.main?.avgPace, 244);
  // The work alone: 5 × 1500 m, the walks left out.
  assert.equal(estimate.parts.main?.workMeters, 7500);
  assert.equal(estimate.parts.cooldown?.seconds, 650);
  assert.equal(estimate.meters, 2769 + 8250 + 2000);
  assert.equal(estimate.seconds, 900 + 2280 + 650);
  assert.equal(estimate.avgPace, Math.round(((900 + 2280 + 650) / (2769 + 8250 + 2000)) * 1000));
});

test('without the athlete paces the estimate is partial and has no average pace', () => {
  const steps = [step({ durationKind: 'time', durationValue: 40, durationUnit: 'minutes', plannedNotes: 'vdot_marathon' })];
  const estimate = estimateWorkoutForAthlete(steps, { anchors: null });
  assert.equal(estimate.status, 'partial');
  assert.equal(estimate.seconds, 2400);
  assert.equal(estimate.meters, 0);
  assert.equal(estimate.avgPace, null);
  assert.equal(estimate.parts.main?.avgPace, null);
  assert.equal(estimateWorkoutForAthlete([], context).status, 'unavailable');
});

test('a run without warm-up or cool-down is all main part', () => {
  const steps = [step({ durationValue: 10, plannedNotes: 'vdot_easy' })];
  const parts = splitWorkoutParts(steps);
  assert.equal(parts.main.length, 1);
  assert.equal(parts.warmup.length + parts.cooldown.length, 0);
  assert.deepEqual(valueRange([300, null, 280, 310]), { low: 280, high: 310 });
  assert.equal(valueRange([null]), null);
});

test('feel words: easy/medium/fast/walk/by feel are shown as words, paces are not', () => {
  assert.equal(feelWordOf('fast'), 'fast');
  assert.equal(feelWordOf('med'), 'medium');
  assert.equal(feelWordOf('לפי תחושה'), 'feel');
  assert.equal(feelWordOf('vdot_threshold'), null);
  assert.equal(feelWordOf('4:05'), null);
  assert.equal(feelWordOf(''), null);
});

test('a workout with a step by feel has estimated totals; an easy jog recovery or a walk does not count', () => {
  const leaf = (stepType: string, plannedNotes: string) => ({ stepKey: stepType, stepType, advancementType: 'automatic', durationKind: 'time', durationValue: 60, durationUnit: 'seconds', plannedNotes, repeatCount: null, children: [] }) as WorkoutStep;
  assert.equal(runsByFeel([{ ...leaf('repeat', ''), repeatCount: 5, children: [leaf('run', 'fast'), leaf('recover', '')] }]), true);
  assert.equal(runsByFeel([leaf('run', 'vdot_threshold'), leaf('recover', 'medium')]), true);
  assert.equal(runsByFeel([leaf('run', 'vdot_threshold'), leaf('recover', 'easy'), leaf('recover', 'walk')]), false);
});

test('a jog recovery with no target counts at the easy pace, as on the server', () => {
  const jog = step({ stepType: 'recovery', durationKind: 'time', durationValue: 3, durationUnit: 'minutes' });
  const seq = step({ stepType: 'repeat', durationKind: 'open', repeatCount: 3, children: [step({ durationValue: 2, plannedNotes: 'vdot_threshold' }), jog] });
  const estimate = estimateWorkoutForAthlete([seq], context);
  // 3 × (2 km + 180 s at 5:25 ≈ 554 m)
  assert.equal(estimate.meters, 3 * (2000 + 554));
  const hr = estimateWorkoutForAthlete([step({ durationKind: 'time', durationValue: 600, durationUnit: 'seconds', plannedNotes: '70% hr' })], context);
  assert.equal(hr.meters, 0);
});

// Owner 2026-12-15: a 20 km interval session read "about 54 minutes": the 400 m jogs had a distance and no pace, and
// the open warm-up and cool-down had nothing. Same rules as the server's PlannedEstimateService.
test('a distance jog is timed at the easy pace; an open warm-up and cool-down add 20 and 10 minutes at the easy pace', () => {
  const set = step({ stepType: 'repeat', durationKind: 'open', repeatCount: 2, children: [
    step({ durationValue: 1, plannedNotes: 'vdot_threshold' }),
    step({ stepType: 'recover', durationValue: 400, durationUnit: 'meters' }),
  ] });
  // 2 × (1 km at 4:04 = 244 s, 400 m at 5:25 = 130 s)
  const main = estimateWorkoutForAthlete([set], context);
  assert.equal(main.seconds, 2 * (244 + 130));
  assert.equal(main.meters, 2800);
  const open = { advancementType: 'lap_button_press', durationKind: 'time', durationValue: null, durationUnit: '' } as Partial<WorkoutStep>;
  const whole = estimateWorkoutForAthlete([step({ stepType: 'warmup', ...open }), set, step({ stepType: 'cooldown', ...open })], context);
  assert.equal(whole.seconds, 1200 + 2 * (244 + 130) + 600);
  // 20 and 10 minutes at 5:25 = 3692 m and 1846 m.
  assert.equal(whole.meters, 3692 + 2800 + 1846, 'the open ends add their kilometres at the easy pace');
  // An open step inside the main part has no standard length: it stays out.
  const openRun = estimateWorkoutForAthlete([set, step({ ...open })], context);
  assert.equal(openRun.seconds, 2 * (244 + 130));
  assert.equal(openRun.meters, 2800);
});

// Owner 2026-12-18: LONG·11×(9m@3:40+1m@3:30) read "כל האימון 30.2 ק"מ · 4:39 · 2:20:00" — 30 minutes of open
// warm-up and cool-down with no kilometres in the average.
test('the whole workout of a long run with an open warm-up and cool-down averages over their kilometres too', () => {
  const open = { advancementType: 'lap_button_press', durationKind: 'time', durationValue: null, durationUnit: '', plannedNotes: 'vdot_easy' } as Partial<WorkoutStep>;
  const set = step({ stepType: 'repeat', durationKind: 'open', repeatCount: 11, children: [
    step({ durationKind: 'time', durationValue: 9, durationUnit: 'minutes', plannedNotes: '3:40' }),
    step({ stepType: 'recover', durationKind: 'time', durationValue: 1, durationUnit: 'minutes', plannedNotes: '3:30' }),
  ] });
  const whole = estimateWorkoutForAthlete([step({ stepType: 'warmup', ...open }), set, step({ stepType: 'cooldown', ...open })], context);
  assert.equal(whole.seconds, 8400);
  assert.equal(whole.meters, 3692 + 30151 + 1846);
  const average = Math.round((whole.seconds! / whole.meters!) * 1000);
  assert.ok(average < 240, `the average is near the main part's 3:40, not 4:39 (got ${average})`);
  assert.equal(whole.status, 'partial', 'still an estimate');
});

// Owner 2026-12-25: the proposed LONG·6×(1K@M+1K@E)·22.0KM read "כל האימון 22.0 ק"מ · 1:06 · 24:12" — the 16 easy km
// at "hr easy" counted in the distance but not in the time, so the time was the six M reps alone.
test('a long run at easy heart rate counts the easy kilometres in the time too, at the easy pace', () => {
  const easyHr = { durationKind: 'distance', durationUnit: 'km', plannedNotes: 'hr easy' } as Partial<WorkoutStep>;
  const set = step({ stepType: 'repeat', durationKind: 'open', repeatCount: 6, children: [
    step({ durationValue: 1, plannedNotes: 'vdot_marathon' }),
    step({ durationValue: 1, ...easyHr }),
  ] });
  const whole = estimateWorkoutForAthlete([step({ durationValue: 10, ...easyHr }), set], context);
  assert.equal(whole.meters, 22000);
  assert.equal(whole.seconds, 16 * 325 + 6 * 257);
  const average = Math.round((whole.seconds! / whole.meters!) * 1000);
  assert.ok(average > 257 && average < 325, `the average sits between M and easy (got ${average})`);
  assert.equal(whole.status, 'complete');
  // The heart-rate step shows no pace: its target stays heart rate.
  assert.equal(estimateWorkoutForAthlete([step({ durationValue: 10, ...easyHr })], context).parts.main?.seconds, 3250);
  // A timed "hr easy" step adds its kilometres at the easy pace (20m at 5:25 = 3.69 km).
  assert.equal(estimateWorkoutForAthlete([step({ durationKind: 'time', durationValue: 20, durationUnit: 'minutes', plannedNotes: 'hr easy' })], context).meters, 3692);
});

test('the Library km for a group: one number when all run the same, else slowest to fastest; no paces are left out', () => {
  // 60′ easy: VDOT 50 runs 11.1 km at 5:25, a slower athlete 9.0 km at 6:40.
  const timed = [step({ durationKind: 'time', durationValue: 60, durationUnit: 'minutes', plannedNotes: 'vdot_easy' })];
  const slow = { anchors: { ...vdot50, easy: 400 } };
  assert.equal(athletesKmText(timed, [context]), '11.1');
  assert.equal(athletesKmText(timed, [context, slow, { anchors: null }]), '9.0–11.1');
  // An all-distance workout is the same for everyone.
  assert.equal(athletesKmText([step({ durationValue: 10, plannedNotes: 'vdot_easy' })], [context, slow]), '10.0');
  assert.equal(athletesKmText(timed, [{ anchors: null }]), '');
  assert.equal(athletesKmText(timed, []), '');
});
