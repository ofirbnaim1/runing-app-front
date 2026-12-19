// What the block builder shows and offers: each block field as chip tokens (the catalog's own: d1000, t180, aT, o-5),
// the labels of blocks and their summary line, and the edits the chips make. Pure, no React.

import { t, tk } from '../../i18n/i18n.ts';
import {
  CATALOG_ANCHORS,
  OFFSET_AXIS,
  d,
  m,
  offsetOfToken,
  offsetToken,
  paceClock,
  s,
  tokenKind,
  tokenNumber,
  tokenText,
  type CatalogAxis,
  type ParamToken,
} from './workout-catalog.ts';
import {
  anchorTarget,
  EASY,
  EASY_HR,
  NO_REST,
  meters,
  minutes,
  type BlockLength,
  type BlockRest,
  type BlockTarget,
  type EffortWord,
  type WorkoutBlock,
  warmupStrideReps,
} from './workout-blocks.ts';
import { formatCodeDistance } from './workout-code.ts';
import { easyHrBand } from '../coach-board/weekly-targets.ts';

export type BlockKind = WorkoutBlock['kind'];

export const BLOCK_LABELS: Readonly<Record<BlockKind, string>> = {
  warmup: tk('Warm-up'),
  work: tk('Work block'),
  ladder: tk('Sequence'),
  rest: tk('Rest between blocks'),
  cooldown: tk('Cool-down'),
};

// ── Lengths ─────────────────────────────────────────────────────────────────────────────────────────

export type LengthUnit = 'distance' | 'time' | 'open';
export const OPEN_TOKEN = 'open';

export function lengthToken(length: BlockLength): ParamToken {
  return length.kind === 'distance' ? d(length.meters) : length.kind === 'time' ? s(length.seconds) : OPEN_TOKEN;
}
export function tokenLength(token: ParamToken): BlockLength {
  if (tokenKind(token) === 'd') return meters(tokenNumber(token));
  if (tokenKind(token) === 't') return { kind: 'time', seconds: tokenNumber(token) };
  return { kind: 'open' };
}
export function lengthText(length: BlockLength): string {
  return length.kind === 'open' ? t('Open · lap') : tokenText(lengthToken(length));
}

const axis = (key: string, label: string, kind: CatalogAxis['kind'], values: ParamToken[], min: number, max: number): CatalogAxis => ({
  key,
  label,
  kind,
  values,
  other: { min, max },
});

/** The length chips of a block in one unit: rep lengths for work, minutes or km for the warm-up and cool-down. */
export function lengthAxis(kind: BlockKind, unit: Exclude<LengthUnit, 'open'>): CatalogAxis {
  const easy = kind === 'warmup' || kind === 'cooldown';
  if (unit === 'distance') {
    return easy
      ? axis('length', tk('Distance'), 'distance', [1000, 2000, 3000, 5000].map(d), 100, 42200)
      : axis('length', tk('Rep length'), 'distance', [100, 200, 400, 600, 800, 1000, 1200, 1600, 2000, 3000, 5000].map(d), 50, 42200);
  }
  return easy
    ? axis('length', tk('Time'), 'time', [5, 10, 15, 20, 25, 30].map(m), 60, 3 * 3600)
    : axis('length', tk('Rep length'), 'time', [30, 60, 90, 120, 180, 240, 300, 480, 600, 900, 1200].map(s), 10, 3 * 3600);
}

// ── Targets ─────────────────────────────────────────────────────────────────────────────────────────

/** The target chips, in the order the builder shows them: the anchors slowest first, by feel, heart rate, effort words. */
export const TARGET_TOKENS: ReadonlyArray<ParamToken> = [
  'aE',
  ...CATALOG_ANCHORS.map((anchor) => `a${anchor}`),
  'afeel',
  'hr',
  'eeasy',
  'emedium',
  'efast',
  'ewalk',
];
/** The "אחר" of the target row: a fixed pace. */
export const PACE_AXIS: CatalogAxis = axis('target', tk('Pace'), 'anchor', [], 150, 900);

const EFFORT_LABELS: Readonly<Record<EffortWord, string>> = { easy: tk('Easy'), medium: tk('Medium'), fast: tk('Fast'), walk: tk('Walk') };

export function targetToken(target: BlockTarget): ParamToken {
  switch (target.kind) {
    case 'anchor':
      return `a${target.anchor}`;
    case 'feel':
      return 'afeel';
    case 'hr':
      return 'hr';
    case 'effort':
      return `e${target.effort}`;
    case 'pace':
      return `p${target.seconds}`;
    default:
      return '';
  }
}

