// The workout skeleton catalog: every type's shapes as parametric forms built from Daniels' rules, not from the
// coach's library. A form is a matrix (rows × columns) plus chip parameters; each cell builds a whole workout
// (warm-up with Strides, main part, cool-down, by the type's rules), its code and its km, or says why it is
// beyond Daniels (a hatched cell). Every axis also takes a typed value ("אחר"). Pure, no React.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { ltr, t, tk, type TParams } from '../../i18n/i18n.ts';
import { compactExtent } from './structure-motif.ts';
import { MAX_VDOT_OFFSET_SECONDS, MAX_VDOT_PERCENT, MIN_VDOT_PERCENT, formatVdotTargetValue, parseVdotTarget } from './vdot-targets.ts';
import { NOMINAL_PACE_SECONDS, generateWorkoutCode, nominalWorkoutKm, type OfferedWorkoutType, type PaceAnchor } from './workout-code.ts';
import { generateStepKey } from './workout-step-utils.ts';

/**
 * One parameter value. The first letter says what it is:
 * `d400` 400 m · `t90` 90 seconds · `n6` six (reps, sets) · `aT` an anchor · `p240` a fixed pace (4:00 per km)
 * · `v…` a named variant · `o-5` the anchor 5 s/km faster · `q95` 95% of the anchor speed.
 * A recovery is `t60` (jog), `d200` (jog 200 m), `w90` (walk), `s60` (standing) or `x0` (none).
 */
export type ParamToken = string;
export type CatalogParams = Readonly<Record<string, ParamToken>>;

export type AxisKind = 'distance' | 'time' | 'count' | 'rest' | 'anchor' | 'variant' | 'offset';
/** The bounds of a typed value: meters, seconds or a count. */
export type OtherRange = { min: number; max: number };

export type CatalogAxis = {
  key: string;
  /** English dictionary key, translated when rendered. */
  label: string;
  kind: AxisKind;
  values: ReadonlyArray<ParamToken>;
  /** The "אחר" chip: what may be typed (null only for a closed choice such as the anchors). */
  other: OtherRange | null;
  /** Variant names (English dictionary keys) by token. */
  variantLabels?: Readonly<Record<string, string>>;
};

export type CapReason = { key: string; params?: TParams };

export type CatalogForm = {
  id: string;
  type: OfferedWorkoutType;
  /** The sub-group in the type's tree (see library-groups.ts). */
  group: string;
  /** English dictionary key; `{…}` placeholders are filled from `titleParams` tokens. */
  title: string;
  titleParams?: Readonly<Record<string, ParamToken>>;
  /** One short line on what the shape is for (English dictionary key). */
  blurb: string;
  rows: CatalogAxis;
  cols: CatalogAxis | null;
  chips: ReadonlyArray<CatalogAxis>;
  defaults: CatalogParams;
  /** The main part for these parameters (the type's warm-up and cool-down are added around it). */
  main: (params: CatalogParams) => WorkoutStep[];
  cap: (params: CatalogParams) => CapReason | null;
  /** The same shape measured the other way (distance ↔ time): the toggle in the matrix. */
  twin?: string;
  /** Forced warm-up rule; by default quality types get one and the rest do not. */
  warmup?: boolean | ((params: CatalogParams) => boolean);
  /** Placed on the board only, never saved to the library (easy and recovery runs). */
  boardOnly?: boolean;
  /** A known session (Mona, Watson, Kenyan hills): grouped by its name, while its code spells out the structure. */
  named?: boolean;
};

// ── Tokens ──────────────────────────────────────────────────────────────────────────────────────────

export const ANCHOR_NOTES: Readonly<Record<string, string>> = {
  E: 'vdot_easy',
  M: 'vdot_marathon',
  HM: 'vdot_half',
  T: 'vdot_threshold',
  '10K': 'vdot_10k',
  '5K': 'vdot_5k',
  I: 'vdot_interval',
  '3K': 'vdot_repetition',
  feel: 'לפי תחושה',
};
/** The anchors offered as chips, slowest first. `3K` is repetition pace, shown as R (its token stays a3K). */
export const CATALOG_ANCHORS = ['M', 'HM', 'T', '10K', '5K', 'I', '3K'] as const;
export type CatalogAnchor = (typeof CATALOG_ANCHORS)[number] | 'E' | 'feel';
/** A pace: an anchor, or a fixed pace typed by the coach (`p240` = 4:00 per km). */
export type Pace = CatalogAnchor | `p${number}`;

