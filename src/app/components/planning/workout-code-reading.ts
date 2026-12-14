// Reads a workout code (TYPE·main block@pace·total) back as a short Hebrew line, and finds the race
// the code is aimed at. The line is derived from the code only; the coach never types it. Pure, no React.

import { t, tk } from '../../i18n/i18n.ts';
import { currentCodeForm, DEFAULT_WORKOUT_TYPE_PREFIX, LEGACY_TYPE_PREFIXES, NOMINAL_PACE_SECONDS, PACE_ANCHORS, normalizeWorkoutType, type PaceAnchor, type WorkoutTypeValue } from './workout-code.ts';

const ANCHOR_PHRASES: Readonly<Record<PaceAnchor, string>> = {
  E: tk('easy'),
  M: tk('at marathon pace'),
  HM: tk('at half-marathon pace'),
  '15K': tk('at 15K pace'),
  T: tk('at threshold'),
  '10K': tk('at 10K pace'),
  '5K': tk('at 5K pace'),
  I: tk('at interval pace'),
  '3K': tk('at 3K pace'),
  R: tk('at repetition pace'),
  '1500': tk('at 1500 pace'),
};

/** The race distances a code can aim at, in filter order. */
export const RACE_TAGS = ['10K', '15K', 'HM', 'M'] as const;
export type RaceTag = (typeof RACE_TAGS)[number];

export const RACE_TAG_LABELS: Readonly<Record<RaceTag, string>> = {
  '10K': '10K',
  '15K': '15K',
  HM: '21.1',
  M: tk('Marathon'),
};

const ANCHOR_SET: ReadonlySet<string> = new Set(PACE_ANCHORS);
const RACE_SET: ReadonlySet<string> = new Set(RACE_TAGS);

type CodeParts = { prefix: string; main: string; anchor: PaceAnchor | null; strides: number };

function splitCode(code: string | null | undefined): CodeParts | null {
  const parts = (code ?? '').split('·').map((part) => part.trim());
  if (parts.length < 2 || !parts[0] || !parts[1]) return null;
  let main = parts[1];
  let strides = 0;
  const stridesMatch = /\+(\d+) strides$/.exec(main);
  if (stridesMatch) {
    strides = Number(stridesMatch[1]);
    main = main.slice(0, stridesMatch.index);
  }
  let anchor: PaceAnchor | null = null;
  const at = main.lastIndexOf('@');
  if (at > 0) {
    // The adjustment after the anchor (T-5s, M95%) does not change what the code is aimed at.
    const value = main.slice(at + 1).replace(/(?:[+-]\d+s|\d+%)$/, '');
    if (!ANCHOR_SET.has(value)) return null;
    anchor = value as PaceAnchor;
    main = main.slice(0, at);
  }
  return { prefix: parts[0].toUpperCase(), main, anchor, strides };
}

const RACE_KM: Readonly<Record<RaceTag, number>> = { '10K': 10, '15K': 15, HM: 21.1, M: 42.2 };

/** One rep of a repeat block in km ("800" meters, "2K", "3m" at the anchor's pace); null when it cannot be read. */
function repKm(main: string, anchor: PaceAnchor): number | null {
  const times = main.indexOf('×');
  if (times < 0) return null;
  const rep = main.slice(times + 1).replace(/^\(/, '').split(/[+/)]/)[0].trim();
  const km = /^(\d+(?:\.\d+)?)K$/i.exec(rep);
  if (km) return Number(km[1]);
  const meters = /^(\d+)$/.exec(rep);
  if (meters) return Number(meters[1]) / 1000;
  const minutes = /^(\d+(?:\.\d+)?)m$/.exec(rep);
  if (minutes) return (Number(minutes[1]) * 60) / NOMINAL_PACE_SECONDS[anchor];
  return null;
}

