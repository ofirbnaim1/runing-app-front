import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('Home week and recent-runs cards open by tapping, a chevron by the title, no footer link', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', ssr: { noExternal: ['react-router'] } });
  try {
    const { HomeWeekStrip } = await server.ssrLoadModule('/src/app/components/home/HomeWeekStrip.tsx');
    const { RecentRunsCard } = await server.ssrLoadModule('/src/app/components/home/RecentRunsCard.tsx');
    const { MemoryRouter } = await server.ssrLoadModule('react-router');
    const inRouter = (element: unknown) => renderToStaticMarkup(createElement(MemoryRouter as never, null, element as never));

    const days = ['S', 'M'].map((weekday, index) => ({ key: String(index), dayNumber: String(25 + index), weekday, state: 'done', isToday: index === 1, ariaLabel: weekday }));
    const progress = { doneKm: 10, totalKm: 20, percent: 50, deltaKm: 0, volumeText: '10 of 20 km', compareText: '' };
    const week = inRouter(createElement(HomeWeekStrip as never, { days, progress } as never));
    assert.match(week, /<a[^>]*class="g-stretch"[^>]*href="\/progress"|<a[^>]*href="\/progress"[^>]*class="g-stretch"/, 'the whole week card links to Progress');
    assert.match(week, /class="g-stretch-body/);
    assert.match(week, /data-card-header=""[\s\S]*data-card-chevron=""/, 'chevron sits in the header row');
    assert.doesNotMatch(week, /data-card-footer/, 'no "Progress" footer link');

    const run = { activityId: 'r1', workoutName: 'Easy', totalDistanceKm: 8, avgPace: '5:12', executionStatus: 'completed', type: 'planned' };
    const recent = inRouter(createElement(RecentRunsCard as never, { runs: [run], onOpen: () => undefined, formatDay: () => 'Yesterday', isUnread: () => false } as never));
    assert.match(recent, /<a[^>]*href="\/workouts\?view=list"[^>]*>\s*<h2 id="recent-workouts-heading"[\s\S]*?data-card-chevron=""[\s\S]*?<\/a>/, 'the header row (title + chevron) opens the list');
    assert.doesNotMatch(recent, /data-card-footer|>All</, 'no "All" footer link');
    assert.match(recent, /<button[^>]*>[\s\S]*Easy/, 'each row still opens its run');
  } finally {
    await server.close();
  }
});
