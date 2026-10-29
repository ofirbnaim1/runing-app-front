// Catalog forms of the quality types: intervals, tempo, repetitions, fartlek and hills (at least 20 shapes each).
// Every axis takes a typed value ("אחר"); the caps follow Daniels (see workout-catalog.ts).

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { t, tk } from '../../i18n/i18n.ts';
import { hillGroupOfSeconds, intervalGroupOfMeters, intervalGroupOfSeconds, repsGroupOfMeters } from './library-groups.ts';
import {
  ANCHOR_NOTES,
  OTHER_COUNT,
  OTHER_PACE,
  OTHER_REP_METERS,
  OTHER_REP_SECONDS,
  OTHER_REST_SECONDS,
  OTHER_RUN_METERS,
  OTHER_RUN_SECONDS,
  a,
  axis,
  d,
  firstCap,
  float,
  m,
  n,
  recovery,
  repeat,
  reps,
  restCap,
  run,
  s,
  tokenKind,
  tokenNumber,
  tokenPace,
  tokenSeconds,
  volumeCaps,
  type CapReason,
  type CatalogAnchor,
  type CatalogAxis,
  type CatalogForm,
  type CatalogParams,
  type Pace,
  type ParamToken,
} from './workout-catalog.ts';

// ── Shared axes ─────────────────────────────────────────────────────────────────────────────────────

export const repsAxis = (values: number[], key = 'reps', label = tk('Reps')): CatalogAxis => axis(key, label, 'count', values.map(n), OTHER_COUNT);
export const restAxis = (values: ParamToken[], key = 'rest', label = tk('Recovery')): CatalogAxis => axis(key, label, 'rest', values, OTHER_REST_SECONDS);
export const paceAxis = (values: CatalogAnchor[], key = 'pace', label = tk('Pace')): CatalogAxis => axis(key, label, 'anchor', values.map(a), OTHER_PACE);
export const repDistance = (values: number[], key = 'rep', label = tk('Rep length')): CatalogAxis => axis(key, label, 'distance', values.map(d), OTHER_REP_METERS);
export const repTime = (values: number[], key = 'rep', label = tk('Rep length')): CatalogAxis => axis(key, label, 'time', values.map(s), OTHER_REP_SECONDS);
export const minutesAxis = (values: number[], key = 'duration', label = tk('Main part')): CatalogAxis => axis(key, label, 'time', values.map(m), OTHER_RUN_SECONDS);
export const kmAxis = (values: number[], key = 'distance', label = tk('Distance')): CatalogAxis => axis(key, label, 'distance', values.map((km) => d(Math.round(km * 1000))), OTHER_RUN_METERS);

export const count = (params: CatalogParams, key = 'reps'): number => Math.max(1, Math.round(tokenNumber(params[key])));
export const pace = (params: CatalogParams, key = 'pace'): Pace => tokenPace(params[key]);
const noCap = (): CapReason | null => null;

/** Volume at every anchor, plus each rep's rest against its length. */
function repCap(work: (q: CatalogParams) => WorkoutStep[], repKey = 'rep', restKey = 'rest') {
  return (q: CatalogParams): CapReason | null => {
    const at = pace(q);
    return firstCap(volumeCaps(work(q)), restCap(at, tokenSeconds(q[repKey], at), q[restKey]));
  };
}

// ── Intervals ───────────────────────────────────────────────────────────────────────────────────────

const INTERVAL_PACES: CatalogAnchor[] = ['5K', 'I', '3K', '10K', 'T'];

function intervalByDistance(meters: number, counts: number[], rests: number[], defaults: { reps: number; rest: number }): CatalogForm {
  const main = (q: CatalogParams) => [reps(count(q), q.rep, pace(q), q.rest)];
  return {
    id: `int-d${meters}`,
    type: 'intervals',
    group: intervalGroupOfMeters(meters),
    title: tk('{rep} reps'),
    titleParams: { rep: d(meters) },
    blurb: meters <= 600 ? tk('Speed and economy at I pace') : meters <= 1200 ? tk('Classic VO2max reps') : tk('Long VO2max reps, near the 5m limit'),
    rows: repsAxis(counts),
    cols: restAxis(rests.map(s)),
    chips: [paceAxis(INTERVAL_PACES), repDistance([meters])],
    defaults: { reps: n(defaults.reps), rest: s(defaults.rest), pace: a('5K'), rep: d(meters) },
    main,
    cap: repCap(main),
  };
}

function intervalByTime(seconds: number, counts: number[], rests: number[], defaults: { reps: number; rest: number }): CatalogForm {
  const main = (q: CatalogParams) => [reps(count(q), q.rep, pace(q), q.rest)];
  return {
    id: `int-t${seconds}`,
    type: 'intervals',
    group: intervalGroupOfSeconds(seconds),
    title: tk('{rep} reps'),
    titleParams: { rep: s(seconds) },
    blurb: seconds <= 90 ? tk('Short and sharp, on time instead of a track') : tk('VO2max reps on time, any route'),
    rows: repsAxis(counts),
    cols: restAxis(rests.map(s)),
    chips: [paceAxis(INTERVAL_PACES), repTime([seconds])],
    defaults: { reps: n(defaults.reps), rest: s(defaults.rest), pace: a('5K'), rep: s(seconds) },
    main,
    cap: repCap(main),
  };
}

/** A fixed sequence of reps (ladder, pyramid, cut-down) repeated in sets. */
function intervalSequence(id: string, title: string, sequence: number[], blurb: string, unit: 'd' | 't' = 'd'): CatalogForm {
  const token = unit === 'd' ? d : s;
  const main = (q: CatalogParams) => {
    const one = sequence.flatMap((value) => [run(token(value), pace(q)), recovery(q.rest)]).filter((step): step is WorkoutStep => step !== null);
    const sets = count(q, 'sets');
    return sets > 1 ? [repeat(sets, [...one, recovery(q.setRest)])] : one;
  };
  return {
    id,
    type: 'intervals',
    group: 'mixed',
    title,
    blurb,
    rows: repsAxis([1, 2, 3], 'sets', tk('Sets')),
    cols: restAxis([s(60), s(90), s(120), s(180)]),
    chips: [paceAxis(INTERVAL_PACES), restAxis([s(180), s(240), s(300)], 'setRest', tk('Rest between sets'))],
    defaults: { sets: n(1), rest: s(90), pace: a('5K'), setRest: s(240) },
    main,
    cap: (q) => firstCap(volumeCaps(main(q)), restCap(pace(q), Math.max(...sequence.map((value) => tokenSeconds(token(value), pace(q)))), q.rest)),
  };
}

/** The race-week sharpener's form (the week proposal places it, never as a regular ladder step). */
export const SHARPENER_FORM_ID = 'int-sharpener';

