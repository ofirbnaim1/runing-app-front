import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { batchFiles, collectActivityFiles, listZipEntries, probeFit, toBase64 } from './garminExport.ts';

const FIT_EPOCH = 631065600;

/** A FIT file reduced to what the probe reads: header, file_id definition, file_id data, padding. */
function fitFile(type: number, createdAt: Date | null, padding = 400): Uint8Array {
  const bytes = new Uint8Array(14 + 12 + 6 + padding);
  const view = new DataView(bytes.buffer);
  bytes[0] = 14;
  bytes.set([0x2e, 0x46, 0x49, 0x54], 8);
  // definition: local type 0, little endian, global message 0 (file_id), fields type(0) and time_created(4)
  bytes.set([0x40, 0, 0, 0, 0, 2, 0, 1, 0x00, 4, 4, 0x86], 14);
  bytes[26] = 0x00;
  bytes[27] = type;
  view.setUint32(28, createdAt ? Math.floor(createdAt.getTime() / 1000) - FIT_EPOCH : 0xffffffff, true);
  for (let i = 32; i < bytes.length; i += 1) bytes[i] = i % 251;
  return bytes;
}

type Member = { name: string; data: Uint8Array; stored?: boolean };

/** A minimal ZIP writer (no CRC: the reader does not check it). */
function zip(members: Member[]): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const member of members) {
    const name = encoder.encode(member.name);
    const body = member.stored ? member.data : new Uint8Array(deflateRawSync(member.data));
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, member.stored ? 0 : 8, true);
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, member.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    parts.push(local, body);

    const entry = new Uint8Array(46 + name.length);
    const cv = new DataView(entry.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, member.stored ? 0 : 8, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, member.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    entry.set(name, 46);
    central.push(entry);
    offset += local.length + body.length;
  }
  const directorySize = central.reduce((sum, entry) => sum + entry.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, members.length, true);
  ev.setUint16(10, members.length, true);
  ev.setUint32(12, directorySize, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const named = (bytes: Uint8Array, name: string) => Object.assign(new Blob([bytes]), { name });

const NOW = new Date('2026-12-12T09:00:00Z');
const RECENT = new Date('2026-11-20T05:00:00Z');
const OLD = new Date('2026-03-01T05:00:00Z');
const NOT_BEFORE = new Date('2026-09-10T00:00:00Z');

test('the probe tells an activity file from a health file and reads its creation time', () => {
  const activity = probeFit(fitFile(4, RECENT));
  assert.equal(activity.kind, 'activity');
  assert.equal(activity.createdAt?.toISOString(), RECENT.toISOString());
  assert.equal(probeFit(fitFile(32, NOW)).kind, 'other');
  assert.equal(probeFit(fitFile(4, null)).createdAt, undefined);
  assert.equal(probeFit(new TextEncoder().encode('this is not a fit file at all')).kind, 'other');
  // A FIT file that does not open with file_id is left for the server to judge.
  const odd = fitFile(4, RECENT);
  odd[17] = 20;
  assert.equal(probeFit(odd).kind, 'unknown');
});

test('the export is read through its inner zips and only recent activity files are kept', async () => {
  const run = fitFile(4, RECENT);
  const inner = zip([
    { name: 'runner@example.com_111.fit', data: run },
    { name: 'runner@example.com_222.fit', data: fitFile(4, OLD) },
    { name: 'runner@example.com_333_WELLNESS.fit', data: fitFile(32, RECENT) },
  ]);
  const outer = zip([
    { name: 'DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip', data: inner, stored: true },
    { name: 'DI_CONNECT/DI-Connect-Fitness/summarizedActivities.json', data: new TextEncoder().encode('[]') },
    { name: 'DI_CONNECT/loose/RUN.FIT', data: fitFile(4, NOW), stored: true },
    { name: 'DI_CONNECT/empty/', data: new Uint8Array(0), stored: true },
  ]);

  const progress: Array<[number, number]> = [];
  const scan = await collectActivityFiles([named(outer, 'export.zip')], {
    notBefore: NOT_BEFORE,
    onProgress: (seen, kept) => progress.push([seen, kept]),
  });

  assert.deepEqual(scan.files.map((file) => file.name), ['runner@example.com_111.fit', 'RUN.FIT']);
  assert.deepEqual(Array.from(scan.files[0].bytes), Array.from(run), 'a kept file is byte-identical');
  assert.equal(scan.fitFilesSeen, 4);
  assert.equal(scan.olderThanWindow, 1);
  assert.deepEqual(progress.at(-1), [4, 2]);
});

test('single .fit files can be picked directly, and a broken zip is refused', async () => {
  const scan = await collectActivityFiles([named(fitFile(4, RECENT), 'a.fit'), named(fitFile(9, RECENT), 'weight.fit')], { notBefore: NOT_BEFORE });
  assert.deepEqual(scan.files.map((file) => file.name), ['a.fit']);
  await assert.rejects(() => collectActivityFiles([named(new TextEncoder().encode('hello'), 'export.zip')]));
  assert.equal((await listZipEntries(new Blob([zip([])]))).length, 0);
});

test('files are batched by count and size, and base64 survives large files', () => {
  const file = (size: number) => ({ bytes: new Uint8Array(size) });
  const batches = batchFiles([file(10), file(10), file(10), file(90), file(200), file(10)], 2, 100);
  assert.deepEqual(batches.map((batch) => batch.map((item) => item.bytes.byteLength)), [[10, 10], [10, 90], [200], [10]]);
  const big = new Uint8Array(200_000).map((_, index) => index % 256);
  assert.deepEqual(Array.from(Uint8Array.from(atob(toBase64(big)), (c) => c.charCodeAt(0)).subarray(0, 600)), Array.from(big.subarray(0, 600)));
});
