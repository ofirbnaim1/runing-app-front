import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../i18n/i18n.ts';
import { describeSteps, describeWorkout, isSuggestedDescription } from './workout-description.ts';
import { EASY, NO_REST, anchorTarget, defaultBlocks, meters, minutes, type WorkoutBlock } from './workout-blocks.ts';

setLang('he');

const warmup: WorkoutBlock = { kind: 'warmup', length: minutes(20), target: EASY, strides: true };
const cooldown: WorkoutBlock = { kind: 'cooldown', length: minutes(10), target: EASY };

test('intervals read like a coach wrote them', () => {
  assert.equal(
    describeWorkout('intervals', defaultBlocks()),
    'אינטרוולים לשיפור ה-VO2max, כמות החמצן המרבית שהגוף מנצל. המאמץ קשה אבל בשליטה, וההתאוששות בין החזרות חשובה בדיוק כמו החזרות עצמן. '
      + "בחלק המרכזי: 10 חזרות של 400 מ' בקצב אינטרוולים (I), עם דקה ג'וג בין החזרות. "
      + "מתחילים עם 20 דקות חימום קל שמסתיים ב-Strides 4×100 מ', ומסיימים עם 10 דקות שחרור.",
  );
});

test('tempo follows its anchor and reads the pace adjustment in words', () => {
  const blocks: WorkoutBlock[] = [warmup, { kind: 'work', reps: 5, length: meters(1500), target: anchorTarget('T', -5), rest: { kind: 'jog', length: { kind: 'time', seconds: 90 } }, sets: 1, setRest: NO_REST }, cooldown];
  const text = describeWorkout('tempo', blocks);
  assert.match(text, /^ריצת סף/);
  assert.equal(describeWorkout('threshold', blocks), text);
  assert.match(text, /5 חזרות של 1\.5 ק"מ בקצב סף \(T\), מהיר ממנו ב-5 שניות לק"מ, עם דקה וחצי ג'וג בין החזרות\./);
  const marathon = describeWorkout('tempo', [{ kind: 'work', reps: 1, length: meters(12000), target: anchorTarget('M'), rest: NO_REST, sets: 1, setRest: NO_REST }]);
  assert.equal(marathon, 'ריצה בקצב מרתון. מתרגלים את הקצב של יום התחרות ובונים את הביטחון שאפשר להחזיק אותו. בחלק המרכזי: 12 ק"מ בקצב מרתון (M).');
});

test('a ladder, sets and a progression read as one sentence', () => {
  const ladder: WorkoutBlock = { kind: 'ladder', rungs: [400, 800, 1200].map((m) => ({ length: meters(m), target: anchorTarget('5K'), rest: { kind: 'jog' as const, length: minutes(2) } })), sets: 1, setRest: NO_REST };
  assert.match(describeWorkout('intervals', [ladder]), /בחלק המרכזי: רצף של 400 מ', 800 מ' ו-1\.2 ק"מ בקצב 5K, עם שתי דקות ג'וג בין השלבים\./);
  // Rungs at different paces: only the lengths are listed, no pace per rung.
  const mixed: WorkoutBlock = {
    kind: 'ladder',
    rungs: [[3000, 'M'], [2000, 'T'], [1000, 'I']].map(([m, anchor]) => ({ length: meters(m as number), target: anchorTarget(anchor as 'M'), rest: { kind: 'jog' as const, length: minutes(2) } })),
    sets: 1,
    setRest: NO_REST,
  };
  assert.match(describeWorkout('progression', [mixed]), /בחלק המרכזי: רצף של 3 ק"מ, 2 ק"מ וקילומטר, עם שתי דקות ג'וג בין השלבים\./);
  const sets: WorkoutBlock = { kind: 'work', reps: 4, length: meters(200), target: anchorTarget('3K'), rest: { kind: 'jog', length: minutes(1) }, sets: 2, setRest: { kind: 'walk', length: minutes(4) } };
  assert.match(describeWorkout('repetitions', [sets]), /2 סטים של 4 חזרות של 200 מ' בקצב חזרות \(R\), עם דקה ג'וג בין החזרות, ועם 4 דקות הליכה בין הסטים\./);
  const progression: WorkoutBlock[] = [
    { kind: 'work', reps: 1, length: meters(8000), target: EASY, rest: NO_REST, sets: 1, setRest: NO_REST },
    { kind: 'work', reps: 1, length: meters(3000), target: anchorTarget('M'), rest: NO_REST, sets: 1, setRest: NO_REST },
  ];
  assert.match(describeWorkout('progression', progression), /^ריצת פרוגרשיין\..*בחלק המרכזי: 8 ק"מ בקצב קל \(E\), ואז 3 ק"מ בקצב מרתון \(M\)\.$/);
});

test('every workout type has its own purpose, and an old structure keeps only the purpose', () => {
  const types = ['runwalk', 'easy', 'recovery', 'repetitions', 'intervals', 'fartlek', 'progression', 'long', 'tempo', 'hills', 'strides', 'test', 'race'];
  const purposes = types.map((type) => describeWorkout(type, null));
  assert.ok(purposes.every((text) => text.length > 20 && /[֐-׿]/.test(text)));
  assert.equal(new Set(purposes).size, types.length);
  assert.equal(describeWorkout('', null), '');
  assert.equal(describeWorkout('other', null), '');
});

test('heart rate, open length and effort words', () => {
  const block: WorkoutBlock = { kind: 'work', reps: 6, length: { kind: 'open' }, target: { kind: 'hr', text: 'hr 145-155 bpm' }, rest: { kind: 'stand', length: { kind: 'time', seconds: 45 } }, sets: 1, setRest: NO_REST };
  assert.match(describeWorkout('fartlek', [block]), /6 חזרות של קטע פתוח שמסיימים בלחיצה על כפתור ההקפה בדופק ⁨145-155 bpm⁩, עם 45 שניות עמידה בין החזרות\./);
});

test('a suggestion is replaced only while the coach has not written their own text', () => {
  assert.equal(isSuggestedDescription('', 'x'), true);
  assert.equal(isSuggestedDescription('x ', 'x'), true);
  assert.equal(isSuggestedDescription('my own words', 'x'), false);
});

// Bug 2026-11-29 (Amit, 30/11): the week proposal sent 5×1K + 2×1K with a minute's rest for one athlete, and the
// description kept the Library workout's "7 repeats ... 3 minutes jog". A version from steps describes those steps.
test('a version made from steps is described by its own steps, never by the workout it came from', () => {
  const leaf = (stepType: string, durationKind: string, durationValue: number, durationUnit: string, plannedNotes = '') =>
    ({ stepKey: `${stepType}-${durationValue}-${plannedNotes}`, stepType, advancementType: 'automatic', durationKind, durationValue, durationUnit, plannedNotes, repeatCount: null, children: [] });
  const repeat = (count: number, children: unknown[]) =>
    ({ stepKey: `repeat-${count}-${children.length}`, stepType: 'repeat', advancementType: 'automatic', durationKind: 'repeat', durationValue: null, durationUnit: 'repeat', plannedNotes: '', repeatCount: count, children });
  const steps = [
    leaf('warmup', 'time', 20, 'minutes', 'vdot_easy'),
    repeat(4, [leaf('run', 'distance', 100, 'meters', 'vdot_repetition'), leaf('recover', 'time', 1, 'minutes')]),
    repeat(5, [leaf('run', 'distance', 1, 'km', 'vdot_interval'), leaf('rest', 'time', 1, 'minutes')]),
    repeat(2, [leaf('run', 'distance', 1, 'km', 'vdot_interval-5s'), leaf('rest', 'time', 1, 'minutes')]),
    leaf('cooldown', 'time', 10, 'minutes', 'vdot_easy'),
  ] as unknown as Parameters<typeof describeSteps>[1];
  const text = describeSteps('intervals', steps);
  assert.doesNotMatch(text, /7 חזרות|3 דקות/);
  assert.match(text, /5 חזרות/);
  assert.match(text, /2 חזרות/);
  assert.match(text, /דקה/);
});
