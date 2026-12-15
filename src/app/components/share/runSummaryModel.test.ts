import test from 'node:test';
import assert from 'node:assert/strict';
import type { StepBlock } from '../../utils/plannedVsActualSummary.ts';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildMainSet, buildStrip, foldedStructureLabel, hasMainCard, repPages, SHARE_TITLE_MAX, shareTitle, STRIP_ROW, STRIP_TONE_HEIGHT, stripTone, structureLabel, workoutTypeCode } from './runSummaryModel.ts';

let key = 0;
function block(kind: StepBlock['kind'], km: number, pace: number | null, target?: number): StepBlock {
  key += 1;
  // The server's verdict, as a 3 s tolerance would give it.
  const off = pace != null && target ? pace - target : 0;
  const status: StepBlock['status'] = !target ? 'none' : Math.abs(off) <= 3 ? 'in_range' : 'big';
  return {
    key: `b${key}`, stepIndex: key, kind, repNumber: kind === 'work' ? key : null, status, splitLabel: '',
    plannedDistanceKm: km, plannedTimeSeconds: null, actualDistanceKm: km, actualTimeSeconds: pace ? pace * km : null,
    targetUnit: target ? 'pace' : null, targetFast: target ?? null, targetSlow: target ?? null, oneSided: false,
    actualPaceSeconds: pace, avgHr: 150, deviation: status === 'big' ? off : 0, tolerance: 3, widthPercent: 0, completionShare: 1,
    partial: false, endedByLap: false, workLabel: 'segment',
  };
}

// The owner's FRTK of 2026-12-11: 5×2K then 8×(1.5K+500m), warm-up and cool-down around it.
function frtk(): StepBlock[] {
  const twoK = [[219, 230], [223, 228], [222, 225], [218, 222], [222, 220]].map(([p, t]) => block('work', 2, p, t));
  const pairs = [[212, 215, 206, 202], [212, 214, 202, 201], [211, 212, 202, 201], [209, 211, 202, 200], [208, 209, 208, 200], [211, 208, 212, 199], [212, 206, 212, 199], [211, 205, 212, 198]]
    .flatMap(([p1, t1, p2, t2]) => [block('work', 1.5, p1, t1), block('work', 0.5, p2, t2)]);
  return [block('warmup', 4.62, 279), ...twoK, ...pairs, block('cooldown', 4.39, 284)];
}

test('structureLabel folds repeating lengths into units', () => {
  assert.equal(structureLabel(['2K', '2K', '2K', '2K', '2K', '1.5K', '500m', '1.5K', '500m']), '5×2K › 2×(1.5K+500m)');
  assert.equal(structureLabel(['1K', '1K', '1K']), '3×1K');
  assert.equal(structureLabel(['2K', '1K', '500m']), '2K › 1K › 500m');
});

test('the shared name folds a unit of units: 2m then 3×1m, seven times, is one short name', () => {
  const lengths = Array.from({ length: 7 }, () => ['2m', '1m', '1m', '1m']).flat();
  assert.equal(structureLabel(lengths), Array.from({ length: 7 }, () => '2m › 3×1m').join(' › '));
  assert.equal(foldedStructureLabel(lengths), '7×(2m+3×1m)');
  assert.equal(foldedStructureLabel(['2K', '2K', '1.5K', '500m', '1.5K', '500m']), '2×2K › 2×(1.5K+500m)');
  assert.equal(foldedStructureLabel(['2K', '1K', '500m']), '2K › 1K › 500m');
  const base = buildMainSet(frtk());
  assert.ok(base);
  const main = { ...base, reps: lengths.map((length) => ({ ...base.reps[0], length })) };
  assert.equal(shareTitle('FRTK·7×(2m@10K/1m+3×(1m@5K/1m))', main), 'FRTK · 7×(2m+3×1m)');
});

test('a name that stays long even folded is the type alone, never a shrunk line', () => {
  const main = buildMainSet(frtk());
  assert.ok(main);
  const long = { ...main, reps: ['3K', '2K', '1.5K', '1K', '800m', '600m', '400m', '300m', '200m'].map((length) => ({ ...main.reps[0], length })) };
  assert.equal(shareTitle('FRTK·3K@T›2K@T', long), 'FRTK');
  assert.ok(SHARE_TITLE_MAX >= 'FRTK · 5×2K › 8×(1.5K+500m)'.length);
});

test('the main part of the FRTK: 21 reps in three groups, one name of 27 characters', () => {
  const main = buildMainSet(frtk());
  assert.ok(main);
  assert.equal(main.reps.length, 21);
  assert.deepEqual(main.groups.map((g) => `${g.reps.length}×${g.length}`), ['5×2K', '8×1.5K', '8×500m']);
  assert.equal(main.label, '5×2K › 8×(1.5K+500m)');
  assert.equal(Math.round(main.distanceKm), 26);
  assert.equal(Math.round(main.groups[0].bestPaceSeconds), 218);
  assert.equal(shareTitle('FRTK·2K@3:50›2K@3:48›2K@3:45', main), 'FRTK · 5×2K › 8×(1.5K+500m)');
  assert.ok(hasMainCard(main));
});

