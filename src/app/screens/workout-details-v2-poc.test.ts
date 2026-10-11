import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const pocSource = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetailsV2Poc.tsx'), 'utf8');
const routesSource = readFileSync(resolve(process.cwd(), 'src/app/routes.tsx'), 'utf8');
const productionSource = readFileSync(resolve(process.cwd(), 'src/app/screens/WorkoutDetails.tsx'), 'utf8');

test('registers the Workout Details redesign as an isolated development-only route', () => {
  assert.match(routesSource, /path: "\/dev\/workout-details-v2"/);
  assert.match(routesSource, /import\.meta\.env\.DEV \? <WorkoutDetailsV2Poc \/>/);
  assert.doesNotMatch(productionSource, /WorkoutDetailsV2Poc|workout-details-v2/);
});

test('makes the interval main set the primary comparison surface', () => {
  assert.match(pocSource, /800 m × 10/);
  assert.match(pocSource, /mainSetSplits\.map/);
  assert.match(pocSource, /data-testid="main-set-table"/);
  assert.doesNotMatch(pocSource, /VDOT pace/);
  assert.doesNotMatch(pocSource, /Recovery\s*<strong/);
  assert.doesNotMatch(pocSource, /Completed/);
  assert.doesNotMatch(pocSource, /10 \/ 10/);
  assert.doesNotMatch(pocSource, />Rep</);
  assert.doesNotMatch(pocSource, /10 splits/i);
});

test('uses the approved comparison columns and defined-distance split labels', () => {
  for (const heading of ['Split', 'Planned pace', 'Rest', 'Actual pace', 'Δ']) {
    assert.match(pocSource, new RegExp(`>${heading}<`));
  }
  assert.match(pocSource, />800 m<\/td>/);
  assert.match(pocSource, /Array<MainSetSplit>|MainSetSplit\[\]/);
});

test('keeps supporting workout parts quiet and expandable', () => {
  assert.match(pocSource, /<details className="group">/);
  assert.match(pocSource, /Other workout parts/);
  for (const label of ['Warmup', 'Cooldown', 'Extra running']) {
    assert.match(pocSource, new RegExp(label));
  }
});

test('contains horizontal table overflow without allowing page overflow', () => {
  assert.match(pocSource, /min-h-screen overflow-x-hidden/);
  assert.match(pocSource, /w-full overflow-x-auto/);
  assert.match(pocSource, /min-w-\[680px\]/);
});
