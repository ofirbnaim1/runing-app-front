import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const feedback = {
  rpe: 7,
  note: 'Windy on the way back',
  pain: true,
  painNote: 'Left Achilles after 8 km',
  submittedAt: '2026-10-15T06:30:00Z',
  updatedAt: '2026-10-15T06:30:00Z',
};

const emptyDraft = { rpe: null, note: '', pain: false, painNote: '', painPoints: [] };

test('athlete feedback renders chips, a read-only coach card and a two-tap form', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const ui = await server.ssrLoadModule('/src/app/components/workouts/AthleteFeedback.tsx');
    const render = (component: unknown, props: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(component as never, props as never));

    // Chips: RPE with its anchor, and a pain flag that is an icon plus the word.
    const chips = render(ui.FeedbackChips, { feedback });
    assert.match(chips, /RPE 7 · Hard/);
    assert.match(chips, /class="sr-only">Effort 7 out of 10, hard</);
    assert.match(chips, /g-badge-bad[^"]*"><svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>Pain<\/span>/);
    assert.doesNotMatch(render(ui.FeedbackChips, { feedback: { ...feedback, pain: false } }), /Pain/);
    assert.equal(render(ui.FeedbackChips, { feedback: null }), '');

    // Coach card: the note, the pain note and the flag, nothing to edit.
    const coach = render(ui.AthleteFeedbackReadOnlyCard, { feedback });
    assert.match(coach, /Athlete feedback/);
    assert.match(coach, /Windy on the way back/);
    assert.match(coach, /Pain:<\/span> Left Achilles after 8 km/);
    assert.doesNotMatch(coach, /<(button|input|textarea)\b/);
    assert.match(render(ui.AthleteFeedbackReadOnlyCard, { feedback: null }), /No feedback from the athlete yet\./);

    // Empty form: ten 44px radios, nothing picked, Save waits for an RPE, the pain note is hidden.
    const empty = render(ui.AthleteFeedbackForm, { draft: emptyDraft, onChange: () => {}, onSave: () => {} });
    assert.match(empty, /role="radiogroup" aria-label="How hard it felt, from 1 to 10"/);
    assert.equal((empty.match(/role="radio"/g) || []).length, 10);
    assert.equal((empty.match(/aria-checked="true"/g) || []).length, 0);
    assert.equal((empty.match(/class="g-chip g-num h-11/g) || []).length, 10);
    assert.match(empty, /aria-label="Effort 1 out of 10, very easy"[^>]*tabindex="0"/);
    assert.match(empty, /1–2 very easy · 3–4 easy · 5–6 moderate · 7–8 hard · 9–10 max/);
    assert.match(empty, /Pick 1–10/);
    assert.match(empty, /<textarea[^>]*maxLength="500"/i);
    assert.match(empty, /role="switch" aria-checked="false"[^>]*min-h-11/);
    assert.match(empty, /Something hurts/);
    assert.doesNotMatch(empty, /More about the pain/);
    assert.doesNotMatch(empty, /pain-points-field/);
    assert.match(empty, /<button type="submit" class="g-btn g-btn-accent" disabled="">Save<\/button>/);

    // Picked RPE with pain: the anchor shows, the pain note opens, Save is enabled.
    const filled = render(ui.AthleteFeedbackForm, { draft: { rpe: 7, note: '', pain: true, painNote: '' }, onChange: () => {}, onSave: () => {} });
    assert.match(filled, /aria-checked="true" aria-label="Effort 7 out of 10, hard" tabindex="0"/);
    assert.match(filled, />7 · Hard</);
    assert.match(filled, /role="switch" aria-checked="true"/);
    assert.match(filled, /More about the pain \(optional\)/);
    assert.match(filled, /data-testid="pain-points-field"/);
    assert.match(filled, /<input[^>]*maxLength="200"/i);
    assert.match(filled, /<button type="submit" class="g-btn g-btn-accent">Save<\/button>/);

    // Editing saved feedback without a change: Save changes stays off, Cancel is offered.
    const editing = render(ui.AthleteFeedbackForm, { draft: { rpe: 7, note: '', pain: false, painNote: '' }, onChange: () => {}, onSave: () => {}, onCancel: () => {}, canSave: false, saveLabel: 'Save changes', error: 'Could not save.' });
    assert.match(editing, /disabled="">Save changes<\/button>/);
    assert.match(editing, />Cancel<\/button>/);
    assert.match(editing, /role="alert"[^>]*>Could not save\.</);

    // Athlete card: a new run opens on the form; a rated run shows the saved state and Edit.
    const fresh = render(ui.AthleteFeedbackCard, { activityId: 'act-1', feedback: null, onSaved: () => {} });
    assert.match(fresh, /id="how-did-it-feel"/);
    assert.match(fresh, /How did it feel\?/);
    assert.match(fresh, /data-testid="athlete-feedback-form"/);
    assert.match(fresh, /role="status"[^>]*><\/span>/);
    const rated = render(ui.AthleteFeedbackCard, { activityId: 'act-1', feedback, onSaved: () => {} });
    assert.doesNotMatch(rated, /athlete-feedback-form/);
    assert.match(rated, /role="status"[^>]*><svg[\s\S]*?<\/svg>Saved<\/span>/);
    assert.match(rated, /RPE 7 · Hard/);
    assert.match(rated, /<button type="button" class="g-btn self-start"><svg[\s\S]*?<\/svg>Edit<\/button>/);
  } finally {
    await server.close();
  }
});
