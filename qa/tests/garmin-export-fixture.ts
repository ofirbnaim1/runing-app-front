import { deflateRawSync } from 'node:zlib';
import type { Request } from '@playwright/test';

// A tiny Garmin account export, built in memory for the past-runs import tests (history-import.spec, past-runs.spec).

const FIT_EPOCH = 631065600;

/** A FIT file reduced to its header and file_id message: type 4 = activity, 32 = daily health. */
export function fitFile(type: number, createdAt: Date): Buffer {
  const bytes = Buffer.alloc(14 + 12 + 6 + 300, 7);
  bytes.fill(0, 0, 32);
  bytes[0] = 14;
  bytes.write('.FIT', 8, 'latin1');
  Buffer.from([0x40, 0, 0, 0, 0, 2, 0, 1, 0x00, 4, 4, 0x86]).copy(bytes, 14);
  bytes[27] = type;
  bytes.writeUInt32LE(Math.floor(createdAt.getTime() / 1000) - FIT_EPOCH, 28);
  return bytes;
}

/**
 * A ZIP (no CRC: the app's reader does not check it). Members are stored, or deflated like Garmin's own
 * export when `deflate` is set.
 */
export function zip(members: { name: string; data: Buffer }[], deflate = false): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const member of members) {
    const name = Buffer.from(member.name, 'utf-8');
    const body = deflate ? deflateRawSync(member.data) : member.data;
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(member.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    parts.push(local, body);
    const entry = Buffer.alloc(46 + name.length);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(deflate ? 8 : 0, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(member.data.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(offset, 42);
    name.copy(entry, 46);
    central.push(entry);
    offset += local.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

export const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

/**
 * Six files inside the export's nested ZIP: two new runs, one the app knows ("known"), one ride ("bike"),
 * one run from over a year ago and one daily-health file. Only the first four should leave the browser.
 */
export function exportZip(): Buffer {
  const inner = zip([
    { name: 'runner@example.com_101.fit', data: fitFile(4, daysAgo(5)) },
    { name: 'runner@example.com_102.fit', data: fitFile(4, daysAgo(12)) },
    { name: 'runner@example.com_103_known.fit', data: fitFile(4, daysAgo(20)) },
    { name: 'runner@example.com_104_bike.fit', data: fitFile(4, daysAgo(25)) },
    { name: 'runner@example.com_105.fit', data: fitFile(4, daysAgo(400)) },
    { name: 'runner@example.com_106_WELLNESS.fit', data: fitFile(32, daysAgo(3)) },
  ]);
  return zip([
    { name: 'DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip', data: inner },
    { name: 'DI_CONNECT/DI-Connect-Wellness/sleep.json', data: Buffer.from('[]') },
  ]);
}

/**
 * An export shaped like a real one: deflated, with thousands of daily-health files around a few runs.
 * The owner's real export (2026-12-14) held 34,173 .fit files, 152 of them runs of the last 3 months.
 */
export function realisticExportZip(healthFiles: number): Buffer {
  const members = [
    { name: 'runner@example.com_101.fit', data: fitFile(4, daysAgo(5)) },
    { name: 'runner@example.com_102.fit', data: fitFile(4, daysAgo(12)) },
    // One the app already has, like any athlete whose watch is connected (else the file reads as another account's).
    { name: 'runner@example.com_103_known.fit', data: fitFile(4, daysAgo(20)) },
  ];
  for (let i = 0; i < healthFiles; i += 1) {
    members.push({ name: `runner@example.com_9${i}_WELLNESS.fit`, data: fitFile(32, daysAgo(i % 80)) });
  }
  const inner = zip(members, true);
  return zip([{ name: 'DI_CONNECT/DI-Connect-Uploaded-Files/UploadedFiles_0-_Part1.zip', data: inner }], true);
}

export const RECENT_FILES = ['runner@example.com_101.fit', 'runner@example.com_102.fit', 'runner@example.com_103_known.fit', 'runner@example.com_104_bike.fit'];
export const NEW_FILES = ['runner@example.com_101.fit', 'runner@example.com_102.fit'];

export type SentBatch = { importId: string; apply: boolean; files: { name: string; contentBase64: string }[] };

export const outcomeOf = (name: string) => (name.includes('known') ? 'duplicate' : name.includes('bike') ? 'not_run' : 'added');

/** What the API would answer for a batch of the fixture's files. */
export const batchAnswer = (body: SentBatch) => ({
  importId: body.importId,
  applied: body.apply,
  fromDate: '2026-09-12',
  toDate: '2026-12-12',
  runsAlreadyInWindow: 3,
  files: body.files.map((file) => ({ name: file.name, outcome: outcomeOf(file.name), date: '2026-11-20', distanceKm: 10 })),
});

/** The API is on another origin than the page, so an answered request needs the CORS headers. */
export const corsHeaders = (request: Request) => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
});
