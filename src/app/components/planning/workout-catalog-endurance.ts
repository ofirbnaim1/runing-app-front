// Catalog forms of the endurance and support types: easy, recovery, run/walk, long, progression, Strides, tests and
// races (at least 20 shapes each). Easy and recovery runs are saved to the library like every other type.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { tk } from '../../i18n/i18n.ts';
import { raceGroupOfMeters } from './library-groups.ts';
import { count, kmAxis, minutesAxis, pace, paceAxis, repDistance, repTime, repsAxis, restAxis } from './workout-catalog-quality.ts';
import {
  ANCHOR_NOTES,
  a,
  axis,
  d,
  easy,
  float,
  m,
  measured,
  n,
  recovery,
  repeat,
  reps,
  run,
  s,
  strides,
  tokenKind,
  tokenNumber,
  tokenSeconds,
  volumeCaps,
  type CapReason,
  type CatalogAnchor,
  type CatalogForm,
  type CatalogParams,
  type Pace,
  type ParamToken,
} from './workout-catalog.ts';

const noCap = (): CapReason | null => null;

/** The server's "hr easy": each athlete's own easy band (ceiling 70% of max HR, the 5 bpm below). */
export const EASY_HR_NOTES = 'hr easy';

/**
 * Easy and long runs go by heart rate, not pace (owner 2026-12-18): every plain easy segment becomes "hr easy".
 * A faster finish, a pickup, Strides and a deliberate easy-pace offset (E+20s) keep their pace.
 */
export function easyByHeartRate(list: ReadonlyArray<WorkoutStep>): WorkoutStep[] {
  return list.map((step) => {
    if (step.stepType === 'repeat') return { ...step, children: easyByHeartRate(step.children ?? []) };
    return step.stepType === 'run' && step.plannedNotes === ANCHOR_NOTES.E ? { ...step, plannedNotes: EASY_HR_NOTES } : step;
  });
}

const steps = (...list: ReadonlyArray<WorkoutStep | null>): WorkoutStep[] => list.filter((step): step is WorkoutStep => step !== null);

/** Strides at the end of a run, when the chip asks for them. */
function withStrides(q: CatalogParams, key = 'strides', meters = 100): WorkoutStep[] {
  const times = tokenKind(q[key] ?? '') === 'n' ? tokenNumber(q[key]) : 0;
  return times > 0 ? [strides(times, meters)] : [];
}

const stridesChip = (values = [0, 4, 6, 8]) => repsAxis(values, 'strides', tk('Strides 100 m'));

/** A length token split into a share (for stages of a progression or a long run's finish). */
function share(token: ParamToken, fraction: number): ParamToken {
  const value = tokenNumber(token) * fraction;
  if (tokenKind(token) === 'd') return d(Math.max(100, Math.round(value / 100) * 100));
  return s(Math.max(60, Math.round(value / 60) * 60));
}

function less(token: ParamToken, minus: ParamToken): ParamToken {
  const rest = Math.max(0, tokenNumber(token) - tokenNumber(minus));
  return tokenKind(token) === 'd' ? d(Math.round(rest / 100) * 100) : s(Math.round(rest / 60) * 60);
}

// ── Easy ────────────────────────────────────────────────────────────────────────────────────────────

const EASY_MINUTES = [30, 35, 40, 45, 50, 60, 70, 75, 90];
const EASY_KM = [5, 6, 7, 8, 10, 12, 14];

function easyForm(def: Omit<CatalogForm, 'type' | 'cap' | 'boardOnly'> & { cap?: CatalogForm['cap'] }): CatalogForm {
  return { ...def, type: 'easy', cap: def.cap ?? noCap, main: (q) => easyByHeartRate(def.main(q)) };
}