const INTERVALS: CatalogForm[] = [
  intervalByDistance(200, [6, 8, 10, 12, 16, 20], [30, 45, 60, 90], { reps: 12, rest: 60 }),
  intervalByDistance(300, [8, 10, 12, 15], [45, 60, 90], { reps: 10, rest: 60 }),
  intervalByDistance(400, [4, 6, 8, 10, 12, 16, 20], [45, 60, 90, 120], { reps: 10, rest: 90 }),
  intervalByDistance(500, [6, 8, 10, 12], [60, 90, 120], { reps: 8, rest: 90 }),
  intervalByDistance(600, [5, 6, 8, 10, 12], [60, 90, 120, 180], { reps: 8, rest: 90 }),
  intervalByDistance(800, [4, 5, 6, 8, 10], [90, 120, 180, 240], { reps: 6, rest: 120 }),
  intervalByDistance(1000, [3, 4, 5, 6, 7, 8], [90, 120, 180, 240], { reps: 5, rest: 120 }),
  intervalByDistance(1200, [3, 4, 5, 6], [120, 180, 240], { reps: 5, rest: 180 }),
  intervalByDistance(1400, [3, 4, 5], [120, 180, 240], { reps: 4, rest: 180 }),
  intervalByDistance(1500, [3, 4, 5, 6], [120, 180, 240], { reps: 5, rest: 180 }),
  intervalByDistance(1600, [3, 4, 5, 6], [120, 180, 240], { reps: 4, rest: 180 }),
  intervalByDistance(2000, [2, 3, 4, 5], [180, 240, 300], { reps: 3, rest: 240 }),
  intervalByTime(30, [6, 8, 10, 12, 16, 20], [30, 60, 90], { reps: 12, rest: 60 }),
  intervalByTime(45, [8, 10, 12, 15], [45, 60, 90], { reps: 10, rest: 60 }),
  intervalByTime(60, [4, 6, 8, 10, 12, 15, 20], [30, 60, 90, 120], { reps: 10, rest: 60 }),
  intervalByTime(90, [6, 8, 10, 12], [60, 90, 120], { reps: 8, rest: 90 }),
  intervalByTime(120, [5, 6, 8, 10], [60, 90, 120], { reps: 6, rest: 90 }),
  intervalByTime(180, [4, 5, 6, 7, 8], [90, 120, 180], { reps: 5, rest: 120 }),
  intervalByTime(240, [3, 4, 5, 6], [120, 180, 240], { reps: 4, rest: 180 }),
  intervalByTime(300, [3, 4, 5], [150, 180, 240], { reps: 4, rest: 180 }),
  intervalByTime(360, [3, 4], [180, 240], { reps: 3, rest: 180 }),
  intervalSequence('int-ladder', tk('Ladder 400-800-1200-800-400'), [400, 800, 1200, 800, 400], tk('Up and down: the long rep in the middle')),
  intervalSequence('int-pyramid', tk('Pyramid 200 to 800 and back'), [200, 400, 600, 800, 600, 400, 200], tk('Builds to 800 and comes back down')),
  intervalSequence('int-cutdown', tk('Cut-down 1600-1200-800-400'), [1600, 1200, 800, 400], tk('Shorter every rep: speed with fatigue')),
  intervalSequence('int-time-pyramid', tk('Time pyramid 1-2-3-2-1m'), [60, 120, 180, 120, 60], tk('The pyramid on time, any route'), 't'),
  intervalSequence('int-time-ladder', tk('Time ladder 1-2-3-4m'), [60, 120, 180, 240], tk('Longer every rep'), 't'),
  {
    id: 'int-1k-400',
    type: 'intervals',
    group: 'mixed',
    title: tk('1K + 400 combos'),
    blurb: tk('A 1K at I, then a quicker 400'),
    rows: repsAxis([2, 3, 4, 5]),
    cols: restAxis([s(60), s(90), s(120)]),
    chips: [paceAxis(INTERVAL_PACES), paceAxis(['3K', '5K'], 'fast', tk('Pace of the 400'))],
    defaults: { reps: n(3), rest: s(90), pace: a('5K'), fast: a('3K') },
    main: (q) => [repeat(count(q), [run(d(1000), pace(q)), recovery(q.rest), run(d(400), pace(q, 'fast')), recovery(s(tokenNumber(q.rest) + 60))])],
    cap: (q) => volumeCaps([repeat(count(q), [run(d(1000), pace(q)), run(d(400), pace(q, 'fast'))])]),
  },
  {
    id: 'int-sets-400',
    type: 'intervals',
    group: 'd400',
    title: tk('Sets of 400s'),
    blurb: tk('Short rest inside a set, a long one between sets'),
    rows: repsAxis([2, 3, 4], 'sets', tk('Sets')),
    cols: repsAxis([3, 4, 5, 6], 'reps', tk('Reps per set')),
    chips: [paceAxis(INTERVAL_PACES), restAxis([s(45), s(60), s(90)]), restAxis([s(180), s(240), s(300)], 'setRest', tk('Rest between sets')), repDistance([400])],
    defaults: { sets: n(3), reps: n(4), pace: a('5K'), rest: s(60), setRest: s(240), rep: d(400) },
    main: (q) => [repeat(count(q, 'sets'), [reps(count(q), q.rep, pace(q), q.rest), recovery(q.setRest)])],
    cap: (q) => firstCap(volumeCaps([repeat(count(q, 'sets'), [reps(count(q), q.rep, pace(q))])]), restCap(pace(q), tokenSeconds(q.rep, pace(q)), q.rest)),
  },
  {
    id: 'int-michigan',
    type: 'intervals',
    group: 'mixed',
    title: tk('Michigan'),
    blurb: tk('1600-1200-800-400 at I, with 2K at T between'),
    rows: restAxis([s(60), s(90), s(120)]),
    cols: null,
    chips: [],
    defaults: { rest: s(90) },
    main: (q) => [1600, 1200, 800, 400].flatMap((value, index) => [
      run(d(value), index === 3 ? '3K' : '5K'),
      recovery(q.rest),
      ...(index < 3 ? [run(d(2000), 'T'), recovery(q.rest)] : []),
    ]).filter((step): step is WorkoutStep => step !== null),
    cap: noCap,
  },
  {
    // ח2: the race week's one short session, a few days out: race pace, nothing that tires.
    id: SHARPENER_FORM_ID,
    type: 'intervals',
    group: 'd1000',
    title: tk('Race-week sharpener'),
    blurb: tk('A few reps at race pace, 2–4 days before the race'),
    rows: repsAxis([2, 3, 4, 5]),
    cols: paceAxis(['5K', '10K', 'HM', 'M']),
    chips: [repDistance([1000, 400, 2000]), restAxis([s(60), s(90), s(120)])],
    defaults: { reps: n(3), pace: a('10K'), rep: d(1000), rest: s(90) },
    main: (q) => [reps(count(q), q.rep, pace(q), q.rest)],
    cap: noCap,
  },
];

// ── Tempo ───────────────────────────────────────────────────────────────────────────────────────────

/** Daniels' rest for cruise reps: about a minute per 5′ of T running. */
export function cruiseRest(repSeconds: number): number {
  return Math.max(30, Math.round(repSeconds / 5 / 15) * 15);
}
const CRUISE_REST: Readonly<Record<number, number>> = { 1000: 60, 1600: 60, 2000: 90, 3000: 120, 5000: 180 };
const autoRest = { vauto: tk('By Daniels') };

function restOf(q: CatalogParams, repSeconds: number, repMeters = 0): ParamToken {
  if (q.rest && q.rest !== 'vauto') return q.rest;
  return s(CRUISE_REST[repMeters] ?? cruiseRest(repSeconds));
}

const continuousCap = (q: CatalogParams, seconds: number): CapReason | null => {
  if (pace(q) === 'T' && seconds > 25 * 60 + 1) return { key: 'Beyond Daniels: over 25m straight at T, broken into cruise reps' };
  return null;
};

