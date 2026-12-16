import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

async function renderReadout(week: Record<string, unknown>) {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  try {
    const ui = await server.ssrLoadModule('/src/app/components/coach/athlete-view/AthleteTrendsCards.tsx');
    const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/[⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();
    return text(renderToStaticMarkup(createElement(ui.VolumeWeekReadout as never, { week } as never)));
  } finally {
    await server.close();
  }
}

const base = { weekStart: '2026-11-29', end: '2026-12-05', runs: 5, isCurrent: false };

// Reported 2026-12-16: the coach's weekly-volume hover showed only "done from the plan" — no planned row
// when the week had no plan, and no total, so he had to add the bars up in his head.
test('the weekly volume readout always shows planned, done, unplanned and the week total', async () => {
  const unplannedOnly = await renderReadout({ ...base, plannedKm: 0, plannedDoneKm: 0, unplannedKm: 60.5, totalKm: 60.5 });
  assert.match(unplannedOnly, /Planned 0 km/);
  assert.match(unplannedOnly, /Done from the plan 0 km/);
  assert.match(unplannedOnly, /Unplanned 60\.5 km/);
  assert.match(unplannedOnly, /Total 60\.5 km/);

  const mixed = await renderReadout({ ...base, plannedKm: 70, plannedDoneKm: 60, unplannedKm: 40, totalKm: 100 });
  assert.match(mixed, /Planned 70 km/);
  assert.match(mixed, /Done from the plan 60 km · 86%/);
  assert.match(mixed, /Unplanned 40 km/);
  assert.match(mixed, /Total 100 km/);
});

test('the athlete progress card uses the same volume readout as the coach', () => {
  const athleteCard = readFileSync('src/app/components/progress/VolumeCard.tsx', 'utf8');
  assert.match(athleteCard, /<VolumeReadout title=\{title\} bar=\{bucket\} \/>/);
  assert.doesNotMatch(athleteCard, /kmVsPlan|t\('No runs'\)/);
});
