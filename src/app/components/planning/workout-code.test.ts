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
  currentCodeForm,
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
    runwalk: 'RNWK', easy: 'EASY', recovery: 'RCVR', long: 'LONG', tempo: 'TMPO', repetitions: 'REPS',
    intervals: 'INTV', fartlek: 'FRTK', progression: 'PROG', hills: 'HILL', strides: 'STRD', test: 'TEST', race: 'RACE',
  };
  assert.deepEqual([...WORKOUT_TYPE_VALUES].sort(), Object.keys(expected).sort());
  for (const [type, prefix] of Object.entries(expected)) assert.equal(workoutTypePrefix(type), prefix);
  assert.equal(new Set(Object.values(expected)).size, 13);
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

test('timed steps count at their nominal pace, so a fully timed workout has an estimated total', () => {
  assert.equal(generateWorkoutCode('tempo', [minutes(15, 'warmup'), repeat(3, [minutes(10), minutes(2, 'recover')])]), 'TMPO·3×(10m+2m)');
  assert.equal(generateWorkoutCode('hills', [minutes(10, 'warmup'), repeat(8, [seconds(60), seconds(90, 'recover')])]), 'HILL·8×(60s+90s↓)');
});

test('the jog between two blocks of hills has no down arrow, only the jog after each climb does', () => {
  const steps = [minutes(20, 'warmup'), repeat(6, [seconds(45), seconds(75, 'recover')]), minutes(5, 'recover'), repeat(6, [seconds(30), seconds(75, 'recover')]), minutes(10, 'cooldown')];
  const code = generateWorkoutCode('hills', steps);
  assert.ok(code.includes('5m') && !code.includes('5m↓'), code);
  assert.ok(code.includes('45s+75s↓'), code);
});

test('an open jog-down (lap button) stays in a hill code as a bare ↓, so the repetition keeps its brackets', () => {
  // 2026-12-05, Michael's workout: 9×(45s fast + open jog down), 5m, 6×(1m fast + 1m easy). It was named
  // HILL·9×45s@fast+5m›6×(1m@fast+1m@E), which reads as 5 minutes after every climb.
  const fast = (value: number) => ({ ...seconds(value), plannedNotes: 'fast' });
  const openDown = step({ stepType: 'recover', advancementType: 'lap_button_press', durationKind: 'time', durationValue: null, durationUnit: '' });
  const easyJog = { ...minutes(1), plannedNotes: 'easy' };
  const steps = [
    minutes(20, 'warmup'),
    repeat(9, [fast(45), openDown]),
    minutes(5, 'recover'),
    repeat(6, [{ ...minutes(1), plannedNotes: 'fast' }, easyJog]),
    minutes(10, 'cooldown'),
  ];
  assert.equal(generateWorkoutCode('hills', steps).split('·')[1], '9×(45s@fast+↓)+5m›6×(1m@fast+1m@E)');
  // One block of hills with an open jog-down.
  assert.equal(generateWorkoutCode('hills', [minutes(20, 'warmup'), repeat(8, [fast(60), openDown])]).split('·')[1], '8×(60s@fast+↓)');
});

test('reps over a kilometre are written in K and a timed recovery joins the repetition', () => {
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [km(2), minutes(2, 'recover')])]), 'INTV·3×(2K+2m)');
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [meters(1600), minutes(2, 'recover')])]), 'INTV·3×(1.6K+2m)');
  assert.equal(generateWorkoutCode('intervals', [repeat(4, [meters(400), meters(200)])]), 'INTV·4×(400+200)·2.4KM');
});

test('a walking recovery gets W and a standing rest S', () => {
  const walk = step({ stepType: 'recover', durationKind: 'time', durationValue: 2, durationUnit: 'minutes', plannedNotes: 'walk' });
  const stand = step({ stepType: 'rest', durationKind: 'time', durationValue: 30, durationUnit: 'seconds' });
  assert.equal(generateWorkoutCode('runwalk', [repeat(8, [minutes(1), walk])]), 'RNWK·8×(1m+2mW)');
  assert.equal(generateWorkoutCode('intervals', [repeat(4, [meters(400), stand])]), 'INTV·4×(400+30sS)');
});