const TEMPO: CatalogForm[] = [
  {
    id: 'tmp-cont-time',
    type: 'tempo',
    group: 'continuous',
    title: tk('Continuous tempo by time'),
    blurb: tk('One steady block: T up to 25m, HM and M longer'),
    rows: minutesAxis([15, 20, 25, 30, 45, 60, 90]),
    cols: paceAxis(['T', 'HM', 'M']),
    chips: [],
    defaults: { duration: m(20), pace: a('T') },
    main: (q) => [run(q.duration, pace(q))],
    cap: (q) => firstCap(continuousCap(q, tokenSeconds(q.duration)), volumeCaps([run(q.duration, pace(q))])),
    twin: 'tmp-cont-dist',
  },
  {
    id: 'tmp-cont-dist',
    type: 'tempo',
    group: 'continuous',
    title: tk('Continuous tempo by distance'),
    blurb: tk('One steady block measured in km'),
    rows: kmAxis([3, 4, 5, 6, 8, 10, 12, 16, 20]),
    cols: paceAxis(['T', 'HM', 'M']),
    chips: [],
    defaults: { distance: d(5000), pace: a('T') },
    main: (q) => [run(q.distance, pace(q))],
    cap: (q) => firstCap(continuousCap(q, tokenSeconds(q.distance, pace(q))), volumeCaps([run(q.distance, pace(q))])),
    twin: 'tmp-cont-time',
  },
  {
    id: 'tmp-cruise-dist',
    type: 'tempo',
    group: 'cruise',
    title: tk('Cruise reps by distance'),
    blurb: tk('T volume in reps; the cell says how many'),
    rows: repDistance([1000, 1600, 2000, 3000, 5000]),
    cols: kmAxis([6, 8, 10, 12, 15], 'volume', tk('T volume')),
    chips: [paceAxis(['T', 'HM']), axis('rest', tk('Recovery'), 'rest', ['vauto', s(60), s(90), s(120), s(180)], OTHER_REST_SECONDS, autoRest)],
    defaults: { rep: d(1000), volume: d(8000), pace: a('T'), rest: 'vauto' },
    main: (q) => {
      const rep = tokenNumber(q.rep);
      const times = Math.max(1, Math.round(tokenNumber(q.volume) / Math.max(1, rep)));
      return [reps(times, q.rep, pace(q), restOf(q, tokenSeconds(q.rep, pace(q)), rep))];
    },
    cap: (q) => volumeCaps([run(q.volume, pace(q))]),
    twin: 'tmp-cruise-time',
  },
  {
    id: 'tmp-cruise-time',
    type: 'tempo',
    group: 'cruise',
    title: tk('Cruise reps by time'),
    blurb: tk('T minutes in reps, a minute of rest per 5m'),
    rows: repTime([300, 360, 480, 600, 720, 900]),
    cols: minutesAxis([20, 25, 30, 40, 50, 60], 'volume', tk('T volume')),
    chips: [paceAxis(['T', 'HM']), axis('rest', tk('Recovery'), 'rest', ['vauto', s(60), s(90), s(120)], OTHER_REST_SECONDS, autoRest)],
    defaults: { rep: s(480), volume: m(30), pace: a('T'), rest: 'vauto' },
    main: (q) => {
      const times = Math.max(1, Math.round(tokenNumber(q.volume) / Math.max(1, tokenNumber(q.rep))));
      return [reps(times, q.rep, pace(q), restOf(q, tokenNumber(q.rep)))];
    },
    cap: (q) => volumeCaps([run(q.volume, pace(q))]),
    twin: 'tmp-cruise-dist',
  },
  {
    id: 'tmp-hm-reps',
    type: 'tempo',
    group: 'cruise',
    title: tk('HM-pace reps'),
    blurb: tk('Half-marathon rhythm in long reps'),
    rows: repDistance([2000, 3000, 4000, 5000]),
    cols: repsAxis([2, 3, 4, 5]),
    chips: [restAxis([s(60), s(120), s(180), d(400)])],
    defaults: { rep: d(3000), reps: n(3), rest: s(120) },
    main: (q) => [reps(count(q), q.rep, 'HM', q.rest)],
    cap: (q) => volumeCaps([reps(count(q), q.rep, 'HM')]),
  },
  {
    id: 'tmp-hm-time',
    type: 'tempo',
    group: 'cruise',
    title: tk('HM-pace reps by time'),
    blurb: tk('Half-marathon rhythm on time'),
    rows: repTime([480, 600, 720, 900]),
    cols: repsAxis([2, 3, 4]),
    chips: [restAxis([s(60), s(120), s(180)])],
    defaults: { rep: s(600), reps: n(3), rest: s(120) },
    main: (q) => [reps(count(q), q.rep, 'HM', q.rest)],
    cap: (q) => volumeCaps([reps(count(q), q.rep, 'HM')]),
  },
  {
    id: 'tmp-m-reps',
    type: 'tempo',
    group: 'cruise',
    title: tk('Marathon-pace reps'),
    blurb: tk('M pace in big pieces with an easy km between'),
    rows: repDistance([3000, 4000, 5000, 6000, 8000]),
    cols: repsAxis([2, 3, 4]),
    chips: [restAxis([d(1000), d(500), s(120), s(180)])],
    defaults: { rep: d(5000), reps: n(3), rest: d(1000) },
    main: (q) => [reps(count(q), q.rep, 'M', q.rest)],
    cap: (q) => volumeCaps([reps(count(q), q.rep, 'M')]),
  },
  {
    id: 'tmp-m-time',
    type: 'tempo',
    group: 'cruise',
    title: tk('Marathon-pace blocks by time'),
    blurb: tk('M pace in blocks of minutes'),
    rows: repTime([600, 900, 1200, 1800]),
    cols: repsAxis([2, 3, 4]),
    chips: [restAxis([s(120), s(180), s(300)])],
    defaults: { rep: s(1200), reps: n(2), rest: s(180) },
    main: (q) => [reps(count(q), q.rep, 'M', q.rest)],
    cap: (q) => volumeCaps([reps(count(q), q.rep, 'M')]),
  },
  {
    id: 'tmp-double-t',
    type: 'tempo',
    group: 'cruise',
    title: tk('Double threshold sets'),
    blurb: tk('Sets of 1K at T, a short rest inside, a long one between'),
    rows: repsAxis([2, 3], 'sets', tk('Sets')),
    cols: repsAxis([3, 4, 5, 6], 'reps', tk('Reps per set')),
    chips: [repDistance([1000]), restAxis([s(45), s(60)]), restAxis([s(180), s(240)], 'setRest', tk('Rest between sets'))],
    defaults: { sets: n(2), reps: n(4), rep: d(1000), rest: s(60), setRest: s(180) },
    main: (q) => [repeat(count(q, 'sets'), [reps(count(q), q.rep, 'T', q.rest), recovery(q.setRest)])],
    cap: (q) => volumeCaps([repeat(count(q, 'sets'), [reps(count(q), q.rep, 'T')])]),
  },
  {
    id: 'tmp-alt-km',
    type: 'tempo',
    group: 'combined',
    title: tk('Alternating km T / M'),
    blurb: tk('No rest: the M km is the recovery'),
    rows: repsAxis([3, 4, 5, 6, 8]),
    cols: paceAxis(['M', 'HM'], 'float', tk('Float pace')),
    chips: [repDistance([1000])],
    defaults: { reps: n(4), float: a('M'), rep: d(1000) },
    main: (q) => [repeat(count(q), [run(q.rep, 'T'), run(q.rep, pace(q, 'float'))])],
    cap: (q) => volumeCaps([repeat(count(q), [run(q.rep, 'T'), run(q.rep, pace(q, 'float'))])]),
  },
  {
    id: 'tmp-over-under',
    type: 'tempo',
    group: 'combined',
    title: tk('Over / under'),
    blurb: tk('Just above T, then just below it, without stopping'),
    rows: repsAxis([3, 4, 5, 6]),
    cols: repTime([60, 90, 120], 'over', tk('Fast part')),
    chips: [repTime([120, 180], 'under', tk('Steady part'))],
    defaults: { reps: n(4), over: s(60), under: s(120) },
    main: (q) => [repeat(count(q), [run(q.over, '10K'), run(q.under, 'HM')])],
    cap: (q) => volumeCaps([repeat(count(q), [run(q.over, '10K'), run(q.under, 'HM')])]),
  },
  {
    id: 'tmp-ladder',
    type: 'tempo',
    group: 'cruise',
    title: tk('T ladder 1-2-3-2-1 km'),
    blurb: tk('Cruise reps up and down'),
    rows: repDistance([1000, 1600], 'unit', tk('Step')),
    cols: axis('rest', tk('Recovery'), 'rest', ['vauto', s(60), s(90)], OTHER_REST_SECONDS, autoRest),
    chips: [],
    defaults: { unit: d(1000), rest: 'vauto' },
    main: (q) => [1, 2, 3, 2, 1].flatMap((times) => {
      const token = d(tokenNumber(q.unit) * times);
      return [run(token, 'T'), recovery(restOf(q, tokenSeconds(token, 'T')))];
    }).filter((step): step is WorkoutStep => step !== null),
    cap: (q) => volumeCaps([run(d(tokenNumber(q.unit) * 9), 'T')]),
  },
  {
    id: 'tmp-t-then-i',
    type: 'tempo',
    group: 'combined',
    title: tk('T reps, then 400s'),
    blurb: tk('Threshold first, speed on tired legs'),
    rows: repsAxis([2, 3, 4], 'reps', tk('2K at T')),
    cols: repsAxis([4, 6, 8], 'fast', tk('400s')),
    chips: [paceAxis(['5K', '3K'], 'fastPace', tk('Pace of the 400'))],
    defaults: { reps: n(3), fast: n(4), fastPace: a('5K') },
    main: (q) => [reps(count(q), d(2000), 'T', s(90)), recovery(s(180)), reps(count(q, 'fast'), d(400), pace(q, 'fastPace'), s(60))].filter((step): step is WorkoutStep => step !== null),
    cap: (q) => volumeCaps([reps(count(q), d(2000), 'T'), reps(count(q, 'fast'), d(400), pace(q, 'fastPace'))]),
  },
  {
    id: 'tmp-m-then-t',
    type: 'tempo',
    group: 'combined',
    title: tk('M block, then T'),
    blurb: tk('Marathon pace that ends at threshold'),
    rows: kmAxis([4, 5, 6, 8, 10], 'first', tk('At M')),
    cols: kmAxis([2, 3, 4, 5], 'second', tk('At T')),
    chips: [],
    defaults: { first: d(6000), second: d(3000) },
    main: (q) => [run(q.first, 'M'), run(q.second, 'T')],
    cap: (q) => volumeCaps([run(q.first, 'M'), run(q.second, 'T')]),
  },
  {
    id: 'tmp-t-then-m',
    type: 'tempo',
    group: 'combined',
    title: tk('T block, then M'),
    blurb: tk('Hold M after the threshold work'),
    rows: kmAxis([3, 4, 5], 'first', tk('At T')),
    cols: kmAxis([3, 5, 8], 'second', tk('At M')),
    chips: [],
    defaults: { first: d(4000), second: d(5000) },
    main: (q) => [run(q.first, 'T'), run(q.second, 'M')],
    cap: (q) => volumeCaps([run(q.first, 'T'), run(q.second, 'M')]),
  },
  {
    id: 'tmp-t-hm-sets',
    type: 'tempo',
    group: 'combined',
    title: tk('2K at T + 1K at HM'),
    blurb: tk('Threshold, then hold the half-marathon rhythm'),
    rows: repsAxis([2, 3, 4]),
    cols: restAxis([s(60), s(90), s(120)]),
    chips: [],
    defaults: { reps: n(3), rest: s(90) },
    main: (q) => [repeat(count(q), [run(d(2000), 'T'), run(d(1000), 'HM'), recovery(q.rest)])],
    cap: (q) => volumeCaps([repeat(count(q), [run(d(2000), 'T'), run(d(1000), 'HM')])]),
  },
  {
    id: 'tmp-hm-10k',
    type: 'tempo',
    group: 'combined',
    title: tk('2K at HM + 1K at 10K'),
    blurb: tk('Steady, then a gear up'),
    rows: repsAxis([2, 3, 4]),
    cols: restAxis([s(60), s(90), s(120)]),
    chips: [],
    defaults: { reps: n(3), rest: s(90) },
    main: (q) => [repeat(count(q), [run(d(2000), 'HM'), run(d(1000), '10K'), recovery(q.rest)])],
    cap: (q) => volumeCaps([repeat(count(q), [run(d(2000), 'HM'), run(d(1000), '10K')])]),
  },
  {
    id: 'tmp-strides',
    type: 'tempo',
    group: 'continuous',
    title: tk('Tempo + 200s'),
    blurb: tk('A T block, then quick 200s for turnover'),
    rows: minutesAxis([15, 20, 25]),
    cols: repsAxis([4, 6, 8], 'fast', tk('200s')),
    chips: [],
    defaults: { duration: m(20), fast: n(6) },
    main: (q) => [run(q.duration, 'T'), recovery(s(180)), reps(count(q, 'fast'), d(200), '3K', d(200))].filter((step): step is WorkoutStep => step !== null),
    cap: (q) => firstCap(continuousCap({ pace: a('T') }, tokenSeconds(q.duration)), volumeCaps([run(q.duration, 'T')])),
  },
  {
    id: 'tmp-surges',
    type: 'tempo',
    group: 'continuous',
    title: tk('Tempo with surges'),
    blurb: tk('A short surge every 5m of T'),
    rows: minutesAxis([15, 20, 25, 30]),
    cols: repTime([15, 20, 30], 'surge', tk('Surge')),
    chips: [paceAxis(['5K', '3K'], 'fast', tk('Surge pace'))],
    defaults: { duration: m(20), surge: s(20), fast: a('5K') },
    main: (q) => {
      const blocks = Math.max(1, Math.round(tokenSeconds(q.duration) / 300));
      return [repeat(blocks, [run(s(300 - tokenNumber(q.surge)), 'T'), run(q.surge, pace(q, 'fast'))])];
    },
    cap: (q) => continuousCap({ pace: a('T') }, tokenSeconds(q.duration)),
  },
  {
    id: 'tmp-sandwich',
    type: 'tempo',
    group: 'cruise',
    title: tk('Tempo sandwich'),
    blurb: tk('T blocks with an easy jog between'),
    rows: minutesAxis([8, 10, 12, 15], 'rep', tk('T block')),
    cols: repsAxis([2, 3]),
    chips: [restAxis([m(3), m(5)])],
    defaults: { rep: m(10), reps: n(2), rest: m(5) },
    main: (q) => [reps(count(q), q.rep, 'T', q.rest)],
    cap: (q) => volumeCaps([reps(count(q), q.rep, 'T')]),
  },
  {
    id: 'tmp-cutdown',
    type: 'tempo',
    group: 'combined',
    title: tk('Cut-down M › HM › T'),
    blurb: tk('Three equal blocks, each a gear faster'),
    rows: kmAxis([2, 3, 4, 5], 'rep', tk('Block')),
    cols: null,
    chips: [],
    defaults: { rep: d(3000) },
    main: (q) => [run(q.rep, 'M'), run(q.rep, 'HM'), run(q.rep, 'T')],
    cap: (q) => volumeCaps([run(q.rep, 'M'), run(q.rep, 'HM'), run(q.rep, 'T')]),
  },
];

