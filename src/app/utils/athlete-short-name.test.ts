import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import { classifyWorkoutKind } from './workoutKinds.ts';
import { builderValueFromAssignment, isAthleteShortName } from '../components/planning/workout-builder-state.ts';
import type { AssignedWorkout } from '../api/planning-contracts.ts';

// 2026-12-15: the server names an assignment with a short name (INTV·6×800@T·~13.9K) and keeps the full code on `code`.
// These are the places in the client that read an assignment's name.

test('a short name is told apart from a full code, a free name and an old assignment', () => {
  assert.equal(isAthleteShortName('INTV·6×800@T·~13.9K', 'INTV·6×(800@T+2m)'), true);
  assert.equal(isAthleteShortName('FRTK·8.5K@T→10K·~18.5K', 'FRTK·5×(1K@T›600@T)/5m›4×(30s@10K/1m)'), true);
  // Before the short name the two were the same text.
  assert.equal(isAthleteShortName('INTV·6×(800@T+2m)', 'INTV·6×(800@T+2m)'), false);
  assert.equal(isAthleteShortName('ריצה קלה 8 ק"מ', 'EASY·8K'), false);
  assert.equal(isAthleteShortName('INTV·6×800@T', ''), false);
  assert.equal(isAthleteShortName(null, undefined), false);
});

test('editing an assignment starts from its full code, not from the short name', () => {
  const rep = {
    stepKey: 'r', stepType: 'repeat', repeatCount: 6, durationKind: 'repeat', durationUnit: 'repeat', plannedNotes: '',
    children: [
      { stepKey: 'a', stepType: 'run', durationKind: 'distance', durationValue: 800, durationUnit: 'meters', plannedNotes: 'vdot_threshold', children: [] },
      { stepKey: 'b', stepType: 'recover', durationKind: 'time', durationValue: 2, durationUnit: 'minutes', plannedNotes: 'easy', children: [] },
    ],
  };
  const assignment = {
    assignedWorkoutId: 'a1', name: 'INTV·6×800@T·~13.9K', code: 'INTV·6×(800@T+2m)', workoutType: 'intervals', notes: '', description: '',
    resolvedSteps: [rep],
  } as unknown as AssignedWorkout;
  assert.equal(builderValueFromAssignment(assignment).name, 'INTV·6×(800@T+2m)');
  // A name the coach typed stays as it is.
  assert.equal(builderValueFromAssignment({ ...assignment, name: 'Track Tue' } as AssignedWorkout).name, 'Track Tue');
});

test('a workout code is classified by its prefix, in its full and in its short form', () => {
  setLang('he');
  // Before: TMPO·5×3K@HM read as "intervals" (digits × digits) and TMPO·5×(3K@HM+1mS) as "other".
  assert.equal(classifyWorkoutKind('TMPO·5×3K@HM·~19.6K'), 'threshold');
  assert.equal(classifyWorkoutKind('TMPO·5×(3K@HM+1mS)·~19.6KM'), 'threshold');
  assert.equal(classifyWorkoutKind('INTV·6×800@T·~13.9K'), 'intervals');
  assert.equal(classifyWorkoutKind('FRTK·42m@HM→I·~18.6K'), 'intervals');
  assert.equal(classifyWorkoutKind('HILL·6×45s›6×30s·~11.1K'), 'intervals');
  assert.equal(classifyWorkoutKind('PROG·10K@HM→T·~15.5K'), 'threshold');
  assert.equal(classifyWorkoutKind('LONG·15K›5K@M'), 'long');
  assert.equal(classifyWorkoutKind('EASY·5K+4 strides·~6.1K'), 'easy');
  assert.equal(classifyWorkoutKind('RNWK·3×(15m›30sW)·~7.5K'), 'easy');
  setLang('en');
});

test('the coach inbox line drops the short name\'s total, never the run itself', async () => {
  const { describeAttentionWorkouts } = await import('./coachInbox.ts');
  const now = new Date(2026, 11, 15, 9, 0);
  setLang('he');
  const line = (name: string) => describeAttentionWorkouts('missed_key_session', { workouts: [{ date: '2026-12-14', name }] }, now);
  assert.equal(line('INTV·6×800@T·~13.9K'), 'אתמול · INTV·6×800@T');
  assert.equal(line('TMPO·5×(4K@M›1K@HM)·34K'), 'אתמול · TMPO·5×(4K@M›1K@HM)');
  assert.equal(line('INTV·10×1.6K@T→10K·20K+'), 'אתמול · INTV·10×1.6K@T→10K');
  assert.equal(line('EASY·10K'), 'אתמול · EASY·10K');
  assert.equal(line('LONG·15K›5K@M'), 'אתמול · LONG·15K›5K@M');
  setLang('en');
});
