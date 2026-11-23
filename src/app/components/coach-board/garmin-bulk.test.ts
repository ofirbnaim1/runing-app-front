import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  applySendResults,
  countPendingGarmin,
  describeGarminSkipReason,
  formatDateList,
  groupByAthlete,
  sendSelection,
  groupSkipped,
  mergeSendResponse,
  pendingBadgeCount,
  shouldContinueSending,
  summarizeSend,
} from './garmin-bulk.ts';
import { setLang } from '../../i18n/i18n.ts';

setLang('he');

const today = '2026-10-18';
const a = (id: string, extra: Record<string, unknown> = {}) => ({ assignedWorkoutId: id, status: 'assigned', deliveryStatus: 'not_sent', scheduledDate: '2026-10-20', ...extra });

test('pending = scheduled, not sent or failed, saved, today or later', () => {
  const list = [
    a('1'), a('2', { deliveryStatus: 'failed' }), a('3', { deliveryStatus: 'sent' }), a('4', { status: 'cancelled' }),
    a('pending:x'), a('5', { scheduledDate: '2026-10-01' }), a('6', { scheduledDate: today }),
  ];
  assert.equal(countPendingGarmin(list, today), 3);
});

test('badge follows local changes after the server answered', () => {
  assert.equal(pendingBadgeCount(null, 4), 4);
  assert.equal(pendingBadgeCount({ count: 20, localAtFetch: 4 }, 6), 22);
  assert.equal(pendingBadgeCount({ count: 20, localAtFetch: 4 }, 0), 16);
  assert.equal(pendingBadgeCount({ count: 1, localAtFetch: 4 }, 0), 0);
});

test('skip codes read in Hebrew, never raw English', () => {
  assert.equal(describeGarminSkipReason('garmin_not_connected'), 'לא מחובר ל-Garmin');
  assert.equal(describeGarminSkipReason('weird_code'), 'לא ניתן לשליחה');
  assert.equal(describeGarminSkipReason('אין הרשאה'), 'אין הרשאה');
});

test('confirmation groups by athlete with sorted dates', () => {
  const groups = groupByAthlete([
    { assignedWorkoutId: '1', athleteEmail: 'b@x.com', athleteName: 'בני', date: '2026-10-21' },
    { assignedWorkoutId: '2', athleteEmail: 'a@x.com', athleteName: 'אבי', date: '2026-10-22' },
    { assignedWorkoutId: '3', athleteEmail: 'A@x.com', athleteName: 'אבי', date: '2026-10-20' },
  ]);
  assert.deepEqual(groups.map((g) => [g.name, g.count, g.dates]), [['אבי', 2, ['2026-10-20', '2026-10-22']], ['בני', 1, ['2026-10-21']]]);
  assert.equal(formatDateList(['2026-10-20', '2026-10-22', '2026-10-20']), '20/10 · 22/10');
  const skipped = groupSkipped([{ assignedWorkoutId: '9', athleteEmail: 'c@x.com', athleteName: 'גיל', date: '2026-10-20', reason: 'garmin_not_connected' }]);
  assert.equal(skipped[0].label, 'לא מחובר ל-Garmin');
});

test('summary line: sent workouts, athletes and failures', () => {
  const results = [
    ...Array.from({ length: 3 }, (_, i) => ({ assignedWorkoutId: `s${i}`, athleteEmail: i < 2 ? 'a@x.com' : 'b@x.com', athleteName: 'x', date: '2026-10-20', ok: true })),
    { assignedWorkoutId: 'f', athleteEmail: 'c@x.com', athleteName: 'y', date: '2026-10-20', ok: false, errorCode: 'GARMIN_REJECTED' },
  ];
  assert.equal(summarizeSend(results).text, 'נשלחו 3 אימונים לשני ספורטאים · אחד נכשל');
  assert.equal(summarizeSend([]).text, 'לא נשלח דבר');
});

test('results land on the board cards', () => {
  const next = applySendResults([a('1'), a('2'), a('3')], [
    { assignedWorkoutId: '1', athleteEmail: '', athleteName: '', date: '', ok: true },
    { assignedWorkoutId: '2', athleteEmail: '', athleteName: '', date: '', ok: false, errorCode: 'GARMIN_UNAVAILABLE' },
  ], '2026-10-18T10:00:00Z');
  assert.deepEqual(next.map((x) => x.deliveryStatus), ['sent', 'failed', 'not_sent']);
  assert.equal(next[1].lastDeliveryErrorCode, 'GARMIN_UNAVAILABLE');
  assert.equal(countPendingGarmin(next, today), 2);
});

test('a capped run continues only while new workouts come back', () => {
  const res = (ids: string[], remaining: number) => ({ sent: 0, failed: 0, skipped: 0, remaining, results: ids.map((id) => ({ assignedWorkoutId: id, athleteEmail: '', athleteName: '', date: '', ok: false })) });
  assert.equal(shouldContinueSending(res(['1'], 0), new Set()), false);
  assert.equal(shouldContinueSending(res(['1'], 5), new Set()), true);
  assert.equal(shouldContinueSending(res(['1'], 5), new Set(['1'])), false);
  const merged = mergeSendResponse({ results: [], skippedItems: [], remaining: 0 }, res(['1'], 2));
  assert.equal(merged.remaining, 2);
});

test("the board header sits in the page's title row and carries the Garmin button", () => {
  const board = readFileSync(new URL('./CoachBoard.tsx', import.meta.url), 'utf8');
  assert.match(board, /data-testid="coach-board-header"/);
  // 2026-11-23 redesign: the tools are the title row's actions, no longer a sticky bar over the table.
  assert.match(board, /<ShellTopbarActions>\s*<div className="g-board-bar /);
  assert.match(board, /<GarminBulkSend/);
  const sheet = readFileSync(new URL('./GarminBulkSend.tsx', import.meta.url), 'utf8');
  assert.match(sheet, /previewGarminSendPending/);
  assert.match(sheet, /sendGarminPending/);
  assert.match(sheet, /disabled=\{badge === 0\}/);
});

test('send selection: all checked sends with no filter, unchecked athletes are left out', () => {
  const item = (email: string, id: string) => ({ assignedWorkoutId: id, athleteEmail: email, athleteName: email, date: '2026-10-25' });
  const groups = groupByAthlete([item('a@x', '1'), item('a@x', '2'), item('b@x', '3'), item('c@x', '4')] as never[]);
  assert.deepEqual(sendSelection(groups, new Set()), { emails: undefined, count: 4, athletes: 3 });
  assert.deepEqual(sendSelection(groups, new Set(['b@x'])), { emails: ['a@x', 'c@x'], count: 3, athletes: 2 });
  assert.deepEqual(sendSelection(groups, new Set(['a@x', 'b@x', 'c@x'])), { emails: [], count: 0, athletes: 0 });
});
