import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { classifyWorkout } from '../planning/library-groups.ts';
import { buildRail } from '../planning/library-rail-model.ts';
import { catalogCell, withDefaults } from '../planning/workout-catalog.ts';
import { formsOfType } from '../planning/workout-catalog-forms.ts';
import { ladderLong, ladderRegular, ladderVariety } from './ladder-proposal.ts';
import { runwalkCandidates } from './week-proposal-catalog.ts';

setLang('he');

// The beginners ladder in the Library (sketch P1sSCTmG…): every session the season proposal builds for a ladder
// step is a Library form, run for run and walk for walk.

/** A workout as its run/walk seconds in order, the repeats spelled out, the 3-minute walk-in left out. */
function shape(steps: readonly WorkoutStep[]): string {
  const seconds = (step: WorkoutStep) => (step.durationUnit === 'minutes' ? Number(step.durationValue) * 60 : Number(step.durationValue));
  const flat = (list: readonly WorkoutStep[]): string[] => list.flatMap((step) => {
    if (step.stepType === 'repeat') return Array.from({ length: step.repeatCount ?? 1 }, () => flat(step.children ?? [])).flat();
    if (step.stepType === 'warmup') return [];
    return [`${step.stepType === 'run' ? 'r' : 'w'}${seconds(step)}`];
  });
  return flat(steps).join(' ');
}

const forms = formsOfType('runwalk');
const shapes = new Map<string, string>();
for (const form of forms) {
  // A ratio form takes any typed duration ("אחר"): the long session of steps 6–7 is 35m / 36m of rnw-240-60 / rnw-300-60.
  const typed = form.rows.key === 'duration' && form.group === 'ratio' ? Array.from({ length: 21 }, (_, index) => `t${(20 + index) * 60}`) : [];
  for (const row of [...form.rows.values, ...typed]) {
    const cell = catalogCell(form, { ...withDefaults(form), [form.rows.key]: row });
    shapes.set(shape(cell.steps), form.id);
  }
}

test('every ladder session the season proposal builds is a Library form', () => {
  const missing: string[] = [];
  for (let step = 1; step <= 12; step += 1) {
    for (const [kind, session] of [['regular', ladderRegular(step)], ['variety', ladderVariety(step)], ['long', ladderLong(step)]] as const) {
      const key = shape(session!.custom.steps);
      if (!shapes.has(key)) missing.push(`step ${step} ${kind}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('the ladder forms sit in their own group, open with 3 minutes of walking and keep the ratio ladder as it was', () => {
  const ladder = forms.filter((form) => form.group === 'ladder');
  assert.equal(ladder.length, 20);
  for (const form of ladder) {
    const cell = catalogCell(form, withDefaults(form));
    assert.equal(cell.steps[0].stepType, 'warmup', form.id);
    assert.equal(cell.steps[0].plannedNotes, 'walk', form.id);
    assert.equal(classifyWorkout('runwalk', cell.steps, cell.code).group, 'ladder', form.id);
    assert.ok(!cell.steps.some((step) => step.stepType === 'cooldown'), form.id);
  }
  // A ladder session the proposal assigned lands in the same group.
  assert.equal(classifyWorkout('runwalk', ladderVariety(6)!.custom.steps).group, 'ladder');
  // The proposal's run/walk ladder takes only the top of the beginners ladder (past the last ratio), never the pyramids or long sessions.
  const proposal = runwalkCandidates();
  assert.deepEqual(proposal.filter((item) => item.templateId.includes('lad-')).map((item) => item.templateId.match(/lad-[\w-]+/)?.[0]),
    ['lad-9', 'lad-10', 'lad-11', 'lad-12', 'lad-c-nonstop']);
});

test('the Library lists the ladder step by step: regular, pyramid, long, then the after-ladder blocks', () => {
  const group = buildRail([]).find((one) => one.type === 'runwalk')!.groups.find((one) => one.id === 'ladder')!;
  assert.deepEqual(group.bases.map((row) => row.form.id), [
    'lad-3', 'lad-4', 'lad-p4', 'lad-5', 'lad-p5', 'lad-p6', 'lad-p7', 'lad-p8', 'lad-l8', 'lad-9', 'lad-p9', 'lad-l9',
    'lad-10', 'lad-l10', 'lad-11', 'lad-l11', 'lad-12', 'lad-l12', 'lad-c-15', 'lad-c-nonstop',
  ]);
});
