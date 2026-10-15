import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  STATUS_TONES,
  getChangeDirection,
  getChangeMeaning,
  getExecutionStatusMeaning,
  getScoreMeaning,
  getStatusTone,
  toStatusMeaning,
  type StatusMeaning,
} from './statusTone.ts';

const MEANINGS: StatusMeaning[] = ['good', 'partial', 'bad', 'planned', 'neutral', 'brand'];

test('each meaning has its own colour token, glyph and symbol', () => {
  assert.deepEqual(STATUS_TONES.good.color, 'var(--g-good)');
  assert.deepEqual(STATUS_TONES.partial.color, 'var(--g-partial)');
  assert.deepEqual(STATUS_TONES.bad.color, 'var(--g-bad)');
  assert.deepEqual(STATUS_TONES.planned.color, 'var(--g-status-planned)');
  assert.deepEqual(STATUS_TONES.brand.color, 'var(--g-accent)');
  const glyphs = MEANINGS.map((meaning) => STATUS_TONES[meaning].glyph);
  const symbols = MEANINGS.map((meaning) => STATUS_TONES[meaning].symbol);
  assert.equal(new Set(glyphs).size, MEANINGS.length, 'shapes tell statuses apart without colour');
  assert.equal(new Set(symbols).size, MEANINGS.length);
});

test('only the brand meaning uses the purple accent', () => {
  for (const meaning of MEANINGS.filter((entry) => entry !== 'brand')) {
    assert.doesNotMatch(STATUS_TONES[meaning].color, /accent|actual|positive/);
  }
});

test('legacy tone names map to meanings: actual and positive are good, missed and negative are bad', () => {
  assert.equal(toStatusMeaning('actual'), 'good');
  assert.equal(toStatusMeaning('positive'), 'good');
  assert.equal(toStatusMeaning('missed'), 'bad');
  assert.equal(toStatusMeaning('negative'), 'bad');
  assert.equal(toStatusMeaning('warning'), 'partial');
  assert.equal(toStatusMeaning('partial'), 'partial');
  assert.equal(toStatusMeaning('planned'), 'planned');
  assert.equal(toStatusMeaning('sync'), 'planned');
  assert.equal(toStatusMeaning('accent'), 'brand');
  assert.equal(toStatusMeaning('neutral'), 'neutral');
  assert.equal(toStatusMeaning('something-else'), 'neutral');
  assert.equal(toStatusMeaning(null), 'neutral');
  assert.equal(getStatusTone('actual').badgeClass, 'g-badge-good');
});

test('execution statuses map to meanings', () => {
  assert.equal(getExecutionStatusMeaning('completed'), 'good');
  assert.equal(getExecutionStatusMeaning('partial'), 'partial');
  assert.equal(getExecutionStatusMeaning('missed'), 'bad');
  assert.equal(getExecutionStatusMeaning('planned'), 'planned');
  assert.equal(getExecutionStatusMeaning('unplanned'), 'neutral');
  assert.equal(getExecutionStatusMeaning('cancelled'), 'neutral');
  assert.equal(getExecutionStatusMeaning(null), 'neutral');
});

test('scores: 80 and up is good, 50 and up partial, below bad, unknown neutral', () => {
  assert.equal(getScoreMeaning(80), 'good');
  assert.equal(getScoreMeaning(79.9), 'partial');
  assert.equal(getScoreMeaning(50), 'partial');
  assert.equal(getScoreMeaning(49), 'bad');
  assert.equal(getScoreMeaning(null), 'neutral');
  assert.equal(getScoreMeaning(Number.NaN), 'neutral');
});

test('a volume increase is good and a decrease is neutral, not red, unless asked', () => {
  assert.equal(getChangeMeaning('up'), 'good');
  assert.equal(getChangeMeaning('new'), 'good');
  assert.equal(getChangeMeaning('down'), 'neutral');
  assert.equal(getChangeMeaning('flat'), 'neutral');
  assert.equal(getChangeMeaning('none'), 'neutral');
  assert.equal(getChangeMeaning('down', { decreaseIsBad: true }), 'bad');
  // Pace: lower is better.
  assert.equal(getChangeMeaning('down', { higherIsBetter: false }), 'good');
  assert.equal(getChangeMeaning('up', { higherIsBetter: false, decreaseIsBad: true }), 'bad');
});

test('change direction', () => {
  assert.equal(getChangeDirection(5, 4), 'up');
  assert.equal(getChangeDirection(3, 4), 'down');
  assert.equal(getChangeDirection(4, 4), 'flat');
  assert.equal(getChangeDirection(0, 0), 'flat');
  assert.equal(getChangeDirection(2, 0), 'new');
  assert.equal(getChangeDirection(2, null), 'none');
  assert.equal(getChangeDirection(null, 2), 'none');
});

test('glass.css defines every status token and class the mapping names', () => {
  const css = readFileSync(resolve(process.cwd(), 'src/styles/glass.css'), 'utf8');
  for (const token of ['--g-good', '--g-bad', '--g-partial', '--g-status-planned', '--g-status-neutral']) {
    assert.match(css, new RegExp(`${token}:`), `${token} is defined`);
  }
  for (const meaning of MEANINGS) {
    const tone = STATUS_TONES[meaning];
    for (const className of [tone.textClass, tone.badgeClass, tone.fillClass]) {
      assert.match(css, new RegExp(`\\.${className}\\b`), `.${className} is defined`);
    }
  }
  // A positive change is green, not the orchid brand colour.
  assert.match(css, /--g-positive:\s*var\(--g-good\)/);
});