// ── Repetitions ─────────────────────────────────────────────────────────────────────────────────────

/** R reps need near-full recovery: at least the rep's own time, and never longer than 2′ at R. */
function repsCap(q: CatalogParams, repToken: ParamToken, work: WorkoutStep[]): CapReason | null {
  const at = pace(q);
  const repSeconds = tokenSeconds(repToken, at);
  const restSeconds = tokenSeconds(q.rest ?? 'x0', 'E');
  if (repSeconds > 150) return { key: 'Beyond Daniels: R reps last up to 2m' };
  if (restSeconds < repSeconds * 0.9) return { key: 'Beyond Daniels: R reps need a rest as long as the rep' };
  return volumeCaps(work);
}

function repsByDistance(meters: number, counts: number[], defaults: number): CatalogForm {
  const work = (q: CatalogParams) => [reps(count(q), q.rep, pace(q), q.rest)];
  return {
    id: `rep-d${meters}`,
    type: 'repetitions',
    group: repsGroupOfMeters(meters),
    title: tk('{rep} at R'),
    titleParams: { rep: d(meters) },
    blurb: tk('Speed and form, with a full recovery'),
    rows: repsAxis(counts),
    cols: restAxis([d(meters), d(meters * 2), s(Math.max(60, Math.round(meters / 100) * 30)), `w${Math.max(60, Math.round(meters / 100) * 30)}`]),
    chips: [paceAxis(['3K', '5K']), repDistance([meters])],
    defaults: { reps: n(defaults), rest: d(meters), pace: a('3K'), rep: d(meters) },
    main: work,
    cap: (q) => repsCap(q, q.rep, work(q)),
  };
}

