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

test('no target race offers a goal with no race, and still a race goal', async () => {
  await withCard((card) => {
    const html = render(card, context({ races: [] }));
    assert.match(html, /data-testid="season-add-goal"/);
    assert.match(html, /data-testid="season-build"/);
    assert.match(html, /a goal with no race like 5 km non-stop/);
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

test('an approved season says what comes next: the week that waits for the weekly approval, with the way there', async () => {
  await withCard((card) => {
    const show = (value: SeasonPlanContextResponse, extra: Record<string, unknown> = { onNextStep: () => undefined }) =>
      renderToStaticMarkup(createElement(card as never, { context: value, onOpen: () => undefined, onAddRace: () => undefined, ...extra } as never));
    // Tuesday of week 1, nothing scheduled: this week is still the one to approve.
    const first = show(context({ plan: plan('approved'), today: '2026-11-03' }));
    assert.match(first, /data-testid="season-next-step" data-state="waiting"/);
    assert.match(first, /1–7\.11/);
    assert.match(first, /data-testid="season-to-proposal"/);
    // The way there is its own control, outside the button that opens the season.
    assert.ok(first.indexOf('season-to-proposal') > first.indexOf('</button>'));
    // Thursday: next week is the one, and once it holds workouts the line is quiet.
    assert.match(show(context({ plan: plan('approved'), today: '2026-11-05' })), /8–14\.11/);
    const scheduled = show(context({
      plan: plan('approved'),
      today: '2026-11-05',
      progress: { weeks: [{ number: 2, weekStart: '2026-11-08', finished: false, assignedKm: 40, doneKm: 0 }] },
    }));
    assert.match(scheduled, /data-state="scheduled"/);
    // A draft has no next step yet, and a card with no way to the proposal shows none.
    assert.doesNotMatch(show(context({ plan: plan('draft'), today: '2026-11-03' })), /season-next-step/);
    assert.doesNotMatch(show(context({ plan: plan('approved'), today: '2026-11-03' }), {}), /season-next-step/);
  });
});

test('an approved plan of earlier rules says so and offers the update; a current one, a draft, and a card with no update do not', async () => {
  await withCard((card) => {
    const old = { warnings: [{ code: 'rules_updated' }] } as Partial<SeasonPlanContextResponse>;
    const offer = (value: SeasonPlanContextResponse, extra: Record<string, unknown> = { onRecompute: () => undefined }) =>
      renderToStaticMarkup(createElement(card as never, { context: value, onOpen: () => undefined, onAddRace: () => undefined, ...extra } as never));
    const html = offer(context({ plan: plan('approved'), ...old }));
    assert.match(html, /data-testid="season-rules-updated"/);
    assert.match(html, /data-testid="season-recompute"/);
    // The update is its own control, outside the button that opens the season.
    assert.ok(html.indexOf('season-recompute') > html.indexOf('</button>'));
    assert.doesNotMatch(offer(context({ plan: plan('approved') })), /season-rules-updated/);
    assert.doesNotMatch(offer(context({ plan: plan('draft'), ...old })), /season-rules-updated/);
    assert.doesNotMatch(offer(context({ plan: plan('approved'), ...old }), {}), /season-rules-updated/);
    assert.match(offer(context({ plan: plan('approved') }), { onRecompute: () => undefined, recompute: 'done' }), /data-testid="season-recomputed"/);
  });
});

test('a plan is built per athlete: the card never offers to apply it to others, and an older copy names where it came from', async () => {
  await withCard((card) => {
    const show = (value: SeasonPlanContextResponse, extra: Record<string, unknown>) =>
      renderToStaticMarkup(createElement(card as never, { context: value, onOpen: () => undefined, onAddRace: () => undefined, ...extra } as never));
    // 2026-11-15: "apply also to" was removed (an online coach tailors each athlete's plan). Not offered, also for a
    // plan that copies were made from.
    assert.doesNotMatch(show(context({ plan: plan('approved'), copyCount: 2 }), {}), /season-apply/);

    const copy = { ...plan('draft'), copiedFromAthleteId: 'x', copiedAt: '2026-11-14T10:00:00Z' };
    const named = show(context({ plan: copy }), { originName: 'Noa' });
    assert.match(named, /data-testid="season-origin"/);
    assert.match(named, /Noa/);
    assert.match(show(context({ plan: copy }), {}), /data-testid="season-origin"/);
    assert.doesNotMatch(show(context({ plan: plan('draft') }), { originName: 'Noa' }), /season-origin/);
  });
});

test('a training block with no race names itself, its length and its last day, never a race', async () => {
  await withCard((card) => {
    // raceDate is the Sunday after the last week: the block ends the day before.
    const block = { ...plan('approved'), raceGoalId: '', raceName: '', raceDate: '2026-11-15', noRace: true };
    const html = render(card, context({ plan: block, races: [], today: '2026-11-03' }));
    assert.match(html, /data-testid="season-block-line"/);
    assert.match(html, /Training block with no race · 2 weeks · until/);
    assert.match(html, /14/);
    assert.doesNotMatch(html, /Seville/);
    assert.doesNotMatch(render(card, context({ plan: plan('approved') })), /season-block-line/);
  });
});

test('the card shows the bars filled, what was done this week and a deviation', async () => {
  await withCard((card) => {
    const html = render(card, context({
      plan: plan('approved'),
      today: '2026-11-03',
      progress: {
        weeks: [{ number: 1, weekStart: '2026-11-01', finished: false, assignedKm: 60, doneKm: 33.34 }],
        deviation: { reasons: ['volume'], fromWeek: 7, toWeek: 8 },
      },
    }));
    assert.match(html, /g-season-fill/);
    assert.match(html, />33\.3</);
    assert.match(html, /data-testid="season-deviation"/);
  });
});

test('no deviation, no row', async () => {
  await withCard((card) => {
    const html = render(card, context({ plan: plan('approved'), today: '2026-11-03', progress: { weeks: [] } }));
    assert.doesNotMatch(html, /season-deviation/);
    assert.doesNotMatch(html, /g-season-fill/);
  });
});

async function withDetail<T>(run: (detail: unknown) => T) {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const module = await server.ssrLoadModule('/src/app/components/coach/season/SeasonWeekDetail.tsx');
    return run(module.SeasonWeekDetail);
  } finally {
    await server.close();
  }
}

test('a week run well over its plan says so; one on the plan says nothing', async () => {
  await withDetail((detail) => {
    const season = plan('approved');
    const progress = { number: 1, weekStart: '2026-11-01', finished: true, doneKm: 120 };
    const render = (abovePlan: boolean) => renderToStaticMarkup(createElement(detail as never, {
      plan: season, week: season.weeks[0], progress: { ...progress, abovePlan },
    } as never));
    assert.match(render(true), /season-above-plan/);
    assert.doesNotMatch(render(false), /season-above-plan/);
  });
});

test('a finished week reads plan, assigned and done, with a mark on each goal', async () => {
  await withDetail((detail) => {
    const season = plan('approved');
    const html = renderToStaticMarkup(createElement(detail as never, {
      plan: season,
      week: season.weeks[0],
      progress: {
        number: 1,
        weekStart: '2026-11-01',
        finished: true,
        assignedKm: 88,
        doneKm: 70.04,
        longestRunKm: 25,
        volumeMet: false,
        longMet: true,
        keyMet: true,
        keySession: { assignedWorkoutId: 'w', name: 'TMPO 5K', scheduledDate: '2026-11-03', status: 'completed', stepsHit: 3, stepsTotal: 4 },
      },
    } as never));
    assert.match(html, />70</);
    assert.match(html, /TMPO 5K/);
    assert.match(html, /g-tone-bad/);
    assert.match(html, /g-tone-good/);
    assert.doesNotMatch(html, /<input/);
  });
});
