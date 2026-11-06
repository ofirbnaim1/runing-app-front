import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import type { SeasonPlan, SeasonPlanContextResponse, SeasonWeek } from '../../../api/planning-contracts';

async function withCard<T>(run: (card: unknown) => T) {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const module = await server.ssrLoadModule('/src/app/components/coach/season/SeasonPlanCard.tsx');
    return run(module.SeasonPlanCardView);
  } finally {
    await server.close();
  }
}

const week = (number: number, weekStart: string, extra: Partial<SeasonWeek> = {}): SeasonWeek => ({
  number,
  weekStart,
  phase: 'build',
  deload: false,
  deloadByCoach: false,
  postRace: false,
  sources: {},
  races: [],
  ...extra,
});

const plan = (status: SeasonPlan['status']): SeasonPlan => ({
  clubId: 'c',
  athleteId: 'a',
  status,
  raceGoalId: 'g',
  raceName: 'Seville',
  raceDate: '2027-02-21',
  raceDistanceKm: 42.2,
  startWeek: '2026-11-01',
  deloadEvery: 4,
  blocks: [{ phase: 'build', weeks: 2, keySession: 'tempo_t', secondSession: 'intervals', longRun: 'easy' }],
  weeks: [week(1, '2026-11-01', { plannedKm: 90, longKm: 24 }), week(2, '2026-11-08')],
  updatedAt: '',
  updatedByEmail: '',
});

const context = (extra: Partial<SeasonPlanContextResponse>): SeasonPlanContextResponse => ({
  races: [{ goalId: 'g', name: 'Seville', date: '2027-02-21', distanceKm: 42.2, priority: 'A', daysUntil: 107 }],
  startingPoint: {},
  warnings: [],
  today: '2026-11-03',
  ...extra,
});

const render = (card: unknown, value: SeasonPlanContextResponse) =>
  renderToStaticMarkup(createElement(card as never, { context: value, onOpen: () => undefined, onAddRace: () => undefined } as never));

test('no target race asks for a goal, not a season', async () => {
  await withCard((card) => {
    const html = render(card, context({ races: [] }));
    assert.match(html, /data-testid="season-add-goal"/);
    assert.doesNotMatch(html, /data-testid="season-build"/);
  });
});

test('a race without a plan offers to build one and names the race', async () => {
  await withCard((card) => {
    const html = render(card, context({ draft: plan('draft') }));
    assert.match(html, /data-testid="season-build"/);
    assert.match(html, /Seville/);
    assert.match(html, /107/);
  });
});

test('a saved draft says so and offers to go on', async () => {
  await withCard((card) => {
    const html = render(card, context({ plan: plan('draft') }));
    assert.match(html, /g-badge/);
    assert.doesNotMatch(html, /data-testid="season-build"/);
  });
});

test('an approved season shows where the athlete is and a week without numbers stays empty', async () => {
  await withCard((card) => {
    const during = render(card, context({ plan: plan('approved'), today: '2026-11-03' }));
    assert.match(during, /data-current="true"/);
    assert.match(during, />90</);

    const pending = render(card, context({ plan: plan('approved'), today: '2026-11-10' }));
    assert.match(pending, /—/);
    assert.doesNotMatch(pending, />90</);
  });
});
