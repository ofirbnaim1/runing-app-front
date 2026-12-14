import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { inflateRaw } from './inflateRaw.ts';

/** Repeatable bytes: `variety` = how many different values, so both compressible and noisy data are covered. */
function sample(length: number, variety: number, seed: number): Uint8Array {
  const bytes = new Uint8Array(length);
  let state = seed;
  for (let i = 0; i < length; i += 1) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    bytes[i] = (state >>> 16) % variety;
  }
  return bytes;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((value, index) => value === b[index]);

test('inflateRaw gives back what zlib deflated: stored, fixed and dynamic blocks', () => {
  const inputs = [
    sample(0, 1, 1),
    sample(1, 256, 2),
    sample(40, 4, 3), // short: fixed Huffman codes
    sample(5_000, 3, 4), // long runs: dynamic codes, long matches
    sample(70_000, 256, 5), // noise: zlib stores it (stored blocks of 65,535 bytes)
    sample(300_000, 40, 6), // several dynamic blocks
    new TextEncoder().encode('ריצה קלה 8 ק"מ · '.repeat(900)),
  ];
  for (const input of inputs) {
    for (const level of [0, 1, 6, 9]) {
      const deflated = new Uint8Array(deflateRawSync(input, { level }));
      assert.ok(same(inflateRaw(deflated, input.length), input), `length ${input.length}, level ${level}`);
    }
  }
});

test('inflateRaw stops at the limit: the first bytes of a member cost a fraction of the whole', () => {
  const input = sample(300_000, 40, 7);
  for (const level of [0, 6]) {
    const deflated = new Uint8Array(deflateRawSync(input, { level }));
    const head = inflateRaw(deflated, input.length, 96);
    assert.ok(same(head, input.subarray(0, 96)), `level ${level}`);
  }
  assert.equal(inflateRaw(new Uint8Array(deflateRawSync(sample(10, 5, 8))), 10, 96).length, 10, 'a limit above the size gives the whole member');
});

test('inflateRaw throws on data that is not deflate, and never loops on truncated data', () => {
  assert.throws(() => inflateRaw(Uint8Array.from([0x07, 0xff, 0xff]), 50));
  const deflated = new Uint8Array(deflateRawSync(sample(50_000, 30, 9)));
  assert.throws(() => inflateRaw(deflated.subarray(0, 200), 50_000));
});

// 2026-12-14: the owner's real Garmin export (34,173 deflated .fit files) answered "no runs were found" on his
// iPhone. The reader opened a DecompressionStream per member: about 30 ms each on the iPhone's engine, and
// the page died on the real file. The export is read without the browser's stream API from now on.
test('the Garmin export reader does not open a browser decompression stream per member', () => {
  const source = fs.readFileSync(new URL('./garminExport.ts', import.meta.url), 'utf-8');
  const code = source.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
  assert.ok(!code.includes('DecompressionStream'), 'garminExport.ts must inflate with inflateRaw');
  assert.ok(code.includes("from './inflateRaw.ts'"));
});
