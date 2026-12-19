import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogCell, formMatrix, stepsSignature } from './workout-catalog.ts';
import { CATALOG_FORMS } from './workout-catalog-forms.ts';
import {
  anchorTarget,
  blocksCode,
  blocksToSteps,
  blockWarnings,
  defaultBlocks,
  garminStepCount,
  meters,
  minutes,
  NO_REST,
  parseTarget,
  isBlockWorkout,
  stepsToBlocks,
  type BlockTarget,
  type WorkoutBlock,
} from './workout-blocks.ts';
import { newBlock } from './block-builder-model.ts';

test('every catalog cell reads as blocks and builds back to the same steps', () => {
  const failed: string[] = [];
  CATALOG_FORMS.forEach((form) => {
    [catalogCell(form), catalogCell(form, { adj: 'o-5' }), ...formMatrix(form).flat()].forEach((cell) => {
      const blocks = stepsToBlocks(cell.steps);
      if (!blocks || stepsSignature(blocksToSteps(blocks)) !== stepsSignature(cell.steps)) failed.push(cell.key);
    });
  });
  assert.deepEqual(failed, []);
});

test('the default workout is a warm-up with Strides, 10 × 400 @I with 60s jog and a cool-down', () => {
  const blocks = defaultBlocks();
  assert.equal(blocksCode('intervals', blocks), 'INTV·10×(400@I+1m)');
  assert.deepEqual(blockWarnings(blocks), []);
});

test('targets: anchors with an adjustment, feel, effort words, heart rate and a fixed pace', () => {
  assert.deepEqual(parseTarget('vdot_threshold-5s'), anchorTarget('T', -5));
  assert.deepEqual(parseTarget('vdot_10k@95%'), anchorTarget('10K', 0, 95));
  assert.deepEqual(parseTarget('לפי תחושה'), { kind: 'feel' });
  assert.deepEqual(parseTarget('medium'), { kind: 'effort', effort: 'medium' });
  assert.deepEqual(parseTarget('hr 145-155 bpm'), { kind: 'hr', text: 'hr 145-155 bpm' });
  assert.deepEqual(parseTarget('hr 85%'), { kind: 'hr', text: 'hr 85%' });
  assert.deepEqual(parseTarget('4:05'), { kind: 'pace', seconds: 245 });
  assert.equal(parseTarget('something the coach typed'), null);
});

test('an open rep runs until the lap button and keeps its target', () => {
  const blocks: WorkoutBlock[] = [{ kind: 'work', reps: 3, length: { kind: 'open' }, target: { kind: 'hr', text: 'hr 150 bpm' }, rest: { kind: 'stand', length: minutes(2) }, sets: 1, setRest: NO_REST }];
  const steps = blocksToSteps(blocks);
  const run = steps[0].children?.[0];
  assert.equal(run?.advancementType, 'lap_button_press');
  assert.equal(run?.plannedNotes, 'hr 150 bpm');
  assert.equal(steps[0].children?.[1].stepType, 'rest');
  assert.deepEqual(stepsToBlocks(steps), blocks);
});

test('sets of reps round-trip and the watch counts a repeat of repeats unrolled', () => {
  const blocks: WorkoutBlock[] = [{ kind: 'work', reps: 4, length: meters(400), target: anchorTarget('I'), rest: { kind: 'jog', length: minutes(1) }, sets: 3, setRest: { kind: 'walk', length: minutes(3) } }];
  const steps = blocksToSteps(blocks);
  assert.deepEqual(stepsToBlocks(steps), blocks);
  assert.equal(garminStepCount(steps), 3 * (1 + 2 + 1));
});

test('two quality blocks write both in the code; Daniels warns on too little rest', () => {
  const blocks: WorkoutBlock[] = [
    { kind: 'work', reps: 1, length: meters(2000), target: anchorTarget('T'), rest: { kind: 'jog', length: minutes(2) }, sets: 1, setRest: NO_REST },
    { kind: 'work', reps: 4, length: meters(400), target: anchorTarget('3K'), rest: { kind: 'jog', length: { kind: 'time', seconds: 20 } }, sets: 1, setRest: NO_REST },
  ];
  assert.match(blocksCode('tempo', blocks), /^TMPO·2K@T\+2m›4×\(400@R\+20s\)$/);
  assert.equal(blockWarnings(blocks).length, 1);
});

test('two blocks of hills: the jog between them has no down arrow (2026-11-21)', () => {
  const fast: BlockTarget = { kind: 'effort', effort: 'fast' } as BlockTarget;
  const blocks: WorkoutBlock[] = [
    { kind: 'warmup', length: minutes(20), target: { kind: 'anchor', anchor: 'E', offsetSeconds: 0, percent: 100 }, strides: true },
    { kind: 'work', reps: 6, length: { kind: 'time', seconds: 45 }, target: fast, rest: { kind: 'jog', length: { kind: 'time', seconds: 75 } }, sets: 1, setRest: NO_REST },
    { kind: 'rest', rest: { kind: 'jog', length: minutes(5) } },
    { kind: 'work', reps: 6, length: { kind: 'time', seconds: 30 }, target: fast, rest: { kind: 'jog', length: { kind: 'time', seconds: 75 } }, sets: 1, setRest: NO_REST },
    { kind: 'cooldown', length: minutes(10), target: { kind: 'anchor', anchor: 'E', offsetSeconds: 0, percent: 100 } },
  ];
  const code = blocksCode('hills', blocks);
  assert.ok(code.includes('6×(45s@fast+75s↓)') && code.includes('5m') && !code.includes('5m↓'), code);
});

