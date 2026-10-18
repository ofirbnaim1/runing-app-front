import assert from 'node:assert/strict';
import test from 'node:test';
import { EXECUTION_STATUSES } from '../../api/execution-status.ts';
import {
  computeRingGeometry,
  computeZoneShares,
  formatZoneDuration,
  getBadgeToneClass,
  getExecutionStatusTone,
  getFirstName,
  getInitials,
  getRovingIndex,
  ringLabelFontSize,
  HR_ZONE_NAMES,
  toFraction,
  toPercent,
} from './glass-utils.ts';

test('execution statuses map to the Glass badge tones from the mocks', () => {
  assert.equal(getExecutionStatusTone('completed'), 'good');
  assert.equal(getExecutionStatusTone('partial'), 'partial');
  assert.equal(getExecutionStatusTone('missed'), 'bad');
  assert.equal(getExecutionStatusTone('planned'), 'planned');
  assert.equal(getExecutionStatusTone('unplanned'), 'neutral');
  assert.equal(getExecutionStatusTone('cancelled'), 'neutral');
  for (const status of EXECUTION_STATUSES) {
    assert.match(getBadgeToneClass(getExecutionStatusTone(status)), /^g-badge-(good|partial|bad|planned|neutral)$/);
  }
});

test('toFraction and toPercent clamp to the 0..max range and survive bad input', () => {
  assert.equal(toFraction(50), 0.5);
  assert.equal(toFraction(24.7, 45), 24.7 / 45);
  assert.equal(toFraction(150), 1);
  assert.equal(toFraction(-3), 0);
  assert.equal(toFraction(5, 0), 0);
  assert.equal(toFraction(Number.NaN), 0);
  assert.equal(toFraction(null), 0);
  assert.equal(toPercent(24.7, 45), 54.9);
  assert.equal(toPercent(93), 93);
});

test('ring geometry matches the mock ring (r=50 in a 120 box, stroke 10)', () => {
  const ring = computeRingGeometry({ value: 55, size: 120, strokeWidth: 10 });
  assert.equal(ring.center, 60);
  assert.equal(ring.radius, 55);
  assert.equal(ring.circumference, 345.58);
  assert.equal(ring.fraction, 0.55);
  assert.equal(ring.dashLength, 190.07);
  assert.equal(ring.dashArray, '190.07 345.58');

  const mock = computeRingGeometry({ value: 24.7, max: 45, size: 110, strokeWidth: 10 });
  assert.equal(mock.radius, 50);
  assert.equal(Math.round(mock.circumference), 314);
  assert.equal(Math.round(mock.dashLength), 172);
});

test('ring geometry handles empty, full and overflowing values', () => {
  assert.equal(computeRingGeometry({ value: 0 }).dashLength, 0);
  assert.equal(computeRingGeometry({ value: undefined }).fraction, 0);
  const full = computeRingGeometry({ value: 130 });
  assert.equal(full.fraction, 1);
  assert.equal(full.dashLength, full.circumference);
  // A stroke wider than the box is capped so the radius never goes negative.
  assert.equal(computeRingGeometry({ value: 10, size: 10, strokeWidth: 40 }).radius >= 0, true);
});

test('zone shares are whole percentages that always add up to 100', () => {
  const { totalMinutes, zones } = computeZoneShares([48, 125, 54, 33, 11]);
  assert.equal(totalMinutes, 271);
  assert.deepEqual(zones.map((zone) => zone.name), [...HR_ZONE_NAMES]);
  assert.deepEqual(zones.map((zone) => zone.name), ['Recovery', 'Easy', 'Steady', 'Threshold', 'VO2max']);
  assert.equal(zones.reduce((sum, zone) => sum + zone.percent, 0), 100);
  assert.deepEqual(zones.map((zone) => zone.percent), [18, 46, 20, 12, 4]);

  const thirds = computeZoneShares([1, 1, 1, 0, 0]);
  assert.equal(thirds.zones.reduce((sum, zone) => sum + zone.percent, 0), 100);
  assert.deepEqual(thirds.zones.map((zone) => zone.percent), [34, 33, 33, 0, 0]);
});

