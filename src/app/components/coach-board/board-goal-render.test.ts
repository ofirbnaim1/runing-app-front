import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// 2026-12-18, the coach: "on the board under the athlete's name put the goal with the time and the average pace,
// so while I schedule I always see the goal and the pace".
test('board: the goal, its time and average pace under the athlete name', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { setLang } = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    setLang('he');
    const { AthleteBoardGoal } = await server.ssrLoadModule('/src/app/components/coach-board/WeekAutofillParts.tsx');
    const text = (goal: unknown) => renderToStaticMarkup(createElement(AthleteBoardGoal, { goal, today: '2026-12-18' }))
      .replace(/<[^>]+>/g, '').replace(/[⁦-⁩‎‏]/g, '');
    const half = { name: 'חצי מרתון ירושלים', date: '2027-03-20', distanceKm: 21.0975, targetTimeSeconds: 6300 };

    const full = text(half);
    // 2026-12-18 sketch, option A: the frosted box says "goal"; the word only in its hover bubble, not on the line.
    assert.match(full, /^חצי מרתון ירושלים/);
    assert.doesNotMatch(full, /יעד ·/);
    assert.match(renderToStaticMarkup(createElement(AthleteBoardGoal, { goal: half, today: '2026-12-18' })), /title="יעד"/);
    assert.match(full, /1:45:00/);
    // 6300 s over 21.0975 km = 4:59 per km.
    assert.match(full, /4:59/);

    // Under an hour the time has no hours.
    assert.match(text({ name: '10K', date: '2027-01-10', distanceKm: 10, targetTimeSeconds: 2700 }), /45:00.*4:30/);
    // No target time: the goal alone, no time and no pace.
    assert.equal(text({ ...half, targetTimeSeconds: null }), 'חצי מרתון ירושלים');
    // A time without a distance: the time, no pace.
    assert.doesNotMatch(text({ ...half, distanceKm: null }), /4:59/);
    // A goal already past, or none: nothing.
    assert.equal(text({ ...half, date: '2026-12-17' }), '');
    assert.equal(text(null), '');
  } finally {
    await server.close();
  }
});