/** "דופק קל": each athlete's own easy band, resolved by the server per athlete (WorkoutTargetResolutionService). */
export const EASY_HR_TEXT = 'hr easy';
export const isEasyHr = (text: string) => /^hr\s*easy$/i.test(text.trim());

/**
 * The heart rate the "דופק" chip starts from: for one athlete their own easy band in bpm (ceiling 70% of max HR, the
 * 5 bpm below it, as the week proposal); in the Library or for several athletes "דופק קל", each athlete's own band.
 */
export function defaultHrText(maxHr?: number | null): string {
  const band = easyHrBand(maxHr);
  return band ? `hr ${band.low}-${band.high} bpm` : EASY_HR_TEXT;
}

/** The target a chip picks; a pace or heart rate already set is kept when its own chip is picked again. */
export function tokenTarget(token: ParamToken, current: BlockTarget, maxHr?: number | null): BlockTarget {
  if (token === 'afeel') return { kind: 'feel' };
  if (token === 'hr') return current.kind === 'hr' ? current : { kind: 'hr', text: defaultHrText(maxHr) };
  if (token.startsWith('e')) return { kind: 'effort', effort: token.slice(1) as EffortWord };
  if (token.startsWith('p')) return { kind: 'pace', seconds: tokenNumber(token) };
  if (token.startsWith('a')) {
    const anchor = token.slice(1) as Extract<BlockTarget, { kind: 'anchor' }>['anchor'];
    // The adjustment stays with the coach's pick when moving between anchors.
    return current.kind === 'anchor' ? { ...current, anchor } : { kind: 'anchor', anchor, offsetSeconds: 0, percent: 100 };
  }
  return { kind: 'none' };
}

const anchorName = (anchor: string) => (anchor === '3K' ? 'R' : anchor);

export function targetChipText(token: ParamToken): string {
  if (token === 'afeel') return t('By feel');
  if (token === 'hr') return t('Heart rate');
  if (token.startsWith('e')) return t(EFFORT_LABELS[token.slice(1) as EffortWord]);
  if (token.startsWith('p')) return `${paceClock(tokenNumber(token))}`;
  return anchorName(token.slice(1));
}

/** "@T −5″", "@I 95%", "לפי תחושה", "דופק 145-155", "4:05/ק"מ". */
export function targetText(target: BlockTarget): string {
  switch (target.kind) {
    case 'anchor': {
      const adjust = target.percent !== 100 ? ` ${target.percent}%` : target.offsetSeconds ? ` ${tokenText(`o${target.offsetSeconds}`)}s` : '';
      return `@${anchorName(target.anchor)}${adjust}`;
    }
    case 'feel':
      return t('By feel');
    case 'hr':
      if (isEasyHr(target.text)) return t('Easy heart rate');
      return `${t('Heart rate')} ${hrValue(target.text).value}${hrValue(target.text).unit === '%' ? '%' : ''}`;
    case 'effort':
      return t(EFFORT_LABELS[target.effort]);
    case 'pace':
      return `${paceClock(target.seconds)}${t('/km')}`;
    default:
      return '';
  }
}

export function offsetChipToken(target: BlockTarget): ParamToken {
  return (target.kind === 'anchor' ? offsetToken(target.offsetSeconds, target.percent) : null) ?? 'o0';
}
export function withOffset(target: BlockTarget, token: ParamToken): BlockTarget {
  return target.kind === 'anchor' ? { ...target, ...offsetOfToken(token) } : target;
}
export { OFFSET_AXIS };

export type HrUnit = 'easy' | 'bpm' | '%';

/** Heart rate as the coach types it: "145-155" or "150" beats per minute, or "85" percent; "קל" has no number. */
export function hrValue(text: string): { value: string; unit: HrUnit } {
  if (isEasyHr(text)) return { value: '', unit: 'easy' };
  const body = text.replace(/^hr\s*/i, '');
  return body.endsWith('%') ? { value: body.slice(0, -1).trim(), unit: '%' } : { value: body.replace(/\s*bpm$/i, '').trim(), unit: 'bpm' };
}
/** The stored text of a typed heart rate, or null when it is not one (40–230 bpm, 50–100%). */
export function hrText(value: string, unit: HrUnit): string | null {
  if (unit === 'easy') return EASY_HR_TEXT;
  const clean = value.replace(/\s+/g, '').replace('–', '-');
  if (unit === '%') {
    const pct = Number(clean);
    return Number.isInteger(pct) && pct >= 50 && pct <= 100 ? `hr ${pct}%` : null;
  }
  const match = /^(\d{2,3})(?:-(\d{2,3}))?$/.exec(clean);
  if (!match) return null;
  const low = Number(match[1]);
  const high = match[2] ? Number(match[2]) : low;
  if (low < 40 || high > 230 || high < low) return null;
  return match[2] ? `hr ${low}-${high} bpm` : `hr ${low} bpm`;
}

