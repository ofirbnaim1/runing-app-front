// Raw DEFLATE decoder (RFC 1951), synchronous and self-contained.
//
// The Garmin export is read with this instead of the browser's DecompressionStream: on a real export
// (hundreds of MB, tens of thousands of members) the stream API brought the iPhone's engine down, and a
// stream cannot be asked for "only the first bytes" without being opened and cancelled per member.

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** A Huffman code as a lookup table: index = the next `bits` input bits, value = symbol << 4 | code length. */
type HuffmanTable = { table: Uint16Array; bits: number };

function buildTable(lengths: ArrayLike<number>): HuffmanTable {
  const perLength = new Uint16Array(16);
  let bits = 0;
  for (let i = 0; i < lengths.length; i += 1) {
    perLength[lengths[i]] += 1;
    if (lengths[i] > bits) bits = lengths[i];
  }
  if (bits === 0) return { table: new Uint16Array(1), bits: 0 };
  perLength[0] = 0;
  const next = new Uint16Array(16);
  let code = 0;
  for (let length = 1; length <= 15; length += 1) {
    code = (code + perLength[length - 1]) << 1;
    next[length] = code;
  }
  const size = 1 << bits;
  const table = new Uint16Array(size);
  for (let symbol = 0; symbol < lengths.length; symbol += 1) {
    const length = lengths[symbol];
    if (!length) continue;
    const canonical = next[length];
    next[length] += 1;
    // Codes are stored most significant bit first, the input is read least significant bit first.
    let reversed = 0;
    for (let bit = 0; bit < length; bit += 1) reversed |= ((canonical >>> bit) & 1) << (length - 1 - bit);
    for (let at = reversed; at < size; at += 1 << length) table[at] = (symbol << 4) | length;
  }
  return { table, bits };
}

let fixedTables: { literals: HuffmanTable; distances: HuffmanTable } | undefined;

function fixed() {
  if (!fixedTables) {
    const literals = new Uint8Array(288);
    literals.fill(8, 0, 144);
    literals.fill(9, 144, 256);
    literals.fill(7, 256, 280);
    literals.fill(8, 280, 288);
    fixedTables = { literals: buildTable(literals), distances: buildTable(new Uint8Array(30).fill(5)) };
  }
  return fixedTables;
}

/**
 * Inflates raw DEFLATE data whose inflated size is known (a ZIP member's size from the central directory).
 * `limit` stops early: only the first `limit` bytes are produced, which costs a fraction of the whole member.
 * Throws on data that is not valid DEFLATE.
 */
export function inflateRaw(source: Uint8Array, size: number, limit: number = size): Uint8Array {
  const out = new Uint8Array(Math.max(0, Math.min(size, limit)));
  const end = out.length;
  let op = 0;
  let ip = 0;
  let buffer = 0;
  let count = 0;

  const need = (bits: number) => {
    while (count < bits) {
      if (ip > source.length + 8) throw new Error('bad deflate data');
      buffer |= (ip < source.length ? source[ip] : 0) << count;
      ip += 1;
      count += 8;
    }
  };
  const take = (bits: number) => {
    need(bits);
    const value = buffer & ((1 << bits) - 1);
    buffer >>>= bits;
    count -= bits;
    return value;
  };
  const decode = (code: HuffmanTable) => {
    need(code.bits);
    const entry = code.table[buffer & ((1 << code.bits) - 1)];
    const length = entry & 15;
    if (length === 0) throw new Error('bad deflate data');
    buffer >>>= length;
    count -= length;
    return entry >>> 4;
  };

  let last = 0;
  while (!last && op < end) {
    last = take(1);
    const type = take(2);
    if (type === 0) {
      const drop = count & 7;
      buffer >>>= drop;
      count -= drop;
      const length = take(16);
      const check = take(16);
      if ((length ^ 0xffff) !== check) throw new Error('bad deflate data');
      // Whole bytes still in the bit buffer go back to the input.
      ip -= count >>> 3;
      buffer = 0;
      count = 0;
      if (ip + length > source.length) throw new Error('bad deflate data');
      const copied = Math.min(length, end - op);
      out.set(source.subarray(ip, ip + copied), op);
      op += copied;
      ip += length;
      continue;
    }
    if (type === 3) throw new Error('bad deflate data');

    let literals: HuffmanTable;
    let distances: HuffmanTable;
    if (type === 1) {
      ({ literals, distances } = fixed());
    } else {
      const literalCount = take(5) + 257;
      const distanceCount = take(5) + 1;
      const codeLengthCount = take(4) + 4;
      const codeLengths = new Uint8Array(19);
      for (let i = 0; i < codeLengthCount; i += 1) codeLengths[CODE_LENGTH_ORDER[i]] = take(3);
      const codeLengthTable = buildTable(codeLengths);
      const total = literalCount + distanceCount;
      const lengths = new Uint8Array(total);
      let at = 0;
      while (at < total) {
        const symbol = decode(codeLengthTable);
        if (symbol < 16) {
          lengths[at] = symbol;
          at += 1;
          continue;
        }
        let repeat: number;
        let value = 0;
        if (symbol === 16) {
          if (at === 0) throw new Error('bad deflate data');
          value = lengths[at - 1];
          repeat = 3 + take(2);
        } else if (symbol === 17) {
          repeat = 3 + take(3);
        } else {
          repeat = 11 + take(7);
        }
        if (at + repeat > total) throw new Error('bad deflate data');
        lengths.fill(value, at, at + repeat);
        at += repeat;
      }
      literals = buildTable(lengths.subarray(0, literalCount));
      distances = buildTable(lengths.subarray(literalCount));
    }

    while (op < end) {
      const symbol = decode(literals);
      if (symbol < 256) {
        out[op] = symbol;
        op += 1;
        continue;
      }
      if (symbol === 256) break;
      const lengthIndex = symbol - 257;
      if (lengthIndex > 28) throw new Error('bad deflate data');
      const length = LENGTH_BASE[lengthIndex] + take(LENGTH_EXTRA[lengthIndex]);
      const distanceIndex = decode(distances);
      if (distanceIndex > 29) throw new Error('bad deflate data');
      const distance = DIST_BASE[distanceIndex] + take(DIST_EXTRA[distanceIndex]);
      if (distance > op) throw new Error('bad deflate data');
      const stop = Math.min(op + length, end);
      for (; op < stop; op += 1) out[op] = out[op - distance];
    }
  }
  return op === end ? out : out.subarray(0, op);
}