const EASY: CatalogForm[] = [
  easyForm({
    id: 'esy-time', group: 'plain', title: tk('Easy run by time'), blurb: tk('Aerobic base at an easy, talking pace'),
    rows: minutesAxis(EASY_MINUTES, 'duration', tk('Duration')), cols: null, chips: [stridesChip()],
    defaults: { duration: m(45), strides: n(0) }, main: (q) => [easy(q.duration), ...withStrides(q)], twin: 'esy-dist',
  }),
  easyForm({
    id: 'esy-dist', group: 'plain', title: tk('Easy run by distance'), blurb: tk('Aerobic base, measured in km'),
    rows: kmAxis(EASY_KM), cols: null, chips: [stridesChip()],
    defaults: { distance: d(8000), strides: n(0) }, main: (q) => [easy(q.distance), ...withStrides(q)], twin: 'esy-time',
  }),
  easyForm({
    id: 'esy-time-strides', group: 'strides', title: tk('Easy + Strides by time'), blurb: tk('Easy, then Strides to keep the legs quick'),
    rows: minutesAxis(EASY_MINUTES, 'duration', tk('Duration')), cols: repsAxis([4, 6, 8, 10], 'strides', tk('Strides')),
    chips: [repDistance([80, 100, 150], 'length', tk('Stride length'))],
    defaults: { duration: m(40), strides: n(4), length: d(100) }, main: (q) => [easy(q.duration), strides(count(q, 'strides'), tokenNumber(q.length))], twin: 'esy-dist-strides',
  }),
  easyForm({
    id: 'esy-dist-strides', group: 'strides', title: tk('Easy + Strides by distance'), blurb: tk('Easy km, then Strides'),
    rows: kmAxis(EASY_KM), cols: repsAxis([4, 6, 8, 10], 'strides', tk('Strides')),
    chips: [repDistance([80, 100, 150], 'length', tk('Stride length'))],
    defaults: { distance: d(8000), strides: n(4), length: d(100) }, main: (q) => [easy(q.distance), strides(count(q, 'strides'), tokenNumber(q.length))], twin: 'esy-time-strides',
  }),
  easyForm({
    id: 'esy-strides-mid', group: 'strides', title: tk('Strides in the middle'), blurb: tk('Strides halfway, then easy home'),
    rows: minutesAxis([40, 45, 50, 60], 'duration', tk('Duration')), cols: repsAxis([4, 6], 'strides', tk('Strides')), chips: [],
    defaults: { duration: m(45), strides: n(4) }, main: (q) => [easy(share(q.duration, 0.5)), strides(count(q, 'strides')), easy(share(q.duration, 0.5))],
  }),
  easyForm({
    id: 'esy-hill-sprints', group: 'extras', title: tk('Easy + hill sprints'), blurb: tk('A few 10s sprints uphill, walk back'),
    rows: minutesAxis([30, 40, 45, 50, 60], 'duration', tk('Duration')), cols: repsAxis([4, 6, 8], 'sprints', tk('Sprints')), chips: [repTime([8, 10, 12], 'rep', tk('Sprint'))],
    defaults: { duration: m(40), sprints: n(6), rep: s(10) }, main: (q) => [easy(q.duration), reps(count(q, 'sprints'), q.rep, '3K', 'w90')],
  }),
  easyForm({
    id: 'esy-hill-strides', group: 'extras', title: tk('Easy + uphill Strides'), blurb: tk('Strides on a gentle hill'),
    rows: minutesAxis([30, 40, 45, 50], 'duration', tk('Duration')), cols: repsAxis([4, 6, 8], 'strides', tk('Strides')), chips: [],
    defaults: { duration: m(40), strides: n(6) }, main: (q) => [easy(q.duration), reps(count(q, 'strides'), d(100), '5K', d(100))],
  }),
  easyForm({
    id: 'esy-pickups', group: 'extras', title: tk('Easy with 20s pickups'), blurb: tk('Light pickups, back to easy right away'),
    rows: minutesAxis([30, 40, 45, 50, 60], 'duration', tk('Duration')), cols: repsAxis([4, 6, 8], 'pickups', tk('Pickups')), chips: [repTime([15, 20, 30], 'rep', tk('Pickup'))],
    defaults: { duration: m(40), pickups: n(6), rep: s(20) }, main: (q) => [easy(share(q.duration, 0.6)), repeat(count(q, 'pickups'), [run(q.rep, '5K'), float(s(60))]), easy(share(q.duration, 0.2))],
  }),
  easyForm({
    id: 'esy-pickups-5', group: 'extras', title: tk('1m pickup every 5m'), blurb: tk('Easy, with a steady minute every five'),
    rows: minutesAxis([30, 40, 45, 50, 60], 'duration', tk('Duration')), cols: paceAxis(['M', 'HM', 'T']), chips: [],
    defaults: { duration: m(40), pace: a('M') }, main: (q) => [repeat(Math.max(1, Math.round(tokenSeconds(q.duration) / 300)), [run(m(4), 'E'), run(m(1), pace(q))])],
  }),
  easyForm({
    id: 'esy-upper', group: 'plain', title: tk('Easy, upper end'), blurb: tk('The quick side of easy: still conversational'),
    rows: minutesAxis(EASY_MINUTES, 'duration', tk('Duration')), cols: null, chips: [stridesChip()],
    defaults: { duration: m(45), strides: n(0) }, main: (q) => [{ ...easy(q.duration), plannedNotes: `${ANCHOR_NOTES.E}-15s` }, ...withStrides(q)],
  }),
  easyForm({
    id: 'esy-lower', group: 'plain', title: tk('Easy, lower end'), blurb: tk('The relaxed side of easy, after a hard day'),
    rows: minutesAxis(EASY_MINUTES, 'duration', tk('Duration')), cols: null, chips: [],
    defaults: { duration: m(40) }, main: (q) => [{ ...easy(q.duration), plannedNotes: `${ANCHOR_NOTES.E}+20s` }],
  }),
  easyForm({
    id: 'esy-shakeout', group: 'strides', title: tk('Shakeout'), blurb: tk('Short and light the day before a race'),
    rows: minutesAxis([15, 20, 25, 30], 'duration', tk('Duration')), cols: repsAxis([3, 4, 6], 'strides', tk('Strides')), chips: [],
    defaults: { duration: m(20), strides: n(4) }, main: (q) => [easy(q.duration), strides(count(q, 'strides'))],
  }),
  easyForm({
    id: 'esy-steady-finish', group: 'extras', title: tk('Easy with a steady finish'), blurb: tk('Easy, the last minutes at M'),
    rows: minutesAxis([40, 45, 50, 60, 70], 'duration', tk('Duration')), cols: minutesAxis([5, 10, 15], 'finish', tk('Finish')), chips: [paceAxis(['M', 'HM'])],
    defaults: { duration: m(45), finish: m(10), pace: a('M') }, main: (q) => [easy(less(q.duration, q.finish)), run(q.finish, pace(q))],
  }),
  easyForm({
    id: 'esy-feel', group: 'plain', title: tk('Easy by feel'), blurb: tk('No watch pace: run by breathing'),
    rows: minutesAxis(EASY_MINUTES, 'duration', tk('Duration')), cols: null, chips: [],
    defaults: { duration: m(45) }, main: (q) => [run(q.duration, 'feel')],
  }),
  easyForm({
    id: 'esy-turnovers', group: 'extras', title: tk('Easy + 30s turnovers'), blurb: tk('Quick feet for 30s, a minute easy'),
    rows: minutesAxis([30, 40, 45, 50], 'duration', tk('Duration')), cols: repsAxis([4, 6, 8], 'pickups', tk('Pickups')), chips: [],
    defaults: { duration: m(40), pickups: n(4) }, main: (q) => [easy(q.duration), repeat(count(q, 'pickups'), [run(s(30), '5K'), float(s(60))])],
  }),
  easyForm({
    id: 'esy-200s', group: 'extras', title: tk('Easy + relaxed 200s'), blurb: tk('Relaxed 200s at 5K pace, jog between'),
    rows: minutesAxis([30, 40, 45], 'duration', tk('Duration')), cols: repsAxis([4, 6], 'fast', tk('200s')), chips: [],
    defaults: { duration: m(40), fast: n(4) }, main: (q) => [easy(q.duration), reps(count(q, 'fast'), d(200), '5K', d(200))],
  }),
  easyForm({
    id: 'esy-walk-breaks', group: 'plain', title: tk('Easy with walk breaks'), blurb: tk('A short walk every 10m, for coming back'),
    rows: minutesAxis([30, 40, 50, 60], 'duration', tk('Duration')), cols: restAxis(['w30', 'w60', 'w90'], 'walk', tk('Walk')), chips: [],
    defaults: { duration: m(40), walk: 'w60' }, main: (q) => [repeat(Math.max(1, Math.round(tokenSeconds(q.duration) / 600)), [easy(m(10)), recovery(q.walk)])],
  }),
  easyForm({
    id: 'esy-two-step', group: 'plain', title: tk('Easy, lower then upper end'), blurb: tk('Start relaxed, finish on the quick side of easy'),
    rows: minutesAxis([40, 45, 50, 60, 70], 'duration', tk('Duration')), cols: null, chips: [stridesChip()],
    defaults: { duration: m(50), strides: n(0) },
    main: (q) => [{ ...easy(share(q.duration, 0.5)), plannedNotes: `${ANCHOR_NOTES.E}+15s` }, { ...easy(share(q.duration, 0.5)), plannedNotes: `${ANCHOR_NOTES.E}-10s` }, ...withStrides(q)],
  }),
  easyForm({
    id: 'esy-strides-sprints', group: 'extras', title: tk('Easy + Strides + hill sprints'), blurb: tk('Speed and power touches, low cost'),
    rows: minutesAxis([30, 40, 45], 'duration', tk('Duration')), cols: repsAxis([4, 6], 'sprints', tk('Sprints')), chips: [],
    defaults: { duration: m(40), sprints: n(4) }, main: (q) => [easy(q.duration), strides(4), reps(count(q, 'sprints'), s(10), '3K', 'w90')],
  }),
  easyForm({
    id: 'esy-long-strides', group: 'strides', title: tk('Easy + 150 m Strides'), blurb: tk('Longer Strides, to the end of the straight'),
    rows: minutesAxis([30, 40, 45, 50], 'duration', tk('Duration')), cols: repsAxis([4, 6], 'strides', tk('Strides')), chips: [],
    defaults: { duration: m(40), strides: n(4) }, main: (q) => [easy(q.duration), strides(count(q, 'strides'), 150, 90)],
  }),
  easyForm({
    id: 'esy-double', group: 'plain', title: tk('Easy in two parts'), blurb: tk('Two easy blocks with a short stop between'),
    rows: minutesAxis([20, 25, 30], 'part', tk('Each part')), cols: restAxis(['s120', 's300', 'w180'], 'pause', tk('Pause')), chips: [],
    defaults: { part: m(25), pause: 's300' }, main: (q) => steps(easy(q.part), recovery(q.pause), easy(q.part)),
  }),
];

// ── Recovery ────────────────────────────────────────────────────────────────────────────────────────

const RECOVERY_LIMIT = 40 * 60;

function recoveryCap(q: CatalogParams, main: WorkoutStep[]): CapReason | null {
  const seconds = main.reduce((sum, step) => sum + stepSeconds(step), 0);
  return seconds > RECOVERY_LIMIT + 1 ? { key: 'Beyond Daniels: a recovery run is up to 40m' } : null;
}

function stepSeconds(step: WorkoutStep): number {
  if (step.stepType === 'repeat') return Math.max(1, step.repeatCount ?? 1) * (step.children ?? []).reduce((sum, child) => sum + stepSeconds(child), 0);
  const value = Number(step.durationValue) || 0;
  if (step.durationUnit === 'minutes') return value * 60;
  if (step.durationUnit === 'seconds') return value;
  return tokenSeconds(d(step.durationUnit === 'km' ? value * 1000 : value), 'E') * 1.1;
}

function recoveryForm(def: Omit<CatalogForm, 'type' | 'cap' | 'boardOnly'>): CatalogForm {
  return { ...def, type: 'recovery', cap: (q) => recoveryCap(q, def.main(q)) };
}

const slow = (token: ParamToken, plus = 30): WorkoutStep => ({ ...easy(token), plannedNotes: `${ANCHOR_NOTES.E}+${plus}s` });
const RECOVERY_MINUTES = [20, 25, 30, 35, 40];

/** Run/walk for recovery: N × (jog + walk). */
function recoveryRatio(runMinutes: number, walkSeconds: number): CatalogForm {
  return recoveryForm({
    id: `rcv-ratio-${runMinutes}-${walkSeconds}`, group: 'walk', title: tk('Jog {run} / walk {walk}'),
    titleParams: { run: m(runMinutes), walk: s(walkSeconds) }, blurb: tk('Recovery with planned walk breaks'),
    rows: minutesAxis(RECOVERY_MINUTES, 'duration', tk('Duration')), cols: null,
    chips: [repTime([runMinutes * 60], 'on', tk('Jog')), restAxis([`w${walkSeconds}`], 'off', tk('Walk'))],
    defaults: { duration: m(30), on: m(runMinutes), off: `w${walkSeconds}` },
    main: (q) => [repeat(Math.max(1, Math.round(tokenSeconds(q.duration) / (tokenNumber(q.on) + tokenNumber(q.off)))), [slow(q.on), recovery(q.off)])],
  });
}