// ── Rests ───────────────────────────────────────────────────────────────────────────────────────────

export type RestKind = BlockRest['kind'];
export const REST_KINDS: ReadonlyArray<{ kind: RestKind; label: string }> = [
  { kind: 'jog', label: tk('Jog') },
  { kind: 'walk', label: tk('Walk') },
  { kind: 'stand', label: tk('Stand') },
  { kind: 'pace', label: tk('Pace') },
  { kind: 'none', label: tk('None') },
];
export const REST_AXIS: CatalogAxis = axis('rest', tk('Recovery'), 'time', [60, 90, 120, 180, 240, 300].map(s), 5, 1800);
export const REST_DISTANCE_AXIS: CatalogAxis = axis('rest', tk('Recovery'), 'distance', [100, 200, 400, 800, 1000].map(d), 50, 5000);

export function withRestKind(rest: BlockRest, kind: RestKind): BlockRest {
  if (kind === 'none') return NO_REST;
  const length: BlockLength = rest.kind === 'none' ? { kind: 'time', seconds: 60 } : rest.length;
  // A float starts at marathon pace.
  if (kind === 'pace') return { kind, length, target: rest.kind === 'pace' ? rest.target : anchorTarget('M') };
  return { kind, length };
}
export function withRestLength(rest: BlockRest, length: BlockLength): BlockRest {
  return rest.kind === 'none' ? { kind: 'jog', length } : { ...rest, length };
}
/** "3′ ריצה", "90″ הליכה", "בלי מנוחה". */
export function restText(rest: BlockRest): string {
  if (rest.kind === 'none') return t('no rest');
  const label = REST_KINDS.find((one) => one.kind === rest.kind)?.label ?? '';
  // An open recovery has no length to show: "ג'וג עד לחיצה", "@M עד לחיצה".
  if (rest.length.kind === 'open') return `${rest.kind === 'pace' ? isolate(targetText(rest.target)) : t(label)} ${t('until lap press')}`;
  // Each length is its own bidi island: otherwise "2m" and "5m" of one line join across a Hebrew word
  // into one left-to-right run and show swapped ("4 × 2m מהיר · 5m בינוני").
  return rest.kind === 'pace' ? stepText(rest.length, rest.target) : `${isolate(lengthText(rest.length))} ${t(label)}`;
}

/**
 * A length with its target. A pace anchor joins the length as one left-to-right island, written like the
 * workout code and its name ("4×3m@I", "10×400@I", "5×1.5K@T"); split in two, the Hebrew line put "@I" before
 * "4 × 3m", and a Hebrew unit inside the island moved its geresh ("'מ"). A Hebrew target (feel, effort) stays a
 * word of its own after the length.
 */
function stepText(length: BlockLength, target: BlockTarget, reps = 1): string {
  const count = reps > 1 ? `${reps}×` : '';
  if (target.kind === 'anchor' && length.kind !== 'open') {
    const extent = length.kind === 'distance' ? formatCodeDistance(length.meters) : lengthText(length);
    return code(`${count}${extent}${targetText(target)}`);
  }
  // "10×400 מ' מהיר": the count and the number left-to-right, the Hebrew unit after them.
  const text = lengthText(length);
  const number = /[֐-׿]/.test(text) ? (text.match(/^[\d.:]+/)?.[0] ?? '') : text;
  const head = reps > 1 ? `${code(`${count}${number}`)}${text.slice(number.length)}` : isolate(text);
  return `${head} ${isolate(targetText(target))}`.trim();
}

/** A left-to-right island (LRI … PDI) whatever its first letter. */
function code(text: string): string {
  return text ? `⁦${text}⁩` : '';
}

// ── Blocks ──────────────────────────────────────────────────────────────────────────────────────────

/** Latin targets inside a Hebrew line keep their own order ("@I −5″" never turns into "I −5″@"). */
function isolate(text: string): string {
  return text ? `⁨${text}⁩` : '';
}

