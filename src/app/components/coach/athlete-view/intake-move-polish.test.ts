import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { formatRelativeTime } from '../../../utils/coachInbox.ts';
import { setLang } from '../../../i18n/i18n.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the coach row says "לפני 4 דקות", never "4m", and one hour reads "לפני שעה"', () => {
  setLang('he');
  const now = new Date('2026-11-23T14:14:00Z');
  assert.equal(formatRelativeTime('2026-11-23T14:10:00Z', now), 'לפני 4 דקות');
  assert.equal(formatRelativeTime('2026-11-23T14:13:00Z', now), 'לפני דקה');
  assert.equal(formatRelativeTime('2026-11-23T13:10:00Z', now), 'לפני שעה');
  setLang('en');
});

test('the reason on a coach row has no ring around it (the neutral tone draws one with a shadow)', () => {
  assert.match(read('../../../../styles/glass.css'), /\.g-cm-reason\.g-badge \{[^}]*box-shadow: none/);
});

test('the improve answer points to the target in reading order, not with a plain "→"', () => {
  const panel = read('./AthleteIntakePanel.tsx');
  assert.doesNotMatch(panel, /`→ \$\{/);
  assert.match(panel, /ArrowRight[^>]*rtl:rotate-180/);
});