const RECOVERY: CatalogForm[] = [
  recoveryForm({
    id: 'rcv-time', group: 'plain', title: tk('Recovery run by time'), blurb: tk('Very easy, only to move the legs'),
    rows: minutesAxis(RECOVERY_MINUTES, 'duration', tk('Duration')), cols: null, chips: [],
    defaults: { duration: m(30) }, main: (q) => [slow(q.duration)], twin: 'rcv-dist',
  }),
  recoveryForm({
    id: 'rcv-dist', group: 'plain', title: tk('Recovery run by distance'), blurb: tk('Very easy km'),
    rows: kmAxis([3, 4, 5, 6, 7]), cols: null, chips: [],
    defaults: { distance: d(5000) }, main: (q) => [slow(q.distance)], twin: 'rcv-time',
  }),
  recoveryForm({
    id: 'rcv-easy-time', group: 'plain', title: tk('Recovery at easy pace'), blurb: tk('Easy pace, short'),
    rows: minutesAxis(RECOVERY_MINUTES, 'duration', tk('Duration')), cols: null, chips: [],
    defaults: { duration: m(30) }, main: (q) => [easy(q.duration)],
  }),
  recoveryForm({
    id: 'rcv-shuffle', group: 'plain', title: tk('After-race shuffle'), blurb: tk('The day after a race: as slow as it gets'),
    rows: minutesAxis([15, 20, 25, 30], 'duration', tk('Duration')), cols: null, chips: [],
    defaults: { duration: m(20) }, main: (q) => [slow(q.duration, 45)],
  }),
  recoveryForm({
    id: 'rcv-feel', group: 'plain', title: tk('Recovery by feel'), blurb: tk('No pace on the watch'),
    rows: minutesAxis(RECOVERY_MINUTES, 'duration', tk('Duration')), cols: null, chips: [],
    defaults: { duration: m(30) }, main: (q) => [run(q.duration, 'feel')],
  }),
  recoveryForm({
    id: 'rcv-strides', group: 'extras', title: tk('Recovery + relaxed Strides'), blurb: tk('A few relaxed Strides to finish'),
    rows: minutesAxis([20, 25, 30, 35], 'duration', tk('Duration')), cols: repsAxis([4, 6], 'strides', tk('Strides')), chips: [],
    defaults: { duration: m(25), strides: n(4) }, main: (q) => [slow(q.duration), strides(count(q, 'strides'), 80)],
  }),
  recoveryForm({
    id: 'rcv-pickups', group: 'extras', title: tk('Recovery + 20s relaxed pickups'), blurb: tk('Loosen up at the end, nothing hard'),
    rows: minutesAxis([20, 25, 30], 'duration', tk('Duration')), cols: repsAxis([4, 6], 'pickups', tk('Pickups')), chips: [],
    defaults: { duration: m(25), pickups: n(4) }, main: (q) => [slow(q.duration), repeat(count(q, 'pickups'), [run(s(20), '10K'), float(s(60))])],
  }),
  recoveryForm({
    id: 'rcv-split', group: 'walk', title: tk('Recovery in two parts'), blurb: tk('Two short jogs with a walk between'),
    rows: minutesAxis([10, 15, 20], 'part', tk('Each part')), cols: restAxis(['w120', 'w180', 'w300'], 'pause', tk('Walk')), chips: [],
    defaults: { part: m(15), pause: 'w120' }, main: (q) => steps(slow(q.part), recovery(q.pause), slow(q.part)),
  }),
  recoveryForm({
    id: 'rcv-walk-start', group: 'walk', title: tk('Walk, then jog'), blurb: tk('A brisk walk first, then a light jog'),
    rows: minutesAxis([20, 25, 30, 35], 'duration', tk('Jog')), cols: restAxis(['w300', 'w600'], 'walk', tk('Walk')), chips: [],
    defaults: { duration: m(25), walk: 'w300' }, main: (q) => steps(recovery(q.walk), slow(q.duration)),
  }),
  recoveryForm({
    id: 'rcv-walk-end', group: 'walk', title: tk('Jog, then walk'), blurb: tk('A light jog, a walk to finish'),
    rows: minutesAxis([20, 25, 30, 35], 'duration', tk('Jog')), cols: restAxis(['w300', 'w600'], 'walk', tk('Walk')), chips: [],
    defaults: { duration: m(25), walk: 'w300' }, main: (q) => steps(slow(q.duration), recovery(q.walk)),
  }),
  recoveryForm({
    id: 'rcv-dist-easy', group: 'plain', title: tk('Recovery km at easy pace'), blurb: tk('Easy pace, short distance'),
    rows: kmAxis([3, 4, 5, 6]), cols: null, chips: [],
    defaults: { distance: d(5000) }, main: (q) => [easy(q.distance)],
  }),
  recoveryForm({
    id: 'rcv-shakeout', group: 'extras', title: tk('Recovery shakeout + Strides'), blurb: tk('Short, with four Strides'),
    rows: minutesAxis([15, 20, 25], 'duration', tk('Duration')), cols: null, chips: [],
    defaults: { duration: m(20) }, main: (q) => [slow(q.duration, 20), strides(4)],
  }),
  recoveryRatio(1, 60),
  recoveryRatio(2, 60),
  recoveryRatio(3, 60),
  recoveryRatio(4, 60),
  recoveryRatio(5, 60),
  recoveryRatio(9, 60),
  recoveryRatio(10, 120),
  recoveryRatio(4, 120),
  recoveryRatio(5, 30),
];

// ── Run/walk ────────────────────────────────────────────────────────────────────────────────────────

function runwalkRatio(runSeconds: number, walkSeconds: number): CatalogForm {
  return {
    id: `rnw-${runSeconds}-${walkSeconds}`,
    type: 'runwalk',
    group: 'ratio',
    title: tk('Run {run} / walk {walk}'),
    titleParams: { run: s(runSeconds), walk: s(walkSeconds) },
    blurb: runSeconds <= walkSeconds ? tk('Beginning: more walking than running') : runSeconds >= 300 ? tk('Almost running all the way') : tk('Building up the running'),
    rows: minutesAxis([20, 25, 30, 40, 45, 60], 'duration', tk('Duration')),
    cols: null,
    chips: [repTime([runSeconds], 'on', tk('Run')), restAxis([`w${walkSeconds}`], 'off', tk('Walk'))],
    defaults: { duration: m(30), on: s(runSeconds), off: `w${walkSeconds}` },
    main: (q) => [repeat(Math.max(1, Math.round(tokenSeconds(q.duration) / (tokenNumber(q.on) + tokenNumber(q.off)))), [easy(q.on), recovery(q.off)])],
    cap: noCap,
  };
}

function runwalkSequence(id: string, title: string, runs: number[], blurb: string): CatalogForm {
  return {
    id,
    type: 'runwalk',
    group: 'pyramid',
    title,
    blurb,
    rows: repsAxis([1, 2, 3], 'sets', tk('Sets')),
    cols: restAxis(['w60', 'w90', 'w120'], 'off', tk('Walk')),
    chips: [],
    defaults: { sets: n(1), off: 'w60' },
    main: (q) => {
      const one = runs.flatMap((value) => [easy(m(value)), recovery(q.off)]).filter((step): step is WorkoutStep => step !== null);
      return count(q, 'sets') > 1 ? [repeat(count(q, 'sets'), one)] : one;
    },
    cap: noCap,
  };
}

function runwalkDistance(meters: number, walkSeconds: number): CatalogForm {
  return {
    id: `rnw-d${meters}-${walkSeconds}`,
    type: 'runwalk',
    group: 'distance',
    title: tk('Run {run} / walk {walk}'),
    titleParams: { run: d(meters), walk: s(walkSeconds) },
    blurb: tk('Run/walk by distance, on a track or a measured loop'),
    rows: repsAxis([4, 5, 6, 8, 10]),
    cols: null,
    chips: [repDistance([meters], 'on', tk('Run')), restAxis([`w${walkSeconds}`], 'off', tk('Walk'))],
    defaults: { reps: n(6), on: d(meters), off: `w${walkSeconds}` },
    main: (q) => [repeat(count(q), [easy(q.on), recovery(q.off)])],
    cap: noCap,
  };
}

// The beginners ladder (sketch P1sSCTmG…): the forms the season plan's walk-run steps need that the ratios above do
// not have. Every one opens with 3 minutes of brisk walking and runs at a talking pace. Steps 1, 2, 6, 7 and 8 are
// rnw-60-120, rnw-60-90, rnw-240-60, rnw-300-60 and rnw-480-60; the long session of steps 3–7 is the same form with
// more reps. Built the same way as the season proposal's sessions (ladder-proposal.ts), and tested against them.

const LADDER_WALK_IN = 3;
const ladderRun = (minutes: number) => easy(s(Math.round(minutes * 60)));
const ladderWalk = (minutes: number) => recovery(`w${Math.round(minutes * 60)}`);
const walkIn = () => measured('warmup', m(LADDER_WALK_IN), 'walk');

type LadderSpec = { id: string; title: string; blurb: string; rows: CatalogForm['rows']; defaults: CatalogParams; main: (params: CatalogParams) => Array<WorkoutStep | null> };

