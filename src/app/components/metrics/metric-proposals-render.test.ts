import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const proposal = {
  proposalId: 'p1',
  athleteId: 'a 1',
  athleteName: 'Dana Levi',
  metric: 'thresholdPaceSeconds',
  unit: 'sec_per_km',
  proposedValue: 275,
  currentValue: 280,
  source: 'garmin',
  reason: 'garmin_vo2max',
  evidence: { vo2Max: 54, previousVo2Max: 52, vdot: 51.3 },
  status: 'pending',
  createdAt: '2026-10-15T06:00:00Z',
  decidedAt: null,
  appliedValue: null,
  rejectReason: null,
};

test('a pending proposal shows its values, source, reason and the three decisions', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const { MetricProposalList } = await server.ssrLoadModule('/src/app/components/metrics/MetricProposalList.tsx');
    // Vite owns react-router here, so the test's MemoryRouter and the component's Link share one context.
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(MetricProposalList, {
      items: [proposal],
      showAthlete: true,
      back: { to: '/planning', label: 'Home' },
      onDecided: () => {},
    })));
    assert.match(html, /href="\/planning\/athlete-view\?athleteId=a%201"/);
    assert.match(html, />Dana Levi</);
    assert.match(html, />Threshold pace</);
    assert.match(html, />Garmin</);
    assert.match(html, /dir="ltr">4:40 \/km</);
    assert.match(html, /dir="ltr">4:35 \/km</);
    assert.match(html, />0:05 faster per km</);
    assert.match(html, /Garmin VO2max 52 → 54, about VDOT 51.3/);
    assert.match(html, /aria-label="Approve Threshold pace 4:35 \/km"/);
    assert.match(html, />Another value</);
    assert.match(html, /aria-label="Reject Threshold pace 4:35 \/km"/);
    // The arrow mirrors in RTL.
    assert.match(html, /rtl:rotate-180/);

    const own = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(MetricProposalList, { items: [proposal], onDecided: () => {} })));
    assert.doesNotMatch(own, /athlete-view/);
  } finally {
    await server.close();
  }
});

test('the source badge names where a value came from, and nothing without a source', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { MetricSourceBadge } = await server.ssrLoadModule('/src/app/components/metrics/MetricSourceBadge.tsx');
    assert.match(renderToStaticMarkup(createElement(MetricSourceBadge, { source: 'coach' })), />Coach</);
    assert.match(renderToStaticMarkup(createElement(MetricSourceBadge, { source: 'derived' })), />Calculated</);
    assert.equal(renderToStaticMarkup(createElement(MetricSourceBadge, { source: null })), '');
  } finally {
    await server.close();
  }
});

test('the health-permission notice reuses the Garmin warning with its own text', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { GarminWorkoutPermissionWarning } = await server.ssrLoadModule('/src/app/components/GarminWorkoutPermissionWarning.tsx');
    const { GARMIN_HEALTH_PERMISSION_WARNING } = await server.ssrLoadModule('/src/app/utils/garminConnectionUi.ts');
    const html = renderToStaticMarkup(createElement(GarminWorkoutPermissionWarning, { message: GARMIN_HEALTH_PERMISSION_WARNING, onReconnect: () => {} }));
    assert.ok(html.includes(GARMIN_HEALTH_PERMISSION_WARNING.replace(/'/g, '&#x27;')));
    assert.match(html, />Reconnect Garmin<\/button>/);
  } finally {
    await server.close();
  }
});

test('a recalculated workout carries the "updated from the profile" badge', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const { TargetsRefreshedBadge } = await server.ssrLoadModule('/src/app/components/planning/WorkoutCodeChip.tsx');
    const html = renderToStaticMarkup(createElement(TargetsRefreshedBadge, { refreshedAt: '2026-10-16T09:00:00Z' }));
    assert.match(html, />Updated from the profile</);
    assert.match(html, /title="Paces and heart rate were recalculated from the profile on 16\/10\/2026"/);
    assert.equal(renderToStaticMarkup(createElement(TargetsRefreshedBadge, { refreshedAt: null })), '');
  } finally {
    await server.close();
  }
});
