// Treadmill paces typed by the athlete (owner 2026-12-09): the button shows only for the athlete on a treadmill run,
// the coach sees only the tag and the treadmill / watch switch, and the segments table keeps the watch's km struck
// through under each changed row.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { StepBlock } from '../../utils/plannedVsActualSummary.ts';
import type { ManualSplitsDto, WorkoutLapDto } from '../../api/contracts.ts';

const lap = (lapIndex: number, distanceKm: number, seconds: number) => ({ lapIndex, distanceKm, durationSeconds: seconds, movingDurationSeconds: seconds } as unknown as WorkoutLapDto);

const block = (over: Partial<StepBlock>): StepBlock => ({
  key: `b${over.stepIndex ?? 0}`, stepIndex: 0, kind: 'work', repNumber: 1, status: 'in_range', splitLabel: '1 km',
  plannedDistanceKm: 1, plannedTimeSeconds: null, actualDistanceKm: 1.08, actualTimeSeconds: 240,
  targetUnit: 'pace', targetFast: 220, targetSlow: 230, oneSided: false,
  actualPaceSeconds: 222, avgHr: 160, deviation: 0, widthPercent: 10, completionShare: 1, partial: false, workLabel: 'rep',
  ...over,
});

const manual: ManualSplitsDto = {
  savedAt: '2026-12-09T10:00:00Z',
  applied: true,
  watchTotalDistanceKm: 2,
  laps: [{ lapIndex: 1, distanceKm: 1.08, watchDistanceKm: 1 }],
} as ManualSplitsDto;

const state = (over: Record<string, unknown>) => ({
  activityId: 'a1', canEdit: true, manual: null, view: 'treadmill', onView: () => undefined, onChanged: () => undefined,
  laps: [lap(1, 1.08, 240)], workoutName: null, ...over,
});

test('the athlete gets the button; once saved, the tag and the switch; the coach never edits', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { TreadmillPaces } = await server.ssrLoadModule('/src/app/components/workouts/TreadmillPacesEditor.tsx');
    const athlete = renderToStaticMarkup(createElement(TreadmillPaces, { state: state({}) }));
    assert.match(athlete, /data-testid="treadmill-open"/);
    // Lilac like "How did it feel?" in the run header, so the athlete notices it (owner, 2026-12-09).
    assert.match(athlete, /class="g-meta-action g-tm-open"/);
    // One wording for the run page and Home's Today card (owner, 2026-12-12).
    assert.match(athlete, /(כיול קצב במסילה|Treadmill pace calibration)/);
    assert.doesNotMatch(athlete, /(עדכון קצבים מהמסילה|Update paces from the treadmill)/);

    const saved = renderToStaticMarkup(createElement(TreadmillPaces, { state: state({ manual }) }));
    assert.doesNotMatch(saved, /treadmill-open/);
    assert.match(saved, /(מהמסילה|From the treadmill)/);
    assert.match(saved, /data-testid="treadmill-edit"/);
    assert.match(saved, /data-testid="treadmill-revert"/);

    const coach = renderToStaticMarkup(createElement(TreadmillPaces, { state: state({ canEdit: false, manual }) }));
    assert.match(coach, /(מהמסילה|From the treadmill)/);
    assert.doesNotMatch(coach, /treadmill-(open|edit|revert)/);
    const coachNothing = renderToStaticMarkup(createElement(TreadmillPaces, { state: state({ canEdit: false }) }));
    assert.doesNotMatch(coachNothing, /treadmill-open/);
  } finally {
    await server.close();
  }
});

test('the segments table shows the treadmill km with the watch km struck through, only where it changed', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { SegmentsTable } = await server.ssrLoadModule('/src/app/components/workouts/review/ReviewCards.tsx');
    const blocks = [
      block({ stepIndex: 1, key: 'r1', laps: [lap(1, 1.08, 240)] }),
      block({ stepIndex: 3, key: 'r3', actualDistanceKm: 1, laps: [lap(2, 1, 240)] }),
    ];
    const html = renderToStaticMarkup(createElement(SegmentsTable, { blocks, manualSplits: manual, headerExtra: createElement('span', { 'data-testid': 'hx' }) }));
    assert.match(html, /data-testid="review-watch-km-1"[^>]*>1\.00</);
    assert.doesNotMatch(html, /review-watch-km-3/);
    assert.match(html, /data-testid="hx"/);
    const plain = renderToStaticMarkup(createElement(SegmentsTable, { blocks }));
    assert.doesNotMatch(plain, /review-watch-km/);
  } finally {
    await server.close();
  }
});