function ladderForm(spec: LadderSpec): CatalogForm {
  return {
    id: spec.id,
    type: 'runwalk',
    group: 'ladder',
    title: spec.title,
    blurb: spec.blurb,
    rows: spec.rows,
    cols: null,
    chips: [],
    defaults: spec.defaults,
    main: (params) => [walkIn(), ...spec.main(params)].filter((step): step is WorkoutStep => step !== null),
    cap: noCap,
    warmup: false,
  };
}

/** A step of run/walk reps: the regular count first, the long session's count next. */
const ladderReps = (id: string, title: string, run: number, walk: number, counts: number[], blurb = tk('Beginners ladder: the regular session, more reps for the long one')) => ladderForm({
  id, title, blurb, rows: repsAxis(counts), defaults: { reps: n(counts[0]) },
  main: (q) => [repeat(count(q), [ladderRun(run), ladderWalk(walk)])],
});

/** Run, walk, run: the steps where the runs are almost non-stop. */
const ladderSplit = (id: string, title: string, first: number, then: number, blurb: string) => ladderForm({
  id, title, blurb, rows: minutesAxis([then], 'then', tk('Last run')), defaults: { then: m(then) },
  main: (q) => [ladderRun(first), ladderWalk(1), easy(q.then)],
});

/** The variety session of steps 4–9: the step's load in another shape, never a longer run than the step's. */
const ladderPyramid = (id: string, title: string, runs: number[], walk: number) => ladderForm({
  id, title, blurb: tk('Beginners ladder: a pyramid, the same load in another shape'), rows: repsAxis([1], 'sets', tk('Sets')), defaults: { sets: n(1) },
  main: () => runs.flatMap((run) => [ladderRun(run), ladderWalk(walk)]),
});

/** The long session of steps 8–9: whole reps of the step, then a short run. */
const ladderLongTail = (id: string, title: string, reps: number, run: number, then: number) => ladderForm({
  id, title, blurb: tk('Beginners ladder: the long session, a short run at the end'), rows: repsAxis([reps]), defaults: { reps: n(reps) },
  main: (q) => [repeat(count(q), [ladderRun(run), ladderWalk(1)]), ladderRun(then)],
});

function LADDER_FORMS(): CatalogForm[] {
  const regular = tk('Beginners ladder: the regular session');
  const long = tk('Beginners ladder: the long session, a short run at the end');
  return [
    // Run/walk forms of the steps that had none.
    ladderReps('lad-3', tk('Step 3 · run 90s / walk 90s'), 1.5, 1.5, [9, 11]),
    ladderReps('lad-4', tk('Step 4 · run 2m / walk 90s'), 2, 1.5, [8, 10]),
    ladderReps('lad-5', tk('Step 5 · run 3m / walk 90s'), 3, 1.5, [6, 7]),
    ladderReps('lad-9', tk('Step 9 · 2 × (run 12m / walk 1m)'), 12, 1, [2], regular),
    ladderSplit('lad-10', tk('Step 10 · run 16m, walk 1m, run 10m'), 16, 10, regular),
    ladderSplit('lad-11', tk('Step 11 · run 22m, walk 1m, run 5m'), 22, 5, regular),
    ladderForm({
      id: 'lad-12', title: tk('Step 12 · run 30m non-stop'), blurb: tk('Beginners ladder: the end of the ladder, 30 minutes non-stop'),
      rows: minutesAxis([30], 'duration', tk('Duration')), defaults: { duration: m(30) }, main: (q) => [easy(q.duration)],
    }),
    // After the ladder: the non-stop block.
    ladderReps('lad-c-15', tk('Run 15m / walk 1m × 3'), 15, 1, [3, 2, 4], tk('After the ladder: longer runs with one short walk')),
    ladderForm({
      id: 'lad-c-nonstop', title: tk('Run non-stop 40–60m'), blurb: tk('After the ladder: the non-stop run grows 10 minutes every two weeks'),
      rows: minutesAxis([40, 50, 60], 'duration', tk('Duration')), defaults: { duration: m(40) }, main: (q) => [easy(q.duration)],
    }),
    // The pyramids of steps 4–9.
    ladderPyramid('lad-p4', tk('Step 4 · pyramid 1-1.5-2-1.5-1m, twice'), [1, 1.5, 2, 1.5, 1, 1, 1.5, 2, 1.5, 1], 1.5),
    ladderPyramid('lad-p5', tk('Step 5 · pyramid 1-2-3-2-1m, then 2-3-2m'), [1, 2, 3, 2, 1, 2, 3, 2], 1.5),
    ladderPyramid('lad-p6', tk('Step 6 · pyramid 2-3-4-4-4-3-2m'), [2, 3, 4, 4, 4, 3, 2], 1),
    ladderPyramid('lad-p7', tk('Step 7 · pyramid 3-4-5-5-4-3m'), [3, 4, 5, 5, 4, 3], 1),
    ladderPyramid('lad-p8', tk('Step 8 · pyramid 3-5-8-5-3m'), [3, 5, 8, 5, 3], 1),
    ladderPyramid('lad-p9', tk('Step 9 · pyramid 6-12-6m'), [6, 12, 6], 1),
    // The long sessions of steps 8–12: a run at the end.
    ladderLongTail('lad-l8', tk('Step 8 long · 3 × (run 8m / walk 1m) + run 6m'), 3, 8, 6),
    ladderLongTail('lad-l9', tk('Step 9 long · 2 × (run 12m / walk 1m) + run 6m'), 2, 12, 6),
    ladderSplit('lad-l10', tk('Step 10 long · run 16m, walk 1m, run 16m'), 16, 16, long),
    ladderSplit('lad-l11', tk('Step 11 long · run 22m, walk 1m, run 12m'), 22, 12, long),
    ladderSplit('lad-l12', tk('Step 12 long · run 30m, walk 1m, run 6m'), 30, 6, long),
  ];
}

const RUNWALK: CatalogForm[] = [
  runwalkRatio(30, 30),
  runwalkRatio(30, 90),
  runwalkRatio(60, 120),
  runwalkRatio(60, 90),
  runwalkRatio(60, 60),
  runwalkRatio(90, 60),
  runwalkRatio(120, 120),
  runwalkRatio(120, 60),
  runwalkRatio(180, 120),
  runwalkRatio(180, 60),
  runwalkRatio(240, 60),
  runwalkRatio(300, 120),
  runwalkRatio(300, 60),
  runwalkRatio(360, 60),
  runwalkRatio(480, 60),
  runwalkRatio(600, 60),
  runwalkSequence('rnw-pyramid', tk('Run pyramid 1-2-3-2-1m'), [1, 2, 3, 2, 1], tk('Longer runs, then shorter')),
  runwalkSequence('rnw-ascending', tk('Run 1-2-3-4-5m'), [1, 2, 3, 4, 5], tk('A longer run every time')),
  runwalkSequence('rnw-descending', tk('Run 5-4-3-2-1m'), [5, 4, 3, 2, 1], tk('The long run first, while fresh')),
  runwalkDistance(400, 60),
  runwalkDistance(400, 120),
  runwalkDistance(1000, 60),
  runwalkDistance(800, 90),
  ...LADDER_FORMS(),
];

// ── Long ────────────────────────────────────────────────────────────────────────────────────────────

const LONG_KM = [16, 18, 20, 22, 24, 26, 28, 30, 32];
const LONG_LIMIT_METERS = 35000;
const LONG_LIMIT_SECONDS = 180 * 60;

function longCap(main: WorkoutStep[]): CapReason | null {
  const seconds = main.reduce((sum, step) => sum + stepSeconds(step) / 1.1, 0);
  const meters = main.reduce((sum, step) => sum + stepMeters(step), 0);
  if (meters > LONG_LIMIT_METERS + 1) return { key: 'Beyond Daniels: a long run is up to {km} km', params: { km: LONG_LIMIT_METERS / 1000 } };
  if (seconds > LONG_LIMIT_SECONDS + 1) return { key: 'Beyond Daniels: a long run is up to {minutes}m', params: { minutes: LONG_LIMIT_SECONDS / 60 } };
  return volumeCaps(main);
}

function stepMeters(step: WorkoutStep): number {
  if (step.stepType === 'repeat') return Math.max(1, step.repeatCount ?? 1) * (step.children ?? []).reduce((sum, child) => sum + stepMeters(child), 0);
  const value = Number(step.durationValue) || 0;
  if (step.durationUnit === 'km') return value * 1000;
  if (step.durationUnit === 'meters') return value;
  return ((step.durationUnit === 'minutes' ? value * 60 : value) / 330) * 1000;
}

function longForm(def: Omit<CatalogForm, 'type' | 'cap'>): CatalogForm {
  return { ...def, type: 'long', cap: (q) => longCap(def.main(q)), main: (q) => easyByHeartRate(def.main(q)) };
}