/** The line of a folded rung of a sequence: "1 ק"מ @T · 1′ ריצה"; no rest part when the rung has none. */
export function rungSummary(rung: { length: BlockLength; target: BlockTarget; rest: BlockRest }): string {
  const parts = [stepText(rung.length, rung.target)];
  if (rung.rest.kind !== 'none') parts.push(restText(rung.rest));
  return parts.join(' · ');
}

/** The folded marks of a sequence's rungs after one of them moves by one place (rungs have no id). */
export function moveFold(folded: readonly boolean[], index: number, to: number): boolean[] {
  const next = Array.from({ length: Math.max(folded.length, index + 1, to + 1) }, (_, at) => Boolean(folded[at]));
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** The line under a block's name: "5 × 1 ק"מ @I · 3′ ריצה", "2 סטים · …". */
export function blockSummary(block: WorkoutBlock): string {
  const parts: string[] = [];
  switch (block.kind) {
    case 'warmup':
      parts.push(stepText(block.length, block.target));
      if (block.strides) parts.push(isolate(t('Strides {count}×100 m', { count: warmupStrideReps(block) })));
      break;
    case 'cooldown':
      parts.push(stepText(block.length, block.target));
      break;
    case 'rest':
      parts.push(restText(block.rest));
      break;
    case 'work':
      // "4×3m@I" stays one unit, read as written.
      parts.push(stepText(block.length, block.target, block.reps));
      if (block.reps > 1 || block.rest.kind !== 'none') parts.push(restText(block.rest));
      break;
    case 'ladder':
      parts.push(block.rungs.map((rung) => isolate(lengthText(rung.length))).join(' · '));
      break;
  }
  if ((block.kind === 'work' || block.kind === 'ladder') && block.sets > 1) {
    parts.unshift(t('{count} sets', { count: block.sets }));
  }
  return parts.join(' · ');
}

/** A new block of a kind, as the builder adds it. */
export function newBlock(kind: BlockKind): WorkoutBlock {
  switch (kind) {
    case 'warmup':
      return { kind, length: minutes(20), target: EASY_HR, strides: true };
    case 'cooldown':
      return { kind, length: minutes(10), target: EASY_HR };
    case 'rest':
      return { kind, rest: { kind: 'jog', length: minutes(3) } };
    case 'ladder':
      return {
        kind,
        // A sequence of steps of their own (a ladder, a pyramid, 2′ fast + 1′ easy…) repeated in sets: two plain steps to start.
        rungs: [anchorTarget('I'), EASY].map((target) => ({ length: minutes(1), target, rest: NO_REST })),
        sets: 1,
        setRest: NO_REST,
      };
    default:
      return { kind: 'work', reps: 5, length: meters(1000), target: { kind: 'anchor', anchor: 'T', offsetSeconds: 0, percent: 100 }, rest: { kind: 'jog', length: { kind: 'time', seconds: 60 } }, sets: 1, setRest: NO_REST };
  }
}

/** Where a new block goes: a warm-up first, a cool-down last, anything else before the cool-down. */
export function insertBlock(blocks: ReadonlyArray<WorkoutBlock>, block: WorkoutBlock): { blocks: WorkoutBlock[]; index: number } {
  const list = [...blocks];
  if (block.kind === 'warmup') {
    list.unshift(block);
    return { blocks: list, index: 0 };
  }
  const cooldown = list.findIndex((one) => one.kind === 'cooldown');
  const index = block.kind === 'cooldown' || cooldown < 0 ? list.length : cooldown;
  list.splice(index, 0, block);
  return { blocks: list, index };
}

/** A copy of the block right after it (a set, a sequence, a rest); the warm-up and cool-down have no copy. */
export function duplicateBlock(blocks: ReadonlyArray<WorkoutBlock>, index: number): { blocks: WorkoutBlock[]; index: number } {
  const list = [...blocks];
  const block = list[index];
  if (!block || block.kind === 'warmup' || block.kind === 'cooldown') return { blocks: list, index };
  list.splice(index + 1, 0, structuredClone(block));
  return { blocks: list, index: index + 1 };
}

/** Moves a block up or down; the warm-up stays first and the cool-down last. */
export function moveBlock(blocks: ReadonlyArray<WorkoutBlock>, index: number, by: -1 | 1): WorkoutBlock[] {
  const to = index + by;
  const list = [...blocks];
  if (to < 0 || to >= list.length) return list;
  const pinned = (block: WorkoutBlock) => block.kind === 'warmup' || block.kind === 'cooldown';
  if (pinned(list[index]) || pinned(list[to])) return list;
  [list[index], list[to]] = [list[to], list[index]];
  return list;
}