function repsByTime(seconds: number, counts: number[], defaults: number): CatalogForm {
  const work = (q: CatalogParams) => [reps(count(q), q.rep, pace(q), q.rest)];
  return {
    id: `rep-t${seconds}`,
    type: 'repetitions',
    group: repsGroupOfMeters((seconds / 225) * 1000),
    title: tk('{rep} at R'),
    titleParams: { rep: s(seconds) },
    blurb: tk('R on time, for a route without marks'),
    rows: repsAxis(counts),
    cols: restAxis([s(seconds * 2), s(seconds * 3), `w${seconds * 2}`]),
    chips: [paceAxis(['3K', '5K']), repTime([seconds])],
    defaults: { reps: n(defaults), rest: s(seconds * 2), pace: a('3K'), rep: s(seconds) },
    main: work,
    cap: (q) => repsCap(q, q.rep, work(q)),
  };
}

function repsSequence(id: string, title: string, sequence: number[], blurb: string): CatalogForm {
  const one = (q: CatalogParams) => sequence.flatMap((value) => [run(d(value), pace(q)), recovery(d(value))]).filter((step): step is WorkoutStep => step !== null);
  const main = (q: CatalogParams) => (count(q, 'sets') > 1 ? [repeat(count(q, 'sets'), [...one(q), recovery(q.setRest)])] : one(q));
  return {
    id,
    type: 'repetitions',
    group: 'mixed',
    title,
    blurb,
    rows: repsAxis([1, 2, 3], 'sets', tk('Sets')),
    cols: null,
    chips: [paceAxis(['3K', '5K']), restAxis([d(400), s(180), s(240)], 'setRest', tk('Rest between sets'))],
    defaults: { sets: n(2), pace: a('3K'), setRest: d(400) },
    main,
    cap: (q) => volumeCaps(main(q)),
  };
}

const REPETITIONS: CatalogForm[] = [
  repsByDistance(150, [6, 8, 10, 12], 8),
  repsByDistance(200, [6, 8, 10, 12, 16], 8),
  repsByDistance(250, [6, 8, 10], 8),
  repsByDistance(300, [5, 6, 8, 10], 6),
  repsByDistance(400, [4, 5, 6, 8], 6),
  repsByDistance(500, [3, 4, 5, 6], 4),
  repsByDistance(600, [3, 4, 5, 6], 4),
  repsByTime(30, [6, 8, 10, 12], 8),
  repsByTime(45, [6, 8, 10], 6),
  repsByTime(60, [4, 5, 6, 8], 6),
  {
    id: 'rep-sets-200',
    type: 'repetitions',
    group: 'r200',
    title: tk('Sets of 200s'),
    blurb: tk('Two or three sets of 200s, a long jog between'),
    rows: repsAxis([2, 3], 'sets', tk('Sets')),
    cols: repsAxis([4, 5, 6, 8], 'reps', tk('Reps per set')),
    chips: [paceAxis(['3K', '5K']), restAxis([d(200), s(60), s(90)]), restAxis([d(400), d(800), s(300)], 'setRest', tk('Rest between sets'))],
    defaults: { sets: n(2), reps: n(6), pace: a('3K'), rest: d(200), setRest: d(400) },
    main: (q) => [repeat(count(q, 'sets'), [reps(count(q), d(200), pace(q), q.rest), recovery(q.setRest)])],
    cap: (q) => repsCap(q, d(200), [repeat(count(q, 'sets'), [reps(count(q), d(200), pace(q))])]),
  },
  repsSequence('rep-200-400-200', tk('200-400-200'), [200, 400, 200], tk('A 400 between two 200s')),
  repsSequence('rep-desc-400', tk('Descending 400-300-200'), [400, 300, 200], tk('Shorter and quicker every rep')),
  repsSequence('rep-ladder', tk('Ladder 100-200-300-400-300-200-100'), [100, 200, 300, 400, 300, 200, 100], tk('All the R lengths in one session')),
  repsSequence('rep-cut-600', tk('Cut-down 600-400-200'), [600, 400, 200], tk('Long R first, then faster')),
  repsSequence('rep-descend-strides', tk('200s, 150s and 100s'), [200, 200, 200, 150, 150, 150, 100, 100, 100], tk('Three lengths, faster as they shorten')),
  {
    id: 'rep-flying-150',
    type: 'repetitions',
    group: 'r200',
    title: tk('Flying 150s'),
    blurb: tk('Build 50 m, fly 100 m, walk back'),
    rows: repsAxis([4, 6, 8, 10]),
    cols: restAxis(['w90', 'w120', s(120)]),
    chips: [paceAxis(['3K', '5K'])],
    defaults: { reps: n(6), rest: 'w120', pace: a('3K') },
    main: (q) => [repeat(count(q), [run(d(50), '5K'), run(d(100), pace(q)), recovery(q.rest)])],
    cap: noCap,
  },
  {
    id: 'rep-broken-400',
    type: 'repetitions',
    group: 'r400',
    title: tk('Broken 400s'),
    blurb: tk('300 + a short stand + 100: race-like finish'),
    rows: repsAxis([3, 4, 5, 6]),
    cols: restAxis([d(400), s(180), s(240)]),
    chips: [paceAxis(['3K', '5K']), restAxis(['s15', 's20', 's30'], 'pause', tk('Pause'))],
    defaults: { reps: n(4), rest: d(400), pace: a('3K'), pause: 's20' },
    main: (q) => [repeat(count(q), [run(d(300), pace(q)), recovery(q.pause), run(d(100), pace(q)), recovery(q.rest)])],
    cap: (q) => volumeCaps([reps(count(q), d(400), pace(q))]),
  },
  {
    id: 'rep-400-200',
    type: 'repetitions',
    group: 'mixed',
    title: tk('400 + 200 pairs'),
    blurb: tk('A 400 and a quicker 200 in each pair'),
    rows: repsAxis([3, 4, 5, 6]),
    cols: restAxis([d(200), d(400)]),
    chips: [paceAxis(['3K', '5K'])],
    defaults: { reps: n(4), rest: d(400), pace: a('3K') },
    main: (q) => [repeat(count(q), [run(d(400), pace(q)), recovery(d(200)), run(d(200), '3K'), recovery(q.rest)])],
    cap: (q) => volumeCaps([repeat(count(q), [run(d(400), pace(q)), run(d(200), '3K')])]),
  },
  {
    id: 'rep-then-t',
    type: 'repetitions',
    group: 'mixed',
    title: tk('200s, then a T block'),
    blurb: tk('Speed first, then threshold'),
    rows: repsAxis([4, 6, 8]),
    cols: kmAxis([2, 3, 4], 'tempo', tk('At T')),
    chips: [],
    defaults: { reps: n(6), tempo: d(3000) },
    main: (q) => [reps(count(q), d(200), '3K', d(200)), recovery(s(180)), run(q.tempo, 'T')].filter((step): step is WorkoutStep => step !== null),
    cap: (q) => volumeCaps([reps(count(q), d(200), '3K'), run(q.tempo, 'T')]),
  },
  {
    id: 'rep-hill-flat',
    type: 'repetitions',
    group: 'mixed',
    title: tk('200 flat + 200 uphill'),
    blurb: tk('Power on the hill, speed on the flat'),
    rows: repsAxis([3, 4, 5, 6]),
    cols: restAxis([d(200), s(120)]),
    chips: [],
    defaults: { reps: n(4), rest: d(200) },
    main: (q) => [repeat(count(q), [run(d(200), '3K'), recovery(q.rest), run(d(200), '5K'), recovery(q.rest)])],
    cap: noCap,
  },
];