/** The easy km before a block of `block` meters in a run of `total`. */
const before = (total: ParamToken, block: number): ParamToken => d(Math.max(1000, Math.round((tokenNumber(total) - block) / 100) * 100));

const LONG: CatalogForm[] = [
  longForm({
    id: 'lng-dist', group: 'easy', title: tk('Easy long run by distance'), blurb: tk('Time on the legs at easy pace'),
    rows: kmAxis([14, ...LONG_KM, 35]), cols: null, chips: [stridesChip([0, 4, 6])],
    defaults: { distance: d(20000), strides: n(0) }, main: (q) => [easy(q.distance), ...withStrides(q)], twin: 'lng-time',
  }),
  longForm({
    id: 'lng-time', group: 'easy', title: tk('Easy long run by time'), blurb: tk('Time on the legs, on any route'),
    rows: minutesAxis([75, 90, 105, 120, 135, 150, 180], 'duration', tk('Duration')), cols: null, chips: [stridesChip([0, 4, 6])],
    defaults: { duration: m(105), strides: n(0) }, main: (q) => [easy(q.duration), ...withStrides(q)], twin: 'lng-dist',
  }),
  longForm({
    id: 'lng-strides', group: 'easy', title: tk('Long run + Strides'), blurb: tk('Long and easy, Strides to finish'),
    rows: kmAxis(LONG_KM), cols: repsAxis([4, 6, 8], 'strides', tk('Strides')), chips: [],
    defaults: { distance: d(18000), strides: n(6) }, main: (q) => [easy(q.distance), strides(count(q, 'strides'))],
  }),
  longForm({
    id: 'lng-hilly', group: 'reps', title: tk('Long run with hill surges'), blurb: tk('Long and easy, push every climb for a minute'),
    rows: kmAxis(LONG_KM), cols: repsAxis([4, 6, 8], 'hills', tk('Climbs')), chips: [],
    defaults: { distance: d(20000), hills: n(6) },
    main: (q) => [easy(share(q.distance, 0.4)), repeat(count(q, 'hills'), [run(s(60), '10K'), float(m(3))]), easy(before(share(q.distance, 0.6), count(q, 'hills') * 900))],
  }),
  ...(['M', 'HM', 'T'] as const).map((anchor) => longForm({
    id: `lng-finish-${anchor.toLowerCase()}`, group: 'finish', title: tk('Long run, finish at {anchor}'), titleParams: { anchor: a(anchor) },
    blurb: anchor === 'M' ? tk('Marathon pace on tired legs') : anchor === 'HM' ? tk('A faster finish, half-marathon rhythm') : tk('A short hard finish at T'),
    rows: kmAxis(LONG_KM), cols: kmAxis(anchor === 'M' ? [3, 5, 8, 10] : anchor === 'HM' ? [2, 3, 5] : [2, 3, 4], 'finish', tk('Finish')), chips: [],
    defaults: { distance: d(20000), finish: d(anchor === 'M' ? 5000 : 3000) },
    main: (q: CatalogParams) => [easy(before(q.distance, tokenNumber(q.finish))), run(q.finish, anchor)],
  })),
  longForm({
    id: 'lng-last-minutes', group: 'finish', title: tk('Long run, last minutes at M'), blurb: tk('Easy, the last 15–30m at M'),
    rows: minutesAxis([90, 105, 120, 135, 150], 'duration', tk('Duration')), cols: minutesAxis([15, 20, 30], 'finish', tk('Finish')), chips: [paceAxis(['M', 'HM'])],
    defaults: { duration: m(105), finish: m(20), pace: a('M') }, main: (q) => [easy(less(q.duration, q.finish)), run(q.finish, pace(q))],
  }),
  longForm({
    id: 'lng-finish-two', group: 'finish', title: tk('Long run, finish M then HM'), blurb: tk('Two gears up at the end'),
    rows: kmAxis(LONG_KM), cols: kmAxis([3, 5], 'finish', tk('At M')), chips: [kmAxis([2], 'fast', tk('At HM'))],
    defaults: { distance: d(22000), finish: d(3000), fast: d(2000) },
    main: (q) => [easy(before(q.distance, tokenNumber(q.finish) + tokenNumber(q.fast))), run(q.finish, 'M'), run(q.fast, 'HM')],
  }),
  longForm({
    id: 'lng-thirds', group: 'finish', title: tk('Long run in thirds'), blurb: tk('Easy, upper easy, then M'),
    rows: kmAxis(LONG_KM), cols: null, chips: [],
    defaults: { distance: d(21000) },
    main: (q) => [easy(share(q.distance, 1 / 3)), { ...easy(share(q.distance, 1 / 3)), plannedNotes: `${ANCHOR_NOTES.E}-15s` }, run(share(q.distance, 1 / 3), 'M')],
  }),
  longForm({
    id: 'lng-m-t-finish', group: 'finish', title: tk('Long run, M middle and T finish'), blurb: tk('A block at M, then a short T to close'),
    rows: kmAxis(LONG_KM), cols: kmAxis([4, 6, 8], 'block', tk('At M')), chips: [],
    defaults: { distance: d(22000), block: d(6000) },
    main: (q) => [easy(before(q.distance, tokenNumber(q.block) + 2000)), run(q.block, 'M'), run(d(2000), 'T')],
  }),
  ...([3000, 5000] as const).map((block) => longForm({
    id: `lng-m-${block / 1000}k`, group: 'reps', title: tk('Long run with {block} at M'), titleParams: { block: d(block) },
    blurb: tk('M pace blocks with easy running between'),
    rows: kmAxis(LONG_KM), cols: repsAxis([2, 3, 4], 'blocks', tk('Blocks')), chips: [restAxis([d(1000), d(2000)], 'rest', tk('Easy between'))],
    defaults: { distance: d(24000), blocks: n(block === 3000 ? 3 : 2), rest: d(1000) },
    main: (q: CatalogParams) => [easy(before(q.distance, count(q, 'blocks') * (block + tokenNumber(q.rest)))), reps(count(q, 'blocks'), d(block), 'M', q.rest)],
  })),
  longForm({
    id: 'lng-hm-blocks', group: 'reps', title: tk('Long run with HM blocks'), blurb: tk('Half-marathon pace inside the long run'),
    rows: kmAxis(LONG_KM), cols: repsAxis([2, 3, 4], 'blocks', tk('Blocks')), chips: [repDistance([2000, 3000], 'block', tk('Block'))],
    defaults: { distance: d(22000), blocks: n(3), block: d(2000) },
    main: (q) => [easy(before(q.distance, count(q, 'blocks') * (tokenNumber(q.block) + 1000))), reps(count(q, 'blocks'), q.block, 'HM', d(1000))],
  }),
  longForm({
    id: 'lng-t-reps', group: 'reps', title: tk('Long run with T reps inside'), blurb: tk('Threshold reps in the middle of the long run'),
    rows: kmAxis(LONG_KM), cols: repsAxis([3, 4, 5, 6], 'blocks', tk('Reps')), chips: [repDistance([1000, 1600], 'block', tk('Rep length'))],
    defaults: { distance: d(20000), blocks: n(4), block: d(1000) },
    main: (q) => {
      const work = count(q, 'blocks') * (tokenNumber(q.block) + 200);
      return [easy(share(before(q.distance, work), 0.5)), reps(count(q, 'blocks'), q.block, 'T', s(60)), easy(share(before(q.distance, work), 0.5))];
    },
  }),
  longForm({
    id: 'lng-alternating', group: 'reps', title: tk('Long run, alternating km'), blurb: tk('Km at M, km easy, for a stretch'),
    rows: kmAxis(LONG_KM), cols: kmAxis([6, 8, 10, 12], 'block', tk('Alternating part')), chips: [paceAxis(['M', 'HM'])],
    defaults: { distance: d(22000), block: d(10000), pace: a('M') },
    main: (q) => [easy(before(q.distance, tokenNumber(q.block))), repeat(Math.max(1, Math.round(tokenNumber(q.block) / 2000)), [run(d(1000), pace(q)), easy(d(1000))])],
  }),
  longForm({
    id: 'lng-surges', group: 'reps', title: tk('Long run with a surge every km'), blurb: tk('A 30s surge every km, then back to easy'),
    rows: kmAxis(LONG_KM), cols: kmAxis([5, 8, 10], 'block', tk('Surge part')), chips: [],
    defaults: { distance: d(20000), block: d(8000) },
    main: (q) => [easy(before(q.distance, tokenNumber(q.block))), repeat(Math.max(1, Math.round(tokenNumber(q.block) / 1000)), [run(s(30), '10K'), easy(d(880))])],
  }),
  longForm({
    id: 'lng-sandwich', group: 'reps', title: tk('Long run, M block in the middle'), blurb: tk('Easy, a long block at M, easy home'),
    rows: kmAxis(LONG_KM), cols: kmAxis([6, 8, 10, 12], 'block', tk('At M')), chips: [],
    defaults: { distance: d(24000), block: d(10000) },
    main: (q) => [easy(share(before(q.distance, tokenNumber(q.block)), 0.6)), run(q.block, 'M'), easy(share(before(q.distance, tokenNumber(q.block)), 0.4))],
  }),
  longForm({
    id: 'lng-2x-m', group: 'reps', title: tk('Long M pieces'), blurb: tk('Two or three long pieces at M'),
    rows: repDistance([5000, 6000, 8000, 10000], 'block', tk('Piece')), cols: repsAxis([2, 3], 'blocks', tk('Pieces')), chips: [restAxis([d(1000), d(2000)], 'rest', tk('Easy between'))],
    defaults: { block: d(8000), blocks: n(2), rest: d(2000) },
    main: (q) => [easy(d(5000)), reps(count(q, 'blocks'), q.block, 'M', q.rest), easy(d(2000))],
  }),
  longForm({
    id: 'lng-m-float', group: 'reps', title: tk('M blocks with a float km'), blurb: tk('5K at M, a steady km, again'),
    rows: kmAxis(LONG_KM), cols: repsAxis([2, 3], 'blocks', tk('Blocks')), chips: [],
    defaults: { distance: d(24000), blocks: n(3) },
    main: (q) => [easy(before(q.distance, count(q, 'blocks') * 6000)), repeat(count(q, 'blocks'), [run(d(5000), 'M'), { ...easy(d(1000)), plannedNotes: `${ANCHOR_NOTES.M}+20s` }])],
  }),
  longForm({
    id: 'lng-hm-every-5', group: 'reps', title: tk('Long run, 1K at HM every 5K'), blurb: tk('A fast km in every 5'),
    rows: kmAxis([15, 20, 25, 30]), cols: null, chips: [],
    defaults: { distance: d(20000) },
    main: (q) => [repeat(Math.max(1, Math.round(tokenNumber(q.distance) / 5000)), [easy(d(4000)), run(d(1000), 'HM')])],
  }),
];

