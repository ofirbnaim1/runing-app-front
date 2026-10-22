import assert from 'node:assert/strict';
import test from 'node:test';
import { findFixedPaceTemplates, findNearDuplicates, structureSignature } from './library-cleanup.ts';

const run = (meters: number, notes = 'vdot_interval') => ({ stepKey: `r${meters}`, stepType: 'run', durationKind: 'distance', durationValue: meters, durationUnit: 'meters', plannedNotes: notes, children: [] });
const repeat = (count: number, child: unknown) => ({ stepKey: 'rep', stepType: 'repeat', repeatCount: count, plannedNotes: '', children: [child] });
const template = (templateId: string, steps: unknown[], updatedAt = '2026-10-01') => ({ templateId, name: templateId, steps, updatedAt }) as never;

test('workouts with the same steps are near duplicates, whatever their names or targets', () => {
  assert.equal(structureSignature([repeat(10, run(800))] as never), '10x(run:m800)');
  assert.equal(
    structureSignature([{ ...run(0.8), durationUnit: 'km' }] as never),
    structureSignature([run(800, '3:20')] as never),
  );
  const groups = findNearDuplicates([
    template('a', [repeat(10, run(800))], '2026-10-01'),
    template('b', [repeat(10, run(800, '3:10'))], '2026-10-05'),
    template('c', [repeat(8, run(800))]),
  ]);
  assert.deepEqual(groups.map((group) => group.map((item: { templateId: string }) => item.templateId)), [['b', 'a']]);
});

test('workouts with a fixed pace are flagged for converting', () => {
  const fixed = findFixedPaceTemplates([template('a', [repeat(5, run(1500, '3:30'))]), template('b', [run(5000)])]);
  assert.deepEqual(fixed.map((item: { templateId: string }) => item.templateId), ['a']);
});
