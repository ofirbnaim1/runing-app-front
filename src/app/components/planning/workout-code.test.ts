import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WORKOUT_TYPE_VALUES,
  formatCodeDistance,
  formatCodeDuration,
  formatCodeTotal,
  generateWorkoutCode,
  isWorkoutType,
  normalizeCodeText,
  inferWorkoutTypeFromName,
  liveWorkoutCode,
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

test('prefixes are four letters, one per type', () => {
  const expected: Record<string, string> = {
    runwalk: 'RNWK', easy: 'EASY', recovery: 'RCVR', long: 'LONG', marathon_pace: 'MPCE', half_marathon: 'HALF', tempo: 'TMPO', threshold: 'THRS',
    intervals: 'INTV', fartlek: 'FRTK', progression: 'PROG', hills: 'HILL', strides: 'STRD', test: 'TEST', race: 'RACE',
  };
  assert.deepEqual([...WORKOUT_TYPE_VALUES].sort(), Object.keys(expected).sort());
  for (const [type, prefix] of Object.entries(expected)) assert.equal(workoutTypePrefix(type), prefix);
  assert.equal(new Set(Object.values(expected)).size, 15);
  // "other" is legacy: it is not offered and has no prefix of its own.
  assert.equal((WORKOUT_TYPE_VALUES as readonly string[]).includes('other'), false);
  assert.equal(workoutTypePrefix('other'), '');
  assert.equal(workoutTypePrefix(''), '');
  assert.equal(workoutTypePrefix('swimming'), '');
  assert.equal(isWorkoutType('hills'), true);
  assert.equal(isWorkoutType('other'), true);
  assert.equal(isWorkoutType('nope'), false);
});

test('intervals: a distance repeat shows the whole repetition and an exact total', () => {
  const steps = [km(1.2, 'warmup'), repeat(6, [meters(800), meters(200, 'recover')]), km(1, 'cooldown')];
  // 1.2 + 6 x (0.8 + 0.2) + 1 = 8.2 km, every step is distance based so there is no ~
  assert.equal(generateWorkoutCode('intervals', steps), 'INTV·6×(800+200)·8.2KM');
  assert.equal(generateWorkoutCode('intervals', [km(1, 'warmup'), repeat(6, [meters(800), meters(200, 'recover')])]), 'INTV·6×(800+200)·7.0KM');
});

test('timed steps without a pace add no distance, so a fully timed workout has no total', () => {
  assert.equal(generateWorkoutCode('threshold', [minutes(15, 'warmup'), repeat(3, [minutes(10), minutes(2, 'recover')])]), 'THRS·3×(10m+2m)');
  assert.equal(generateWorkoutCode('hills', [minutes(10, 'warmup'), repeat(8, [seconds(60), seconds(90, 'recover')])]), 'HILL·8×(60s+90s)');
});

test('reps over a kilometre are written in K and a timed recovery joins the repetition', () => {
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [km(2), minutes(2, 'recover')])]), 'INTV·3×(2K+2m)·~6.0KM');
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [meters(1600), minutes(2, 'recover')])]), 'INTV·3×(1.6K+2m)·~4.8KM');
  assert.equal(generateWorkoutCode('intervals', [repeat(4, [meters(400), meters(200)])]), 'INTV·4×(400+200)·2.4KM');
});

test('a walking recovery gets W and a standing rest S', () => {
  const walk = step({ stepType: 'recover', durationKind: 'time', durationValue: 2, durationUnit: 'minutes', plannedNotes: 'walk' });
  const stand = step({ stepType: 'rest', durationKind: 'time', durationValue: 30, durationUnit: 'seconds' });
  assert.equal(generateWorkoutCode('runwalk', [repeat(8, [minutes(1), walk])]), 'RNWK·8×(1m+2mW)·~1.6KM');
  assert.equal(generateWorkoutCode('intervals', [repeat(4, [meters(400), stand])]), 'INTV·4×(400+30sS)·~1.6KM');
});

