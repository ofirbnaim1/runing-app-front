import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

function group(stepIndex: number, intensity: string, over: Record<string, unknown> = {}) {
  return {
    stepIndex,
    intensity,
    durationType: 'distance',
    plannedDistanceKm: 1,
    plannedTimeSeconds: 0,
    plannedNotes: '',
    hasActualData: true,
    hasReliableMapping: true,
    actualSummary: { lapCount: 1, distanceKm: 1, timeSeconds: 258, time: '', avgPace: '', avgHr: 162 },
    plannedPace: 255,
    plannedPaceMin: 250,
    plannedPaceMax: 260,
    actualPace: 258,
    plannedPaceCandidates: [],
    actualLaps: [],
    ...over,
  };
}

const noPace = { plannedPace: 0, plannedPaceMin: 0, plannedPaceMax: 0 };

test('the planned-vs-actual card renders the ring, tiles, strip and legend in Hebrew', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
  i18n.setLang('he');
  try {
    const mod = await server.ssrLoadModule('/src/app/components/workouts/PlannedVsActualCard.tsx');
    const compliance = await server.ssrLoadModule('/src/app/utils/workoutCompliance.ts');
    const groups = [
      group(0, 'warmup', { ...noPace, plannedDistanceKm: 2 }),
      group(1, 'active'),
      group(2, 'recovery', { ...noPace, plannedDistanceKm: 0.2 }),
      group(3, 'active', { actualPace: 275, actualSummary: { lapCount: 1, distanceKm: 1, timeSeconds: 275, time: '', avgPace: '', avgHr: 170 } }),
      group(4, 'active', { hasActualData: false }),
    ];
    const steps = [
      { stepIndex: 1, targetType: 'pace', targetLow: 250, targetHigh: 260, tolerance: 5, result: 'in_range' },
      { stepIndex: 3, targetType: 'pace', targetLow: 250, targetHigh: 260, tolerance: 5, result: 'slow', paceScore: 0, deviationSeconds: 15 },
    ];
    const complianceDto = { score: 0.82, stepsHit: 1, stepsTotal: 3, paceAccuracy: 0.9, distanceAccuracy: 0.95, plannedDistanceKm: 5, steps };
    const html = renderToStaticMarkup(createElement(mod.PlannedVsActualCard as never, {
      workout: { avgHr: 160, avgPace: '4:30', totalDistanceKm: 4.6, totalTimeSeconds: 1300 },
      groups,
      complianceSteps: compliance.indexComplianceSteps(steps),
      complianceView: compliance.buildComplianceSummaryView(complianceDto),
      title: 'Intervals',
      dateText: '18 באוק׳',
      tone: 'actual',
      mode: 'full',
    }));
    assert.match(html, /תכנון מול ביצוע/);
    assert.match(html, /82%/);
    assert.match(html, /1 מתוך 3 חזרות בטווח היעד/);
    assert.match(html, /data-testid="pva-tile-distance"/);
    assert.match(html, /קצב בחזרות/);
    assert.match(html, /יעד .*4:10.*4:20/);
    assert.equal((html.match(/data-testid="step-strip-block-\d"/g) ?? []).length, 5);
    assert.match(html, /data-status="in_range"/);
    assert.match(html, /data-status="big"/);
    assert.match(html, /data-status="not_run"/);
    // Pace axis with round ticks, fills rise to the pace run, the rep's pace written above it.
    assert.match(html, /data-testid="step-strip-axis"/);
    assert.match(html, /דק&#x27;\/ק&quot;מ/);
    assert.match(html, /data-testid="step-strip-fill-3"/);
    assert.match(html, /data-testid="step-strip-pace-3"[^>]*>4:35</);
    for (const word of ['בטווח', 'מהיר מהיעד', 'איטי מהיעד']) assert.ok(html.includes(word), word);
    assert.match(html, /פירוט לפי צעדים/);
    assert.match(html, /aria-expanded="false"/);
    // The table is closed until asked for.
    assert.doesNotMatch(html, /workout-comparison-table/);
    assert.doesNotMatch(html, /ריצה חופשית|ריצת Garmin/);
  } finally {
    await server.close();
  }
});

test('without a score the card still shows the structure and no ring', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  const i18n = await server.ssrLoadModule('/src/app/i18n/i18n.ts');
  i18n.setLang('he');
  try {
    const mod = await server.ssrLoadModule('/src/app/components/workouts/PlannedVsActualCard.tsx');
    const html = renderToStaticMarkup(createElement(mod.PlannedVsActualCard as never, {
      workout: { avgHr: 0, avgPace: '5:00', totalDistanceKm: 3, totalTimeSeconds: 900 },
      groups: [group(0, 'active', noPace), group(1, 'active', noPace)],
      complianceSteps: new Map(),
      complianceView: null,
      title: 'Easy',
      dateText: '',
      tone: 'actual',
      mode: 'full',
    }));
    assert.doesNotMatch(html, /data-glass="ring"/);
    assert.equal((html.match(/data-testid="step-strip-block-\d"/g) ?? []).length, 2);
    assert.match(html, /data-testid="pva-tile-rep-pace"/);
  } finally {
    await server.close();
  }
});
