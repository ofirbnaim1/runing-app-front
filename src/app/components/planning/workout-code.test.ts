import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCodeDistance,
  formatCodeDuration,
  generateWorkoutCode,
  isWorkoutType,
  normalizeCodeText,
  inferWorkoutTypeFromName,
  workoutTypePrefix,
} from './workout-code.ts';
import type { WorkoutStep } from '../../api/planning-contracts.ts';

let counter = 0;
function step(overrides: Partial<WorkoutStep>): WorkoutStep {
  counter += 1;
  return {
    stepKey: `s${counter}`,
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'distance',
    durationValue: 1,
    durationUnit: 'km',
    plannedNotes: '',
    repeatCount: null,
    children: [],
    ...overrides,
  };
}

const km = (value: number, stepType = 'run') => step({ stepType, durationKind: 'distance', durationValue: value, durationUnit: 'km' });
const meters = (value: number, stepType = 'run') => step({ stepType, durationKind: 'distance', durationValue: value, durationUnit: 'meters' });
const minutes = (value: number, stepType = 'run') => step({ stepType, durationKind: 'time', durationValue: value, durationUnit: 'minutes' });
const seconds = (value: number, stepType = 'run') => step({ stepType, durationKind: 'time', durationValue: value, durationUnit: 'seconds' });
const repeat = (count: number, children: WorkoutStep[]) => step({ stepType: 'repeat', repeatCount: count, durationValue: null, durationKind: '', durationUnit: '', children });

test('prefixes follow the agreed convention', () => {
  assert.equal(workoutTypePrefix('easy'), 'EAS');
  assert.equal(workoutTypePrefix('threshold'), 'THR');
  assert.equal(workoutTypePrefix('intervals'), 'INT');
  assert.equal(workoutTypePrefix('progression'), 'PRG');
  assert.equal(workoutTypePrefix('long'), 'LNG');
  assert.equal(workoutTypePrefix('tempo'), 'TMP');
  assert.equal(workoutTypePrefix('hills'), 'HIL');
  assert.equal(workoutTypePrefix('race'), 'RAC');
  assert.equal(workoutTypePrefix('recovery'), 'REC');
  assert.equal(workoutTypePrefix('fartlek'), 'FRT');
  assert.equal(workoutTypePrefix('strides'), 'STR');
  assert.equal(workoutTypePrefix('test'), 'TST');
  assert.equal(workoutTypePrefix('other'), 'WRK');
  assert.equal(workoutTypePrefix(''), 'WRK');
  assert.equal(workoutTypePrefix('swimming'), 'WRK');
  assert.equal(isWorkoutType('hills'), true);
  assert.equal(isWorkoutType('nope'), false);
});

test('intervals: a distance repeat shows the whole repetition, recovery included, and no session total', () => {
  const steps = [km(1.2, 'warmup'), repeat(6, [meters(800), meters(200, 'recover')]), km(1, 'cooldown')];
  // 1.2 + 6 x (0.8 + 0.2) + 1 = 8.2 km
  assert.equal(generateWorkoutCode('intervals', steps), 'INT · 6×(800+200)');

  const exact = [km(1, 'warmup'), repeat(6, [meters(800), meters(200, 'recover')])];
  assert.equal(generateWorkoutCode('intervals', exact), 'INT · 6×(800+200)');
});

test('threshold and hills: time based reps show no total', () => {
  assert.equal(generateWorkoutCode('threshold', [minutes(15, 'warmup'), repeat(3, [minutes(10), minutes(2, 'recover')])]), 'THR · 3×10′');
  assert.equal(generateWorkoutCode('hills', [minutes(10, 'warmup'), repeat(8, [seconds(60), seconds(90, 'recover')])]), 'HIL · 8×60″');
});

test('reps over a kilometre are written in K and the timed recovery joins the repetition', () => {
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [km(2), minutes(2, 'recover')])]), 'INT · 3×(2K+2′)');
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [meters(1600), minutes(2, 'recover')])]), 'INT · 3×(1.6K+2′)');
  assert.equal(generateWorkoutCode('intervals', [repeat(4, [meters(400), meters(200)])]), 'INT · 4×(400+200) · 2.4K');
});

test('without a repeat block: total distance, else total time', () => {
  assert.equal(generateWorkoutCode('progression', [km(3), km(5), km(4)]), 'PRG · 12K');
  assert.equal(generateWorkoutCode('long', [km(18)]), 'LNG · 18K');
  assert.equal(generateWorkoutCode('easy', [minutes(45)]), 'EAS · 45′');
  assert.equal(generateWorkoutCode('easy', [km(8.5)]), 'EAS · 8.5K');
  assert.equal(generateWorkoutCode('tempo', [minutes(10, 'warmup'), minutes(20), minutes(10, 'cooldown')]), 'TMP · 40′');
});