test('without a repeat block: the running between warm-up and cool-down, then the total', () => {
  assert.equal(generateWorkoutCode('progression', [km(3), km(5), km(4)]), 'PROG·12K');
  assert.equal(generateWorkoutCode('long', [km(18)]), 'LONG·18K');
  assert.equal(generateWorkoutCode('easy', [minutes(45)]), 'EASY·45m');
  assert.equal(generateWorkoutCode('easy', [km(8.5)]), 'EASY·8.5K');
  assert.equal(generateWorkoutCode('tempo', [minutes(10, 'warmup'), minutes(20), minutes(10, 'cooldown')]), 'TMPO·20m');
  assert.equal(generateWorkoutCode('tempo', [km(2, 'warmup'), km(6), km(1, 'cooldown')]), 'TMPO·6K·9.0KM');
});

test('nested repeats multiply the counts; the biggest block wins', () => {
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [repeat(4, [meters(400), meters(200, 'recover')]), minutes(3, 'recover')])]), 'INTV·12×(400+200)·~7.2KM');
  const two = [repeat(2, [minutes(5), minutes(1, 'recover')]), repeat(6, [minutes(1), minutes(1, 'recover')])];
  assert.equal(generateWorkoutCode('threshold', two), 'THRS·2×(5m+1m)');
});

test('empty or unmeasurable workouts give the bare prefix', () => {
  assert.equal(generateWorkoutCode('easy', []), 'EASY');
  assert.equal(generateWorkoutCode('easy', null), 'EASY');
  assert.equal(generateWorkoutCode('race', [step({ durationValue: null })]), 'RACE');
  assert.equal(generateWorkoutCode('', [km(5)]), '5K');
});

test('no code uses the old prime marks', () => {
  const codes = [
    generateWorkoutCode('intervals', [repeat(5, [meters(1500), seconds(90, 'recover')])]),
    generateWorkoutCode('threshold', [repeat(3, [minutes(10), minutes(2, 'recover')])]),
    generateWorkoutCode('easy', [minutes(45)]),
  ];
  for (const code of codes) assert.doesNotMatch(code, /[′″]/);
  assert.equal(formatCodeTotal(12500, true), '~12.5KM');
  assert.equal(formatCodeTotal(12000, false), '12.0KM');
});

test('duration and distance formatting', () => {
  assert.equal(formatCodeDuration(60), '1m');
  assert.equal(formatCodeDuration(90), '1m30s');
  assert.equal(formatCodeDuration(150), '2m30s');
  assert.equal(formatCodeDuration(45), '45s');
  assert.equal(formatCodeDuration(3000), '50m');
  assert.equal(formatCodeDistance(800), '800');
  assert.equal(formatCodeDistance(1000), '1K');
  assert.equal(formatCodeDistance(1600), '1.6K');
  assert.equal(formatCodeDistance(12040), '12K');
});

test('search text flattens the typographic marks', () => {
  assert.equal(normalizeCodeText('INTV·6×800·5K'), 'intv 6x800 5k');
  assert.equal(normalizeCodeText('TH · 3×10′'), "th 3x10'");
  assert.equal(normalizeCodeText(null), '');
});

test('an untyped or "other" workout takes its code prefix from its name', () => {
  const steps = [meters(1500), meters(1500)];
  assert.equal(generateWorkoutCode('other', steps, 'Intervals 1500*5'), 'INTV·3K');
  assert.equal(generateWorkoutCode('', steps, 'Intervals 1500*5'), 'INTV·3K');
  assert.equal(generateWorkoutCode('other', [km(18)], 'Sunday long run'), 'LONG·18K');
  assert.equal(generateWorkoutCode('other', [km(10)], 'ריצה ארוכה'), 'LONG·10K');
  assert.equal(generateWorkoutCode('other', [km(8)], 'אינטרוולים 6 על 800'), 'INTV·8K');
  assert.equal(generateWorkoutCode('', [km(6)], 'Fartlek'), 'FRTK·6K');
  assert.equal(generateWorkoutCode('', [km(6)], 'Recovery jog'), 'RCVR·6K');
  assert.equal(generateWorkoutCode('', [km(6)], 'בוחן 3000'), 'TEST·6K');
  assert.equal(generateWorkoutCode('other', [repeat(5, [meters(1500), minutes(1.5, 'recover')])], 'Track'), 'INTV·5×(1.5K+90s)·~7.5KM');
});

test('a specific chosen type always wins over the name', () => {
  assert.equal(generateWorkoutCode('tempo', [km(6)], 'Intervals 1500*5'), 'TMPO·6K');
});