/**
 * The race a code is aimed at (its anchor is 10K, 15K, HM or M), or null. Only race-specific work counts: a continuous
 * block at that pace (16K@M, 18K›6K@M) or long reps, each at least a fifth of the race (5 km at most): 5×2K@10K is
 * 10K work, 10×800@M is not marathon work.
 */
export function raceTagOfCode(code: string | null | undefined): RaceTag | null {
  const parts = splitCode(code);
  const anchor = parts?.anchor;
  if (!parts || !anchor || !RACE_SET.has(anchor)) return null;
  const race = anchor as RaceTag;
  if (!parts.main.includes('×')) return race;
  const rep = repKm(parts.main, anchor);
  return rep != null && rep >= Math.min(RACE_KM[race] / 5, 5) - 1e-9 ? race : null;
}

/** The code without its total, and the total, so a narrow place can drop the total first. */
export function splitCodeTotal(code: string | null | undefined): { head: string; total: string } {
  const value = (code ?? '').trim();
  const match = /^(.+?·.+)(·~?\d+(?:\.\d+)?KM\+?)$/.exec(value);
  return match ? { head: match[1], total: match[2] } : { head: value, total: '' };
}

function typeOfPrefix(prefix: string): WorkoutTypeValue | '' {
  const entry = Object.entries(DEFAULT_WORKOUT_TYPE_PREFIX).find(([, value]) => value && value === prefix);
  if (entry) return entry[0] as WorkoutTypeValue;
  return LEGACY_TYPE_PREFIXES[prefix] ?? '';
}

/** The type a code's prefix names (INTV·… → intervals, an older "INT · …" too); '' when it names none. */
export function codeTypeOf(code: string | null | undefined): WorkoutTypeValue | '' {
  const head = /^([A-Z]{2,4})\s*·/.exec((code ?? '').trim());
  return head ? typeOfPrefix(head[1]) : '';
}

/** One size token: 2K, 1.5K, 400, 10m, 60s, 2mW (walk), 1mS (standing). */
function readSize(token: string): string | null {
  const match = /^(\d+(?:\.\d+)?)(K|m|s)?(W|S)?$/.exec(token);
  if (!match) return null;
  const n = match[1];
  const size = match[2] === 'K'
    ? t('{n} km', { n })
    : match[2] === 'm'
      ? t('{n}m', { n })
      : match[2] === 's'
        ? t('{n}s', { n })
        : t('{n} m', { n });
  if (match[3] === 'W') return `${size} ${t('walking')}`;
  if (match[3] === 'S') return `${size} ${t('standing')}`;
  return size;
}

function withPhrase(text: string, phrase: string) {
  return phrase ? `${text} ${phrase}` : text;
}

/** A repeat group N×(work+rest), N×(work/float), N×(work+↓). The rest is left out of the line. */
function readRepeat(text: string, workPhrase: string): string | null {
  const match = /^(\d+)×\((.+)\)$/.exec(text);
  if (!match) return null;
  const count = match[1];
  const inner = match[2];
  const float = /^([^/+]+)\/([^/+]+)$/.exec(inner);
  if (float) {
    const work = readSize(float[1]);
    const easy = readSize(float[2]);
    if (!work || !easy) return null;
    return `${count} × ${withPhrase(work, workPhrase)} / ${easy} ${t('float')}`;
  }
  const items = inner.split('+');
  // A hill jog-down is `90s↓` (older codes: a bare `↓`): the arrow marks the way down, the line says "uphill".
  const downhill = items.length === 2 && items[1].endsWith('↓');
  const rest = downhill ? items[1].slice(0, -1) : items[1];
  if (items.length === 2 && (downhill ? rest === '' || readSize(rest) : readSize(rest))) {
    const work = readSize(items[0]);
    if (!work) return null;
    const phrase = downhill && !workPhrase.startsWith(t('uphill')) ? withPhrase(t('uphill'), workPhrase) : workPhrase;
    return `${count} × ${withPhrase(work, phrase)}`;
  }
  const sizes = items.map(readSize);
  if (sizes.some((size) => !size)) return null;
  return withPhrase(`${count} × (${sizes.join(' + ')})`, workPhrase);
}

