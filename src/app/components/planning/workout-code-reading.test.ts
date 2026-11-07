import test from 'node:test';
import assert from 'node:assert/strict';
import { describeWorkoutCode, raceTagOfCode, splitCodeTotal } from './workout-code-reading.ts';
import { setLang } from '../../i18n/i18n.ts';

setLang('he');

test('a code reads back as a short Hebrew line', () => {
  assert.equal(describeWorkoutCode('INTV·5×(2K+90s)@10K'), '5 × 2 ק"מ בקצב 10K');
  assert.equal(describeWorkoutCode('INTV·5×(1K+2m)@5K·~5.0KM'), '5 × 1 ק"מ בקצב 5K');
  assert.equal(describeWorkoutCode('TMPO·3×(10m+2m)@T'), '3 × 10m בסף');
  assert.equal(describeWorkoutCode('TMPO·25m@T'), '25m בסף');
  assert.equal(describeWorkoutCode('REPS·8×(200+200)@3K·3.2KM'), '8 × 200 מ׳ בקצב 3K');
  assert.equal(describeWorkoutCode('HILL·10×(60s+90s↓)'), '10 × 60s בעלייה');
  assert.equal(describeWorkoutCode('HILL·6×(90s+60s↓)@10K·~8.4KM'), '6 × 90s בעלייה בקצב 10K');
  // Older names keep the bare arrow.
  assert.equal(describeWorkoutCode('HILL·10×(60s+↓)'), '10 × 60s בעלייה');
  assert.equal(describeWorkoutCode('HILL·8×(10s+2mW)'), '8 × 10s בעלייה');
  assert.equal(describeWorkoutCode('HILL·6×(90s+↓)@10K'), '6 × 90s בעלייה בקצב 10K');
  assert.equal(describeWorkoutCode('FRTK·10×(1m/1m)'), '10 × 1m / 1m ציפה');
  assert.equal(describeWorkoutCode('FRTK·8×(2m/1m)@10K'), '8 × 2m בקצב 10K / 1m ציפה');
  assert.equal(describeWorkoutCode('FRTK·(1-2-3-2-1m)/1m'), 'פירמידה 1-2-3-2-1m / 1m ציפה');
  assert.equal(describeWorkoutCode('INTV·4×(400+1K+1m)·~5.6KM'), '4 × (400 מ׳ + 1 ק"מ + 1m)');
});

test('easy runs, chains and strides', () => {
  assert.equal(describeWorkoutCode('EASY·8K+6 strides·~8.6KM'), '8 ק"מ קל + 6 Strides');
  assert.equal(describeWorkoutCode('EASY·45m'), '45m קל');
  assert.equal(describeWorkoutCode('LONG·18K'), '18 ק"מ');
  assert.equal(describeWorkoutCode('LONG·18K›6K@M·24.0KM'), '18 ק"מ קל › 6 ק"מ בקצב מרתון');
  assert.equal(describeWorkoutCode('PROG·6K E›3K T›2K@10K·11.0KM'), '6 ק"מ קל › 3 ק"מ בסף › 2 ק"מ בקצב 10K');
  assert.equal(describeWorkoutCode('PROG·8K M›6K@HM'), '8 ק"מ בקצב מרתון › 6 ק"מ בקצב חצי');
  assert.equal(describeWorkoutCode('PROG·14K[2]:8K M›6K@HM·14.0KM'), '8 ק"מ בקצב מרתון › 6 ק"מ בקצב חצי');
});

test('the type comes from the workout when the coach changed the prefix; unknown codes read as nothing', () => {
  assert.equal(describeWorkoutCode('XX·8K', 'easy'), '8 ק"מ קל');
  assert.equal(describeWorkoutCode('INT·6×800'), '');
  assert.equal(describeWorkoutCode('MICHIGAN'), '');
  assert.equal(describeWorkoutCode('INTV·5×1K@Z'), '');
  assert.equal(describeWorkoutCode(''), '');
});

test('the race tag follows the anchor, only for a continuous block or long reps', () => {
  assert.equal(raceTagOfCode('INTV·5×(2K+90s)@10K'), '10K');
  assert.equal(raceTagOfCode('LONG·18K›6K@M·24K'), 'M');
  assert.equal(raceTagOfCode('LONG·16K@M'), 'M');
  assert.equal(raceTagOfCode('LONG·3×(5K+1K)@M'), 'M');
  assert.equal(raceTagOfCode('PROG·8K M›6K@HM'), 'HM');
  assert.equal(raceTagOfCode('TMPO·3×(15m+3m)@15K'), '15K');
  assert.equal(raceTagOfCode('INTV·10×(800+60s)@M'), null);
  assert.equal(raceTagOfCode('FRTK·6×(3m/1m)@15K'), null);
  assert.equal(raceTagOfCode('INTV·8×(1K+60s)@10K'), null);
  assert.equal(raceTagOfCode('TMPO·25m@T'), null);
  assert.equal(raceTagOfCode('INTV·5×(1K+2m)@5K'), null);
  assert.equal(raceTagOfCode('EASY·8K+6 strides'), null);
});

test('the total splits off so a narrow board cell drops it first', () => {
  assert.deepEqual(splitCodeTotal('INTV·5×(1K+2m)@5K·~5.0KM'), { head: 'INTV·5×(1K+2m)@5K', total: '·~5.0KM' });
  assert.deepEqual(splitCodeTotal('LONG·18K›6K@M·24.0KM'), { head: 'LONG·18K›6K@M', total: '·24.0KM' });
  assert.deepEqual(splitCodeTotal('TMPO·25m@T'), { head: 'TMPO·25m@T', total: '' });
  assert.deepEqual(splitCodeTotal(''), { head: '', total: '' });
});

test('a progression range reads as its distance and the paces it climbs through', () => {
  assert.equal(describeWorkoutCode('PROG·12K[5]@T+15s→T-5s·~18.6KM'), '12 ק"מ ב-5 שלבים, בהדרגה מ-T+15s עד T-5s');
  assert.equal(describeWorkoutCode('PROG·11K@E→10K·11.0KM'), '11 ק"מ בהדרגה מ-E עד 10K');
});

test('an old stored progression chain reads like its range', () => {
  assert.equal(describeWorkoutCode('PROG·8K@T+15s›1K@T+10s›1K@T+5s›1K@T›1K@T-5s·~18.6KM'), '12 ק"מ ב-5 שלבים, בהדרגה מ-T+15s עד T-5s');
});