test('nested repeats multiply the counts; the biggest block wins', () => {
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [repeat(4, [meters(400), meters(200, 'recover')]), minutes(3, 'recover')])]), 'INT · 12×(400+200)');
  const two = [repeat(2, [minutes(5), minutes(1, 'recover')]), repeat(6, [minutes(1), minutes(1, 'recover')])];
  assert.equal(generateWorkoutCode('threshold', two), 'THR · 2×5′');
});

test('empty or unmeasurable workouts give the bare prefix', () => {
  assert.equal(generateWorkoutCode('easy', []), 'EAS');
  assert.equal(generateWorkoutCode('easy', null), 'EAS');
  assert.equal(generateWorkoutCode('race', [step({ durationValue: null })]), 'RAC');
  assert.equal(generateWorkoutCode('', [km(5)]), 'WRK · 5K');
});

test('duration and distance formatting', () => {
  assert.equal(formatCodeDuration(60), '1′');
  assert.equal(formatCodeDuration(90), '1′30″');
  assert.equal(formatCodeDuration(45), '45″');
  assert.equal(formatCodeDuration(3000), '50′');
  assert.equal(formatCodeDistance(800), '800');
  assert.equal(formatCodeDistance(1000), '1K');
  assert.equal(formatCodeDistance(1600), '1.6K');
  assert.equal(formatCodeDistance(12040), '12K');
});

test('search text flattens the typographic marks', () => {
  assert.equal(normalizeCodeText('INT · 6×800 · 5K'), 'int 6x800 5k');
  assert.equal(normalizeCodeText("TH · 3×10′"), "th 3x10'");
  assert.equal(normalizeCodeText(null), '');
});

test('an untyped or "other" workout takes its code prefix from its name, never "OT"', () => {
  const steps = [meters(1500), meters(1500)];
  assert.equal(generateWorkoutCode('other', steps, 'Intervals 1500*5'), 'INT · 3K');
  assert.equal(generateWorkoutCode('', steps, 'Intervals 1500*5'), 'INT · 3K');
  assert.equal(generateWorkoutCode('other', [km(18)], 'Sunday long run'), 'LNG · 18K');
  assert.equal(generateWorkoutCode('other', [km(10)], 'ריצה ארוכה'), 'LNG · 10K');
  assert.equal(generateWorkoutCode('other', [km(8)], 'אינטרוולים 6 על 800'), 'INT · 8K');
  assert.equal(generateWorkoutCode('', [km(6)], 'Fartlek'), 'FRT · 6K');
  assert.equal(generateWorkoutCode('', [km(6)], 'Recovery jog'), 'REC · 6K');
  assert.equal(generateWorkoutCode('', [km(6)], 'בוחן 3000'), 'TST · 6K');
  assert.equal(generateWorkoutCode('other', [repeat(5, [meters(1500), minutes(1.5, 'recover')])], 'Track'), 'INT · 5×(1.5K+90″)');
});

test('a specific chosen type always wins over the name', () => {
  assert.equal(generateWorkoutCode('tempo', [km(6)], 'Intervals 1500*5'), 'TMP · 6K');
});

test('names are recognised in English and Hebrew', () => {
  assert.equal(inferWorkoutTypeFromName('Strides 6x100'), 'strides');
  assert.equal(inferWorkoutTypeFromName('Hill repeats'), 'hills');
  assert.equal(inferWorkoutTypeFromName('Threshold 3x10'), 'threshold');
  assert.equal(inferWorkoutTypeFromName('ריצת סף'), 'threshold');
  assert.equal(inferWorkoutTypeFromName('טמפו 40'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('Easy 45'), 'easy');
  assert.equal(inferWorkoutTypeFromName('Morning'), null);
  assert.equal(inferWorkoutTypeFromName(''), null);
});

test('the coach edits a type prefix and the suggestion follows; clearing it restores the built-in one', async () => {
  const { setWorkoutTypePrefixOverrides } = await import('./workout-code.ts');
  try {
    setWorkoutTypePrefixOverrides({ intervals: 'SPD' });
    assert.equal(generateWorkoutCode('intervals', [repeat(5, [meters(1500), seconds(90, 'recover')])]), 'SPD · 5×(1.5K+90″)');
    assert.equal(workoutTypePrefix('threshold'), 'THR');
  } finally {
    setWorkoutTypePrefixOverrides({});
  }
  assert.equal(workoutTypePrefix('intervals'), 'INT');
});
