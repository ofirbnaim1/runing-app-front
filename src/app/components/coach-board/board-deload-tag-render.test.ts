import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// 2026-12-12, the coach: "in a week the athlete is in a lighter week I want it written under his name on the board".
// The mark follows the proposal's own rule: the season plan's lighter week, or without a plan the 4th week after 3 that did not drop.
test('board: "הפחתה" under the athlete name only in a lighter week', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { setLang } = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    setLang('he');
    const { AthleteDeloadTag } = await server.ssrLoadModule('/src/app/components/coach-board/WeekAutofillParts.tsx');
    const render = (context: unknown) => renderToStaticMarkup(createElement(AthleteDeloadTag, { context })).replace(/<[^>]+>/g, '');
    const season = (deload: boolean) => ({ weekNumber: 4, totalWeeks: 12, phase: 'build', deload, recovering: false });

    assert.equal(render({ season: season(true) }), 'הפחתה');
    assert.equal(render({ season: season(false) }), '');
    // The plan decides when there is one, even if the last 3 weeks rose.
    assert.equal(render({ season: season(false), history: { recentWeeksKm: [50, 45, 40] } }), '');
    // A week right after an A race is recovery, not a lighter week.
    assert.equal(render({ season: { ...season(false), recovering: true } }), '');

    // No season plan: 3 weeks that did not drop (newest first) make the 4th a lighter week.
    assert.equal(render({ season: null, history: { recentWeeksKm: [50, 45, 40] } }), 'הפחתה');
    assert.equal(render({ season: null, history: { recentWeeksKm: [40, 45, 50] } }), '');
    // A comeback from a break is not followed by a lighter week.
    assert.equal(render({ season: null, history: { recentWeeksKm: [50, 45, 20] } }), '');
    assert.equal(render(undefined), '');
  } finally {
    await server.close();
  }
});
