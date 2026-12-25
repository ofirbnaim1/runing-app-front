import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { noteKeyOf } from '../coach/proposal-review/proposal-debrief.ts';
import { weekStartOf } from '../coach/proposal-review/proposal-review.ts';
import { rejectReasonKey } from './reject-reason.ts';
import { heDictionary as he } from '../../i18n/he/index.ts';

// Owner 2026-12-25: "כשאני דוחה הצעה, ישר תפתח חלון שאוכל לרשום מה הסיבה". דחיית ההצעה opens a reason sheet at once;
// the reason is saved as the coach's note on that debrief entry, so the proposals debrief and the daily notes read it.

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
const hook = read('src/app/components/coach-board/useWeekAutofill.ts');
const board = read('src/app/components/coach-board/CoachBoard.tsx');

test('the reason lands on the same debrief entry as the rejected suggestion (quality and long run)', () => {
  const quality = rejectReasonKey({ date: '2026-12-31', code: 'FRTK·2×(6m@HM+5m@T)·18K' });
  assert.equal(quality.itemKey, noteKeyOf({ key: 'x', proposed: { date: '2026-12-31', code: 'FRTK·2×(6m@HM+5m@T)·18K', name: null, distanceKm: null } }));
  assert.equal(quality.weekStart, weekStartOf('2026-12-31'));
  const long = rejectReasonKey({ date: '2027-01-02', code: null });
  assert.equal(long.itemKey, noteKeyOf({ key: 'x', proposed: { date: '2027-01-02', code: null, name: null, distanceKm: null } }));
});

test('every non-quiet rejection of a quality session or long run asks for the reason; a quiet one never does', () => {
  // One place for the card, the ghost ✕ and the panel ✕: rejectDay.
  assert.match(hook, /const pick = quiet \? undefined : results\.get\(athleteId\)\?\.suggestions\.find\(\(item\) => item\.date === date && \(item\.kind === 'quality' \|\| item\.kind === 'long'\)\)/);
  assert.match(hook, /if \(saved && pick\) \{\s*setRejectReason\(/);
  assert.match(board, /<RejectReasonSheet\s+target=\{autofill\.rejectReason\}/);
});

test('the reason sheet speaks Hebrew', () => {
  assert.equal(he['Why was it rejected?'], 'סיבת הדחייה');
  assert.equal(he['What did not fit in the suggestion'], 'מה לא התאים בהצעה');
  assert.equal(he['Saved in the proposals debrief'], 'נשמר בתחקיר ההצעות');
  assert.equal(he['The reason was saved in the proposals debrief.'], 'הסיבה נשמרה בתחקיר ההצעות.');
  assert.ok(he.Skip && he.Save);
});