// ── Fartlek ─────────────────────────────────────────────────────────────────────────────────────────

/** The most fast running in one fartlek (seconds): 5K pace 24′, 10K 30′, T 40′, by feel 30′. */
const FARTLEK_FAST_LIMIT: Readonly<Record<string, number>> = { '3K': 15 * 60, '5K': 24 * 60, '10K': 30 * 60, T: 40 * 60, feel: 30 * 60 };

type Segment = [fast: ParamToken, float: ParamToken];

/** Repeats the shape until the main part is about the chosen duration. */
function fartlekMain(shape: (q: CatalogParams) => Segment[]) {
  return (q: CatalogParams): WorkoutStep[] => {
    const segments = shape(q);
    const at = pace(q);
    const cycle = segments.reduce((sum, [fast, rest]) => sum + tokenSeconds(fast, at) + tokenSeconds(rest, 'E'), 0);
    const cycles = Math.max(1, Math.round(tokenSeconds(q.duration) / Math.max(1, cycle)));
    const steps = segments.flatMap(([fast, rest]) => [run(fast, at), ...(tokenKind(rest) === 'x' ? [] : [float(rest)])]);
    if (segments.length === 1) return [repeat(cycles, steps)];
    return cycles > 1 ? [repeat(cycles, steps)] : steps;
  };
}

function fartlekCap(main: (q: CatalogParams) => WorkoutStep[]) {
  return (q: CatalogParams): CapReason | null => {
    const at = pace(q);
    const limit = FARTLEK_FAST_LIMIT[at];
    const fast = main(q).reduce((sum, step) => sum + fastSeconds(step, 1), 0);
    if (limit && fast > limit + 1) return { key: 'Beyond Daniels: over {minutes}m fast in a fartlek at {anchor}', params: { minutes: limit / 60, anchor: at === 'feel' ? t('by feel') : at } };
    return null;
  };
}

function fastSeconds(step: WorkoutStep, multiplier: number): number {
  if (step.stepType === 'repeat') return (step.children ?? []).reduce((sum, child) => sum + fastSeconds(child, multiplier * Math.max(1, step.repeatCount ?? 1)), 0);
  if (step.stepType !== 'run') return 0;
  const value = Number(step.durationValue) || 0;
  const notes = step.plannedNotes ?? '';
  const at = (Object.entries(ANCHOR_NOTES).find(([, text]) => text === notes)?.[0] ?? '10K') as CatalogAnchor;
  const seconds = step.durationUnit === 'minutes' ? value * 60 : step.durationUnit === 'seconds' ? value
    : tokenSeconds(d(step.durationUnit === 'km' ? value * 1000 : value), at);
  return seconds * multiplier;
}

const FARTLEK_DURATIONS = [12, 16, 20, 24, 30];
const FARTLEK_PACES: CatalogAnchor[] = ['T', '10K', '5K', 'feel'];

function fartlekFixed(on: number, off: number, defaults: { duration: number; pace: CatalogAnchor }, blurb: string): CatalogForm {
  const main = fartlekMain((q) => [[q.on, q.off]]);
  return {
    id: `frt-${on}-${off}`,
    type: 'fartlek',
    group: 'fixed',
    title: tk('{on} / {off}'),
    titleParams: { on: s(on), off: s(off) },
    blurb,
    rows: minutesAxis(FARTLEK_DURATIONS),
    cols: paceAxis(FARTLEK_PACES),
    chips: [repTime([on], 'on', tk('Fast')), repTime([off], 'off', tk('Float'))],
    defaults: { duration: m(defaults.duration), pace: a(defaults.pace), on: s(on), off: s(off) },
    main,
    cap: fartlekCap(main),
  };
}

function fartlekShape(id: string, group: string, title: string, segments: Segment[], blurb: string, defaults: { duration: number; pace: CatalogAnchor }): CatalogForm {
  const main = fartlekMain((q) => segments.map(([fast, rest]) => [fast, q.float && q.float !== 'vshape' ? q.float : rest]));
  return {
    id,
    type: 'fartlek',
    group,
    title,
    blurb,
    rows: minutesAxis(FARTLEK_DURATIONS),
    cols: paceAxis(FARTLEK_PACES),
    chips: [axis('float', tk('Float'), 'rest', ['vshape', s(60), s(90), s(120)], OTHER_REST_SECONDS, { vshape: tk('As in the shape') })],
    defaults: { duration: m(defaults.duration), pace: a(defaults.pace), float: 'vshape' },
    main,
    cap: fartlekCap(main),
    ...(group === 'named' ? { codeWord: id.replace(/^frt-/, '').toUpperCase() } : {}),
  };
}

const minutes = (...values: number[]): Segment[] => values.map((value) => [m(value), m(1)]);

export type ClubFartlekShape = { shapeId: string; name: string; segments: ReadonlyArray<{ fastSeconds: number; floatSeconds: number }> };

/** Whole rounds of a club shape for the duration rows: 1–5 rounds between 6′ and 45′ (at least one). */
export function clubShapeRounds(roundSeconds: number): number[] {
  const rounds = [1, 2, 3, 4, 5].filter((count) => count * roundSeconds >= 6 * 60 && count * roundSeconds <= 45 * 60);
  return rounds.length ? rounds : [1];
}

/**
 * A club's own shape ("שלי"): the coach's pattern on the same pace columns as the catalog's, its rows whole rounds
 * of the pattern (a duration that does not divide is never offered).
 */
export function clubFartlekForm(shape: ClubFartlekShape): CatalogForm {
  const segments: Segment[] = shape.segments.map((one) => [s(one.fastSeconds), one.floatSeconds > 0 ? s(one.floatSeconds) : 'x0']);
  const round = shape.segments.reduce((sum, one) => sum + one.fastSeconds + one.floatSeconds, 0);
  const rows = clubShapeRounds(round).map((count) => s(count * round));
  const form = fartlekShape(shape.shapeId, 'custom', shape.name, segments, tk("The club's own shape"), { duration: 20, pace: '10K' });
  const fit = rows.reduce((best, token) => (Math.abs(tokenSeconds(token) - 20 * 60) < Math.abs(tokenSeconds(best) - 20 * 60) ? token : best), rows[0]);
  return {
    ...form,
    rows: axis('duration', tk('Main part'), 'time', rows, OTHER_RUN_SECONDS),
    defaults: { ...form.defaults, duration: fit },
  };
}

