// Parses the repeat pattern in a workout name, such as "פארטלק 10×1′/1′" or "Fartlek 10x1'/1'":
// N repetitions of a work part and a rest part. Pure, no React. Used so the planned-vs-actual chart
// can show every work and rest segment of a fartlek.

export type IntervalPart = { kind: 'time'; seconds: number } | { kind: 'distance'; meters: number };

export type IntervalPattern = {
  reps: number;
  work: IntervalPart;
  rest: IntervalPart;
};

const MAX_REPS = 60;

// number + optional unit, on each side of the slash.
const PART = String.raw`(\d+(?:[.,]\d+)?)\s*(km|k|ק"מ|ק״מ|min|m|מ'|מ׳|מטר|[′'’׳]|דק(?:ות|ה)?['׳′]?|sec|s|[″"״]|שנ(?:יות|יה)?['׳]?)?`;
const PATTERN = new RegExp(String.raw`(?<![\d.])(\d{1,2})\s*[x×*✕]\s*${PART}\s*\/\s*${PART}`, 'iu');

type Unit = 'min' | 'sec' | 'km' | 'm' | null;

function unitOf(raw: string | undefined): Unit {
  if (!raw) return null;
  const u = raw.toLowerCase();
  if (/^(km|k)$/.test(u) || u.startsWith('ק"מ') || u.startsWith('ק״מ')) return 'km';
  if (u === 'm' || u === 'מ\'' || u === 'מ׳' || u === 'מטר') return 'm';
  if (u === 'sec' || u === 's' || /^[″"״]$/.test(u) || u.startsWith('שנ')) return 'sec';
  return 'min'; // ′ ' ’ ׳ min דק...
}

function toPart(value: number, unit: Unit): IntervalPart | null {
  if (!(value > 0)) return null;
  switch (unit) {
    case 'min': return { kind: 'time', seconds: Math.round(value * 60) };
    case 'sec': return { kind: 'time', seconds: Math.round(value) };
    case 'km': return { kind: 'distance', meters: Math.round(value * 1000) };
    // A bare "m" with a small number is minutes ("10×3m/1m"); from 30 up it is metres ("8×400m/200m").
    case 'm': return value < 30 ? { kind: 'time', seconds: Math.round(value * 60) } : { kind: 'distance', meters: Math.round(value) };
    default: return null;
  }
}

/**
 * "10×1′/1′" -> 10 reps, 60 s work, 60 s rest. A side without a unit takes the other side's unit;
 * with no unit at all, small numbers are minutes ("10*1/1") and numbers of 30 and above are metres ("8x400/200").
 */
export function parseIntervalPattern(name: string | null | undefined): IntervalPattern | null {
  const match = PATTERN.exec((name ?? '').replace(/‏|‎/g, ''));
  if (!match) return null;
  const reps = Number(match[1]);
  if (!(reps >= 2 && reps <= MAX_REPS)) return null;
  const workValue = Number(match[2].replace(',', '.'));
  const restValue = Number(match[4].replace(',', '.'));
  let workUnit = unitOf(match[3]);
  let restUnit = unitOf(match[5]);
  if (!workUnit && !restUnit) {
    const fallback: Unit = Math.max(workValue, restValue) >= 30 ? 'm' : 'min';
    workUnit = fallback;
    restUnit = fallback;
  } else {
    workUnit = workUnit ?? restUnit;
    restUnit = restUnit ?? workUnit;
  }
  const work = toPart(workValue, workUnit);
  const rest = toPart(restValue, restUnit);
  return work && rest ? { reps, work, rest } : null;
}

export type ExpectedSegment = { kind: 'work' | 'rest'; index: number; part: IntervalPart };

/** The alternating segments: work 1, rest 1, work 2, rest 2, ... (reps work + reps rest). */
export function expandIntervalPattern(pattern: IntervalPattern): ExpectedSegment[] {
  const out: ExpectedSegment[] = [];
  for (let index = 1; index <= pattern.reps; index += 1) {
    out.push({ kind: 'work', index, part: pattern.work });
    out.push({ kind: 'rest', index, part: pattern.rest });
  }
  return out;
}