test('zone shares treat missing, negative and NaN minutes as zero', () => {
  const empty = computeZoneShares([]);
  assert.equal(empty.totalMinutes, 0);
  assert.deepEqual(empty.zones.map((zone) => zone.percent), [0, 0, 0, 0, 0]);
  assert.equal(empty.zones.length, 5);

  const messy = computeZoneShares([null, -5, Number.NaN, 30, undefined]);
  assert.equal(messy.totalMinutes, 30);
  assert.deepEqual(messy.zones.map((zone) => zone.percent), [0, 0, 0, 100, 0]);
});

test('zone durations use the h:mm legend format', () => {
  assert.equal(formatZoneDuration(48), '0:48');
  assert.equal(formatZoneDuration(125), '2:05');
  assert.equal(formatZoneDuration(0), '0:00');
  assert.equal(formatZoneDuration(59.6), '1:00');
  assert.equal(formatZoneDuration(-4), '0:00');
});

test('initials and first names for the avatar and greeting', () => {
  assert.equal(getInitials('Maya Katz'), 'MK');
  assert.equal(getInitials('ofir ben naim'), 'OB');
  assert.equal(getInitials('', 'coach@example.com'), 'C');
  assert.equal(getInitials('  ', ''), 'U');
  assert.equal(getFirstName('Maya Katz'), 'Maya');
  assert.equal(getFirstName('', 'maya@example.com'), 'maya');
  assert.equal(getFirstName('maya@example.com'), 'maya');
  assert.equal(getFirstName(null, null), '');
});

test('roving focus wraps with arrows, jumps with Home/End and skips disabled options', () => {
  assert.equal(getRovingIndex(0, 'ArrowRight', 3), 1);
  assert.equal(getRovingIndex(2, 'ArrowRight', 3), 0);
  assert.equal(getRovingIndex(0, 'ArrowLeft', 3), 2);
  assert.equal(getRovingIndex(1, 'ArrowDown', 3), 2);
  assert.equal(getRovingIndex(1, 'ArrowUp', 3), 0);
  assert.equal(getRovingIndex(2, 'Home', 3), 0);
  assert.equal(getRovingIndex(0, 'End', 3), 2);
  assert.equal(getRovingIndex(0, 'Enter', 3), null);
  assert.equal(getRovingIndex(0, 'ArrowRight', 0), null);
  const disabled = (index: number) => index === 1;
  assert.equal(getRovingIndex(0, 'ArrowRight', 3, disabled), 2);
  assert.equal(getRovingIndex(2, 'ArrowLeft', 3, disabled), 0);
  assert.equal(getRovingIndex(1, 'Home', 2, (index) => index === 0), 1);
  assert.equal(getRovingIndex(0, 'ArrowRight', 2, () => true), null);
});

test('a pace such as 10:45 keeps its natural size in the 176px main-pace ring and always fits inside it', () => {
  const natural = Math.round(176 * 0.2);
  assert.equal(ringLabelFontSize({ size: 176, strokeWidth: 8, label: '10:45' }), natural);
  // A label with the unit glued on (what Hebrew produced) shrinks until it fits the inner circle.
  const long = ringLabelFontSize({ size: 176, strokeWidth: 8, label: "10:45 דק'/ק\"מ" });
  assert.ok(long < natural);
  assert.ok(String("10:45 דק'/ק\"מ").length * long * 0.6 <= 176 - 16);
  // Smaller rings shrink too, never below a readable 11px.
  for (const size of [64, 80, 104, 128]) {
    const font = ringLabelFontSize({ size, strokeWidth: 8, label: '10:45' });
    assert.ok(font >= 11);
    assert.ok(font === 11 || 5 * font * 0.6 <= size - 16, `size ${size} font ${font}`);
  }
  // Isolation marks around a clock do not count as characters; elements keep the default.
  assert.equal(ringLabelFontSize({ size: 176, strokeWidth: 8, label: '⁦' + '10:45' + '⁩' }), natural);
  assert.equal(ringLabelFontSize({ size: 120, strokeWidth: 10, label: {} }), 24);
});