test('without a repeat block: the running between warm-up and cool-down, then the total', () => {
  assert.equal(generateWorkoutCode('progression', [km(3), km(5), km(4)]), 'PROG·12K');
  assert.equal(generateWorkoutCode('long', [km(18)]), 'LONG·18K');
  assert.equal(generateWorkoutCode('easy', [minutes(45)]), 'EASY·45m');
  assert.equal(generateWorkoutCode('easy', [km(8.5)]), 'EASY·8.5K');
  assert.equal(generateWorkoutCode('tempo', [minutes(10, 'warmup'), minutes(20), minutes(10, 'cooldown')]), 'TMPO·20m');
  assert.equal(generateWorkoutCode('tempo', [km(2, 'warmup'), km(6), km(1, 'cooldown')]), 'TMPO·6K·9.0KM');
});

test('nested repeats multiply the counts; sets in a row are all written', () => {
  assert.equal(generateWorkoutCode('intervals', [repeat(3, [repeat(4, [meters(400), meters(200, 'recover')]), minutes(3, 'recover')])]), 'INTV·12×(400+200)');
  const two = [repeat(2, [minutes(5), minutes(1, 'recover')]), repeat(6, [minutes(1), minutes(1, 'recover')])];
  assert.equal(generateWorkoutCode('tempo', two), 'TMPO·2×(5m+1m)›6×(1m+1m)');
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
    generateWorkoutCode('tempo', [repeat(3, [minutes(10), minutes(2, 'recover')])]),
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
  assert.equal(generateWorkoutCode('', [km(6)], 'בוחן 3000'), 'TEST·6K@MAX');
  assert.equal(generateWorkoutCode('other', [repeat(5, [meters(1500), minutes(1.5, 'recover')])], 'Track'), 'INTV·5×(1.5K+90s)');
});

test('a specific chosen type always wins over the name', () => {
  assert.equal(generateWorkoutCode('tempo', [km(6)], 'Intervals 1500*5'), 'TMPO·6K');
});