test('steps the builder cannot show are an old structure', () => {
  assert.equal(stepsToBlocks([{ stepKey: 'a', stepType: 'other', advancementType: 'automatic', durationKind: 'time', durationValue: 60, durationUnit: 'seconds', plannedNotes: '', repeatCount: null, children: [] }]), null);
});

test('an easy recovery (older workouts) reads as a jog', () => {
  const step = (stepType: string, durationValue: number, plannedNotes: string) => ({ stepKey: stepType, stepType, advancementType: 'automatic', durationKind: 'time', durationValue, durationUnit: 'minutes', plannedNotes, repeatCount: null, children: [] });
  const blocks = stepsToBlocks([{ ...step('repeat', 0, ''), durationValue: null, repeatCount: 6, children: [step('run', 3, 'vdot_interval'), step('recover', 2, 'easy')] }]);
  assert.deepEqual((blocks?.[0] as { rest: unknown }).rest, { kind: 'jog', length: { kind: 'time', seconds: 120 } });
});

test('a recovery by feel (30s medium) reopens in the builder', () => {
  const blocks: WorkoutBlock[] = [{ kind: 'work', reps: 25, length: { kind: 'time', seconds: 45 }, target: { kind: 'effort', effort: 'fast' }, rest: { kind: 'pace', length: { kind: 'time', seconds: 30 }, target: { kind: 'effort', effort: 'medium' } }, sets: 1, setRest: NO_REST }];
  assert.deepEqual(stepsToBlocks(blocksToSteps(blocks)), blocks);
});

test('a float at a pace is a pace recovery, written with every pace in the code', () => {
  const step = (stepType: string, durationValue: number | null, durationUnit: string, plannedNotes: string, children: never[] = [], repeatCount: number | null = null) => ({ stepKey: stepType, stepType, advancementType: 'automatic', durationKind: 'distance', durationValue, durationUnit, plannedNotes, repeatCount, children });
  const steps = [step('warmup', 2, 'km', 'vdot_easy'), step('repeat', null, 'repeat', '', [step('run', 2, 'km', 'vdot_half'), step('recover', 1, 'km', 'pace +40s')] as never[], 8), step('cooldown', 2, 'km', 'vdot_easy')];
  const blocks = stepsToBlocks(steps);
  assert.deepEqual((blocks?.[1] as { rest: unknown }).rest, { kind: 'pace', length: { kind: 'distance', meters: 1000 }, target: { kind: 'anchor', anchor: 'T', offsetSeconds: 40, percent: 100 } });
  const float = blocksToSteps(blocks!)[1].children?.[1];
  assert.equal(float?.stepType, 'recover');
  assert.equal(float?.plannedNotes, 'vdot_threshold+40s');
  const atM = blocks!.map((block) => (block.kind === 'work' ? { ...block, rest: { kind: 'pace' as const, length: block.length, target: anchorTarget('M') } } : block));
  assert.equal(blocksCode('marathon_pace', atM).split('·')[1], '8×(2K@HM+2K@M)');
});

test('a new warm-up and cool-down go by easy heart rate; one saved at easy pace stays in the same catalog cell', () => {
  const notesOf = (steps: ReturnType<typeof blocksToSteps>, type: string) => steps.filter((step) => step.stepType === type).map((step) => step.plannedNotes);
  const fresh = blocksToSteps(defaultBlocks());
  assert.deepEqual(notesOf(fresh, 'warmup'), ['hr easy']);
  assert.deepEqual(notesOf(fresh, 'cooldown'), ['hr easy']);
  assert.deepEqual(notesOf(blocksToSteps([newBlock('warmup'), newBlock('cooldown')]), 'warmup'), ['hr easy']);
  assert.deepEqual(notesOf(blocksToSteps([newBlock('warmup'), newBlock('cooldown')]), 'cooldown'), ['hr easy']);
  const cell = catalogCell(CATALOG_FORMS.find((form) => form.type === 'intervals')!);
  assert.deepEqual(notesOf(cell.steps, 'warmup'), ['hr easy']);
  // A workout saved before keeps its easy pace and is still read as the same cell.
  const saved = cell.steps.map((step) => (step.stepType === 'warmup' || step.stepType === 'cooldown' ? { ...step, plannedNotes: 'vdot_easy' } : step));
  assert.equal(stepsSignature(saved), stepsSignature(cell.steps));
  assert.deepEqual(stepsToBlocks(fresh)?.[0], defaultBlocks()[0]);
});

test('only block workouts can be copied into a new workout; an old structure stays as it is', () => {
  assert.equal(isBlockWorkout(blocksToSteps(defaultBlocks())), true);
  assert.equal(isBlockWorkout([{ stepKey: 'a', stepType: 'other', advancementType: 'automatic', durationKind: 'time', durationValue: 60, durationUnit: 'seconds', plannedNotes: '', repeatCount: null, children: [] }]), false);
});