test('a rep the server marks in range is in range, even when the client would call it slow', () => {
  const rep = { ...block('work', 1, 240, 230), status: 'in_range' as const, deviation: 0 };
  const main = buildMainSet([rep, block('work', 1, 230, 230)]);
  assert.equal(main?.reps[0].tone, 'good');
  assert.equal(main?.inRange, 2);
});

test('reps are toned against their target with its tolerance', () => {
  const main = buildMainSet(frtk());
  assert.ok(main);
  assert.equal(main.reps[0].tone, 'fast'); // 3:39 against 3:50
  assert.equal(main.reps[4].tone, 'good'); // 3:42 against 3:40, inside the 3s tolerance
  assert.equal(main.reps[20].tone, 'slow'); // 3:32 against 3:18
  assert.equal(main.withTarget, 21);
});

test('Strides never join the main part', () => {
  const strides = [block('work', 0.1, 200), block('work', 0.1, 200)];
  const main = buildMainSet([block('warmup', 3, 300), ...strides, block('work', 1, 240, 240)]);
  assert.equal(main?.reps.length, 1);
  assert.equal(hasMainCard(main ?? null), false);
});

// Owner 2026-12-15: the chart on a shared image is the app's StructureStrip, not a chart of its own.
test('the strip keeps the run order in three chapters, each rep as tall and coloured as its target pace', () => {
  const blocks = frtk();
  blocks.slice(1, 6).forEach((one) => { one.targetLabel = 'T'; });
  blocks.slice(6, 22).forEach((one, i) => { one.targetLabel = i % 2 === 0 ? 'T+5s' : 'I'; });
  const strip = buildStrip(blocks);
  assert.equal(strip.length, 23);
  assert.deepEqual([strip[0].kind, strip[0].part], ['easy', 'warmup']);
  assert.deepEqual([strip[22].kind, strip[22].part], ['easy', 'cooldown']);
  assert.ok(strip.slice(1, 22).every((bar) => bar.part === 'main' && bar.kind === 'work'));
  assert.equal(strip[1].tone, 't');
  assert.equal(strip[6].tone, 't');
  assert.equal(strip[7].tone, 'i');
  // StructureStrip's own heights: T is 17 of 22, I is 20, an easy bar 9.
  assert.equal(strip[1].height, STRIP_TONE_HEIGHT.t / STRIP_ROW);
  assert.equal(strip[7].height, 20 / 22);
  assert.equal(strip[0].height, 9 / 22);
});

test('Strides are ticks of the warm-up chapter and their jogs draw no bar; a rest of the main part stays', () => {
  const stride = () => { const one = block('work', 0.1, 200); one.plannedDistanceKm = 0.1; return one; };
  const strip = buildStrip([block('warmup', 3, 330), stride(), block('recovery', 0.15, 400), stride(), block('recovery', 0.15, 400), block('work', 1, 230), block('recovery', 0.2, 380), block('work', 1, 231), block('cooldown', 2, 340)]);
  assert.deepEqual(strip.map((bar) => `${bar.part}:${bar.kind}`), ['warmup:easy', 'warmup:stride', 'warmup:stride', 'main:work', 'main:recovery', 'main:work', 'cooldown:easy']);
});

test('the tone of a target label follows the app: letters and race distances, an offset ignored, a typed pace neutral', () => {
  assert.deepEqual(['E', 'M', 'HM', 'T', 'T+5s', '10K', 'I', 'R', '3:50', 'FEEL', '', null].map((label) => stripTone(label)), ['e', 'm', 'm', 't', 't', 'k', 'i', 'r', 'x', 'x', 'e', 'e']);
});

test('one source with the app strip: the same heights and the same colours', () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
  assert.ok(read('src/app/components/coach-board/StructureStrip.tsx').includes('const HEIGHT: Record<Tone, number> = { e: 9, m: 14, t: 17, k: 18, i: 20, r: 22, x: 14 };'));
  assert.deepEqual(STRIP_TONE_HEIGHT, { e: 9, m: 14, t: 17, k: 18, i: 20, r: 22, x: 14 });
  const css = read('src/styles/glass.css');
  const renderer = read('src/app/components/share/summaryCardRender.ts');
  for (const [tone, color] of Object.entries({ e: '#9fe0bb', m: '#a9cdf7', t: '#f7d184', k: '#f7bc94', i: '#f5a3b1', r: '#e7b8ff', x: '#cbc4d8' })) {
    assert.ok(css.includes(`.g-ss-rep[data-tone="${tone}"] { background: ${color}; }`), tone);
    assert.ok(renderer.includes(`${tone}: '${color}'`), tone);
  }
  // A bib carries no strip.
  assert.match(renderer, /data\.strip\.length > 0 && look\.brand !== 'bib'/);
});

test('a name that is not a code stays as it is', () => {
  assert.equal(workoutTypeCode('ריצה קלה'), '');
  assert.equal(shareTitle('ריצה קלה ', null), 'ריצה קלה');
  assert.equal(workoutTypeCode('EASY·11K - Fri 11/12'), 'EASY');
});

test('carousel pages hold at most eight reps', () => {
  assert.deepEqual(repPages([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 8).map((p) => p.length), [8, 2]);
});