test('names are recognised in English and Hebrew', () => {
  assert.equal(inferWorkoutTypeFromName('Strides 6x100'), 'strides');
  assert.equal(inferWorkoutTypeFromName('Hill repeats'), 'hills');
  assert.equal(inferWorkoutTypeFromName('Threshold 3x10'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('ריצת סף'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('Reps 8x200'), 'repetitions');
  assert.equal(inferWorkoutTypeFromName('חזרות קצרות 10×300'), 'repetitions');
  assert.equal(inferWorkoutTypeFromName('חזרות 6×1K'), 'intervals');
  assert.equal(inferWorkoutTypeFromName('טמפו 40'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('Easy 45'), 'easy');
  assert.equal(inferWorkoutTypeFromName('Run/Walk 8x1'), 'runwalk');
  assert.equal(inferWorkoutTypeFromName('ריצה-הליכה'), 'runwalk');
  assert.equal(inferWorkoutTypeFromName('Marathon pace 3x5K'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('Half marathon pace 2x5K'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('קצב חצי מרתון'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('קצב מרתון 10 ק"מ'), 'tempo');
  assert.equal(inferWorkoutTypeFromName('Marathon'), 'race');
  assert.equal(inferWorkoutTypeFromName('Morning'), null);
  assert.equal(inferWorkoutTypeFromName(''), null);
});

test('the coach edits a type prefix and the suggestion follows; clearing it restores the built-in one', async () => {
  const { setWorkoutTypePrefixOverrides } = await import('./workout-code.ts');
  try {
    setWorkoutTypePrefixOverrides({ intervals: 'SPD' });
    assert.equal(generateWorkoutCode('intervals', [repeat(5, [meters(1500), seconds(90, 'recover')])]), 'SPD·5×(1.5K+90s)');
    assert.equal(workoutTypePrefix('tempo'), 'TMPO');
  } finally {
    setWorkoutTypePrefixOverrides({});
  }
  assert.equal(workoutTypePrefix('intervals'), 'INTV');
});

test('the total is the nominal km: distances, timed steps at their pace (fixed or anchor), easy otherwise', () => {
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
  assert.equal(generateWorkoutCode('intervals', steps), 'INTV·2×(1K+60s)+2m›4×(400+60s+1K+60s+400+4m)›10m@3:50');
  assert.equal(generateWorkoutCode('tempo', [minutes(10, 'warmup'), paced(20, '4:00'), minutes(10, 'cooldown')]), 'TMPO·20m@4:00');
});
test('a short hill set right after the warm-up is the main block, not warm-up strides (2026-11-28)', () => {
  // Idan's workout: 20′ warm-up, 6 × (30s fast + 3′ down), 5′ cool-down. It was named HILL·25m.
  const fast = (step: ReturnType<typeof seconds>) => ({ ...step, plannedNotes: 'fast' });
  const steps = [minutes(20, 'warmup'), repeat(6, [fast(seconds(30)), minutes(3, 'recover')]), minutes(5, 'cooldown')];
  assert.equal(generateWorkoutCode('hills', steps), 'HILL·6×(30s@fast+3m↓)');
  // A short rest too: with nothing else behind it, the set is the workout.
  assert.equal(generateWorkoutCode('hills', [minutes(20, 'warmup'), repeat(6, [seconds(30), seconds(90, 'recover')]), minutes(5, 'cooldown')]), 'HILL·6×(30s+90s↓)');
  // Real warm-up strides before the hills stay out of the name.
  const withStrides = [minutes(20, 'warmup'), repeat(4, [meters(100), minutes(1, 'recover')]), repeat(4, [fast(seconds(30)), minutes(3, 'recover')]), minutes(10, 'cooldown')];
  assert.equal(generateWorkoutCode('hills', withStrides), 'HILL·4×(30s@fast+3m↓)');
  // The name saved the old way reads the new way on every screen.
  assert.equal(liveWorkoutCode({ code: 'HILL·25m·~6.1KM', workoutType: 'hills', steps }), 'HILL·6×(30s@fast+3m↓)');
  assert.equal(liveWorkoutCode({ code: 'HILL·25m', workoutType: 'hills', steps }), 'HILL·6×(30s@fast+3m↓)');
  // A name the coach wrote by hand stays.
  assert.equal(liveWorkoutCode({ code: 'עליות קצרות', workoutType: 'hills', steps }), 'עליות קצרות');
});

test('liveWorkoutCode refreshes a hill code saved with ↓ on the jog between blocks (2026-11-21)', () => {
  const steps = [minutes(20, 'warmup'), repeat(6, [seconds(45), seconds(75, 'recover')]), minutes(5, 'recover'), repeat(6, [seconds(30), seconds(75, 'recover')]), minutes(10, 'cooldown')];
  const generated = generateWorkoutCode('hills', steps);
  const old = generated.replace('+5m›', '+5m↓›');
  assert.notEqual(old, generated);
  assert.equal(liveWorkoutCode({ code: old, workoutType: 'hills', steps }), generated);
});

test('liveWorkoutCode refreshes a generated code and keeps a hand-written one', () => {
  const steps = [minutes(15, 'warmup'), repeat(5, [meters(1500, 'interval'), seconds(90, 'recovery')]), km(2, 'cooldown')];
  const name = 'Intervals 1500*5';
  const generated = generateWorkoutCode('intervals', steps, name);
  assert.equal(liveWorkoutCode({ code: '', workoutType: 'intervals', steps, name }), generated);
  const stale = `${generated}·~99.9KM`;
  assert.notEqual(stale, generated);
  assert.equal(liveWorkoutCode({ code: stale, workoutType: 'intervals', steps, name }), generated);
  assert.equal(liveWorkoutCode({ code: 'MY · TRACK', workoutType: 'intervals', steps, name }), 'MY · TRACK');
  assert.equal(liveWorkoutCode({ code: 'KEEP', steps: [] }), 'KEEP');
  // A hill saved before the jog-down time was in the code shows the new form from its steps.
  const hill = [minutes(10, 'warmup'), repeat(8, [seconds(60), seconds(90, 'recover')])];
  assert.equal(liveWorkoutCode({ code: 'HILL·8×(60s+↓)', workoutType: 'hills', steps: hill }), 'HILL·8×(60s+90s↓)');
});

const paced = (base: WorkoutStep, target: string) => ({ ...base, plannedNotes: target });

test('threshold is read as tempo: same prefix, and old THRS codes keep their tempo type', async () => {
  const { normalizeWorkoutType, LEGACY_TYPE_PREFIXES } = await import('./workout-code.ts');
  assert.equal((WORKOUT_TYPE_VALUES as readonly string[]).includes('threshold'), false);
  assert.equal(normalizeWorkoutType('threshold'), 'tempo');
  assert.equal(normalizeWorkoutType('nope'), '');
  assert.equal(workoutTypePrefix('threshold'), 'TMPO');
  assert.equal(LEGACY_TYPE_PREFIXES.THRS, 'tempo');
  assert.equal(generateWorkoutCode('threshold', [paced(minutes(25), 'vdot_threshold')]), 'TMPO·25m@T');
});

test('the anchor is the race pace the work steps share', () => {
  const reps = [minutes(15, 'warmup'), repeat(5, [paced(km(1), 'vdot_5k'), minutes(2, 'recover')]), minutes(10, 'cooldown')];
  assert.equal(generateWorkoutCode('intervals', reps), 'INTV·5×(1K@5K+2m)');
  assert.equal(generateWorkoutCode('intervals', [repeat(4, [paced(meters(1500), 'vdot_10k-5s'), seconds(90, 'recover')])]), 'INTV·4×(1.5K@10K-5s+90s)');
  assert.equal(generateWorkoutCode('tempo', [repeat(3, [paced(km(2), 'vdot_threshold@95%'), seconds(60, 'recover')])]), 'TMPO·3×(2K@T95%+60s)');
  assert.equal(generateWorkoutCode('repetitions', [repeat(8, [paced(meters(200), 'vdot_repetition'), meters(200, 'recover')])]), 'REPS·8×(200@R+200)·3.2KM');
  assert.equal(generateWorkoutCode('intervals', [repeat(5, [paced(km(1), 'vdot_interval'), minutes(3, 'recover')])]), 'INTV·5×(1K@I+3m)');
  // A stored code with the anchor alone is still the generated one, so it moves to the adjusted form.
  assert.equal(liveWorkoutCode({ code: 'INTV·4×(1.5K+90s)@10K', workoutType: 'intervals', steps: [repeat(4, [paced(meters(1500), 'vdot_10k-5s'), seconds(90, 'recover')])] }), 'INTV·4×(1.5K@10K-5s+90s)');
  assert.equal(generateWorkoutCode('tempo', [repeat(2, [paced(km(6), 'half marathon pace'), minutes(3, 'recover')])]), 'TMPO·2×(6K@HM+3m)');
  // Different paces inside the repetition, or an easy one, name no anchor.
  assert.equal(generateWorkoutCode('intervals', [repeat(4, [paced(meters(400), 'vdot_5k'), paced(km(1), 'vdot_10k'), minutes(1, 'recover')])]), 'INTV·4×(400@5K+1K@10K+1m)');
  assert.equal(generateWorkoutCode('easy', [paced(km(8), 'vdot_easy')]), 'EASY·8K');
  assert.equal(generateWorkoutCode('tempo', [paced(minutes(25), '4:10')]), 'TMPO·25m@4:10');
});

test('fartlek floats with /, hills jog down with the time and ↓; walks and rests stay as they are', () => {
  assert.equal(generateWorkoutCode('fartlek', [repeat(10, [minutes(1), minutes(1, 'recover')])]), 'FRTK·10×(1m/1m)');
  assert.equal(generateWorkoutCode('fartlek', [repeat(8, [paced(minutes(2), 'vdot_10k'), minutes(1, 'recover')])]), 'FRTK·8×(2m@10K/1m)');
  // 2026-10-31 owner: the athlete must see the jog-down time in the name too, not only in the steps.
  assert.equal(generateWorkoutCode('hills', [repeat(10, [seconds(60), seconds(90, 'recover')])]), 'HILL·10×(60s+90s↓)');
  assert.equal(generateWorkoutCode('hills', [repeat(4, [paced(seconds(30), 'fast'), seconds(90, 'recover')])]).split('·')[1], '4×(30s@fast+90s↓)');
  const walk = step({ stepType: 'recover', durationKind: 'time', durationValue: 2, durationUnit: 'minutes', plannedNotes: 'walk' });
  assert.equal(generateWorkoutCode('hills', [repeat(8, [seconds(10), walk])]), 'HILL·8×(10s+2mW)');
  // 2026-11-28: 6×30s with 3m down right after the warm-up was taken for warm-up Strides and the code read HILL·30m.
  const sprints = [minutes(20, 'warmup'), repeat(6, [paced(seconds(30), 'fast'), minutes(3, 'recover')]), minutes(10, 'cooldown')];
  assert.equal(generateWorkoutCode('hills', sprints), 'HILL·6×(30s@fast+3m↓)');
});

test('a run whose pace changes is chained with ›; a progression of 2-3 paces writes its count, then every pace (owner 2026-11-02)', () => {
  assert.equal(generateWorkoutCode('long', [paced(km(18), 'vdot_easy'), paced(km(6), 'vdot_marathon')]), 'LONG·18K›6K@M·24.0KM');
  assert.equal(generateWorkoutCode('long', [km(16), paced(km(5), 'vdot_half')]), 'LONG·16K›5K@HM·21.0KM');
  assert.equal(
    generateWorkoutCode('progression', [paced(km(6), 'vdot_easy'), paced(km(3), 'vdot_threshold'), paced(km(2), 'vdot_10k')]),
    'PROG·11K[3]:6K@E›3K@T›2K@10K·11.0KM',
  );
  assert.equal(generateWorkoutCode('progression', [paced(km(8), 'vdot_marathon'), paced(km(6), 'vdot_half')]), 'PROG·14K[2]:8K@M›6K@HM·14.0KM');
  // Two splits of the same distance never share a name.
  assert.notEqual(generateWorkoutCode('progression', [paced(km(9), 'vdot_easy'), paced(km(5), 'vdot_marathon')]), generateWorkoutCode('progression', [paced(km(7), 'vdot_easy'), paced(km(7), 'vdot_marathon')]));
  // The same pace twice in a row is one segment.
  assert.equal(generateWorkoutCode('tempo', [km(2, 'warmup'), paced(km(3), 'vdot_threshold'), paced(km(3), 'vdot_threshold'), km(1, 'cooldown')]), 'TMPO·6K@T·9.0KM');
});

test('easy, long and recovery runs finish with their strides', () => {
  const strides = repeat(6, [meters(100), seconds(60, 'recover')]);
  assert.equal(generateWorkoutCode('easy', [km(8), strides]), 'EASY·8K+6 strides');
  assert.equal(generateWorkoutCode('easy', [minutes(20), repeat(4, [seconds(20), seconds(40, 'recover')])]), 'EASY·20m+4 strides');
  // Longer reps are not strides, and other types keep their repeat as the main block.
  assert.equal(generateWorkoutCode('easy', [km(5), repeat(4, [meters(400), meters(200, 'recover')])]), 'EASY·4×(400+200)·7.4KM');
  assert.equal(generateWorkoutCode('strides', [repeat(6, [meters(100), meters(100, 'recover')])]), 'STRD·6×(100+100)·1.2KM');
});

test('strides at the end of the warm-up are never the main block', () => {
  const warmup = [minutes(20, 'warmup'), repeat(4, [meters(100), minutes(1, 'recover')])];
  assert.equal(generateWorkoutCode('tempo', [...warmup, paced(minutes(20), 'vdot_threshold'), minutes(10, 'cooldown')]), 'TMPO·20m@T');
});

test('liveWorkoutCode moves codes from before the anchor and the merge to the new form', () => {
  const steps = [repeat(3, [paced(minutes(10), 'vdot_threshold'), minutes(2, 'recover')])];
  assert.equal(liveWorkoutCode({ code: 'THRS·3×(10m+2m)', workoutType: 'threshold', steps }), 'TMPO·3×(10m@T+2m)');
  assert.equal(liveWorkoutCode({ code: 'INTV·3×(10m+2m)', workoutType: 'intervals', steps }), 'INTV·3×(10m@T+2m)');
});

test('a main part of several sets writes every set, pace and recovery (one rule for every quality workout)', () => {
  const fast = (value: number, pace = 'vdot_10k') => paced(minutes(value), pace);
  const float = () => minutes(1, 'recover');
  // The pyramid fartlek: 1-2-3-4-3-2-1′ at 10K with a 1′ float after each.
  const pyramid = [1, 2, 3, 4, 3, 2, 1].flatMap((value) => [fast(value), float()]);
  assert.match(generateWorkoutCode('fartlek', pyramid), /^FRTK·\(1-2-3-4-3-2-1m@10K\/1m\)$/);
  // A ladder of distances with one rest: (400-800-1.2K-800-400@5K+90s).
  const ladder = [400, 800, 1200, 800, 400].flatMap((value) => [paced(meters(value), 'vdot_5k'), seconds(90, 'recover')]);
  assert.match(generateWorkoutCode('intervals', ladder), /^INTV·\(400-800-1\.2K-800-400@5K\+90s\)$/);
  // A ladder repeated, with a rest between the repetitions: 2×(30-60-90-60-30s@5K+↓)+3m.
  const hill = [30, 60, 90, 60, 30].flatMap((value) => [paced(seconds(value), 'vdot_5k'), seconds(value, 'recover')]);
  assert.match(generateWorkoutCode('hills', [repeat(2, [...hill, minutes(3, 'recover')])]), /^HILL·2×\(30-60-90-60-30s@5K\+↓\)\+3m$/);
  // The same ladder with one jog-down time keeps it: (30-60-90-60-30s@5K+60s↓).
  const hillSameDown = [30, 60, 90, 60, 30].flatMap((value) => [paced(seconds(value), 'vdot_5k'), seconds(60, 'recover')]);
  assert.match(generateWorkoutCode('hills', [repeat(2, [...hillSameDown, minutes(3, 'recover')])]), /^HILL·2×\(30-60-90-60-30s@5K\+60s↓\)\+3m$/);
  // Two sets with a rest between them: both sets and the 3′ show.
  const twoSets = [repeat(3, [paced(km(2), 'vdot_threshold'), seconds(90, 'recover')]), minutes(3, 'recover'), repeat(4, [paced(meters(400), 'vdot_5k'), minutes(1, 'recover')])];
  assert.match(generateWorkoutCode('tempo', twoSets), /^TMPO·3×\(2K@T\+90s\)\+3m›4×\(400@5K\+1m\)$/);
  // Equal sets in a row are counted, the last one too: 4×(15s@10K/15s).
  const mona = [15, 15, 15, 15].flatMap((value) => [paced(seconds(value), 'vdot_10k'), seconds(value, 'recover')]);
  assert.match(generateWorkoutCode('fartlek', [repeat(2, [paced(seconds(90), 'vdot_10k'), seconds(90, 'recover')]), ...mona]), /^FRTK·2×\(90s@10K\/90s\)›4×\(15s@10K\/15s\)$/);
});

test('every quality code has an @: by feel is @FEEL, a test is all-out @MAX, a typed pace as typed', () => {
  assert.match(generateWorkoutCode('fartlek', [repeat(6, [paced(minutes(1), 'לפי תחושה'), minutes(1, 'recover')])]), /^FRTK·6×\(1m@FEEL\/1m\)/);
  assert.equal(generateWorkoutCode('test', [km(5)]), 'TEST·5K@MAX');
  assert.equal(generateWorkoutCode('test', [paced(km(8), 'vdot_easy')]), 'TEST·8K@E');
  assert.match(generateWorkoutCode('tempo', [paced(minutes(20), '4:00')]), /^TMPO·20m@4:00/);
});

test('a pace chosen by word is written in English after the @: @fast, @medium; easy is @E', () => {
  const rest = { ...minutes(1.5, 'recover'), plannedNotes: 'medium' };
  // A float at a feel names it, so it never reads as a rest (Aviv's FRTK, 2026-11-02).
  assert.match(generateWorkoutCode('fartlek', [repeat(7, [paced(minutes(3), 'fast'), rest])]), /^FRTK·7×\(3m@fast\/90s@medium\)/);
  assert.match(generateWorkoutCode('fartlek', [repeat(7, [paced(minutes(3), 'fast'), minutes(1.5, 'recover')])]), /^FRTK·7×\(3m@fast\/90s\)/);
  assert.match(generateWorkoutCode('fartlek', [repeat(6, [paced(minutes(2), 'medium'), minutes(1, 'recover')])]), /^FRTK·6×\(2m@medium\/1m\)/);
  assert.match(generateWorkoutCode('progression', [paced(km(4), 'easy'), paced(km(4), 'medium'), paced(km(2), 'fast')]), /^PROG·10K\[3\]:4K@E›4K@medium›2K@fast/);
  // Easy is the E pace: an easy run leaves it bare, an older jog stays @E.
  assert.equal(generateWorkoutCode('easy', [paced(km(8), 'easy')]), 'EASY·8K');
  assert.match(generateWorkoutCode('intervals', [repeat(8, [paced(minutes(4), 'vdot_interval'), { ...minutes(3, 'recover'), plannedNotes: 'easy' }])]), /^INTV·8×\(4m@I\+3m@E\)/);
  // A code stored before the float's feel (FRTK·20×(1m@fast/1m)) reads in the new form.
  const frtk = [repeat(20, [paced(minutes(1), 'fast'), { ...minutes(1, 'recover'), plannedNotes: 'medium' }])];
  assert.match(liveWorkoutCode({ code: 'FRTK·20×(1m@fast/1m)', workoutType: 'fartlek', steps: frtk }), /^FRTK·20×\(1m@fast\/1m@medium\)/);
});

test('a progression of 4+ paces reads as its whole distance from the first pace to the last', () => {
  const steps = [
    paced(minutes(20, 'warmup'), 'vdot_easy'),
    paced(km(8), 'vdot_threshold+15s'), paced(km(1), 'vdot_threshold+10s'), paced(km(1), 'vdot_threshold+5s'), paced(km(1), 'vdot_threshold'), paced(km(1), 'vdot_threshold-5s'),
    paced(minutes(10, 'cooldown'), 'vdot_easy'),
  ];
  assert.match(generateWorkoutCode('progression', steps), /^PROG·12K\[5\]@T\+15s→T-5s$/);
});

test('a progression stored before the range moves to it, a hand-written one stays', () => {
  const steps = [
    paced(minutes(20, 'warmup'), 'vdot_easy'),
    paced(km(8), 'vdot_threshold+15s'), paced(km(1), 'vdot_threshold+10s'), paced(km(1), 'vdot_threshold+5s'), paced(km(1), 'vdot_threshold'), paced(km(1), 'vdot_threshold-5s'),
    paced(minutes(10, 'cooldown'), 'vdot_easy'),
  ];
  const generated = generateWorkoutCode('progression', steps);
  assert.equal(liveWorkoutCode({ code: 'PROG·8K@T+15s›1K@T+10s›1K@T+5s›1K@T›1K@T-5s', workoutType: 'progression', steps }), generated);
  assert.equal(liveWorkoutCode({ code: 'PROG·12K steady to fast', workoutType: 'progression', steps }), 'PROG·12K steady to fast');
});

test('currentCodeForm reads a stored progression chain of 4+ paces as its range, a shorter one gets its count, leaves anything else', () => {
  assert.equal(currentCodeForm('PROG·8K@T+15s›1K@T+10s›1K@T+5s›1K@T›1K@T-5s'), 'PROG·12K[5]@T+15s→T-5s');
  assert.equal(currentCodeForm('PROG·10m@E›10m@M›10m@HM›10m@T'), 'PROG·40m[4]@E→T');
  assert.equal(currentCodeForm('PROG·6K@E›3K@T›2K@10K·11.0KM'), 'PROG·11K[3]:6K@E›3K@T›2K@10K·11.0KM');
  assert.equal(currentCodeForm('PROG·4K@M›4K@T'), 'PROG·8K[2]:4K@M›4K@T');
  assert.equal(currentCodeForm('PROG·8K[2]:4K@M›4K@T'), 'PROG·8K[2]:4K@M›4K@T');
  // A sequence with its rests is not a range.
  assert.equal(currentCodeForm('PROG·1K@M+60s›1K@HM+60s›1K@T+60s›1K@10K'), 'PROG·1K@M+60s›1K@HM+60s›1K@T+60s›1K@10K');
  assert.equal(currentCodeForm('LONG·4K›4K@M›4K›4K@M'), 'LONG·4K›4K@M›4K›4K@M');
  assert.equal(currentCodeForm(null), '');
});

// 2026-11-03: 1K fast / 1K medium eight times wrote every km (148 characters, longer than a name may be).
test('a repeating run of different sets is counted, plain or with recoveries', () => {
  const km = (key: string, notes: string) => ({ stepKey: key, stepType: 'run', advancementType: 'automatic', durationKind: 'distance', durationValue: 1, durationUnit: 'km', plannedNotes: notes, repeatCount: null, children: [] });
  const plain = Array.from({ length: 16 }, (_, index) => km(`k${index}`, index % 2 ? 'medium' : 'fast'));
  assert.equal(generateWorkoutCode('fartlek', plain as never), 'FRTK·8×(1K@fast›1K@medium)·16.0KM');
  // Not a whole number of repeats: written out.
  assert.equal(generateWorkoutCode('fartlek', plain.slice(0, 3) as never), 'FRTK·1K@fast›1K@medium›1K@fast·3.0KM');
});

// 2026-11-25: Hananel's FRTK drifted its offsets a little each round, so every km was written and the watch cut the name.
test('rounds whose pace offset drifts are counted, with the bare anchor where the offset changes', () => {
  const warmup = [paced(km(4, 'warmup'), 'vdot_easy'), repeat(4, [paced(meters(100), 'vdot_repetition'), minutes(1, 'recover')])];
  const cooldown = paced(km(1, 'cooldown'), 'vdot_easy');
  const float = () => paced(minutes(5, 'recover'), 'vdot_easy-10s');
  const offsets = [['', '+5s'], ['', '+5s'], ['-2s', '+4s'], ['-4s', '+4s'], ['-4s', '+4s']];
  const at = (offset: string) => `vdot_threshold${offset}`;
  const nov25 = [...warmup, ...offsets.flatMap(([a, b]) => [paced(km(1), at(a)), paced(km(1), at(b)), float()]), cooldown];
  assert.match(generateWorkoutCode('fartlek', nov25), /^FRTK·5×\(1K@T›1K@T\/5m\)(·|$)/);
  // 2026-11-27: 1K and 600 with drifting offsets and the float only after the last pair, then a short set.
  const pairs = [['+5s', '-10s'], ['+3s', '-12s'], ['', '-13s'], ['-2s', '-14s'], ['-2s', '-15s']];
  const nov27 = [...warmup, ...pairs.flatMap(([a, b]) => [paced(km(1), at(a)), paced(meters(600), at(b))]), float(), repeat(4, [paced(seconds(30), 'vdot_10k'), minutes(1, 'recover')]), cooldown];
  assert.match(generateWorkoutCode('fartlek', nov27), /^FRTK·5×\(1K@T›600@T\)\/5m›4×\(30s@10K\/1m\)(·|$)/);
  // An offset every round shares stays.
  const steady = [...warmup, ...offsets.flatMap(([a]) => [paced(km(1), at(a)), paced(km(1), at('+5s')), float()]), cooldown];
  assert.match(generateWorkoutCode('fartlek', steady), /^FRTK·5×\(1K@T›1K@T\+5s\/5m\)(·|$)/);
  // A pace that moves with no recovery between is a progression, not rounds.
  assert.equal(generateWorkoutCode('tempo', [paced(km(2), at('+10s')), paced(km(2), at('+5s')), paced(km(2), at(''))]).includes('×'), false);
});

// 2026-12-11, owner's option ב: his 35 km FRTK of 21 typed paces was written pace by pace (196 characters, four lines
// on the Today card). Typed paces that change read as the shape and the pace range; every pace stays in the steps.
test('typed paces that change along the main part read as the counted shape and the pace range', () => {
  const open = (stepType: string) => step({ stepType, advancementType: 'lap_button_press', durationKind: 'time', durationValue: null, durationUnit: '' });
  const twoK = ['3:50', '3:48', '3:45', '3:42', '3:40'].map((pace) => paced(km(2), pace));
  const pairs = [['3:35', '3:22'], ['3:34', '3:21'], ['3:32', '3:21'], ['3:31', '3:20'], ['3:29', '3:20'], ['3:28', '3:19'], ['3:26', '3:19'], ['3:25', '3:18']]
    .flatMap(([long, short]) => [paced(km(1.5), long), paced(km(0.5), short)]);
  const dec11 = [open('warmup'), ...twoK, ...pairs, open('cooldown')];
  // Its warm-up and cool-down end with the lap button, so the total is at least 26 km (2026-12-13).
  assert.equal(generateWorkoutCode('fartlek', dec11), 'FRTK·5×2K›8×(1.5K›500)@3:50→3:18·26.0KM+');
  // Rounds that repeat their typed paces exactly are already short: kept as they were.
  const rounds = Array.from({ length: 4 }, () => [paced(km(1), '3:30'), paced(km(1), '4:30')]).flat();
  assert.equal(generateWorkoutCode('fartlek', rounds), 'FRTK·4×(1K@3:30›1K@4:30)·8.0KM');
  // Three typed paces or fewer stay written in full.
  assert.match(generateWorkoutCode('tempo', [paced(km(3), '4:00'), paced(km(3), '3:50'), paced(km(3), '3:40')]), /^TMPO·3K@4:00›3K@3:50›3K@3:40/);
});