// ── Progression ─────────────────────────────────────────────────────────────────────────────────────

const PROGRESSION_KM = [10, 14, 18, 24, 30];
/** Stage chains by end, slowest first. */
const CHAINS: Readonly<Record<string, ReadonlyArray<Pace>>> = {
  vM: ['E', 'M'],
  vT: ['E', 'M', 'T'],
  vI: ['M', 'T', '5K'],
  vgradual: ['E', 'M', 'HM', 'T'],
};
const ENDS = { vM: tk('Ends at M'), vT: tk('Ends at T'), vI: tk('Ends at I'), vgradual: tk('Gradual') };
/** The share of every stage: three stages 50/30/20, two 60/40, four equal. */
const SPLITS: Readonly<Record<number, ReadonlyArray<number>>> = { 2: [0.6, 0.4], 3: [0.5, 0.3, 0.2], 4: [0.25, 0.25, 0.25, 0.25] };
/** An I-pace stage is at most 3 km. */
const I_STAGE_LIMIT = 3000;

function chainOf(q: CatalogParams): Pace[] {
  const chain = [...(CHAINS[q.end] ?? CHAINS.vT)];
  const stages = Math.max(2, Math.min(4, count(q, 'stages')));
  if (q.end === 'vgradual' || chain.length <= stages) return chain;
  // Two stages keep the first and the last.
  return [chain[0], chain[chain.length - 1]];
}

function stagesOf(q: CatalogParams, total: ParamToken): WorkoutStep[] {
  const chain = chainOf(q);
  const split = SPLITS[chain.length] ?? SPLITS[3];
  return chain.map((at, index) => run(share(total, split[index]), at));
}

function progressionCap(main: WorkoutStep[]): CapReason | null {
  const fast = main.filter((step) => step.plannedNotes === ANCHOR_NOTES['5K']).reduce((sum, step) => sum + stepMeters(step), 0);
  if (fast > I_STAGE_LIMIT + 1) return { key: 'Beyond Daniels: an I-pace stage is up to {km} km', params: { km: I_STAGE_LIMIT / 1000 } };
  return volumeCaps(main);
}

function progressionForm(def: Omit<CatalogForm, 'type' | 'cap'>): CatalogForm {
  return { ...def, type: 'progression', cap: (q) => progressionCap(def.main(q)) };
}

const stagesChip = () => repsAxis([3, 2], 'stages', tk('Stages'));
const endAxis = () => axis('end', tk('Ends at'), 'variant', ['vM', 'vT', 'vI', 'vgradual'], null, ENDS);

/** Equal parts of a length, one per pace. */
function equalStages(total: ParamToken, chain: ReadonlyArray<Pace>): WorkoutStep[] {
  return chain.map((at) => run(share(total, 1 / chain.length), at));
}

