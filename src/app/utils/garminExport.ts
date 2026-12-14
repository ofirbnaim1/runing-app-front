// Reads the athlete's Garmin account export in the browser and keeps only the activity files.
//
// The export is a ZIP that holds everything Garmin knows about the person (sleep, health, locations).
// Nothing of that leaves the device: each .fit file is opened only far enough to read its first
// message, which says whether it is an activity and when it was created, and the rest are dropped.
// The ZIP is read in place (Blob.slice + DecompressionStream), so a file of hundreds of MB is never
// loaded into memory as a whole. Inner ZIPs (Garmin packs the uploaded files that way) are followed.

const SIG_EOCD = 0x06054b50;
const SIG_EOCD64 = 0x06064b50;
const SIG_EOCD64_LOCATOR = 0x07064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const MAX_EOCD_SEARCH = 22 + 0xffff;
const MAX_ZIP_DEPTH = 2;
/** Seconds between the Unix epoch and the FIT epoch (1989-12-31T00:00:00Z). */
const FIT_EPOCH_OFFSET_SECONDS = 631065600;
const FIT_FILE_TYPE_ACTIVITY = 4;
/** Enough bytes for the FIT header and its first (file_id) message. */
const FIT_PROBE_BYTES = 96;

export type ZipEntry = {
  name: string;
  /** 0 = stored, 8 = deflate. */
  method: number;
  compressedSize: number;
  size: number;
  localHeaderOffset: number;
};

export type FitKind = 'activity' | 'other' | 'unknown';

export type FitProbe = {
  kind: FitKind;
  /** time_created of the file_id message, when present. */
  createdAt?: Date;
};

export type ExportActivityFile = {
  name: string;
  bytes: Uint8Array;
};

export type ExportScan = {
  files: ExportActivityFile[];
  /** .fit files seen, before any filtering. */
  fitFilesSeen: number;
  /** Activity files left out because they were created before `notBefore`. */
  olderThanWindow: number;
};

export type ExportScanOptions = {
  /** Activity files created before this moment are skipped (the server checks the run's own date again). */
  notBefore?: Date;
  /** Called as .fit files are examined: how many so far, and how many were kept. */
  onProgress?: (seen: number, kept: number) => void;
};

async function readBytes(blob: Blob, start: number, end: number): Promise<DataView> {
  const buffer = await blob.slice(Math.max(0, start), Math.min(blob.size, end)).arrayBuffer();
  return new DataView(buffer);
}

function readUint64(view: DataView, offset: number): number {
  // ZIP sizes and offsets stay far below 2^53.
  return view.getUint32(offset, true) + view.getUint32(offset + 4, true) * 4294967296;
}

/** The entries of a ZIP, from its central directory. Throws when the blob is not a ZIP. */
export async function listZipEntries(blob: Blob): Promise<ZipEntry[]> {
  const tailStart = Math.max(0, blob.size - MAX_EOCD_SEARCH);
  const tail = await readBytes(blob, tailStart, blob.size);
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i -= 1) {
    if (tail.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip');

  let entryCount = tail.getUint16(eocd + 10, true);
  let directorySize = tail.getUint32(eocd + 12, true);
  let directoryOffset = tail.getUint32(eocd + 16, true);

  if (entryCount === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) {
    const locatorAt = eocd - 20;
    if (locatorAt < 0 || tail.getUint32(locatorAt, true) !== SIG_EOCD64_LOCATOR) throw new Error('not a zip');
    const eocd64Offset = readUint64(tail, locatorAt + 8);
    const eocd64 = await readBytes(blob, eocd64Offset, eocd64Offset + 56);
    if (eocd64.byteLength < 56 || eocd64.getUint32(0, true) !== SIG_EOCD64) throw new Error('not a zip');
    entryCount = readUint64(eocd64, 32);
    directorySize = readUint64(eocd64, 40);
    directoryOffset = readUint64(eocd64, 48);
  }

  const directory = await readBytes(blob, directoryOffset, directoryOffset + directorySize);
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let i = 0; i < entryCount && at + 46 <= directory.byteLength; i += 1) {
    if (directory.getUint32(at, true) !== SIG_CENTRAL) break;
    const method = directory.getUint16(at + 10, true);
    let compressedSize = directory.getUint32(at + 20, true);
    let size = directory.getUint32(at + 24, true);
    const nameLength = directory.getUint16(at + 28, true);
    const extraLength = directory.getUint16(at + 30, true);
    const commentLength = directory.getUint16(at + 32, true);
    let localHeaderOffset = directory.getUint32(at + 42, true);
    const name = decoder.decode(new Uint8Array(directory.buffer, directory.byteOffset + at + 46, nameLength));

    // ZIP64 extra field: the 8-byte values replace, in this order, whichever 4-byte field is 0xffffffff.
    let extraAt = at + 46 + nameLength;
    const extraEnd = extraAt + extraLength;
    while (extraAt + 4 <= extraEnd) {
      const id = directory.getUint16(extraAt, true);
      const length = directory.getUint16(extraAt + 2, true);
      if (id === 0x0001) {
        let valueAt = extraAt + 4;
        if (size === 0xffffffff) { size = readUint64(directory, valueAt); valueAt += 8; }
        if (compressedSize === 0xffffffff) { compressedSize = readUint64(directory, valueAt); valueAt += 8; }
        if (localHeaderOffset === 0xffffffff) localHeaderOffset = readUint64(directory, valueAt);
      }
      extraAt += 4 + length;
    }

    entries.push({ name, method, compressedSize, size, localHeaderOffset });
    at = extraEnd + commentLength;
  }
  return entries;
}

