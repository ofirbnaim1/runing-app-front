import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeAthleteDeliveryFailure,
  describeCoachDeliveryFailure,
  formatCoachDeliveryFailure,
  formatSentAt,
  normalizeDeliveryErrorCode,
  resolveCoachDeliveryBadge,
  resolveDeliveryStatusUi,
} from './garminDelivery.ts';
import { GARMIN_CONNECT_PATH, GARMIN_RECONNECT_PATH } from './garminConnectionUi.ts';

// Thu 15 Oct 2026, 18:00 local time.
const NOW = new Date(2026, 9, 15, 18, 0);

function localIso(year: number, month: number, day: number, hours: number, minutes: number) {
  return new Date(year, month - 1, day, hours, minutes).toISOString();
}

test('error codes normalise, unknown codes read as UNKNOWN and empty means no code', () => {
  assert.equal(normalizeDeliveryErrorCode('GARMIN_PERMISSION_MISSING'), 'GARMIN_PERMISSION_MISSING');
  assert.equal(normalizeDeliveryErrorCode(' garmin_rejected '), 'GARMIN_REJECTED');
  assert.equal(normalizeDeliveryErrorCode('SOMETHING_NEW'), 'UNKNOWN');
  assert.equal(normalizeDeliveryErrorCode(''), null);
  assert.equal(normalizeDeliveryErrorCode(null), null);
  assert.equal(normalizeDeliveryErrorCode(undefined), null);
});

test('sent time reads as today, a weekday within the week, or a date before that', () => {
  assert.equal(formatSentAt(localIso(2026, 10, 15, 7, 12), NOW), 'Today 07:12');
  assert.equal(formatSentAt(localIso(2026, 10, 13, 7, 12), NOW), 'Tue 07:12');
  assert.equal(formatSentAt(localIso(2026, 10, 9, 21, 5), NOW), 'Fri 21:05');
  assert.equal(formatSentAt(localIso(2026, 10, 8, 7, 12), NOW), '08/10/2026 07:12');
  assert.equal(formatSentAt('', NOW), '');
  assert.equal(formatSentAt(null, NOW), '');
  assert.equal(formatSentAt('not a date', NOW), '');
});

test('athlete: a sent workout says when, and that it reaches the watch on its next sync', () => {
  const ui = resolveDeliveryStatusUi({ deliveryStatus: 'sent', sentAt: localIso(2026, 10, 13, 7, 12) }, { now: NOW });
  assert.ok(ui);
  assert.equal(ui.state, 'sent');
  assert.equal(ui.tone, 'planned');
  assert.equal(ui.title, 'Sent to Garmin · Tue 07:12');
  assert.equal(ui.hint, 'It reaches your watch the next time it syncs.');
  assert.equal(ui.action, null);

  const withoutTime = resolveDeliveryStatusUi({ deliveryStatus: 'sent', sentAt: null }, { now: NOW });
  assert.equal(withoutTime?.title, 'Sent to Garmin');
});

test('athlete: not sent and sending states', () => {
  const notSent = resolveDeliveryStatusUi({ deliveryStatus: 'not_sent' }, { now: NOW });
  assert.equal(notSent?.title, 'Not sent to Garmin yet.');
  assert.equal(notSent?.tone, 'neutral');
  assert.equal(notSent?.action, null);

  const sending = resolveDeliveryStatusUi({ deliveryStatus: 'sending' }, { now: NOW });
  assert.equal(sending?.title, 'Sending to Garmin…');
  assert.equal(sending?.hint, '');
});