/** A pyramid (1-2-3-2-1m)/1m. */
function readPyramid(text: string, workPhrase: string): string | null {
  const match = /^\((\d+(?:-\d+)+)(m|s|K)?\)\/(.+)$/.exec(text);
  if (!match) return null;
  const last = match[1].split('-');
  const unit = readSize(`${last[last.length - 1]}${match[2] ?? ''}`);
  const easy = readSize(match[3]);
  if (!unit || !easy) return null;
  const sizes = unit.replace(last[last.length - 1], match[1]);
  return `${t('pyramid')} ${withPhrase(sizes, workPhrase)} / ${easy} ${t('float')}`;
}

/** One segment of a chain: "6K E", "3K T", or a bare size (easy, or the code's anchor when last). */
function readSegment(text: string, phrase: string): string | null {
  const [sizeToken, pace, ...rest] = text.split(' ');
  if (rest.length) return null;
  const size = readSize(sizeToken);
  if (!size) return null;
  if (pace) return ANCHOR_SET.has(pace) ? withPhrase(size, t(ANCHOR_PHRASES[pace as PaceAnchor])) : null;
  return withPhrase(size, phrase);
}

/** A progression range PROG·12K[5]@T+15s→T-5s as "12 ק"מ ב-5 שלבים, בהדרגה מ-T+15s עד T-5s"; null for any other code. */
function readProgressionRange(code: string | null | undefined): string | null {
  const main = (code ?? '').split('·').map((part) => part.trim())[1] ?? '';
  const match = /^([^@[]+)(?:\[(\d+)\])?@([^@→]+)→([^@→]+)$/.exec(main);
  if (!match) return null;
  const size = readSize(match[1]);
  if (!size) return null;
  const range = t('progressing from {from} to {to}', { from: match[3], to: match[4] });
  return match[2] ? `${size} ${t('in {count} steps', { count: Number(match[2]) })}, ${range}` : `${size} ${range}`;
}

/**
 * The code as a short Hebrew line, e.g. INTV·5×(2K+90s)@10K → "5 × 2 ק"מ בקצב 10K", LONG·18K›6K@M →
 * "18 ק"מ קל › 6 ק"מ בקצב מרתון". '' for a code the reader does not know (a code the coach typed freely).
 */
export function describeWorkoutCode(code: string | null | undefined, workoutType?: string | null): string {
  const range = readProgressionRange(currentCodeForm(code));
  if (range) return range;
  const parts = splitCode(code);
  if (!parts) return '';
  const type = normalizeWorkoutType(workoutType) || typeOfPrefix(parts.prefix);
  const easyRun = type === 'easy' || type === 'recovery' || type === 'long';
  const anchorPhrase = parts.anchor ? t(ANCHOR_PHRASES[parts.anchor]) : '';
  let line: string | null;
  if (parts.main.includes('›')) {
    // A short progression's count (12K[3]:4K@E›…) is read from its steps.
    const segments = parts.main.replace(/^[^:›]*\[\d+\]:/, '').split('›');
    const read = segments.map((segment, index) => readSegment(segment, index === segments.length - 1 ? anchorPhrase || t(ANCHOR_PHRASES.E) : t(ANCHOR_PHRASES.E)));
    line = read.some((segment) => !segment) ? null : read.join(' › ');
  } else {
    const workPhrase = type === 'hills' ? withPhrase(t('uphill'), anchorPhrase) : anchorPhrase;
    const plainPhrase = type === 'hills' || anchorPhrase ? workPhrase : easyRun && type !== 'long' ? t(ANCHOR_PHRASES.E) : '';
    line = readRepeat(parts.main, workPhrase)
      ?? readPyramid(parts.main, workPhrase)
      ?? readSegment(parts.main, plainPhrase);
  }
  if (!line) return '';
  return parts.strides ? `${line} + ${parts.strides} Strides` : line;
}
