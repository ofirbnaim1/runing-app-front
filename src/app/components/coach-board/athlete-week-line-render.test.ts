import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

// The board's week line (2026-11-07, Amit's week): "0/45 · משובץ 34.2 · איכות 0/3" hid that the hand-edited LONG
// of 15 km, still a suggestion, would take the week 4.2 km over the target, and counted the coach's easy run as quality.
test('athlete week line: scheduled, suggested, the km over the target, and quality sessions only', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { setLang } = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
    setLang('he');
    const { AthleteWeekSummary } = await server.ssrLoadModule('/src/app/components/coach-board/WeekAutofillParts.tsx');
    const context = {
      athleteId: 'a1', targetKm: 45, targetIsCarried: false, previousWeekTargetKm: 45, previousWeekCompletedKm: 40, completedKm: 0,
      unplannedRuns: [], restDays: [], restDaysThisWeek: null, longRunDay: 6,
      easyTarget: { mode: 'pace', easySlowPaceSeconds: 363, vdot: 45, hrLow: 150, hrHigh: 155, maxHr: 190 }, blockedDates: [],
    };
    const result = {
      athleteId: 'a1', status: 'ok', targetKm: 45, plannedQualityKm: 25.9, plannedAutofillKm: 0, unplannedKm: 8.3,
      qualityCount: 2, qualityDoneCount: 0, suggestedKm: 15, gapKm: 0,
      suggestions: [{ id: 'sg', date: '2026-11-14', km: 15, kind: 'long', slot: 'single', target: { mode: 'none' }, locked: true }],
      warnings: [], unbalanced: false, removableIds: [], racePlans: [], raceKm: 0, extension: null,
    };
    const html = renderToStaticMarkup(createElement(AthleteWeekSummary, { context, result, active: true, busy: false, onApprove: () => {} }));
    // One field per row (2026-11-08): the single line broke mid-field in the narrow name column.
    const rowText = (testId: string) => {
      const match = html.match(new RegExp(`data-testid="${testId}">(.*?)</dd></div>`));
      assert.ok(match, `row ${testId} is missing`);
      return match[1].replace(/<[^>]+>/g, '|').replace(/&quot;/g, '"').split('|').map((s) => s.trim()).filter(Boolean).join(' ');
    };
    assert.match(html, /<dl[^>]*data-testid="athlete-week-line"/);
    assert.equal(rowText('athlete-week-km'), 'ק"מ 0/45');
    assert.equal(rowText('athlete-week-scheduled'), 'משובץ 34.2');
    assert.equal(rowText('athlete-week-suggested'), 'מוצעים 15');
    assert.equal(rowText('athlete-week-over'), 'מעל היעד 4.2');
    assert.equal(rowText('athlete-week-quality'), 'איכות 0/2');

    // Suggestions hidden: no suggested km and nothing over the target.
    const hidden = renderToStaticMarkup(createElement(AthleteWeekSummary, { context, result, active: false, busy: false, onApprove: () => {} })).replace(/<[^>]+>/g, '');
    assert.doesNotMatch(hidden, /מוצעים/);
    assert.doesNotMatch(hidden, /מעל היעד/);
  } finally {
    await server.close();
  }
});