const FARTLEK: CatalogForm[] = [
  fartlekFixed(60, 60, { duration: 20, pace: '10K' }, tk('Equal on and off: the classic')),
  fartlekFixed(120, 60, { duration: 24, pace: 'T' }, tk('Longer on, short float')),
  fartlekFixed(120, 120, { duration: 24, pace: '10K' }, tk('Two and two, steady rhythm')),
  fartlekFixed(180, 60, { duration: 24, pace: 'T' }, tk('Threshold-ish on, short float')),
  fartlekFixed(180, 120, { duration: 30, pace: '10K' }, tk('Long on at 10K')),
  fartlekFixed(240, 120, { duration: 30, pace: 'T' }, tk('Long on, near cruise reps')),
  fartlekFixed(300, 120, { duration: 30, pace: 'T' }, tk('Five on at T')),
  fartlekFixed(30, 30, { duration: 16, pace: '5K' }, tk('Short and quick, a lot of changes')),
  fartlekFixed(45, 15, { duration: 12, pace: '10K' }, tk('Almost no float: hard')),
  fartlekFixed(60, 120, { duration: 24, pace: '5K' }, tk('Fast on, double float')),
  fartlekFixed(30, 120, { duration: 20, pace: '5K' }, tk('Short fast, long float')),
  fartlekFixed(90, 90, { duration: 24, pace: '10K' }, tk('Equal 90s on and off')),
  fartlekFixed(60, 30, { duration: 16, pace: '10K' }, tk('One on, half off')),
  fartlekShape('frt-pyramid-3', 'ladder', tk('Pyramid 1-2-3-2-1m'), minutes(1, 2, 3, 2, 1), tk('Up to 3m and back down'), { duration: 16, pace: '10K' }),
  fartlekShape('frt-pyramid-4', 'ladder', tk('Pyramid 1-2-3-4-3-2-1m'), minutes(1, 2, 3, 4, 3, 2, 1), tk('Up to 4m and back down'), { duration: 24, pace: '10K' }),
  fartlekShape('frt-desc-4', 'ladder', tk('Descending 4-3-2-1m'), minutes(4, 3, 2, 1), tk('Shorter and faster every rep'), { duration: 16, pace: '10K' }),
  fartlekShape('frt-desc-5', 'ladder', tk('Descending 5-4-3-2-1m'), minutes(5, 4, 3, 2, 1), tk('From five down to one'), { duration: 20, pace: 'T' }),
  fartlekShape('frt-asc-4', 'ladder', tk('Ascending 1-2-3-4m'), minutes(1, 2, 3, 4), tk('Longer every rep'), { duration: 16, pace: '10K' }),
  fartlekShape('frt-ladder-sec', 'ladder', tk('Ladder 30-60-90-120s'), [[s(30), s(30)], [s(60), s(60)], [s(90), s(60)], [s(120), s(60)]], tk('Short steps up, same float'), { duration: 12, pace: '5K' }),
  fartlekShape('frt-short-long', 'ladder', tk('Short-long 30s / 2m'), [[s(30), s(30)], [m(2), m(1)]], tk('A sharp 30s, then a long 2m'), { duration: 16, pace: '10K' }),
  fartlekShape('frt-mona', 'named', tk('Mona'), [
    [s(90), s(90)], [s(90), s(90)],
    [s(60), s(60)], [s(60), s(60)], [s(60), s(60)], [s(60), s(60)],
    [s(30), s(30)], [s(30), s(30)], [s(30), s(30)], [s(30), s(30)],
    [s(15), s(15)], [s(15), s(15)], [s(15), s(15)], [s(15), s(15)],
  ], tk('Steve Moneghetti\'s 20m: 2×90, 4×60, 4×30, 4×15'), { duration: 20, pace: '10K' }),
  fartlekShape('frt-watson', 'named', tk('Kenyan 1m on / 1m off in sets'), [[m(1), m(1)], [m(1), m(1)], [m(1), m(1)], [m(1), m(1)], [m(1), m(3)]], tk('Four pairs and a longer float, as a set'), { duration: 24, pace: '10K' }),
  {
    id: 'frt-km-on-off',
    type: 'fartlek',
    group: 'fixed',
    title: tk('1 km on / 1 km off'),
    blurb: tk('Fartlek by distance, float in an easy-steady rhythm'),
    rows: repsAxis([3, 4, 5, 6, 8]),
    cols: paceAxis(FARTLEK_PACES),
    chips: [repDistance([1000], 'on', tk('Fast')), repDistance([1000], 'off', tk('Float'))],
    defaults: { reps: n(4), pace: a('T'), on: d(1000), off: d(1000) },
    main: (q) => [repeat(count(q), [run(q.on, pace(q)), float(q.off)])],
    cap: (q) => fartlekCap(() => [repeat(count(q), [run(q.on, pace(q))])])(q),
  },
  {
    id: 'frt-400-on-off',
    type: 'fartlek',
    group: 'fixed',
    title: tk('400 on / 400 off'),
    blurb: tk('Fartlek on the track or by the watch'),
    rows: repsAxis([6, 8, 10, 12, 16]),
    cols: paceAxis(FARTLEK_PACES),
    chips: [repDistance([400], 'on', tk('Fast')), repDistance([400], 'off', tk('Float'))],
    defaults: { reps: n(8), pace: a('10K'), on: d(400), off: d(400) },
    main: (q) => [repeat(count(q), [run(q.on, pace(q)), float(q.off)])],
    cap: (q) => fartlekCap(() => [repeat(count(q), [run(q.on, pace(q))])])(q),
  },
  {
    id: 'frt-free',
    type: 'fartlek',
    group: 'free',
    title: tk('Free fartlek by feel'),
    blurb: tk('The athlete picks when and how long to push'),
    rows: minutesAxis([8, 10, 12, 20, 30, 40, 50, 60, 80]),
    cols: null,
    chips: [],
    defaults: { duration: m(30) },
    main: (q) => [run(q.duration, 'feel')],
    cap: noCap,
  },
  {
    id: 'frt-surges',
    type: 'fartlek',
    group: 'free',
    title: tk('Easy run with surges'),
    blurb: tk('A short surge every few minutes of easy running'),
    rows: minutesAxis([20, 30, 40, 50], 'duration', tk('Duration')),
    cols: repTime([15, 20, 30, 45], 'on', tk('Surge')),
    chips: [paceAxis(FARTLEK_PACES), repTime([180, 240, 300], 'off', tk('Every'))],
    defaults: { duration: m(30), on: s(20), pace: a('5K'), off: s(240) },
    main: (q) => {
      const every = Math.max(tokenNumber(q.off), tokenNumber(q.on) + 30);
      const times = Math.max(1, Math.round(tokenSeconds(q.duration) / every));
      return [repeat(times, [run(s(every - tokenNumber(q.on)), 'E'), run(q.on, pace(q))])];
    },
    cap: noCap,
  },
  {
    id: 'frt-time-pace',
    type: 'fartlek',
    group: 'ladder',
    title: tk('Fartlek of three paces'),
    blurb: tk('2m at T, 1m at 10K, 30s at 5K, float between'),
    rows: minutesAxis(FARTLEK_DURATIONS),
    cols: restAxis([s(60), s(90)], 'float', tk('Float')),
    chips: [],
    defaults: { duration: m(20), float: s(60) },
    main: (q) => {
      const cycle = 120 + 60 + 30 + 3 * tokenNumber(q.float);
      const cycles = Math.max(1, Math.round(tokenSeconds(q.duration) / cycle));
      return [repeat(cycles, [run(m(2), 'T'), float(q.float), run(m(1), '10K'), float(q.float), run(s(30), '5K'), float(q.float)])];
    },
    cap: noCap,
  },
];

// ── Hills ───────────────────────────────────────────────────────────────────────────────────────────

/** At most 20′ of climbing in one session. */
const HILL_CLIMB_LIMIT = 20 * 60;

function climbCap(q: CatalogParams, climb: number): CapReason | null {
  if (climb > HILL_CLIMB_LIMIT + 1) return { key: 'Beyond Daniels: over {minutes}m of climbing', params: { minutes: HILL_CLIMB_LIMIT / 60 } };
  return null;
}