/** The compressed bytes of an entry, as a slice of the ZIP (nothing is read yet). */
async function entryData(blob: Blob, entry: ZipEntry): Promise<Blob> {
  const header = await readBytes(blob, entry.localHeaderOffset, entry.localHeaderOffset + 30);
  if (header.byteLength < 30 || header.getUint32(0, true) !== SIG_LOCAL) throw new Error('bad zip entry');
  const start = entry.localHeaderOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  return blob.slice(start, start + entry.compressedSize);
}

function entryStream(data: Blob, entry: ZipEntry): ReadableStream<Uint8Array> {
  if (entry.method === 0) return data.stream() as ReadableStream<Uint8Array>;
  if (entry.method === 8) return data.stream().pipeThrough(new DecompressionStream('deflate-raw')) as ReadableStream<Uint8Array>;
  throw new Error('unsupported zip compression');
}

function concat(chunks: Uint8Array[], length: number): Uint8Array {
  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/**
 * Reads the start of an entry, asks `keep` whether the rest is wanted, and only then reads the rest.
 * A dropped entry costs a few hundred bytes, which is what makes thousands of health files cheap.
 */
async function readEntryIf(blob: Blob, entry: ZipEntry, keep: (head: Uint8Array) => boolean): Promise<Uint8Array | null> {
  const reader = entryStream(await entryData(blob, entry), entry).getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  let decided = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) {
      chunks.push(value);
      length += value.byteLength;
    }
    if (!decided && (done || length >= FIT_PROBE_BYTES)) {
      decided = true;
      if (!keep(concat(chunks, length))) {
        if (!done) await reader.cancel();
        return null;
      }
    }
    if (done) break;
  }
  return concat(chunks, length);
}

async function readEntryBlob(blob: Blob, entry: ZipEntry): Promise<Blob> {
  const data = await entryData(blob, entry);
  if (entry.method === 0) return data;
  return new Response(entryStream(data, entry)).blob();
}

/**
 * What kind of FIT file this is, from its first message. FIT files open with file_id, whose `type`
 * field is 4 for an activity (9 = weight, 32 = monitoring, ...). "unknown" = a FIT file whose first
 * message could not be read this way; the caller keeps it and lets the server decide.
 */
