import assert from 'node:assert/strict';
import test from 'node:test';
import type { ResolvedWorkoutStep } from '../../api/planning-contracts.ts';
import { buildScheduledStepRows, buildStepChapters, estimateMainPart, findMainPartPace, formatStepExtent, resolveWatchState } from './scheduled-step-rows.ts';
import { buildStructureSegments, summarizeIntensityShares } from './builder-structure.ts';
import { describeSegment } from './segment-details.ts';

const step = (o: Partial<ResolvedWorkoutStep> & { stepKey: string; stepType: string }): ResolvedWorkoutStep => ({
  durationKind: 'distance', durationValue: 1, durationUnit: 'km', repeatCount: null, plannedNotes: '', advancementType: '',
  targetKind: '', resolvedDisplayText: '', resolvedPaceSecondsPerKm: null, resolvedHeartRateBpm: null, effortLabel: '',
  isNumericComparable: true, children: [], ...o,
} as unknown as ResolvedWorkoutStep);

const intervals = [
  step({ stepKey: 'w', stepType: 'warmup', durationValue: 2, resolvedPaceSecondsPerKm: 330 }),
  step({ stepKey: 'r', stepType: 'repeat', repeatCount: 5, children: [
    step({ stepKey: 'a', stepType: 'run', durationValue: 1.5, resolvedPaceSecondsPerKm: 245, plannedNotes: 'vdot_threshold' }),
    step({ stepKey: 'b', stepType: 'recover', durationKind: 'time', durationValue: 90, durationUnit: 'seconds', resolvedPaceSecondsPerKm: 360 }),
  ] }),
  step({ stepKey: 'c', stepType: 'cooldown', durationValue: 1.5, resolvedPaceSecondsPerKm: 340 }),
];

test('a repeat is one row with its count, one round, and the pace of the work step', () => {
  const rows = buildScheduledStepRows(intervals);
  assert.equal(rows.length, 3);
  assert.equal(rows[1].repeatCount, 5);
  assert.equal(rows[1].pace, '4:05');
  assert.match(rows[1].repeatParts, /1\.5/);
  assert.match(rows[1].repeatParts, /90/);
  assert.equal(rows[0].pace, '5:30');
});

test('a step by feel shows its word, never the pace it was estimated at', () => {
  const feel = [step({ stepKey: 'r', stepType: 'repeat', repeatCount: 25, children: [
    step({ stepKey: 'a', stepType: 'run', durationKind: 'time', durationValue: 45, durationUnit: 'seconds', plannedNotes: 'fast', targetKind: 'effort_label', effortLabel: 'Fast', resolvedPaceSecondsPerKm: 230 }),
    step({ stepKey: 'b', stepType: 'recover', durationKind: 'time', durationValue: 30, durationUnit: 'seconds', plannedNotes: 'medium', targetKind: 'effort_label', effortLabel: 'Medium', resolvedPaceSecondsPerKm: 270 }),
  ] })];
  const chapters = buildStepChapters(feel);
  const items = chapters.flatMap((chapter) => chapter.items);
  assert.ok(items.length > 0);
  items.forEach((item) => assert.equal(item.pace, ''));
  assert.deepEqual(items.map((item) => item.effort).filter(Boolean).sort(), ['Fast', 'Medium']);
  // A float at medium effort is running, so its row never says "Rest".
  items.forEach((item) => assert.doesNotMatch(item.text, /Rest/));
  assert.equal(findMainPartPace(feel), null);
  assert.match(estimateMainPart(feel[0].children ?? [], 25), /^≈ \d+\.\d km$/);
});

test('a float whose feel arrives only as the resolved effort never reads "Rest"; a bare rest still does', () => {
  const steps = [step({ stepKey: 'r', stepType: 'repeat', repeatCount: 20, children: [
    step({ stepKey: 'a', stepType: 'run', durationKind: 'time', durationValue: 1, durationUnit: 'minutes', targetKind: 'effort_label', effortLabel: 'Fast', resolvedPaceSecondsPerKm: 230 }),
    step({ stepKey: 'b', stepType: 'recover', durationKind: 'time', durationValue: 1, durationUnit: 'minutes', targetKind: 'effort_label', effortLabel: 'Medium', resolvedPaceSecondsPerKm: 270 }),
  ] }), step({ stepKey: 's', stepType: 'repeat', repeatCount: 4, children: [
    step({ stepKey: 'c', stepType: 'run', durationValue: 100, durationUnit: 'meters', resolvedPaceSecondsPerKm: 210 }),
    step({ stepKey: 'd', stepType: 'recover', durationKind: 'time', durationValue: 1, durationUnit: 'minutes' }),
  ] })];
  const [main, strides] = buildStepChapters(steps).filter((chapter) => chapter.items.length > 1);
  assert.equal(main.items[1].effort, 'Medium');
  assert.doesNotMatch(main.items[1].text, /Rest/);
  assert.match(strides.items[1].text, /Rest/);
  const segments = buildStructureSegments(steps);
  assert.equal(segments.find((segment) => segment.stepType === 'recover')?.effortLabel, 'Medium');
});

test('step extents read as distance or time', () => {
  assert.match(formatStepExtent({ durationValue: 800, durationUnit: 'meters', advancementType: '' }), /800/);
  assert.match(formatStepExtent({ durationValue: 1500, durationUnit: 'meters', advancementType: '' }), /1\.5/);
  assert.match(formatStepExtent({ durationValue: 5, durationUnit: 'minutes', advancementType: '' }), /5/);
  assert.equal(formatStepExtent({ durationValue: 0, durationUnit: 'km', advancementType: '' }), '');
});

test('the profile segment detail carries the resolved target pace', () => {
  const segments = buildStructureSegments(intervals, { warmupCooldownAsEasy: true });
  assert.equal(segments.length, 12);
  const work = segments.find((segment) => segment.stepType === 'run');
  assert.ok(work);
  assert.match(describeSegment(work).target, /4:05/);
  assert.equal(segments[0].intensity, 'easy');
  assert.equal(work.intensity, 'hard');
});

test('intensity shares add up to 100', () => {
  const shares = summarizeIntensityShares(intervals, { warmupCooldownAsEasy: true });
  assert.equal(shares.reduce((sum, share) => sum + share.percent, 0), 100);
  assert.deepEqual(shares.map((share) => share.intensity), ['easy', 'hard', 'recovery']);
  assert.deepEqual(summarizeIntensityShares([]), []);
});

test('watch state: not sent, sent, on watch, hidden when cancelled', () => {
  assert.equal(resolveWatchState({ deliveryStatus: 'not_sent' }), 'not_sent');
  assert.equal(resolveWatchState({ deliveryStatus: 'failed' }), 'not_sent');
  assert.equal(resolveWatchState({ deliveryStatus: 'sent' }), 'sent');
  assert.equal(resolveWatchState({ deliveryStatus: 'sent', activityMatchSource: 'fit_workout' }), 'on_watch');
  assert.equal(resolveWatchState({ deliveryStatus: 'sent', status: 'cancelled' }), null);
});
