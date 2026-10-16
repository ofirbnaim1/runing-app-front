import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  buildAdherence,
  buildExecution,
  buildPlanScores,
  formatPlanScores,
  getAdherenceTone,
  getExecutionTone,
  doneWord,
  percentToScore,
} from './planScores.ts';

test('adherence reads done of due from the backend counts', () => {
  const view = buildAdherence({ doneCount: 3, dueCount: 4, adherenceRate: 0.75 });
  assert.equal(view?.label, '3 of 4 done');
  assert.equal(view?.value, '3 of 4');
  assert.equal(view?.percent, 75);
  assert.equal(view?.tone, 'partial');
  assert.equal(view?.ariaLabel, '3 of 4 due workouts done');
});

test('a null adherence rate means nothing is due, so adherence is hidden', () => {
  assert.equal(buildAdherence({ doneCount: 0, dueCount: 0, adherenceRate: null }), null);
  // Even with counts, an explicit null from the backend wins.
  assert.equal(buildAdherence({ doneCount: 0, missedCount: 0, adherenceRate: null }), null);
});

test('without the new fields, due is done + missed (older backend or client-side counts)', () => {
  const view = buildAdherence({ doneCount: 1, missedCount: 3 });
  assert.equal(view?.label, '1 of 4 done');
  assert.equal(view?.percent, 25);
  assert.equal(view?.tone, 'missed');
  assert.equal(buildAdherence({ doneCount: 0, missedCount: 0 }), null);
  assert.equal(buildAdherence({ doneCount: 2 }), null);
});

test('a rate without counts reads as a percent', () => {
  const view = buildAdherence({ adherenceRate: 0.5 });
  assert.equal(view?.label, '50% done');
  assert.equal(view?.value, '50%');
  assert.equal(view?.done, null);
});

test('one workout due reads in the singular for screen readers', () => {
  assert.equal(buildAdherence({ doneCount: 1, dueCount: 1, adherenceRate: 1 })?.ariaLabel, '1 of 1 due workout done');
});

test('execution is the score of the done runs, never mixed with adherence', () => {
  const view = buildExecution(0.921);
  assert.equal(view?.label, '92% on target');
  assert.equal(view?.value, '92%');
  assert.equal(view?.tone, 'actual');
  assert.equal(buildExecution(null), null);
  assert.equal(buildExecution(undefined), null);
  assert.equal(buildExecution(Number.NaN), null);

  // One perfect run out of four due: adherence 25%, execution 100%.
  const scores = buildPlanScores({ doneCount: 1, dueCount: 4, adherenceRate: 0.25, executionScore: 1 });
  assert.equal(scores.adherence?.percent, 25);
  assert.equal(scores.execution?.percent, 100);
});

test('the combined line shows only what exists', () => {
  assert.equal(formatPlanScores(buildPlanScores({ doneCount: 3, dueCount: 4, adherenceRate: 0.75, executionScore: 0.92 })), '3 of 4 done · 92% on target');
  assert.equal(formatPlanScores(buildPlanScores({ adherenceRate: null, executionScore: 0.8 })), '80% on target');
  assert.equal(formatPlanScores(buildPlanScores({ doneCount: 2, dueCount: 2, executionScore: null })), '2 of 2 done');
  assert.equal(formatPlanScores(buildPlanScores({ adherenceRate: null, executionScore: null })), '');
});

test('tones follow the backend thresholds', () => {
  assert.equal(getAdherenceTone(0.59), 'missed');
  assert.equal(getAdherenceTone(0.6), 'partial');
  assert.equal(getAdherenceTone(0.8), 'actual');
  assert.equal(getAdherenceTone(null), null);
  assert.equal(getExecutionTone(0.52), 'missed');
  assert.equal(getExecutionTone(undefined), null);
});

test('percent to score keeps unknown values null', () => {
  assert.equal(percentToScore(92), 0.92);
  assert.equal(percentToScore(null), null);
});

test('Hebrew output is translated and never leaks the English source words', (t) => {
  setLang('he');
  t.after(() => setLang('en'));
  const adherence = buildAdherence({ doneCount: 3, dueCount: 4, adherenceRate: 0.75 });
  assert.equal(adherence?.label, '3 מתוך 4 בוצעו');
  assert.equal(adherence?.value, '3 מתוך 4');
  assert.equal(adherence?.unit, 'בוצעו');
  assert.equal(buildAdherence({ doneCount: 1, dueCount: 4 })?.label, '1 מתוך 4 בוצע');
  assert.equal(buildAdherence({ doneCount: 1, dueCount: 1, adherenceRate: 1 })?.ariaLabel, 'בוצע 1 מתוך אימון אחד שהגיע זמנו');
  assert.equal(adherence?.ariaLabel, 'בוצעו 3 מתוך 4 אימונים שהגיע זמנם');
  assert.equal(buildAdherence({ adherenceRate: 0.8 })?.label, '80% בוצעו');
  assert.equal(buildAdherence({ adherenceRate: 0.8 })?.ariaLabel, '80 אחוז מהאימונים שהגיע זמנם בוצעו');
  const execution = buildExecution(0.7);
  assert.equal(execution?.label, '70% בטווח היעד');
  assert.equal(execution?.unit, 'בטווח היעד');
  assert.equal(doneWord(1), 'בוצע');
  assert.equal(doneWord(5), 'בוצעו');
  const all = [adherence?.label, adherence?.ariaLabel, execution?.label, execution?.ariaLabel].join(' ');
  assert.doesNotMatch(all, /(of|done|due|on target|percent)/i);
  assert.equal(formatPlanScores(buildPlanScores({ doneCount: 3, dueCount: 4, adherenceRate: 0.75, executionScore: 0.92 })), '3 מתוך 4 בוצעו · 92% בטווח היעד');
});
