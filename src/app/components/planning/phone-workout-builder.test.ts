import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { blocksToSteps, defaultBlocks } from './workout-blocks.ts';
import { nominalWorkoutKm, nominalWorkoutSeconds } from './workout-code.ts';
import { builderOnceTemplate, isOnceTemplate } from '../coach-board/assign-families.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the phone builder summary: the code\'s km and a time that counts every step', () => {
  const steps = blocksToSteps(defaultBlocks());
  const seconds = nominalWorkoutSeconds(steps);
  // 20′ warm-up + Strides, 10 × (400 m + 1′), 10′ cool-down: well over the 40 timed minutes alone.
  assert.ok(seconds > 40 * 60 + 10 * 60, `seconds ${seconds}`);
  assert.ok(nominalWorkoutKm(steps) > 5);
});

test('"חד-פעמי" builds a one-off stand-in, created when assigned and then removed', () => {
  const stand = builderOnceTemplate(
    { name: 'INTV 5×1K', code: 'INTV·5×1K@I', notes: '', description: 'd', workoutType: 'interval', steps: [] },
    { clubId: 'c', coachEmail: 'e' },
  );
  assert.ok(isOnceTemplate(stand));
  assert.equal(stand.name, 'INTV 5×1K');
  assert.equal(stand.description, 'd');
});

test('a phone opens block workouts in the grouped-list builder; chips, never a select', () => {
  const dialog = read('src/app/components/planning/CellBuilderDialog.tsx');
  assert.match(dialog, /if \(phone && stepsToBlocks\(value\.steps\)\)/);
  assert.match(dialog, /<PhoneWorkoutBuilder/);
  const phone = read('src/app/components/planning/PhoneWorkoutBuilder.tsx');
  assert.doesNotMatch(phone, /AppSelect|<select/);
  assert.match(phone, /<ChoiceChips/);
  assert.match(phone, /t\('One-off'\)/);
});

test('a family card is one button: its structure bar is still (spans), never a button inside a button', () => {
  // Since 2026-11-03 the card draws the Library strip: still = no focusable bars and no tips inside the button.
  assert.match(read('src/app/components/planning/FamilyCard.tsx'), /<StructureStrip steps=\{familySteps\(family\)\} still \/>/);
  const strip = read('src/app/components/coach-board/StructureStrip.tsx');
  assert.match(strip, /const tip = \(text: string\) => \(still \? \{\} : \{ tabIndex: 0, 'data-tip': text \}\);/);
});

test('the desktop builder\'s save bar sits on the dialog edge: nothing scrolls by underneath it', () => {
  const dialog = read('src/app/components/planning/WorkoutBuilderDialog.tsx');
  assert.match(dialog, /className="sticky -bottom-4 z-10 -mx-4 -mb-4 sm:-bottom-6 /);
});