const PROGRESSION: CatalogForm[] = [
  progressionForm({
    id: 'prg-distance', group: 'T', title: tk('Progression by distance'), blurb: tk('Each stage faster: 50/30/20 of the run'),
    rows: kmAxis(PROGRESSION_KM), cols: endAxis(), chips: [stagesChip()],
    defaults: { distance: d(14000), end: 'vT', stages: n(3) }, main: (q) => stagesOf(q, q.distance), twin: 'prg-time',
  }),
  progressionForm({
    id: 'prg-time', group: 'T', title: tk('Progression by time'), blurb: tk('Each stage faster, on time'),
    rows: minutesAxis([40, 50, 60, 75, 90, 105], 'duration', tk('Duration')), cols: endAxis(), chips: [stagesChip()],
    defaults: { duration: m(60), end: 'vT', stages: n(3) }, main: (q) => stagesOf(q, q.duration), twin: 'prg-distance',
  }),
  progressionForm({
    id: 'prg-e-m', group: 'M', title: tk('Easy into M'), blurb: tk('Easy, then the last part at M'),
    rows: kmAxis(PROGRESSION_KM), cols: kmAxis([3, 5, 8], 'finish', tk('At M')), chips: [],
    defaults: { distance: d(14000), finish: d(5000) }, main: (q) => [easy(less(q.distance, q.finish)), run(q.finish, 'M')],
  }),
  progressionForm({
    id: 'prg-e-hm', group: 'M', title: tk('Easy into HM'), blurb: tk('Easy, then half-marathon rhythm'),
    rows: kmAxis(PROGRESSION_KM), cols: kmAxis([3, 4, 5, 6], 'finish', tk('At HM')), chips: [],
    defaults: { distance: d(14000), finish: d(4000) }, main: (q) => [easy(less(q.distance, q.finish)), run(q.finish, 'HM')],
  }),
  progressionForm({
    id: 'prg-e-t', group: 'T', title: tk('Easy into T'), blurb: tk('Easy, a short T stage to close'),
    rows: kmAxis(PROGRESSION_KM), cols: kmAxis([2, 3, 4, 5], 'finish', tk('At T')), chips: [],
    defaults: { distance: d(12000), finish: d(3000) }, main: (q) => [easy(less(q.distance, q.finish)), run(q.finish, 'T')],
  }),
  progressionForm({
    id: 'prg-thirds', group: 'T', title: tk('Thirds E › M › T'), blurb: tk('Three equal stages'),
    rows: kmAxis([9, 12, 15, 18]), cols: null, chips: [],
    defaults: { distance: d(12000) }, main: (q) => equalStages(q.distance, ['E', 'M', 'T']),
  }),
  progressionForm({
    id: 'prg-four', group: 'gradual', title: tk('Four stages E › M › HM › T'), blurb: tk('Four equal stages, a gear every quarter'),
    rows: kmAxis([8, 12, 16, 20]), cols: null, chips: [],
    defaults: { distance: d(12000) }, main: (q) => equalStages(q.distance, ['E', 'M', 'HM', 'T']),
  }),
  progressionForm({
    id: 'prg-last-20', group: 'T', title: tk('Last 20% at T'), blurb: tk('Mostly easy, the last fifth at T'),
    rows: kmAxis(PROGRESSION_KM), cols: null, chips: [],
    defaults: { distance: d(14000) }, main: (q) => [easy(share(q.distance, 0.8)), run(share(q.distance, 0.2), 'T')],
  }),
  progressionForm({
    id: 'prg-fast-finish', group: 'I', title: tk('Fast finish'), blurb: tk('Easy, then the last km at 10K or 5K'),
    rows: kmAxis(PROGRESSION_KM), cols: kmAxis([1, 2, 3], 'finish', tk('Finish')), chips: [paceAxis(['10K', '5K'])],
    defaults: { distance: d(12000), finish: d(2000), pace: a('10K') }, main: (q) => [easy(less(q.distance, q.finish)), run(q.finish, pace(q))],
  }),
  progressionForm({
    id: 'prg-negative', group: 'M', title: tk('Negative split'), blurb: tk('Second half faster than the first'),
    rows: kmAxis(PROGRESSION_KM), cols: paceAxis(['M', 'HM']), chips: [],
    defaults: { distance: d(14000), pace: a('M') }, main: (q) => [easy(share(q.distance, 0.5)), run(share(q.distance, 0.5), pace(q))],
  }),
  progressionForm({
    id: 'prg-each-km', group: 'gradual', title: tk('Every km faster'), blurb: tk('From easy to T, a little faster each km'),
    rows: repsAxis([6, 8, 10, 12], 'reps', tk('Km')), cols: null, chips: [],
    defaults: { reps: n(8) },
    main: (q) => {
      const chain: Pace[] = ['E', 'M', 'HM', 'T'];
      const kms = count(q);
      return Array.from({ length: kms }, (_, index) => run(d(1000), chain[Math.min(chain.length - 1, Math.floor((index / kms) * chain.length))]));
    },
  }),
  progressionForm({
    id: 'prg-1k-reps', group: 'I', title: tk('Progressive 1K reps'), blurb: tk('1K reps from M down to 5K pace'),
    rows: repsAxis([5, 6, 8, 10]), cols: restAxis([s(60), s(90)]), chips: [],
    defaults: { reps: n(6), rest: s(60) },
    main: (q) => {
      const chain: Pace[] = ['M', 'HM', 'T', '10K', '5K'];
      const times = count(q);
      return Array.from({ length: times }, (_, index) => [run(d(1000), chain[Math.min(chain.length - 1, Math.floor((index / times) * chain.length))]), recovery(q.rest)])
        .flat().filter((step): step is WorkoutStep => step !== null);
    },
  }),
  progressionForm({
    id: 'prg-surge-end', group: 'I', title: tk('Easy with a closing surge'), blurb: tk('Easy, then the last km at 5K'),
    rows: kmAxis([6, 8, 10, 12]), cols: null, chips: [],
    defaults: { distance: d(8000) }, main: (q) => [easy(less(q.distance, d(1000))), run(d(1000), '5K')],
  }),
  progressionForm({
    id: 'prg-kenyan', group: 'T', title: tk('Kenyan progression'), blurb: tk('Slow start, each third faster, a hard finish'),
    rows: minutesAxis([60, 70, 80, 90], 'duration', tk('Duration')), cols: null, chips: [],
    defaults: { duration: m(70) }, main: (q) => [easy(share(q.duration, 0.4)), run(share(q.duration, 0.4), 'M'), run(share(q.duration, 0.2), 'T')],
  }),
  progressionForm({
    id: 'prg-hm-specific', group: 'I', title: tk('HM-specific progression'), blurb: tk('Easy, a block at HM, the last 2K at 10K'),
    rows: kmAxis([12, 14, 16, 18]), cols: kmAxis([4, 6, 8], 'block', tk('At HM')), chips: [],
    defaults: { distance: d(14000), block: d(6000) }, main: (q) => [easy(before(q.distance, tokenNumber(q.block) + 2000)), run(q.block, 'HM'), run(d(2000), '10K')],
  }),
  progressionForm({
    id: 'prg-m-specific', group: 'M', title: tk('M-specific progression'), blurb: tk('Easy, a long M block, the last 2K at HM'),
    rows: kmAxis([18, 22, 26, 30]), cols: kmAxis([8, 10, 12, 16], 'block', tk('At M')), chips: [],
    defaults: { distance: d(22000), block: d(10000) }, main: (q) => [easy(before(q.distance, tokenNumber(q.block) + 2000)), run(q.block, 'M'), run(d(2000), 'HM')],
  }),
  progressionForm({
    id: 'prg-cutdown', group: 'T', title: tk('Cut-down reps M › HM › T'), blurb: tk('Three reps, each a gear faster'),
    rows: repDistance([2000, 3000, 4000, 5000]), cols: restAxis([s(60), s(120), s(180)]), chips: [],
    defaults: { rep: d(3000), rest: s(120) }, main: (q) => steps(run(q.rep, 'M'), recovery(q.rest), run(q.rep, 'HM'), recovery(q.rest), run(q.rep, 'T')),
  }),
  progressionForm({
    id: 'prg-e-t-10k', group: 'I', title: tk('E › T › 10K'), blurb: tk('Easy, a T stage, a short 10K-pace close'),
    rows: kmAxis([10, 12, 14, 16]), cols: kmAxis([3, 4, 5], 'block', tk('At T')), chips: [],
    defaults: { distance: d(12000), block: d(4000) }, main: (q) => [easy(before(q.distance, tokenNumber(q.block) + 1000)), run(q.block, 'T'), run(d(1000), '10K')],
  }),
  progressionForm({
    id: 'prg-m-to-t', group: 'T', title: tk('M into T'), blurb: tk('No easy start: M, then T'),
    rows: kmAxis([4, 6, 8, 10], 'first', tk('At M')), cols: kmAxis([2, 3, 4], 'second', tk('At T')), chips: [],
    defaults: { first: d(6000), second: d(3000) }, main: (q) => [run(q.first, 'M'), run(q.second, 'T')],
  }),
  progressionForm({
    id: 'prg-double', group: 'gradual', title: tk('Double progression'), blurb: tk('Twice M › HM › T, with a jog between'),
    rows: repsAxis([2, 3], 'sets', tk('Sets')), cols: repDistance([1000, 2000], 'rep', tk('Stage')), chips: [restAxis([s(120), s(180), s(240)])],
    defaults: { sets: n(2), rep: d(2000), rest: s(180) }, main: (q) => [repeat(count(q, 'sets'), [run(q.rep, 'M'), run(q.rep, 'HM'), run(q.rep, 'T'), recovery(q.rest)])],
  }),
  progressionForm({
    id: 'prg-strides', group: 'M', title: tk('Easy into M + Strides'), blurb: tk('A short progression, Strides to finish'),
    rows: kmAxis([8, 10, 12]), cols: null, chips: [],
    defaults: { distance: d(10000) }, main: (q) => [easy(share(q.distance, 0.6)), run(share(q.distance, 0.4), 'M'), strides(4)],
  }),
];

// ── Strides ─────────────────────────────────────────────────────────────────────────────────────────

const STRIDE_EASY = [0, 10, 20, 30];

function stridesForm(id: string, group: string, title: string, titleParams: Record<string, ParamToken> | undefined, blurb: string, work: (q: CatalogParams) => WorkoutStep[], defaults: CatalogParams): CatalogForm {
  return {
    id,
    type: 'strides',
    group,
    title,
    ...(titleParams ? { titleParams } : {}),
    blurb,
    rows: repsAxis([4, 6, 8, 10, 12]),
    cols: minutesAxis(STRIDE_EASY.filter((value) => value > 0), 'before', tk('Easy first')),
    chips: [restAxis([s(60), 'w60', d(100)])],
    defaults: { reps: n(6), before: m(10), rest: s(60), ...defaults },
    main: (q) => [...(tokenNumber(q.before) > 0 ? [easy(q.before)] : []), ...work(q)],
    cap: noCap,
  };
}

const strideRun = (q: CatalogParams, token: ParamToken, at: Pace = '3K') => [reps(count(q), token, at, q.rest)];

const STRIDES: CatalogForm[] = [
  ...[50, 60, 80, 100, 120, 150, 200].map((meters) => stridesForm(`str-d${meters}`, 'flat', tk('Strides {rep}'), { rep: d(meters) }, meters <= 80 ? tk('Short and quick, focus on turnover') : tk('Relaxed fast running, smooth form'), (q) => strideRun(q, d(meters)), {})),
  ...[10, 15, 20, 25, 30].map((seconds) => stridesForm(`str-t${seconds}`, 'flat', tk('Strides {rep}'), { rep: s(seconds) }, tk('Strides on time, any route'), (q) => strideRun(q, s(seconds)), {})),
  stridesForm('str-hill-60', 'hill', tk('Uphill Strides {rep}'), { rep: d(60) }, tk('Short Strides on a gentle hill, walk back'), (q) => strideRun(q, d(60), '5K'), { rest: 'w60' }),
  stridesForm('str-hill-100', 'hill', tk('Uphill Strides {rep}'), { rep: d(100) }, tk('Strides up a gentle hill'), (q) => strideRun(q, d(100), '5K'), { rest: 'w90' }),
  stridesForm('str-hill-10', 'hill', tk('Uphill Strides {rep}'), { rep: s(10) }, tk('Ten seconds up, power and form'), (q) => strideRun(q, s(10), '3K'), { rest: 'w60' }),
  stridesForm('str-sets-100', 'sets', tk('Sets of 100 m Strides'), undefined, tk('Two sets with a longer jog between'), (q) => [repeat(2, [reps(count(q), d(100), '3K', q.rest), recovery(s(180))])], { reps: n(4) }),
  stridesForm('str-sets-80', 'sets', tk('Sets of 80 m Strides'), undefined, tk('Two sets of short Strides'), (q) => [repeat(2, [reps(count(q), d(80), '3K', q.rest), recovery(s(180))])], { reps: n(6) }),
  stridesForm('str-ladder', 'sets', tk('Strides 50-100-150-100-50'), undefined, tk('Up and down in length'), (q) => [50, 100, 150, 100, 50].flatMap((meters) => steps(run(d(meters), '3K'), recovery(q.rest))), {}),
  stridesForm('str-flying', 'sets', tk('Flying Strides'), undefined, tk('Build 30 m, fly 50 m'), (q) => [repeat(count(q), [run(d(30), '5K'), run(d(50), '3K'), recovery(q.rest)])], {}),
  stridesForm('str-descending', 'sets', tk('Strides 150-100-50'), undefined, tk('Shorter and faster'), (q) => [repeat(Math.max(1, Math.round(count(q) / 3)), [150, 100, 50].flatMap((meters) => steps(run(d(meters), '3K'), recovery(q.rest))))].flat(), {}),
];

