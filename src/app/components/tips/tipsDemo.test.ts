import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoDaysLeft, roadFor } from './tipsDemo.ts';

const at = (iso: string) => new Date(iso + 'T10:00:00');

test('the demo race counts down by the local day and ends after its date', () => {
  assert.equal(demoDaysLeft(at('2026-12-14')), 7);
  assert.equal(demoDaysLeft(at('2026-12-21')), 0);
  assert.equal(demoDaysLeft(at('2026-12-22')), -1);
});

test('only the owner gets the demo road, and a real near race wins over it', () => {
  assert.equal(roadFor(null, 'someone@example.com', at('2026-12-14')), null);
  assert.equal(roadFor(null, 'someone@example.com', at('2026-12-14'), false), null);
  const demo = roadFor(null, 'x', at('2026-12-14'), true);
  assert.equal(demo?.daysLeft, 7);
  assert.equal(demo?.name, 'המירוץ שלך');
  assert.equal(roadFor({ name: 'חצי מרתון טבריה', daysUntil: 3 }, 'x', at('2026-12-14'), true)?.name, 'חצי מרתון טבריה');
  assert.equal(roadFor({ name: 'רחוק', daysUntil: 40 }, 'x', at('2026-12-14'), true)?.daysLeft, 7);
  assert.equal(roadFor(null, 'x', at('2026-12-22'), true), null);
});
