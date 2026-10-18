import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildStructureSegments } from './builder-structure.ts';
import { describeSegment, segmentSummaryLine } from './segment-details.ts';
import { setLang } from '../../i18n/i18n.ts';
import type { WorkoutStep } from '../../api/planning-contracts.ts';

setLang('he');

const step = (extra: Partial<WorkoutStep>): WorkoutStep => ({
  stepKey: 's', stepType: 'run', advancementType: 'duration', durationKind: 'time', durationValue: 60, durationUnit: 'seconds', plannedNotes: '', repeatCount: null, children: [], ...extra,
});

const intervals: WorkoutStep[] = [
  step({ stepKey: 'w', stepType: 'warmup', durationValue: 10, durationUnit: 'minutes' }),
  step({ stepKey: 'r', stepType: 'repeat', repeatCount: 5, children: [
    step({ stepKey: 'a', durationValue: 1500, durationUnit: 'meters', plannedNotes: '4:15' }),
    step({ stepKey: 'b', stepType: 'recover', durationValue: 90, durationUnit: 'seconds' }),
  ] }),
  step({ stepKey: 'c', stepType: 'cooldown', advancementType: 'lap_button_press' }),
];

test('a hard block reports distance, target pace and its repetition', () => {
  const segments = buildStructureSegments(intervals);
  const run = describeSegment(segments[3]);
  assert.equal(run.title, 'ריצה');
  assert.match(run.extent, /1\.50/);
  assert.match(run.target, /4:15/);
  assert.equal(run.repetition, 'חזרה 2 מתוך 5');
});

test('time steps show a clock, recoveries show no target, lap steps say so', () => {
  const segments = buildStructureSegments(intervals);
  assert.equal(describeSegment(segments[0]).extent, '10:00');
  assert.equal(describeSegment(segments[0]).target, '');
  assert.equal(describeSegment(segments[2]).extent, '1:30');
  assert.equal(describeSegment(segments[2]).repetition, 'חזרה 1 מתוך 5');
  assert.equal(describeSegment(segments[segments.length - 1]).extent, 'עד לחיצה על כפתור ההקפה');
  assert.equal(describeSegment(segments[0]).repetition, '');
});

test('a run without a target says so; the summary line joins the parts', () => {
  const [seg] = buildStructureSegments([step({ durationValue: 5, durationUnit: 'km' })]);
  const d = describeSegment(seg);
  assert.equal(d.target, 'ללא יעד');
  assert.match(segmentSummaryLine(d), /^ריצה · .*5\.00.* · ללא יעד$/);
});

test('the bar opens details on hover and on tap', () => {
  const bar = readFileSync(new URL('./WorkoutStructureBar.tsx', import.meta.url), 'utf8');
  assert.match(bar, /onPointerEnter/);
  assert.match(bar, /onClick=\{\(event\) =>/);
  assert.match(bar, /data-testid="structure-tooltip"/);
  assert.match(bar, /key !== 'Escape'/);
});