test('names are recognised in English and Hebrew', () => {
  assert.equal(inferWorkoutTypeFromName('Strides 6x100'), 'strides');
  assert.equal(inferWorkoutTypeFromName('Hill repeats'), 'hills');
  assert.equal(inferWorkoutTypeFromName('Threshold 3x10'), 'threshold');
  assert.equal(inferWorkoutTypeFromName('ריצת סף'), 'threshold');
  assert.equal(inferWorkoutTypeFromName('טמפו 40'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('Easy 45'), 'easy');
  assert.equal(inferWorkoutTypeFromName('Run/Walk 8x1'), 'runwalk');
  assert.equal(inferWorkoutTypeFromName('ריצה-הליכה'), 'runwalk');
  assert.equal(inferWorkoutTypeFromName('Marathon pace 3x5K'), 'marathon_pace');
  assert.equal(inferWorkoutTypeFromName('Half marathon pace 2x5K'), 'half_marathon');
  assert.equal(inferWorkoutTypeFromName('קצב חצי מרתון'), 'half_marathon');
  assert.equal(inferWorkoutTypeFromName('קצב מרתון 10 ק"מ'), 'marathon_pace');
  assert.equal(inferWorkoutTypeFromName('Marathon'), 'race');
  assert.equal(inferWorkoutTypeFromName('Morning'), null);
  assert.equal(inferWorkoutTypeFromName(''), null);
});

test('the coach edits a type prefix and the suggestion follows; clearing it restores the built-in one', async () => {
  const { setWorkoutTypePrefixOverrides } = await import('./workout-code.ts');
  try {
    setWorkoutTypePrefixOverrides({ intervals: 'SPD' });
    assert.equal(generateWorkoutCode('intervals', [repeat(5, [meters(1500), seconds(90, 'recover')])]), 'SPD·5×(1.5K+90s)·~7.5KM');
    assert.equal(workoutTypePrefix('threshold'), 'THRS');
  } finally {
    setWorkoutTypePrefixOverrides({});
  }
  assert.equal(workoutTypePrefix('intervals'), 'INTV');
});

test('the total matches the Summary card: distances plus timed steps with a fixed pace', () => {
  const paced = (value: number, pace: string) => step({ durationKind: 'time', durationValue: value, durationUnit: 'minutes', plannedNotes: pace });
  const vdotEasy = (value: number, stepType: string) => step({ stepType, durationKind: 'time', durationValue: value, durationUnit: 'minutes', plannedNotes: 'vdot_easy' });
  // The library workout from the report: 20' E, 2×(100+100), 2×(1K+60s), 2' E, 4×(400+60s+1K+60s+400+4'), 10' @3:50, 15' E.
  const steps = [
    vdotEasy(20, 'warmup'),
    repeat(2, [meters(100), meters(100, 'recover')]),
    repeat(2, [km(1), seconds(60, 'recover')]),
    vdotEasy(2, 'recover'),
    repeat(4, [meters(400), seconds(60, 'recover'), km(1), seconds(60, 'recover'), meters(400), minutes(4, 'recover')]),
    paced(10, '3:50'),
    vdotEasy(15, 'cooldown'),
  ];
  assert.equal(generateWorkoutCode('intervals', steps), 'INTV·4×(400+60s+1K+60s+400+4m)·~12.2KM');
  assert.equal(generateWorkoutCode('tempo', [minutes(10, 'warmup'), paced(20, '4:00'), minutes(10, 'cooldown')]), 'TMPO·20m·~5.0KM');
});
test('liveWorkoutCode refreshes a generated code and keeps a hand-written one', () => {
  const steps = [minutes(15, 'warmup'), repeat(5, [meters(1500, 'interval'), seconds(90, 'recovery')]), km(2, 'cooldown')];
  const name = 'Intervals 1500*5';
  const generated = generateWorkoutCode('intervals', steps, name);
  assert.equal(liveWorkoutCode({ code: '', workoutType: 'intervals', steps, name }), generated);
  const stale = generated.replace(/~?\d+\.\dKM$/, '~99.9KM');
  assert.notEqual(stale, generated);
  assert.equal(liveWorkoutCode({ code: stale, workoutType: 'intervals', steps, name }), generated);
  assert.equal(liveWorkoutCode({ code: 'MY · TRACK', workoutType: 'intervals', steps, name }), 'MY · TRACK');
  assert.equal(liveWorkoutCode({ code: 'KEEP', steps: [] }), 'KEEP');
});
