import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FEEDBACK_NOTE_MAX,
  FEEDBACK_PAIN_NOTE_MAX,
  RPE_VALUES,
  buildFeedbackPayload,
  canEditFeedback,
  describeRpe,
  draftFromFeedback,
  formatRpeLabel,
  formatRpeScale,
  getFeedbackPromptTitle,
  getRpeAnchor,
  hasFeedbackChanged,
  isValidRpe,
  pickFeedbackPromptRun,
} from './athleteFeedback.ts';

const saved = {
  rpe: 7,
  note: 'Windy on the way back',
  pain: true,
  painNote: 'Left Achilles',
  submittedAt: '2026-10-15T06:30:00Z',
  updatedAt: '2026-10-15T06:30:00Z',
};

test('the RPE scale is 1–10 with the five plain anchors', () => {
  assert.deepEqual(RPE_VALUES, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(RPE_VALUES.map(getRpeAnchor), ['Very easy', 'Very easy', 'Easy', 'Easy', 'Moderate', 'Moderate', 'Hard', 'Hard', 'Max', 'Max']);
  assert.equal(formatRpeScale(), '1–2 very easy · 3–4 easy · 5–6 moderate · 7–8 hard · 9–10 max');
  assert.equal(formatRpeLabel(7), 'RPE 7 · Hard');
  assert.equal(describeRpe(9), 'Effort 9 out of 10, max');
  for (const invalid of [0, 11, 6.5, Number.NaN, null, undefined]) {
    assert.equal(isValidRpe(invalid), false);
    assert.equal(getRpeAnchor(invalid as number), '');
    assert.equal(formatRpeLabel(invalid as number), '');
  }
});

test('a draft starts empty, or from the saved feedback', () => {
  assert.deepEqual(draftFromFeedback(null), { rpe: null, note: '', pain: false, painNote: '', painPoints: [] });
  assert.deepEqual(draftFromFeedback(saved), { rpe: 7, note: 'Windy on the way back', pain: true, painNote: 'Left Achilles', painPoints: [] });
  assert.equal(draftFromFeedback({ ...saved, pain: false }).painNote, '');
});

test('the payload needs an RPE, trims text and drops the pain note without pain', () => {
  assert.deepEqual(buildFeedbackPayload({ rpe: null, note: '', pain: false, painNote: '' }), { ok: false, error: 'Pick how hard it felt, from 1 to 10.' });
  assert.deepEqual(buildFeedbackPayload({ rpe: 6, note: '  ', pain: false, painNote: 'calf' }), {
    ok: true,
    payload: { rpe: 6, note: null, pain: false, painNote: null, painPoints: [] },
  });
  assert.deepEqual(buildFeedbackPayload({ rpe: 8, note: ' Strong finish ', pain: true, painNote: '  right knee ' }), {
    ok: true,
    payload: { rpe: 8, note: 'Strong finish', pain: true, painNote: 'right knee', painPoints: [] },
  });
  assert.deepEqual(buildFeedbackPayload({ rpe: 8, note: '', pain: true, painNote: '' }), {
    ok: true,
    payload: { rpe: 8, note: null, pain: true, painNote: null, painPoints: [] },
  });
});

test('the payload keeps the backend text limits', () => {
  assert.equal(buildFeedbackPayload({ rpe: 5, note: 'a'.repeat(FEEDBACK_NOTE_MAX), pain: false, painNote: '' }).ok, true);
  assert.deepEqual(buildFeedbackPayload({ rpe: 5, note: 'a'.repeat(FEEDBACK_NOTE_MAX + 1), pain: false, painNote: '' }), { ok: false, error: 'Keep the note to 500 characters.' });
  assert.equal(buildFeedbackPayload({ rpe: 5, note: '', pain: true, painNote: 'b'.repeat(FEEDBACK_PAIN_NOTE_MAX) }).ok, true);
  assert.deepEqual(buildFeedbackPayload({ rpe: 5, note: '', pain: true, painNote: 'b'.repeat(FEEDBACK_PAIN_NOTE_MAX + 1) }), { ok: false, error: 'Keep the pain note to 200 characters.' });
  assert.equal(buildFeedbackPayload({ rpe: 5, note: '', pain: false, painNote: 'b'.repeat(FEEDBACK_PAIN_NOTE_MAX + 1) }).ok, true);
});

test('a draft counts as changed only when saving would store something different', () => {
  assert.equal(hasFeedbackChanged({ rpe: 3, note: '', pain: false, painNote: '' }, null), true);
  assert.equal(hasFeedbackChanged(draftFromFeedback(saved), saved), false);
  assert.equal(hasFeedbackChanged({ ...draftFromFeedback(saved), note: ' Windy on the way back  ' }, saved), false);
  assert.equal(hasFeedbackChanged({ ...draftFromFeedback(saved), rpe: 8 }, saved), true);
  assert.equal(hasFeedbackChanged({ ...draftFromFeedback(saved), pain: false }, saved), true);
  assert.equal(hasFeedbackChanged({ ...draftFromFeedback(saved), painNote: 'Right Achilles' }, saved), true);
  assert.equal(hasFeedbackChanged({ ...draftFromFeedback(saved), rpe: null }, saved), true);
});

test('the Home prompt asks about the newest run of the last 48 hours when it has no feedback', () => {
  const now = new Date('2026-10-15T18:00:00Z');
  const today = { activityId: 'today', startTimeUtc: '2026-10-15T05:00:00Z', athleteFeedback: null };
  const yesterday = { activityId: 'yesterday', startTimeUtc: '2026-10-14T05:00:00Z', athleteFeedback: null };
  const rated = { activityId: 'rated', startTimeUtc: '2026-10-15T06:00:00Z', athleteFeedback: saved };

  assert.equal(pickFeedbackPromptRun([yesterday, today], now)?.activityId, 'today');
  // The newest run has feedback: no prompt, even if an older one has none.
  assert.equal(pickFeedbackPromptRun([yesterday, rated], now), null);
  // Older than 48 hours: no prompt.
  assert.equal(pickFeedbackPromptRun([{ activityId: 'old', startTimeUtc: '2026-10-13T17:00:00Z' }], now), null);
  assert.equal(pickFeedbackPromptRun([{ activityId: 'edge', startTimeUtc: '2026-10-13T18:00:00Z' }], now)?.activityId, 'edge');
  // Runs without an id or any date are ignored.
  assert.equal(pickFeedbackPromptRun([{ activityId: '', startTimeUtc: '2026-10-15T05:00:00Z' }, { activityId: 'nodate' }], now), null);
  assert.equal(pickFeedbackPromptRun([], now), null);
  assert.equal(pickFeedbackPromptRun(null, now), null);
});

test('the Home prompt falls back to the run day when the start time is unknown', () => {
  const now = new Date(2026, 9, 15, 20, 0, 0);
  assert.equal(pickFeedbackPromptRun([{ activityId: 'local', localDate: '2026-10-14' }], now)?.activityId, 'local');
  assert.equal(pickFeedbackPromptRun([{ activityId: 'legacy', date: '15/10/2026' }], now)?.activityId, 'legacy');
  assert.equal(pickFeedbackPromptRun([{ activityId: 'too-old', activityDate: '2026-10-13' }], now), null);
});

test('the prompt title names today or yesterday', () => {
  const now = new Date(2026, 9, 15, 20, 0, 0);
  assert.equal(getFeedbackPromptTitle({ activityId: 'a', localDate: '2026-10-15' }, now), "How did today's run feel?");
  assert.equal(getFeedbackPromptTitle({ activityId: 'a', localDate: '2026-10-14' }, now), "How did yesterday's run feel?");
  assert.equal(getFeedbackPromptTitle({ activityId: 'a', date: '13/10/2026' }, now), 'How did your run feel?');
  assert.equal(getFeedbackPromptTitle({ activityId: 'a', startTimeUtc: new Date(2026, 9, 15, 7, 0, 0).toISOString() }, now), "How did today's run feel?");
});

test('only athletes edit feedback', () => {
  assert.equal(canEditFeedback('athlete'), true);
  assert.equal(canEditFeedback(' Athlete '), true);
  assert.equal(canEditFeedback('coach'), false);
  assert.equal(canEditFeedback('owner'), false);
  assert.equal(canEditFeedback(null), false);
});