test('athlete: failed sends map each code to a reason and the right action', () => {
  const cases: Array<[string | null, RegExp, string | null]> = [
    ['GARMIN_PERMISSION_MISSING', /'Workout import' turned on/, 'Reconnect Garmin'],
    ['GARMIN_RECONNECT_REQUIRED', /needs to be renewed/, 'Reconnect Garmin'],
    ['GARMIN_NOT_CONNECTED', /isn't connected/, 'Connect Garmin'],
    ['GARMIN_REJECTED', /Ask your coach to resend it\./, null],
    ['GARMIN_UNAVAILABLE', /^Garmin was unavailable\. Your coach can resend it\.$/, null],
    ['UNKNOWN', /didn't reach Garmin\. Your coach can resend it\./, null],
    [null, /didn't reach Garmin\. Your coach can resend it\./, null],
  ];

  for (const [code, reason, actionLabel] of cases) {
    const ui = resolveDeliveryStatusUi({ deliveryStatus: 'failed', lastDeliveryErrorCode: code }, { now: NOW });
    assert.ok(ui, `ui for ${code}`);
    assert.equal(ui.state, 'failed');
    assert.equal(ui.tone, 'missed');
    assert.equal(ui.title, "Couldn't send to Garmin");
    assert.match(ui.hint, reason, `reason for ${code}`);
    assert.equal(ui.action?.label ?? null, actionLabel, `action for ${code}`);
    // Reconnect must force Connect Garmin to stay open even while the status still reads "connected".
    if (ui.action) assert.equal(ui.action.path, actionLabel === 'Reconnect Garmin' ? GARMIN_RECONNECT_PATH : GARMIN_CONNECT_PATH);
  }
});

test('athlete copy never says the workout is on the watch and never leaks backend text', () => {
  const codes = [null, 'UNKNOWN', 'GARMIN_NOT_CONNECTED', 'GARMIN_PERMISSION_MISSING', 'GARMIN_RECONNECT_REQUIRED', 'GARMIN_REJECTED', 'GARMIN_UNAVAILABLE'];
  const texts = [
    ...['sent', 'sending', 'not_sent'].map((deliveryStatus) => resolveDeliveryStatusUi({ deliveryStatus }, { now: NOW })),
    ...codes.map((code) => {
      // A real assignment also carries the raw developer text; it must never reach the athlete copy.
      const assignment = { deliveryStatus: 'failed', lastDeliveryErrorCode: code, lastDeliveryError: 'HTTP 412 PreconditionFailed body=...' };
      return resolveDeliveryStatusUi(assignment, { now: NOW });
    }),
  ].flatMap((ui) => [ui?.title ?? '', ui?.hint ?? '']);

  for (const text of texts) {
    assert.doesNotMatch(text, /on your watch/i);
    assert.doesNotMatch(text, /HTTP|412|body=|GARMIN_/);
  }
  assert.equal(describeAthleteDeliveryFailure('GARMIN_REJECTED').action, null);
});

test('no delivery line once a run is linked, after completion, for cancelled or unknown statuses', () => {
  assert.equal(resolveDeliveryStatusUi({ deliveryStatus: 'completed' }, { now: NOW }), null);
  assert.equal(resolveDeliveryStatusUi({ deliveryStatus: 'sent', garminActivityId: '123' }, { now: NOW }), null);
  assert.equal(resolveDeliveryStatusUi({ deliveryStatus: 'sent', executionStatus: 'partial' }, { now: NOW }), null);
  assert.equal(resolveDeliveryStatusUi({ deliveryStatus: 'failed', status: 'cancelled' }, { now: NOW }), null);
  assert.equal(resolveDeliveryStatusUi({ deliveryStatus: 'sent', executionStatus: 'cancelled' }, { now: NOW }), null);
  assert.equal(resolveDeliveryStatusUi({ deliveryStatus: 'teleported' }, { now: NOW }), null);
  assert.equal(resolveDeliveryStatusUi({ deliveryStatus: null }, { now: NOW }), null);
  // A missed workout that was sent still shows its delivery line.
  assert.equal(resolveDeliveryStatusUi({ deliveryStatus: 'sent', executionStatus: 'missed' }, { now: NOW })?.state, 'sent');
});

test('coach audience: no athlete actions, wording about the athlete', () => {
  const sent = resolveDeliveryStatusUi({ deliveryStatus: 'sent' }, { audience: 'coach', now: NOW });
  assert.equal(sent?.hint, "It reaches the athlete's watch the next time it syncs.");

  const failed = resolveDeliveryStatusUi({ deliveryStatus: 'failed', lastDeliveryErrorCode: 'GARMIN_PERMISSION_MISSING' }, { audience: 'coach', now: NOW });
  assert.equal(failed?.action, null);
  assert.match(failed?.hint ?? '', /^Athlete needs to reconnect Garmin\. /);
});

test('coach failure reasons per code', () => {
  assert.equal(describeCoachDeliveryFailure('GARMIN_PERMISSION_MISSING').label, 'Athlete needs to reconnect Garmin');
  assert.match(describeCoachDeliveryFailure('GARMIN_PERMISSION_MISSING').detail, /'Workout import'/);
  assert.equal(describeCoachDeliveryFailure('GARMIN_RECONNECT_REQUIRED').label, 'Athlete needs to reconnect Garmin');
  assert.equal(describeCoachDeliveryFailure('GARMIN_NOT_CONNECTED').label, "Athlete hasn't connected Garmin");
  assert.equal(describeCoachDeliveryFailure('GARMIN_REJECTED').label, 'Garmin rejected this workout');
  assert.equal(describeCoachDeliveryFailure('GARMIN_UNAVAILABLE').label, 'Garmin was unavailable');
  assert.equal(describeCoachDeliveryFailure('UNKNOWN').label, "Couldn't send to Garmin");
  assert.equal(describeCoachDeliveryFailure(null).label, "Couldn't send to Garmin");
  assert.equal(formatCoachDeliveryFailure('GARMIN_UNAVAILABLE'), 'Garmin was unavailable. Try sending it again in a few minutes.');
});

test('coach badge: failed shows the reason and keeps the raw error only as technical detail', () => {
  const failed = resolveCoachDeliveryBadge({
    deliveryStatus: 'failed',
    lastDeliveryErrorCode: 'GARMIN_RECONNECT_REQUIRED',
    lastDeliveryError: ' Garmin returned 401 Unauthorized ',
  });
  assert.deepEqual(failed, {
    tone: 'missed',
    label: 'Athlete needs to reconnect Garmin',
    detail: "Their Garmin access has expired. Send it again once they've reconnected.",
    technicalDetail: 'Garmin returned 401 Unauthorized',
  });

  const historical = resolveCoachDeliveryBadge({ deliveryStatus: 'failed', lastDeliveryErrorCode: null, lastDeliveryError: '' });
  assert.equal(historical.label, "Couldn't send to Garmin");
  assert.equal(historical.technicalDetail, '');
});

test('coach badge: other statuses keep their short Garmin labels', () => {
  assert.deepEqual(
    ['not_sent', 'sending', 'sent', 'completed'].map((deliveryStatus) => {
      const badge = resolveCoachDeliveryBadge({ deliveryStatus, lastDeliveryError: 'stale text' });
      return [badge.tone, badge.label, badge.technicalDetail];
    }),
    [
      ['neutral', 'Garmin: Not sent', ''],
      ['planned', 'Garmin: Sending', ''],
      ['planned', 'Garmin: Sent', ''],
      ['actual', 'Garmin: Completed', ''],
    ],
  );
});