export function probeFit(bytes: Uint8Array): FitProbe {
  if (bytes.byteLength < 14) return { kind: 'other' };
  const headerSize = bytes[0];
  if ((headerSize !== 12 && headerSize !== 14) || bytes[8] !== 0x2e || bytes[9] !== 0x46 || bytes[10] !== 0x49 || bytes[11] !== 0x54) {
    return { kind: 'other' };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = headerSize;
  if (at + 6 > bytes.byteLength) return { kind: 'unknown' };
  const recordHeader = bytes[at];
  // The first record must be a definition message (bit 6) of the global message file_id (0).
  if ((recordHeader & 0x80) !== 0 || (recordHeader & 0x40) === 0) return { kind: 'unknown' };
  const littleEndian = bytes[at + 2] === 0;
  const globalMessage = view.getUint16(at + 3, littleEndian);
  const fieldCount = bytes[at + 5];
  if (globalMessage !== 0) return { kind: 'unknown' };

  const fields: Array<{ number: number; size: number }> = [];
  at += 6;
  if (at + fieldCount * 3 > bytes.byteLength) return { kind: 'unknown' };
  for (let i = 0; i < fieldCount; i += 1) {
    fields.push({ number: bytes[at], size: bytes[at + 1] });
    at += 3;
  }
  if ((recordHeader & 0x20) !== 0) {
    if (at >= bytes.byteLength) return { kind: 'unknown' };
    at += 1 + bytes[at] * 3;
  }

  // The data message of the same local type follows.
  if (at >= bytes.byteLength || (bytes[at] & 0xc0) !== 0 || (bytes[at] & 0x0f) !== (recordHeader & 0x0f)) return { kind: 'unknown' };
  at += 1;
  let type: number | undefined;
  let createdAt: Date | undefined;
  for (const field of fields) {
    if (at + field.size > bytes.byteLength) return { kind: 'unknown' };
    if (field.number === 0 && field.size === 1) type = bytes[at];
    if (field.number === 4 && field.size === 4) {
      const seconds = view.getUint32(at, littleEndian);
      if (seconds !== 0xffffffff && seconds !== 0) createdAt = new Date((seconds + FIT_EPOCH_OFFSET_SECONDS) * 1000);
    }
    at += field.size;
  }

  if (type === undefined) return { kind: 'unknown' };
  return { kind: type === FIT_FILE_TYPE_ACTIVITY ? 'activity' : 'other', createdAt };
}

const hasExtension = (name: string, extension: string) => name.toLowerCase().endsWith(extension);

type ScanState = ExportScan & { options: ExportScanOptions };

function keepFit(head: Uint8Array, state: ScanState): boolean {
  const probe = probeFit(head);
  if (probe.kind === 'other') return false;
  if (probe.createdAt && state.options.notBefore && probe.createdAt < state.options.notBefore) {
    state.olderThanWindow += 1;
    return false;
  }
  return true;
}

async function scanZip(blob: Blob, state: ScanState, depth: number): Promise<void> {
  for (const entry of await listZipEntries(blob)) {
    if (entry.size === 0 || entry.name.endsWith('/')) continue;
    if (hasExtension(entry.name, '.fit')) {
      state.fitFilesSeen += 1;
      const bytes = await readEntryIf(blob, entry, (head) => keepFit(head, state));
      if (bytes) state.files.push({ name: entry.name.split('/').pop() ?? entry.name, bytes });
      state.options.onProgress?.(state.fitFilesSeen, state.files.length);
    } else if (hasExtension(entry.name, '.zip') && depth < MAX_ZIP_DEPTH) {
      await scanZip(await readEntryBlob(blob, entry), state, depth + 1);
    }
  }
}

/**
 * The activity files inside what the coach picked: the Garmin export ZIP, and/or single .fit files.
 * Throws when a picked .zip is not a readable ZIP.
 */
export async function collectActivityFiles(picked: ReadonlyArray<Blob & { name?: string }>, options: ExportScanOptions = {}): Promise<ExportScan> {
  const state: ScanState = { files: [], fitFilesSeen: 0, olderThanWindow: 0, options };
  for (const file of picked) {
    const name = file.name ?? '';
    if (hasExtension(name, '.fit')) {
      state.fitFilesSeen += 1;
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (keepFit(bytes.subarray(0, FIT_PROBE_BYTES), state)) state.files.push({ name, bytes });
      options.onProgress?.(state.fitFilesSeen, state.files.length);
    } else {
      await scanZip(file, state, 0);
    }
  }
  return { files: state.files, fitFilesSeen: state.fitFilesSeen, olderThanWindow: state.olderThanWindow };
}

/** Base64 of raw bytes, in chunks so a large file does not overflow the call stack. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Splits the files into requests: at most `maxFiles` each and about `maxBytes` of raw content, so the
 * JSON body stays well under the API's request limit. A file larger than `maxBytes` goes alone.
 */
export function batchFiles<T extends { bytes: Uint8Array }>(files: ReadonlyArray<T>, maxFiles: number, maxBytes: number): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let currentBytes = 0;
  for (const file of files) {
    if (current.length > 0 && (current.length >= maxFiles || currentBytes + file.bytes.byteLength > maxBytes)) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(file);
    currentBytes += file.bytes.byteLength;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}