function hillByTime(seconds: number, counts: number[], defaults: { reps: number; pace: CatalogAnchor }): CatalogForm {
  const sprint = seconds <= 15;
  const rests = sprint ? ['w60', 'w90', 'w120'] : [s(seconds), s(Math.round(seconds * 1.5)), s(seconds * 2)];
  return {
    id: `hil-t${seconds}`,
    type: 'hills',
    group: hillGroupOfSeconds(seconds),
    title: sprint ? tk('{rep} hill sprints') : tk('{rep} uphill'),
    titleParams: { rep: s(seconds) },
    blurb: sprint ? tk('All-out power, walk back down') : seconds <= 90 ? tk('Strength at I effort, jog back down') : tk('Long climbs at threshold effort'),
    rows: repsAxis(counts),
    cols: restAxis(rests),
    chips: [paceAxis(['3K', '5K', '10K', 'T', 'feel']), repTime([seconds])],
    defaults: { reps: n(defaults.reps), rest: rests[0], pace: a(defaults.pace), rep: s(seconds) },
    main: (q) => [reps(count(q), q.rep, pace(q), q.rest)],
    cap: (q) => climbCap(q, count(q) * tokenSeconds(q.rep, pace(q))),
  };
}

function hillByDistance(meters: number, counts: number[], defaults: { reps: number; pace: CatalogAnchor }): CatalogForm {
  return {
    id: `hil-d${meters}`,
    type: 'hills',
    group: hillGroupOfSeconds((meters / 1000) * 240 * 1.2),
    title: tk('{rep} uphill'),
    titleParams: { rep: d(meters) },
    blurb: tk('Hill reps measured on the slope'),
    rows: repsAxis(counts),
    cols: restAxis([d(meters), s(Math.round((meters / 1000) * 300)), s(Math.round((meters / 1000) * 450))]),
    chips: [paceAxis(['3K', '5K', '10K', 'T', 'feel']), repDistance([meters])],
    defaults: { reps: n(defaults.reps), rest: d(meters), pace: a(defaults.pace), rep: d(meters) },
    main: (q) => [reps(count(q), q.rep, pace(q), q.rest)],
    cap: (q) => climbCap(q, count(q) * tokenSeconds(q.rep, pace(q)) * 1.2),
  };
}

const HILLS: CatalogForm[] = [
  hillByTime(8, [4, 6, 8, 10, 12], { reps: 8, pace: '3K' }),
  hillByTime(10, [4, 6, 8, 10, 12], { reps: 8, pace: '3K' }),
  hillByTime(15, [4, 6, 8, 10], { reps: 8, pace: '3K' }),
  hillByTime(20, [4, 6, 8, 10, 12], { reps: 8, pace: '3K' }),
  hillByTime(30, [4, 6, 8, 10, 12], { reps: 8, pace: '5K' }),
  hillByTime(45, [6, 8, 10], { reps: 8, pace: '5K' }),
  hillByTime(60, [5, 6, 8, 10, 12], { reps: 8, pace: '5K' }),
  hillByTime(75, [5, 6, 8], { reps: 6, pace: '5K' }),
  hillByTime(90, [4, 5, 6, 8], { reps: 6, pace: '5K' }),
  hillByTime(120, [4, 5, 6, 8], { reps: 5, pace: '10K' }),
  hillByTime(180, [3, 4, 5, 6], { reps: 4, pace: 'T' }),
  hillByTime(240, [3, 4, 5], { reps: 3, pace: 'T' }),
  hillByTime(300, [2, 3, 4], { reps: 3, pace: 'T' }),
  hillByDistance(100, [4, 6, 8, 10, 12], { reps: 8, pace: '3K' }),
  hillByDistance(200, [6, 8, 10], { reps: 8, pace: '5K' }),
  hillByDistance(300, [5, 6, 8], { reps: 6, pace: '5K' }),
  hillByDistance(400, [4, 5, 6, 8], { reps: 6, pace: '5K' }),
  hillByDistance(800, [3, 4, 5], { reps: 4, pace: '10K' }),
  {
    id: 'hil-continuous',
    type: 'hills',
    group: 'continuous',
    title: tk('Rolling hills run'),
    blurb: tk('A hilly route at a steady effort, push every climb'),
    rows: minutesAxis([20, 30, 40, 50, 60], 'duration', tk('Duration')),
    cols: paceAxis(['M', 'HM', 'T', 'feel']),
    chips: [],
    defaults: { duration: m(30), pace: a('M') },
    main: (q) => [run(q.duration, pace(q))],
    cap: (q) => volumeCaps([run(q.duration, pace(q))]),
  },
  {
    id: 'hil-kenyan',
    type: 'hills',
    group: 'continuous',
    title: tk('Kenyan hills'),
    blurb: tk('Up hard and down with a float, no stopping'),
    rows: repsAxis([6, 8, 10, 12]),
    cols: repTime([60, 90, 120], 'rep', tk('Climb')),
    chips: [paceAxis(['5K', '10K', 'T', 'feel'])],
    defaults: { reps: n(8), rep: s(90), pace: a('10K') },
    main: (q) => [repeat(count(q), [run(q.rep, pace(q)), float(q.rep)])],
    cap: (q) => climbCap(q, count(q) * tokenNumber(q.rep)),
    codeWord: 'KENYAN',
  },
  {
    id: 'hil-flat',
    type: 'hills',
    group: 'mid',
    title: tk('Hill, then 200 on the flat'),
    blurb: tk('Climb, then carry the effort onto the flat'),
    rows: repsAxis([4, 5, 6, 8]),
    cols: repTime([45, 60, 90]),
    chips: [paceAxis(['5K', '3K'])],
    defaults: { reps: n(6), rep: s(60), pace: a('5K') },
    main: (q) => [repeat(count(q), [run(q.rep, pace(q)), recovery(q.rep), run(d(200), '3K'), recovery(d(200))])],
    cap: (q) => climbCap(q, count(q) * tokenNumber(q.rep)),
  },
  {
    id: 'hil-pyramid',
    type: 'hills',
    group: 'mid',
    title: tk('Hill pyramid 30-60-90-60-30s'),
    blurb: tk('Up the hill longer, then shorter'),
    rows: repsAxis([1, 2, 3], 'sets', tk('Sets')),
    cols: paceAxis(['5K', '10K', 'feel']),
    chips: [restAxis([s(120), s(180)], 'setRest', tk('Rest between sets'))],
    defaults: { sets: n(2), pace: a('5K'), setRest: s(180) },
    main: (q) => {
      const one = [30, 60, 90, 60, 30].flatMap((value) => [run(s(value), pace(q)), recovery(s(value))]).filter((step): step is WorkoutStep => step !== null);
      return count(q, 'sets') > 1 ? [repeat(count(q, 'sets'), [...one, recovery(q.setRest)])] : one;
    },
    cap: (q) => climbCap(q, count(q, 'sets') * 270),
  },
  {
    id: 'hil-sprints-strides',
    type: 'hills',
    group: 'short',
    title: tk('Hill sprints + flat Strides'),
    blurb: tk('Power uphill, then turnover on the flat'),
    rows: repsAxis([4, 6, 8]),
    cols: repsAxis([4, 6], 'strides', tk('Strides')),
    chips: [],
    defaults: { reps: n(6), strides: n(4) },
    main: (q) => [reps(count(q), s(10), '3K', 'w90'), recovery(s(120)), reps(count(q, 'strides'), d(100), '3K', s(60))].filter((step): step is WorkoutStep => step !== null),
    cap: noCap,
  },
];

export const QUALITY_FORMS: ReadonlyArray<CatalogForm> = [...INTERVALS, ...TEMPO, ...REPETITIONS, ...FARTLEK, ...HILLS];