export const d = (meters: number): ParamToken => `d${meters}`;
export const s = (seconds: number): ParamToken => `t${seconds}`;
export const m = (minutes: number): ParamToken => `t${minutes * 60}`;
export const n = (count: number): ParamToken => `n${count}`;
export const a = (anchor: CatalogAnchor): ParamToken => `a${anchor}`;
export const p = (secondsPerKm: number): ParamToken => `p${Math.round(secondsPerKm)}`;

export function tokenKind(token: ParamToken): 'd' | 't' | 'n' | 'a' | 'p' | 'w' | 's' | 'x' | 'v' | 'o' | 'q' | '' {
  const head = (token ?? '').charAt(0);
  return (['d', 't', 'n', 'a', 'p', 'w', 's', 'x', 'v', 'o', 'q'] as const).find((kind) => kind === head) ?? '';
}

export function tokenNumber(token: ParamToken): number {
  const value = Number((token ?? '').slice(1));
  return Number.isFinite(value) ? value : 0;
}

export function tokenAnchor(token: ParamToken | undefined): CatalogAnchor {
  const value = (token ?? '').slice(1);
  return (value in ANCHOR_NOTES ? value : 'E') as CatalogAnchor;
}

/** The pace a token stands for: its anchor, or the fixed pace typed in "אחר". */
export function tokenPace(token: ParamToken | undefined): Pace {
  if (tokenKind(token ?? '') === 'p' && tokenNumber(token as string) > 0) return token as Pace;
  return tokenAnchor(token);
}