// ── Tests ───────────────────────────────────────────────────────────────────────────────────────────

/** A test is run all out: no pace on the step. */
function trial(token: ParamToken): WorkoutStep {
  return { ...run(token, 'E'), plannedNotes: '' };
}

function testForm(id: string, group: string, title: string, blurb: string, rows: CatalogForm['rows'], main: (q: CatalogParams) => WorkoutStep[], defaults: CatalogParams, extra: Partial<CatalogForm> = {}): CatalogForm {
  return { id, type: 'test', group, title, blurb, rows, cols: null, chips: [], defaults, main, cap: noCap, ...extra };
}

const TESTS: CatalogForm[] = [
  testForm('tst-1k', 'distance', tk('1K time trial'), tk('Short all-out effort, speed reference'), repDistance([1000]), (q) => [trial(q.rep)], { rep: d(1000) }),
  testForm('tst-1500', 'distance', tk('1500 m time trial'), tk('Middle-distance reference'), repDistance([1500, 1609]), (q) => [trial(q.rep)], { rep: d(1500) }),
  testForm('tst-2k', 'distance', tk('2K time trial'), tk('Close to VO2max pace'), repDistance([2000]), (q) => [trial(q.rep)], { rep: d(2000) }),
  testForm('tst-3k', 'distance', tk('3K time trial'), tk('A solid fitness check'), repDistance([3000, 3200]), (q) => [trial(q.rep)], { rep: d(3000) }),
  testForm('tst-5k', 'distance', tk('5K time trial'), tk('The most used fitness check'), kmAxis([5]), (q) => [trial(q.distance)], { distance: d(5000) }),
  testForm('tst-8k', 'distance', tk('8K time trial'), tk('Between 5K and 10K'), kmAxis([8]), (q) => [trial(q.distance)], { distance: d(8000) }),
  testForm('tst-10k', 'distance', tk('10K time trial'), tk('A long fitness check'), kmAxis([10]), (q) => [trial(q.distance)], { distance: d(10000) }),
  testForm('tst-800', 'distance', tk('800 m time trial'), tk('Speed and anaerobic reference'), repDistance([800]), (q) => [trial(q.rep)], { rep: d(800) }),
  testForm('tst-400', 'distance', tk('400 m all out'), tk('Pure speed reference'), repDistance([400]), (q) => [trial(q.rep)], { rep: d(400) }),
  testForm('tst-cooper', 'time', tk('Cooper test 12m'), tk('As far as possible in 12 minutes'), minutesAxis([12], 'duration', tk('Duration')), (q) => [trial(q.duration)], { duration: m(12) }),
  testForm('tst-6min', 'time', tk('6-minute test'), tk('Maximal aerobic speed estimate'), minutesAxis([6], 'duration', tk('Duration')), (q) => [trial(q.duration)], { duration: m(6) }),
  testForm('tst-20min', 'time', tk('20-minute time trial'), tk('A threshold estimate'), minutesAxis([20], 'duration', tk('Duration')), (q) => [trial(q.duration)], { duration: m(20) }),
  testForm('tst-30min', 'time', tk('30-minute time trial'), tk('Lactate threshold: pace and HR of the last 20m'), minutesAxis([30], 'duration', tk('Duration')), (q) => [trial(q.duration)], { duration: m(30) }),
  testForm('tst-cv', 'field', tk('Critical speed: 1200 + 3600'), tk('Two efforts with a long rest, gives critical speed'), restAxis([m(20), m(30)], 'rest', tk('Rest between')), (q) => steps(trial(d(1200)), recovery(q.rest), trial(d(3600))), { rest: m(30) }),
  testForm('tst-step', 'field', tk('Step test 5 × 1K'), tk('Each km a gear faster: M › HM › T › 10K › 5K'), restAxis([s(60), s(90)]), (q) => (['M', 'HM', 'T', '10K', '5K'] as const).flatMap((at) => steps(run(d(1000), at), recovery(q.rest))), { rest: s(60) }),
  testForm('tst-maf', 'field', tk('Aerobic test at easy pace'), tk('Fixed easy effort: watch the pace improve'), kmAxis([5, 8]), (q) => [easy(q.distance)], { distance: d(8000) }, { warmup: true }),
  testForm('tst-hr-drift', 'field', tk('Heart-rate drift test'), tk('Steady easy hour: compare HR of the two halves'), minutesAxis([60, 75], 'duration', tk('Duration')), (q) => [easy(share(q.duration, 0.5)), easy(share(q.duration, 0.5))], { duration: m(60) }),
  testForm('tst-yasso', 'field', tk('Yasso 800s'), tk('10 × 800 with equal jog: marathon estimate'), repsAxis([6, 8, 10]), (q) => [reps(count(q), d(800), '5K', s(180))], { reps: n(10) }),
  testForm('tst-mile-reps', 'field', tk('2 × 1600 test'), tk('Two mile reps at best effort'), restAxis([s(180), s(240)]), (q) => [reps(2, d(1600), '5K', q.rest)], { rest: s(180) }),
  testForm('tst-conconi', 'field', tk('Incremental 200s test'), tk('200s without rest, each a little faster, to failure'), repsAxis([10, 12, 15, 20]), (q) => {
    const chain: Pace[] = ['E', 'M', 'HM', 'T', '10K', '5K', '3K'];
    return Array.from({ length: count(q) }, (_, index) => run(d(200), chain[Math.min(chain.length - 1, Math.floor((index / count(q)) * chain.length))]));
  }, { reps: n(12) }),
];

// ── Races ───────────────────────────────────────────────────────────────────────────────────────────

/** The anchor a race is run at, by its distance. */
export function racePace(meters: number): Pace {
  if (meters <= 3300) return '3K';
  if (meters <= 5500) return '5K';
  if (meters <= 12500) return '10K';
  if (meters <= 16500) return 'T';
  if (meters <= 25000) return 'HM';
  return 'M';
}

const RACE_DISTANCES: ReadonlyArray<[number, string]> = [
  [800, tk('800 m race')],
  [1000, tk('1000 m race')],
  [1500, tk('1500 m race')],
  [1609, tk('Mile race')],
  [2000, tk('2000 m race')],
  [3000, tk('3000 m race')],
  [3218, tk('2-mile race')],
  [4000, tk('4K race')],
  [5000, tk('5K race')],
  [6000, tk('6K race')],
  [8000, tk('8K race')],
  [10000, tk('10K race')],
  [12000, tk('12K race')],
  [15000, tk('15K race')],
  [16093, tk('10-mile race')],
  [20000, tk('20K race')],
  [21097, tk('Half marathon')],
  [25000, tk('25K race')],
  [30000, tk('30K race')],
  [42195, tk('Marathon')],
  [50000, tk('50K ultra')],
];

const RACES: CatalogForm[] = RACE_DISTANCES.map(([meters, title]) => ({
  id: `rce-${meters}`,
  type: 'race',
  group: raceGroupOfMeters(meters),
  title,
  blurb: meters <= 21097 ? tk('Warm-up with Strides, the race, a cool-down') : tk('Long race: no warm-up, start easy'),
  rows: kmAxis([meters / 1000]),
  cols: null,
  chips: [paceAxis(['3K', '5K', '10K', 'T', 'HM', 'M'])],
  defaults: { distance: d(meters), pace: a(racePace(meters) as CatalogAnchor) },
  main: (q: CatalogParams) => [run(q.distance, pace(q))],
  cap: noCap,
  warmup: (q: CatalogParams) => tokenNumber(q.distance) <= 21100,
}));

export const ENDURANCE_FORMS: ReadonlyArray<CatalogForm> = [...EASY, ...RECOVERY, ...RUNWALK, ...LONG, ...PROGRESSION, ...STRIDES, ...TESTS, ...RACES];