/** "4:00" from 240 seconds per km. */
export function paceClock(secondsPerKm: number): string {
  const total = Math.round(secondsPerKm);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** How an anchor is written for the coach: repetition pace is R, like Daniels' table. */
export function anchorLabel(anchor: string): string {
  return anchor === '3K' ? 'R' : anchor;
}

/** The catalog anchor of a code's anchor (R is the catalog's 3K). */
export function catalogAnchorOf(anchor: string): string {
  return anchor === 'R' ? '3K' : anchor;
}

function paceNotes(pace: Pace): string {
  if (pace.startsWith('p')) return paceClock(Number(pace.slice(1)));
  return ANCHOR_NOTES[pace] ?? '';
}

/** A token as the coach reads it: 400 מ', 1.6 ק"מ, 90″, 3′, ×6, @T. */
export function tokenText(token: ParamToken, axis?: Pick<CatalogAxis, 'variantLabels'>): string {
  const value = tokenNumber(token);
  switch (tokenKind(token)) {
    case 'd':
      // A chip reads "1 ק"מ" / "1.5 ק"מ", not "1.00 ק"מ".
      return value < 1000
        ? compactExtent({ durationValue: value, durationUnit: 'meters' } as never)
        : t('{value} km', { value: Number((value / 1000).toFixed(2)) });
    case 't':
      return compactExtent({ durationValue: value, durationUnit: 'seconds' } as never);
    case 'w':
      return t('walk {value}', { value: compactExtent({ durationValue: value, durationUnit: 'seconds' } as never) });
    case 's':
      return t('stand {value}', { value: compactExtent({ durationValue: value, durationUnit: 'seconds' } as never) });
    case 'x':
      return t('no rest');
    case 'n':
      return String(value);
    case 'a': {
      const anchor = tokenAnchor(token);
      return anchor === 'feel' ? t('by feel') : `@${anchorLabel(anchor)}`;
    }
    case 'p':
      return ltr(paceClock(value));
    case 'v':
      return t(axis?.variantLabels?.[token] ?? token.slice(1));
    case 'o':
      return value === 0 ? '0' : ltr(`${value > 0 ? '+' : '−'}${Math.abs(value)}`);
    case 'q':
      return ltr(`${value}%`);
    default:
      return token;
  }
}

/** A typed "אחר" value as a token of the axis kind, or null when it is out of range. */
export function otherToken(axis: CatalogAxis, value: number, unit: 'm' | 'km' | 's' | 'min' | 'count' | 'walk' | 'stand' | 'pace' | 'percent'): ParamToken | null {
  if (axis.kind === 'offset') {
    if (!axis.other || !Number.isFinite(value)) return null;
    const amount = Math.round(value);
    if (unit === 'percent') return amount >= MIN_VDOT_PERCENT && amount <= MAX_VDOT_PERCENT ? `q${amount}` : null;
    return unit === 's' && Math.abs(amount) <= axis.other.max ? `o${amount}` : null;
  }
  if (!axis.other || !Number.isFinite(value) || value <= 0) return null;
  let token: ParamToken;
  let amount: number;
  if (unit === 'pace') {
    amount = Math.round(value);
    return axis.kind === 'anchor' && amount >= axis.other.min && amount <= axis.other.max ? p(amount) : null;
  }
  if (unit === 'm' || unit === 'km') { amount = Math.round(unit === 'km' ? value * 1000 : value); token = d(amount); }
  else if (unit === 's' || unit === 'min') { amount = Math.round(unit === 'min' ? value * 60 : value); token = s(amount); }
  else if (unit === 'walk' || unit === 'stand') { amount = Math.round(value); token = `${unit === 'walk' ? 'w' : 's'}${amount}`; }
  else { amount = Math.round(value); token = n(amount); }
  if (axis.kind === 'distance' && tokenKind(token) !== 'd') return null;
  if (axis.kind === 'time' && tokenKind(token) !== 't') return null;
  if (axis.kind === 'count' && tokenKind(token) !== 'n') return null;
  if (amount < axis.other.min || amount > axis.other.max) return null;
  return token;
}

// ── Steps ───────────────────────────────────────────────────────────────────────────────────────────

export function measured(stepType: string, token: ParamToken, notes: string): WorkoutStep {
  const value = tokenNumber(token);
  const distance = tokenKind(token) === 'd';
  const minutes = !distance && value >= 60 && value % 60 === 0;
  const km = distance && value >= 1000 && value % 100 === 0;
  return {
    stepKey: generateStepKey(stepType),
    stepType,
    advancementType: 'automatic',
    durationKind: distance ? 'distance' : 'time',
    durationValue: distance ? (km ? value / 1000 : value) : minutes ? value / 60 : value,
    durationUnit: distance ? (km ? 'km' : 'meters') : minutes ? 'minutes' : 'seconds',
    plannedNotes: notes,
    repeatCount: null,
    children: [],
  };
}

/** A running step of `token` at a pace (an anchor or a fixed pace). */
export function run(token: ParamToken, pace: Pace = 'E'): WorkoutStep {
  return measured('run', token, paceNotes(pace));
}

/** A recovery from its token: jog by time or distance, walk, stand, or nothing. */
export function recovery(token: ParamToken | undefined): WorkoutStep | null {
  switch (tokenKind(token ?? '')) {
    case 't':
    case 'd':
      return measured('recover', token as string, '');
    case 'w':
      return measured('recover', `t${tokenNumber(token as string)}`, 'walk');
    case 's':
      return measured('rest', `t${tokenNumber(token as string)}`, '');
    default:
      return null;
  }
}

/**
 * A float run between fast segments (fartlek): a recovery step at a medium effort. A bare recovery is a jog, which
 * makes the shape intervals, not a fartlek (owner 2026-12-13: the fartlek list showed intervals).
 */
export function float(token: ParamToken): WorkoutStep {
  return measured('recover', token, 'medium');
}

export function repeat(count: number, children: ReadonlyArray<WorkoutStep | null>): WorkoutStep {
  return {
    stepKey: generateStepKey('repeat'),
    stepType: 'repeat',
    advancementType: 'automatic',
    durationKind: 'repeat',
    durationValue: null,
    durationUnit: 'repeat',
    plannedNotes: '',
    repeatCount: Math.max(1, Math.round(count)),
    children: children.filter((child): child is WorkoutStep => child !== null),
  };
}

/** Easy running of a length, as its own step (a long run's base, a progression's first stage). */
export function easy(token: ParamToken): WorkoutStep {
  return run(token, 'E');
}

/** 4 × (100 m Strides + 60″): the end of every quality warm-up, and of easy runs that ask for them. */
export function strides(count = 4, meters = 100, rest = 60): WorkoutStep {
  return repeat(count, [run(d(meters), '3K'), recovery(s(rest))]);
}

// Every quality workout, a progression too (even one that starts easy), opens with 20m easy + Strides and closes with 10m easy.
const QUALITY_TYPES: ReadonlySet<OfferedWorkoutType> = new Set<OfferedWorkoutType>(['intervals', 'tempo', 'repetitions', 'fartlek', 'progression', 'hills', 'test', 'race']);

function hasWarmup(form: CatalogForm, params: CatalogParams): boolean {
  if (typeof form.warmup === 'function') return form.warmup(params);
  if (typeof form.warmup === 'boolean') return form.warmup;
  return QUALITY_TYPES.has(form.type);
}

/** A warm-up and cool-down go by easy heart rate, each athlete's own band (owner 2026-12-19). */
export const WARMUP_NOTES = 'hr easy';

/** The whole workout: 20′ warm-up by easy heart rate ending with Strides 4×100 מ', the main part, 10′ cool-down by easy heart rate (quality only). */
export function wrapWorkout(form: CatalogForm, params: CatalogParams, main: ReadonlyArray<WorkoutStep>): WorkoutStep[] {
  if (!hasWarmup(form, params)) return [...main];
  return [measured('warmup', m(20), WARMUP_NOTES), strides(), ...main, measured('cooldown', m(10), WARMUP_NOTES)];
}

// ── Daniels ─────────────────────────────────────────────────────────────────────────────────────────

/** The nominal pace (seconds per km) of a pace: by feel counts as 10K effort. */
export function anchorPace(pace: Pace): number {
  if (pace.startsWith('p')) return Number(pace.slice(1)) || NOMINAL_PACE_SECONDS.E;
  if (pace === 'feel') return NOMINAL_PACE_SECONDS['10K'];
  return NOMINAL_PACE_SECONDS[pace as PaceAnchor] ?? NOMINAL_PACE_SECONDS.E;
}

/** Seconds a token takes at an anchor's pace. */
export function tokenSeconds(token: ParamToken, anchor: Pace = 'E'): number {
  const kind = tokenKind(token);
  if (kind === 'd') return (tokenNumber(token) / 1000) * anchorPace(anchor);
  if (kind === 't' || kind === 'w' || kind === 's') return tokenNumber(token);
  return 0;
}

/** Meters a token covers at an anchor's pace. */
export function tokenMeters(token: ParamToken, anchor: Pace = 'E'): number {
  const kind = tokenKind(token);
  if (kind === 'd') return tokenNumber(token);
  if (kind === 't') return (tokenNumber(token) / anchorPace(anchor)) * 1000;
  return 0;
}

/** The most work at a pace in one session (km), after Daniels: R 8, I 10, 10K 12, T 15, HM 16, M 25. */
export const DANIELS_VOLUME_KM: Readonly<Record<string, number>> = { '3K': 8, I: 10, '5K': 10, '10K': 12, T: 15, HM: 16, M: 25, feel: 12 };
/** The longest single rep (seconds): I up to 5′, R up to 3′. */
export const DANIELS_REP_SECONDS: Readonly<Record<string, number>> = { '3K': 180, I: 300, '5K': 330 };
/** Continuous running at T beyond 25′ is cruise reps instead. */
export const CONTINUOUS_T_SECONDS = 25 * 60;

export function volumeCap(anchor: Pace, meters: number): CapReason | null {
  const limit = DANIELS_VOLUME_KM[anchor];
  if (!limit || meters <= limit * 1000 + 1) return null;
  return { key: 'Beyond Daniels: over {km} km at {anchor}', params: { km: limit, anchor: anchor === 'feel' ? t('by feel') : anchorLabel(anchor) } };
}

/** I and R reps need a rest of at least a third of the rep (jog or stand); T reps a minute per 5′, at least half that. */
export function restCap(anchor: Pace, repSeconds: number, rest: ParamToken | undefined): CapReason | null {
  const restSeconds = tokenSeconds(rest ?? 'x0', 'E');
  if (anchor === '5K' || anchor === 'I' || anchor === '3K') {
    const limit = DANIELS_REP_SECONDS[anchor];
    const label = anchorLabel(anchor);
    if (repSeconds > limit + 1) return { key: 'Beyond Daniels: {anchor} reps last up to {limit}', params: { anchor: label, limit: tokenText(s(limit)) } };
    if (restSeconds < repSeconds / 3 - 1) return { key: 'Beyond Daniels: too little rest for {anchor} reps', params: { anchor: label } };
  }
  if (anchor === 'T' && repSeconds > 0 && restSeconds < (repSeconds / 300) * 30 - 1) {
    return { key: 'Beyond Daniels: too little rest for {anchor} reps', params: { anchor } };
  }
  return null;
}

export function firstCap(...reasons: ReadonlyArray<CapReason | null>): CapReason | null {
  return reasons.find((reason) => reason !== null) ?? null;
}

// ── Cells ───────────────────────────────────────────────────────────────────────────────────────────

export type CatalogCell = {
  form: CatalogForm;
  params: CatalogParams;
  steps: WorkoutStep[];
  code: string;
  /** The whole session (the code's total). */
  km: number;
  /** The main part only. */
  mainKm: number;
  /** Why the cell is beyond Daniels (translated), or null. */
  cap: string | null;
  /** A stable id of this form + parameters (URL, search jumps, drag data). */
  key: string;
};

/** The form's defaults with `params` on top (an adjustment of 0 is the anchor itself, so it is left out). */
export function withDefaults(form: CatalogForm, params: CatalogParams = {}): CatalogParams {
  const full: Record<string, ParamToken> = { ...form.defaults, ...params };
  if (full[OFFSET_KEY] === 'o0' || full[OFFSET_KEY] === 'q100') delete full[OFFSET_KEY];
  return full;
}

// ── Pace adjustment ─────────────────────────────────────────────────────────────────────────────────

/** The parameter of the pace adjustment chip, offered on every shape that runs at an anchor. */
export const OFFSET_KEY = 'adj';
export const OFFSET_AXIS: CatalogAxis = {
  key: OFFSET_KEY,
  label: tk('Pace adjustment'),
  kind: 'offset',
  values: ['o-15', 'o-10', 'o-5', 'o0', 'o5', 'o10', 'o15'],
  other: { min: -MAX_VDOT_OFFSET_SECONDS, max: MAX_VDOT_OFFSET_SECONDS },
};

/** The seconds and the share of an adjustment token (`o-5` → −5 s, `q95` → 95%). */
export function offsetOfToken(token: ParamToken | undefined): { offsetSeconds: number; percent: number } {
  const kind = tokenKind(token ?? '');
  if (kind === 'q') return { offsetSeconds: 0, percent: tokenNumber(token as string) || 100 };
  if (kind === 'o') return { offsetSeconds: tokenNumber(token as string), percent: 100 };
  return { offsetSeconds: 0, percent: 100 };
}

/** The token of an adjustment, or null for the anchor itself. */
export function offsetToken(offsetSeconds: number, percent: number): ParamToken | null {
  if (percent !== 100) return `q${Math.round(percent)}`;
  return offsetSeconds ? `o${Math.round(offsetSeconds)}` : null;
}

const isAnchoredRun = (step: WorkoutStep) => step.stepType === 'run' && step.plannedNotes !== ANCHOR_NOTES.E && parseVdotTarget(step.plannedNotes) !== null;

/** The main part with every anchored run (easy left alone) moved by the adjustment. */
export function withPaceOffset(steps: ReadonlyArray<WorkoutStep>, token: ParamToken | undefined): WorkoutStep[] {
  const { offsetSeconds, percent } = offsetOfToken(token);
  if (!offsetSeconds && percent === 100) return [...steps];
  return steps.map((step) => {
    if (step.stepType === 'repeat') return { ...step, children: withPaceOffset(step.children ?? [], token) };
    const parsed = isAnchoredRun(step) ? parseVdotTarget(step.plannedNotes) : null;
    return parsed ? { ...step, plannedNotes: formatVdotTargetValue(parsed.target, offsetSeconds, percent) } : step;
  });
}

/**
 * The one adjustment the anchored runs of a whole workout share, and the steps without it; null when two runs
 * carry different ones. Runs at the bare anchor (the warm-up Strides) do not count against it.
 */
export function splitPaceOffset(steps: ReadonlyArray<WorkoutStep>): { steps: WorkoutStep[]; token: ParamToken | null } | null {
  const tokens = new Set<string>();
  const strip = (list: ReadonlyArray<WorkoutStep>): WorkoutStep[] => list.map((step) => {
    if (step.stepType === 'repeat') return { ...step, children: strip(step.children ?? []) };
    const parsed = step.stepType === 'run' ? parseVdotTarget(step.plannedNotes) : null;
    if (!parsed || parsed.target === 'vdot_easy') return step;
    const token = offsetToken(parsed.offsetSeconds, parsed.percent);
    if (token) tokens.add(token);
    return { ...step, plannedNotes: parsed.target };
  });
  const bare = strip(steps);
  if (tokens.size > 1) return null;
  return { steps: bare, token: [...tokens][0] ?? null };
}

const OFFSET_FORMS = new Map<string, boolean>();

/** The form's chips, with the pace adjustment when its main part runs at an anchor. */
export function formChips(form: CatalogForm): ReadonlyArray<CatalogAxis> {
  let anchored = OFFSET_FORMS.get(form.id);
  if (anchored === undefined) {
    const anyAnchored = (steps: ReadonlyArray<WorkoutStep>): boolean => steps.some((step) => (step.stepType === 'repeat' ? anyAnchored(step.children ?? []) : isAnchoredRun(step)));
    anchored = anyAnchored(form.main(withDefaults(form)));
    OFFSET_FORMS.set(form.id, anchored);
  }
  return anchored ? [...form.chips, OFFSET_AXIS] : form.chips;
}

export function cellKey(form: CatalogForm, params: CatalogParams): string {
  const full = withDefaults(form, params);
  return `${form.id}?${Object.keys(full).sort().map((key) => `${key}=${full[key]}`).join('&')}`;
}

export function parseCellKey(key: string): { formId: string; params: Record<string, ParamToken> } | null {
  const [formId, query = ''] = key.split('?');
  if (!formId) return null;
  const params: Record<string, ParamToken> = {};
  query.split('&').filter(Boolean).forEach((pair) => {
    const [name, value] = pair.split('=');
    if (name && value) params[name] = value;
  });
  return { formId, params };
}

/** `TYPE·block·km` with the block replaced by a session's name. */
export function catalogCell(form: CatalogForm, params: CatalogParams = {}): CatalogCell {
  const full = withDefaults(form, params);
  const main = withPaceOffset(form.main(full), full[OFFSET_KEY]);
  const steps = wrapWorkout(form, full, main);
  const reason = form.cap(full);
  return {
    form,
    params: full,
    steps,
    code: generateWorkoutCode(form.type, steps),
    km: nominalWorkoutKm(steps),
    mainKm: nominalWorkoutKm(main),
    cap: reason ? t(reason.key, reason.params) : null,
    key: cellKey(form, full),
  };
}

/** The form's title with its tokens read out (חזרות 400 מ'). */
export function formTitle(form: CatalogForm): string {
  const params: TParams = {};
  Object.entries(form.titleParams ?? {}).forEach(([key, token]) => { params[key] = tokenText(token); });
  return t(form.title, params);
}

/** The matrix of a form for the chip values in `params`: rows × columns of cells. */
export function formMatrix(form: CatalogForm, params: CatalogParams = {}, rows?: ReadonlyArray<ParamToken>, cols?: ReadonlyArray<ParamToken>): CatalogCell[][] {
  const base = withDefaults(form, params);
  const rowValues = rows ?? form.rows.values;
  const colValues = form.cols ? cols ?? form.cols.values : [null];
  return rowValues.map((row) => colValues.map((col) => catalogCell(form, {
    ...base,
    [form.rows.key]: row,
    ...(form.cols && col ? { [form.cols.key]: col } : {}),
  })));
}

/** A structure fingerprint of steps (no keys): two workouts with the same one are the same workout. */
export function stepsSignature(steps: ReadonlyArray<WorkoutStep> | null | undefined): string {
  return (steps ?? [])
    .map((step) => {
      const type = (step.stepType || '').toLowerCase();
      if (type === 'repeat') return `R${step.repeatCount ?? 1}[${stepsSignature(step.children)}]`;
      const value = Number(step.durationValue);
      const unit = step.durationUnit;
      const amount = unit === 'km' ? `${Math.round(value * 1000)}m` : unit === 'minutes' ? `${Math.round(value * 60)}s` : unit === 'seconds' ? `${Math.round(value)}s` : `${Math.round(value)}m`;
      return `${type}:${amount}:${signatureNotes(type, step.plannedNotes)}`;
    })
    .join(',');
}

/** A warm-up or cool-down at easy pace (saved before 2026-12-19) and at easy heart rate are the same catalog cell. */
function signatureNotes(type: string, notes: string | null | undefined): string {
  const value = (notes || '').trim().toLowerCase();
  return (type === 'warmup' || type === 'cooldown') && /^hr\s*easy$/.test(value) ? 'vdot_easy' : value;
}

// ── Building blocks for the forms ───────────────────────────────────────────────────────────────────

/** Typed ranges of the "אחר" chip: meters, seconds, counts, seconds per km. */
export const OTHER_REP_METERS: OtherRange = { min: 50, max: 10000 };
export const OTHER_RUN_METERS: OtherRange = { min: 500, max: 60000 };
export const OTHER_REP_SECONDS: OtherRange = { min: 5, max: 3600 };
export const OTHER_RUN_SECONDS: OtherRange = { min: 300, max: 6 * 3600 };
export const OTHER_REST_SECONDS: OtherRange = { min: 5, max: 900 };
export const OTHER_COUNT: OtherRange = { min: 1, max: 60 };
export const OTHER_PACE: OtherRange = { min: 150, max: 600 };

export function axis(
  key: string,
  label: string,
  kind: AxisKind,
  values: ReadonlyArray<ParamToken>,
  other: OtherRange | null,
  variantLabels?: Readonly<Record<string, string>>,
): CatalogAxis {
  return { key, label, kind, values, other, ...(variantLabels ? { variantLabels } : {}) };
}

/** N × (work + recovery). */
export function reps(count: number, work: ParamToken, pace: Pace, rest?: ParamToken): WorkoutStep {
  return repeat(count, [run(work, pace), recovery(rest)]);
}

/** Seconds of running at a pace in steps (repeats multiplied; recoveries and rests left out). */
export function secondsAt(steps: ReadonlyArray<WorkoutStep>, notes: string, multiplier = 1): number {
  return steps.reduce((sum, step) => {
    if (step.stepType === 'repeat') return sum + secondsAt(step.children ?? [], notes, multiplier * Math.max(1, step.repeatCount ?? 1));
    if (step.stepType !== 'run' || (step.plannedNotes ?? '') !== notes) return sum;
    const value = Number(step.durationValue) || 0;
    const pace = anchorPace(tokenAnchorOfNotes(notes));
    const seconds = step.durationUnit === 'minutes' ? value * 60 : step.durationUnit === 'seconds' ? value
      : step.durationUnit === 'km' ? value * pace : (value / 1000) * pace;
    return sum + seconds * multiplier;
  }, 0);
}

/** Meters run at a pace in steps (timed steps at the pace's nominal speed). */
export function metersAt(steps: ReadonlyArray<WorkoutStep>, notes: string): number {
  return (secondsAt(steps, notes) / anchorPace(tokenAnchorOfNotes(notes))) * 1000;
}

function tokenAnchorOfNotes(notes: string): Pace {
  const entry = Object.entries(ANCHOR_NOTES).find(([, value]) => value === notes);
  if (entry) return entry[0] as CatalogAnchor;
  const clock = notes.match(/^(\d{1,2}):([0-5]\d)$/);
  return clock ? (`p${Number(clock[1]) * 60 + Number(clock[2])}` as Pace) : 'E';
}

/** The Daniels volume cap of every anchor the steps run at. */
export function volumeCaps(steps: ReadonlyArray<WorkoutStep>): CapReason | null {
  return firstCap(...(['3K', 'I', '5K', '10K', 'T', 'HM', 'M'] as const).map((anchor) => volumeCap(anchor, metersAt(steps, ANCHOR_NOTES[anchor]))));
}

export const notesOf = (pace: Pace): string => paceNotes(pace);
