import type { WeekAutofillAthleteContext, WeekProposalHistory, WorkoutStep } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { inferWorkoutTypeFromName, liveWorkoutCode, nominalWorkoutKm, normalizeWorkoutType } from '../planning/workout-code.ts';
import { codeTypeOf } from '../planning/workout-code-reading.ts';
import { regionLabel } from '../../utils/bodyMap.ts';
import { goalKindLabel, minutesText, phaseLabel as seasonPlanPhaseLabel } from '../../utils/seasonPlan.ts';
import { estimateWorkoutForAthlete, type AthletePaceContext } from './athlete-estimate.ts';
import { ladderDates, ladderTemplateId, ladderWeekSessions, ladderWhyLines } from './ladder-proposal.ts';
import { seasonLongChoice, seasonPhase, seasonPick, seasonSessions, seasonWhyLines, unmatchedSessions, withCalendarRaces, type SeasonSession } from './season-proposal.ts';
import { shareOptions, withShared, type SharedQuality } from './shared-quality.ts';
import { proposalMayGive } from './short-hills.ts';
import { RISE_MAX_SHARE, withProposalCheck } from './proposal-check.ts';
import { isFeelCode } from './feel-code.ts';
import {
  addDays,
  computeWeekAutofill,
  dayIndex,
  eligibleDates,
  isAutofillOrigin,
  isLiveAssignment,
  isQualityAssignment,
  longRunCapKm,
  pickLongDate,
  raceDatesOf,
  MIN_RUN_KM,
  type AutofillAssignment,
  type AutofillInput,
  type AutofillResult,
  type AthleteLocks,
  type AutofillSuggestion,
  type ProposalMode,
  type QualityCustom,
  type QualityLock,
} from './week-autofill.ts';

// The week proposal (coach only): the autofill engine plus a phase, a volume from the athlete's own load,
// a long run that grows slowly and quality sessions picked from the Library on a ladder. Rules only, no AI.
// Pure and tested in week-proposal.test.ts.

export const PROPOSAL_MODES: ProposalMode[] = ['normal', 'light', 'no_quality', 'break'];
export const PROPOSAL_MODE_LABELS: Record<ProposalMode, string> = { normal: 'Normal week', light: 'Light week', no_quality: 'No quality', break: 'Break' };

export type ProposalPhase = 'maintenance' | 'base' | 'build' | 'specific' | 'taper' | 'race';

/** The slice of a Library workout the engine reads. */
export type ProposalTemplate = {
  templateId: string;
  name: string;
  code: string;
  workoutType: string;
  /** Estimated km of the whole workout. */
  km: number;
  /** Work of the main part in meters, recoveries left out (time at the step's own pace): the ladder order. */
  mainVolume: number;
  /** Seconds of work in the main part at the athlete's paces: what the caps measure. */
  mainSeconds?: number;
  /** A long run with a faster finish at this race pace: proposed as the long run, never a ladder step. */
  longFinish?: string;
  /** The plain long run at easy pace: the long run when the faster finish does not apply. Never a ladder step. */
  longEasy?: boolean;
  /** A race-week sharpener at this race pace (ח2): placed only in the race week, never a ladder step. */
  sharpener?: string;
  /** A step of the run/walk ladder (ח4), from the most walking up: the run/walk athletes' weekly session. */
  runwalkStep?: number;
  /** The ladder step's longest running without a walk, in seconds: where an athlete's own sessions place them. */
  longestRunSeconds?: number;
  /** A step of the by-feel ladder: only an athlete the coach marked "by feel" climbs it. */
  feelOnly?: boolean;
};

/**
 * The workouts an athlete's week is built from (the coach's answer, 2026-12-12: he marks the athlete himself). Marked
 * "by feel" (starting out, or back from a break): quality sessions with no pace to hit, no race-pace sharpener and a
 * plain long run. Everyone else: everything but the by-feel ladder.
 */
export function templatesFor(templates: readonly ProposalTemplate[], byFeel: boolean): readonly ProposalTemplate[] {
  if (!byFeel) return templates.some((template) => template.feelOnly) ? templates.filter((template) => !template.feelOnly) : templates;
  return templates.filter((template) => {
    if (template.longEasy || template.runwalkStep != null) return true;
    if (template.longFinish || template.sharpener) return false;
    return !QUALITY_TYPES.has(normalizeWorkoutType(template.workoutType)) || isFeelCode(template.code);
  });
}

/** The by-feel types, after the phase's own: every phase has a session an athlete by feel can get. */
const FEEL_TYPES = ['fartlek', 'hills'];

export type ProposalInput = AutofillInput & {
  templates: readonly ProposalTemplate[];
  mode?: ProposalMode;
  /** The week's group quality (shared-quality.ts): the workout this athlete shares with others, by type. */
  shared?: SharedQuality;
};

/** Weekly growth: 8% of the strongest recent week, at most 5 km. */
const GROWTH_SHARE = 0.08;
const GROWTH_MAX_KM = 5;
const DELOAD_FACTOR = 0.8;
const TAPER_FACTOR = 0.75;
const RACE_WEEK_FACTOR = 0.6;
const LIGHT_FACTOR = 0.8;
const LONG_MAX_SHARE = 0.35;
/** No quality in the 3 days before a race (the race-week sharpener is the one exception, see SHARPENER_DAYS). */
const RACE_CLEAR_DAYS = 3;
/** In a season week a B or C race keeps the week: only its eve is clear of quality. */
const SMALL_RACE_CLEAR_DAYS = 1;
/** The race-week sharpener: this many days before the race, the first free one. */
const SHARPENER_DAYS = [3, 4, 2];
/** No runs to read (a new athlete): a first week of at most 25 km, easy runs of up to 60 minutes, a long one of 90. */
export const NO_HISTORY_MAX_KM = 25;
const NO_HISTORY_EASY_MINUTES = 60;
const NO_HISTORY_LONG_MINUTES = 90;
/** Without a known easy pace, the minutes are read at 6:00/km. */
const NO_HISTORY_PACE_SECONDS = 360;

export function noHistoryRunCaps(easySlowPaceSeconds: number | null | undefined): { easyKm: number; longKm: number } {
  const pace = easySlowPaceSeconds && easySlowPaceSeconds > 0 ? easySlowPaceSeconds : NO_HISTORY_PACE_SECONDS;
  return {
    easyKm: Math.max(MIN_RUN_KM, Math.floor((NO_HISTORY_EASY_MINUTES * 60) / pace)),
    longKm: Math.max(MIN_RUN_KM, Math.floor((NO_HISTORY_LONG_MINUTES * 60) / pace)),
  };
}

/** An athlete the context sends with no history at all (just joined): the plain autofill under the first-week caps. */
export function firstWeekAutofill(input: AutofillInput): AutofillResult {
  return withProposalCheck({ athlete: input.athlete, assignments: input.assignments, weekStart: input.weekStart }, buildFirstWeek(input));
}

function buildFirstWeek(input: AutofillInput): AutofillResult {
  const target = input.athlete.targetKm;
  return computeWeekAutofill({
    ...input,
    athlete: { ...input.athlete, targetKm: target != null && target > NO_HISTORY_MAX_KM ? NO_HISTORY_MAX_KM : target },
    runCaps: noHistoryRunCaps(input.athlete.easyTarget.easySlowPaceSeconds),
    // Five free days or fewer hold no long run, as in every proposed week.
    noLong: input.noLong || !weekShape(freeDaysOf(input.athlete.blockedDates, input.weekStart)).long,
  });
}
const LADDER_UP_SCORE = 90;
const LADDER_SAME_SCORE = 70;

const QUALITY_TYPES = new Set(['tempo', 'intervals', 'repetitions', 'fartlek', 'progression', 'hills']);
const RUNWALK = 'runwalk';
/** Quality days in preference order, as the coach places them: Monday, Wednesday, then Tuesday, Thursday, Sunday, Friday. */
const QUALITY_DAY_ORDER = [1, 3, 2, 4, 0, 5];

type RaceClass = 'marathon' | 'half' | 'short';

function raceClass(km: number | null | undefined): RaceClass {
  if (km != null && km >= 40) return 'marathon';
  if (km != null && km >= 20) return 'half';
  return 'short';
}

/** Weeks of taper, specific and build before an A race (marathon 3/6/8, half 2/4/6, 10K and shorter 1/4/6). */
const PHASE_WEEKS: Record<RaceClass, { taper: number; specific: number; build: number }> = {
  marathon: { taper: 3, specific: 6, build: 8 },
  half: { taper: 2, specific: 4, build: 6 },
  short: { taper: 1, specific: 4, build: 6 },
};

/** A C race is run through: it takes one quality session's place in its week but no taper and no phases. */
export function isGoalRace(race: WeekProposalHistory['nextRace'] | undefined): boolean {
  return Boolean(race) && (race!.priority ?? '').trim().toUpperCase() !== 'C';
}

/** A B race is run through like a C race: it keeps its week's volume and takes one quality session's place. */
export function isSmallRace(race: WeekProposalHistory['nextRace'] | undefined): boolean {
  return ['B', 'C'].includes((race?.priority ?? '').trim().toUpperCase());
}

/**
 * A race the coach marked A is this week's goal race, even when the season's next goal is a later A race.
 * A B race keeps the week (the coach's rule, 2026-11-28). A race already run, or one without a priority, changes nothing.
 */
export function withWeekRace(
  history: WeekProposalHistory | undefined,
  blockedDates: WeekAutofillAthleteContext['blockedDates'] | undefined,
  weekStart: string,
  today: string,
): WeekProposalHistory | undefined {
  if (!history || (isGoalRace(history.nextRace) && history.nextRace!.weeksOut <= 0)) return history;
  const from = today > weekStart ? today : weekStart;
  const race = (blockedDates ?? [])
    .filter((item) => item.reason === 'race' && (item.racePriority ?? '').trim().toUpperCase() === 'A')
    .filter((item) => sameDate(item.date) >= from && sameDate(item.date) <= addDays(weekStart, 6))
    .sort((a, b) => sameDate(a.date).localeCompare(sameDate(b.date)))[0];
  if (!race) return history;
  return {
    ...history,
    nextRace: { date: sameDate(race.date), title: race.title, distanceKm: race.distanceKm, priority: race.racePriority, weeksOut: 0 },
  };
}

export function proposalPhase(history: WeekProposalHistory | undefined): ProposalPhase {
  const race = history?.nextRace;
  if (!race || !isGoalRace(race)) return 'maintenance';
  const weeks = PHASE_WEEKS[raceClass(race.distanceKm)];
  // A B race gives the weeks their direction but no taper and no race week: its week keeps the volume.
  if (isSmallRace(race) && race.weeksOut <= weeks.taper) return 'specific';
  if (race.weeksOut <= 0) return 'race';
  if (race.weeksOut <= weeks.taper) return 'taper';
  if (race.weeksOut <= weeks.taper + weeks.specific) return 'specific';
  if (race.weeksOut <= weeks.taper + weeks.specific + weeks.build) return 'build';
  return 'base';
}

export function phaseLabel(phase: ProposalPhase): string {
  switch (phase) {
    case 'maintenance': return t('Maintenance');
    case 'base': return t('Base');
    case 'build': return t('Build');
    case 'specific': return t('Specific');
    case 'taper': return t('Taper');
    default: return t('Race week');
  }
}

/**
 * The quality types of a phase for the goal race, most important first: the closer the race, the nearer its own
 * pace (10K and shorter: I and T; half: T and progression; marathon: progression and T). No race: T and I first.
 */
const PHASE_TYPES: Record<RaceClass, Record<'base' | 'build' | 'specific' | 'taper', string[]>> = {
  short: {
    base: ['tempo', 'fartlek', 'hills', 'intervals'],
    build: ['intervals', 'tempo', 'hills'],
    specific: ['intervals', 'tempo', 'repetitions'],
    taper: ['intervals', 'tempo'],
  },
  half: {
    base: ['tempo', 'progression', 'fartlek', 'hills'],
    build: ['tempo', 'intervals', 'hills'],
    specific: ['tempo', 'progression', 'intervals'],
    taper: ['tempo', 'intervals'],
  },
  marathon: {
    base: ['tempo', 'progression', 'hills', 'fartlek'],
    build: ['tempo', 'intervals', 'progression'],
    specific: ['progression', 'tempo', 'intervals'],
    taper: ['tempo', 'intervals'],
  },
};
const MAINTENANCE_TYPES = ['tempo', 'intervals', 'progression', 'fartlek', 'hills'];

function qualityTypesFor(phase: ProposalPhase, race: RaceClass): string[] {
  if (phase === 'race') return [];
  return phase === 'maintenance' ? MAINTENANCE_TYPES : PHASE_TYPES[race][phase];
}

/**
 * No race ahead: one quality session in a lighter week or the week after a long race (or one without a distance),
 * else two. After a race up to 10 km both stay, as light speed (see afterRaceKind).
 */
export function maintenanceQuality(lastRaceDate: string | null | undefined, weekStart: string, lighter: boolean, lastRaceKm?: number | null): number {
  if (lighter) return 1;
  const after = afterRaceKind(lastRaceDate, lastRaceKm, weekStart);
  return after === 'long' ? 1 : 2;
}

/** Up to this distance a race is a short one: the week after it is light speed. */
const SHORT_RACE_KM = 10.5;

/**
 * The week after a race, by its distance (the coach's rule, 2026-11-29): after a race up to 10 km the quality sessions
 * are light speed (1′/1′ or 30″, as he gave on 2.11 and 4.11 after the races of 28.10); after a half or longer one
 * light session and a plain long run. A race without a distance counts as a long one, the lighter of the two.
 */
export function afterRaceKind(lastRaceDate: string | null | undefined, lastRaceKm: number | null | undefined, weekStart: string): 'short' | 'long' | null {
  if (!isWeekAfterRace(lastRaceDate, weekStart)) return null;
  return lastRaceKm != null && lastRaceKm > 0 && lastRaceKm <= SHORT_RACE_KM ? 'short' : 'long';
}

/**
 * A B or C race with an A race still ahead: the week after it stays as it was. An old server sends no priority, then
 * only an A race dated later tells (the last race was not that one).
 */
export function onTheWayToARace(history: Pick<WeekProposalHistory, 'lastRaceDate' | 'lastRacePriority' | 'nextRace'> | null | undefined): boolean {
  const next = history?.nextRace;
  if (!history?.lastRaceDate || !next?.date || next.date <= history.lastRaceDate) return false;
  if ((next.priority ?? '').trim().toUpperCase() !== 'A') return false;
  return (history.lastRacePriority ?? '').trim().toUpperCase() !== 'A';
}

const repSeconds = (count: string, unit: string) => Number(count) * (unit === 'm' ? 60 : 1);

/**
 * Light speed: a fartlek or repetitions of one minute or less each, with a rest at least as long that is easy or
 * open (FRTK·20×(1m@fast/1m), REPS·8×(30s@R+1m@E)); not 1m@10K/1m@M, whose rest is at marathon pace.
 */
export function isLightSpeed(template: Pick<ProposalTemplate, 'code' | 'workoutType'>): boolean {
  const type = normalizeWorkoutType(template.workoutType);
  if (type !== 'fartlek' && type !== 'repetitions') return false;
  const code = template.code.replace(/·~.*$/, '');
  const match = code.match(/^[A-Z]+·\d+×\((\d+)(s|m)@[^/+)]+[/+](\d+)(s|m)(@E)?\)$/);
  if (!match) return false;
  const rep = repSeconds(match[1], match[2]);
  return rep <= 60 && repSeconds(match[3], match[4]) >= rep;
}

/** The race was in the 7 days before the week starts. */
export function isWeekAfterRace(lastRaceDate: string | null | undefined, weekStart: string): boolean {
  if (!lastRaceDate) return false;
  const days = (Date.parse(weekStart) - Date.parse(lastRaceDate.slice(0, 10))) / 86_400_000;
  return days > 0 && days <= 7;
}

/** The coach's week (2026-12-02): two quality sessions and a long run. */
const QUALITY_PER_WEEK = 2;
/** The weeks back the coach's own count is read from. */
const OWN_QUALITY_WEEKS = 4;
/** Not quality in the coach's count: everything he gives that is not an easy run or a long run is (progression too). */
const NOT_QUALITY_TYPES: ReadonlySet<string> = new Set(['easy', 'recovery', 'long', RUNWALK, 'race', 'walk']);

/**
 * The most quality sessions the coach gave the athlete in one week of the last 4, at least 1; null with no week he
 * gave anything in. An athlete he still builds up (a beginner just off run/walk, a comeback after a break) gets one,
 * and two once he gives two: the proposal follows him, it does not raise the athlete on its own.
 */
export function ownQualityCount(recent: WeekProposalHistory['recentQuality'] | null | undefined, weekStart: string): number | null {
  const start = Date.parse(weekStart);
  const perWeek = new Map<number, number>();
  for (const item of recent ?? []) {
    if (item.fromProposal) continue;
    const back = Math.floor((start - Date.parse(item.date.slice(0, 10))) / (7 * 86_400_000));
    if (back < 0 || back >= OWN_QUALITY_WEEKS) continue;
    const quality = NOT_QUALITY_TYPES.has(normalizeWorkoutType(item.workoutType)) ? 0 : 1;
    perWeek.set(back, (perWeek.get(back) ?? 0) + quality);
  }
  if (perWeek.size === 0) return null;
  return Math.max(1, ...perWeek.values());
}

function qualityCountFor(phase: ProposalPhase, own: number | null, maintenance = QUALITY_PER_WEEK): number {
  const count = phase === 'race' ? 0 : phase === 'maintenance' ? maintenance : QUALITY_PER_WEEK;
  return own == null ? count : Math.min(count, own);
}

function average(values: readonly number[]): number | null {
  const run = values.filter((value) => value > 0);
  return run.length === 0 ? null : run.reduce((sum, value) => sum + value, 0) / run.length;
}

/** Under this share of the strongest week, the oldest of the 3 weeks was a break: the rise since is a comeback. */
const COMEBACK_SHARE = 0.7;

/** The strongest of the recent weeks, so a near-empty week (a break, a trip) does not pull the proposal down. */
function strongest(values: readonly number[]): number | null {
  const run = values.filter((value) => value > 0);
  return run.length === 0 ? null : Math.max(...run);
}

/** Three weeks in a row that did not drop: the fourth is a lighter one, unless the rise was a comeback from a break. */
export function isDeloadWeek(recent: readonly number[]): boolean {
  if (recent.length < 3 || recent.some((km) => km <= 0)) return false;
  if (recent[2] < COMEBACK_SHARE * Math.max(...recent)) return false;
  return recent[0] >= recent[1] && recent[1] >= recent[2];
}

/** The board's "lighter week" mark under the athlete's name: the season plan's lighter week, or without a plan the proposal's own 4th-week rule. */
export function boardWeekIsDeload(context: Pick<WeekAutofillAthleteContext, 'season' | 'history'> | undefined): boolean {
  if (!context) return false;
  if (context.season) return context.season.deload;
  return isDeloadWeek(context.history?.recentWeeksKm ?? []);
}

/** The week's km: the strongest recent week grown by 8% (at most 5 km), then the phase and mode factors, at most the coach's target. */
export function proposalVolume(input: {
  history: WeekProposalHistory | undefined;
  targetKm: number | null;
  phase: ProposalPhase;
  mode: ProposalMode;
}): { km: number | null; deload: boolean; averageKm: number | null } {
  const recent = input.history?.recentWeeksKm ?? [];
  // `averageKm` is the basis the rest reads (level, caps, quality count): the strongest of the 3 weeks.
  const averageKm = strongest(recent);
  const deload = isDeloadWeek(recent);
  let km = averageKm == null ? input.targetKm : averageKm + Math.min(GROWTH_SHARE * averageKm, GROWTH_MAX_KM);
  if (km == null) return { km: null, deload, averageKm };
  if (deload) km *= DELOAD_FACTOR;
  if (input.phase === 'taper') km *= TAPER_FACTOR;
  if (input.phase === 'race') km *= RACE_WEEK_FACTOR;
  if (input.mode === 'light') km *= LIGHT_FACTOR;
  if (input.targetKm != null) km = Math.min(km, input.targetKm);
  return { km: Math.round(km), deload, averageKm: averageKm == null ? null : Math.round(averageKm) };
}

/** The long run: 1 km above the last one (less on a light week), at most 35% of the week and its time cap. */
export function proposalLongKm(input: {
  lastLongKm: number | null | undefined;
  volumeKm: number;
  easySlowPaceSeconds: number | null | undefined;
  lighter: boolean;
}): number | undefined {
  const last = input.lastLongKm;
  if (last == null || last <= 0) return undefined;
  const wanted = input.lighter ? last * DELOAD_FACTOR : last + 1;
  const capped = Math.min(wanted, LONG_MAX_SHARE * input.volumeKm, longRunCapKm(input.easySlowPaceSeconds));
  return Math.max(MIN_RUN_KM, Math.round(capped));
}

/**
 * The next workout of a type: the ladder is that type's Library workouts by main-part size. After the last one of
 * the type: 90%+ → one step up, 70–89% → the same step, under 70% or not run → one step down; none → the lower third.
 */
type LadderInput = {
  templates: readonly ProposalTemplate[];
  workoutType: string;
  /** The week after a race: its light speed keeps its own size, no floor. */
  noFloor?: boolean;
  recent: WeekProposalHistory['recentQuality'];
  lighter: boolean;
  /** Why the week is lighter, shown with the step down (pain on 21.10, a light week you chose…). */
  lighterCause?: string;
  /** The athlete's level: where a first time starts, and how high a step up may go (one level above). */
  level?: ProposalLevel;
  /** The athlete's recent weekly average: the caps are a share of its time (Daniels). Read at 6:00/km without `cap`. */
  weeklyKm?: number | null;
  /** The caps' weekly minutes and the athlete's factor. */
  cap?: CapBasis;
  /** The goal race's pace (5K, 10K, HM, M): in the specific phase, the ladder keeps to workouts at it when it has some. */
  racePace?: string;
  /** The athlete's effort ratings: a session rated as a max effort is never followed by a step up. */
  feedback?: WeekProposalHistory['recentFeedback'];
  /** The week's group quality: the athlete takes the shared workout when it is their pick or the step below. */
  shared?: SharedQuality;
  /** The proposed week: held at the top of the type, the ladder gives another structure than the last 3 weeks' (variety). */
  weekStart?: string;
};

/** From this rating (of 10) a session was a max effort: the next one of its type stays on the same step, never a step up. */
export const MAX_EFFORT_RPE = 9;
/** From this rating a run outside the quality days was hard: two of them in a week are worth a note. */
export const HARD_RUN_RPE = 8;

/** The highest effort rating given on a day, 0 when the athlete rated nothing. */
function effortOn(feedback: WeekProposalHistory['recentFeedback'] | undefined, date: string | undefined): number {
  if (!date) return 0;
  return (feedback ?? []).filter((item) => sameDate(item.date) === sameDate(date)).reduce((max, item) => Math.max(max, item.rpe), 0);
}

/** Runs of the 7 days before the week, outside the quality days, that the athlete rated hard. */
export function hardRatedRuns(history: WeekProposalHistory | undefined, weekStart: string, weeksBack = 1): number {
  const quality = new Set((history?.recentQuality ?? []).map((item) => sameDate(item.date)));
  const from = addDays(weekStart, -7 * weeksBack);
  const to = addDays(weekStart, -7 * (weeksBack - 1));
  // The two weeks of ratings when the server sends them; an older server sends the last 10 days only.
  return (history?.recentEffort ?? history?.recentFeedback ?? []).filter((item) => {
    const date = sameDate(item.date);
    return date >= from && date < to && item.rpe >= HARD_RUN_RPE && !quality.has(date);
  }).length;
}

/** How many hard-rated easy runs make a week count. */
export const HARD_RUNS_A_WEEK = 2;

/**
 * Two weeks in a row with hard-rated runs outside the quality days: the athlete is tired, or the easy pace is too
 * fast. Coach's rule (2026-11-14): the next quality session goes one step down. One such week is a note only.
 * Read only from the two weeks of ratings: a server that does not send them never triggers it.
 */
export function tiredTwoWeeks(history: WeekProposalHistory | undefined, weekStart: string): boolean {
  if (!history?.recentEffort) return false;
  return hardRatedRuns(history, weekStart, 1) >= HARD_RUNS_A_WEEK && hardRatedRuns(history, weekStart, 2) >= HARD_RUNS_A_WEEK;
}

// ח3: levels, worked out from the numbers, never tagged by hand.
export type ProposalLevel = 'beginner' | 'intermediate' | 'advanced';
const LEVELS: ProposalLevel[] = ['beginner', 'intermediate', 'advanced'];

/**
 * The most work of a type in one session, in minutes of work (time, not km: a slower runner's 7 km tempo is
 * more time on their legs). After Daniels: I 10 km ≈ 35m, R 8 km ≈ 25m, T 60m.
 */
const TYPE_CAP_MINUTES: Record<string, number> = { intervals: 35, repetitions: 25, tempo: 60, progression: 80, fartlek: 50, hills: 30 };
/** Daniels' other half of the cap: at most this share of the weekly running time (I 8%, R and hills 5%, T 10%). */
const TYPE_WEEKLY_SHARE: Record<string, number> = { intervals: 0.08, repetitions: 0.05, tempo: 0.1, progression: 0.1, fartlek: 0.1, hills: 0.05 };
/** The coach runs above Daniels: the caps start ×1.3, then each athlete's own from the coach's recent sessions. */
export const CAP_FACTOR = 1.3;
const CAP_FACTOR_MIN = 0.8;
const CAP_FACTOR_MAX = 2;
const CAP_LEARN_SESSIONS = 2;
/** The weekly time at this pace when the athlete has no easy pace (s/km). */
const DEFAULT_EASY_PACE = 360;
const BEGINNER_SHARE = 0.4;
const INTERMEDIATE_SHARE = 0.75;
/** Recent weekly average (km): under 25 a beginner, under 50 intermediate. */
const BEGINNER_UNDER_KM = 25;
const INTERMEDIATE_UNDER_KM = 50;

/** What a cap is measured against: the athlete's weekly running minutes and their cap factor (1 = Daniels as written). */
export type CapBasis = { weeklyMinutes?: number | null; factor?: number };

/** The weekly running minutes: the weekly km at the athlete's easy pace. */
export function weeklyMinutes(weeklyKm: number | null | undefined, easyPaceSeconds?: number | null): number | null {
  return weeklyKm != null && weeklyKm > 0 ? (weeklyKm * (easyPaceSeconds && easyPaceSeconds > 0 ? easyPaceSeconds : DEFAULT_EASY_PACE)) / 60 : null;
}

/** The most work of a type in one session (seconds): the smaller of the fixed cap and the share of the week, times the factor. */
export function typeCapSeconds(workoutType: string, basis?: CapBasis): number {
  const type = normalizeWorkoutType(workoutType);
  const fixed = (TYPE_CAP_MINUTES[type] ?? 50) * 60;
  const minutes = basis?.weeklyMinutes;
  const cap = minutes != null && minutes > 0 ? Math.min(fixed, (TYPE_WEEKLY_SHARE[type] ?? 0.1) * minutes * 60) : fixed;
  return Math.round(cap * (basis?.factor ?? 1));
}

/** Seconds of work in a workout's main part (an older shape without them: its meters at 5:00/km). */
export function workSeconds(template: Pick<ProposalTemplate, 'mainVolume' | 'mainSeconds'>): number {
  return template.mainSeconds ?? template.mainVolume * 0.3;
}

/** A workout's work as a share of its type's cap (1 = at the cap). */
export function capShare(template: Pick<ProposalTemplate, 'workoutType' | 'mainVolume' | 'mainSeconds'>, basis?: CapBasis): number {
  return workSeconds(template) / typeCapSeconds(template.workoutType, basis);
}

/** A workout's level: its work as a share of the most Daniels allows for its type in one session. */
export function templateLevel(template: Pick<ProposalTemplate, 'workoutType' | 'mainVolume' | 'mainSeconds'>, basis?: CapBasis): ProposalLevel {
  const share = capShare(template, basis);
  return share < BEGINNER_SHARE ? 'beginner' : share < INTERMEDIATE_SHARE ? 'intermediate' : 'advanced';
}

/**
 * The athlete's cap factor: the coach's own recent sessions (their Library workouts) against Daniels' cap, the
 * median, between ×0.8 and ×2. Fewer than 2 such sessions: ×1.3.
 */
export function learnedCapFactor(
  recent: WeekProposalHistory['recentQuality'],
  templates: readonly ProposalTemplate[],
  minutes: number | null | undefined,
): { factor: number; sessions: number } {
  const byId = new Map(templates.map((template) => [template.templateId, template]));
  // The coach's own picks only: a session from an approved proposal would teach the proposal its own choice.
  const ratios = recent.filter((item) => !item.fromProposal).flatMap((item) => {
    const template = item.sourceTemplateId ? byId.get(item.sourceTemplateId) : undefined;
    const type = normalizeWorkoutType(item.workoutType);
    if (!template || template.sharpener || !QUALITY_TYPES.has(type)) return [];
    const work = workSeconds(template);
    return work > 0 ? [work / typeCapSeconds(type, { weeklyMinutes: minutes })] : [];
  }).sort((a, b) => a - b);
  if (ratios.length < CAP_LEARN_SESSIONS) return { factor: CAP_FACTOR, sessions: ratios.length };
  const middle = Math.floor(ratios.length / 2);
  const median = ratios.length % 2 ? ratios[middle] : (ratios[middle - 1] + ratios[middle]) / 2;
  return { factor: Math.round(Math.min(CAP_FACTOR_MAX, Math.max(CAP_FACTOR_MIN, median)) * 100) / 100, sessions: ratios.length };
}

/** An athlete's level from their recent weekly average; no runs yet = beginner. */
export function athleteLevel(averageKm: number | null | undefined): ProposalLevel {
  if (averageKm == null || averageKm < BEGINNER_UNDER_KM) return 'beginner';
  return averageKm < INTERMEDIATE_UNDER_KM ? 'intermediate' : 'advanced';
}

/** Work in a workout's main part for these paces: recoveries left out, a timed step at its own pace. */
function mainWork(steps: ReadonlyArray<WorkoutStep> | null | undefined, pace: AthletePaceContext): { meters: number; seconds: number } {
  const main = estimateWorkoutForAthlete(steps ?? [], pace).parts.main;
  return { meters: main?.workMeters ?? 0, seconds: main?.workSeconds ?? 0 };
}

/** A library workout's level as the Library tags it; null for types without levels (easy, long, run/walk…). */
export function workoutLevel(workoutType: string | null | undefined, steps: ReadonlyArray<WorkoutStep> | null | undefined, pace: AthletePaceContext): ProposalLevel | null {
  const type = normalizeWorkoutType(workoutType ?? '');
  if (!QUALITY_TYPES.has(type)) return null;
  const work = mainWork(steps, pace);
  return work.meters > 0 ? templateLevel({ workoutType: type, mainVolume: work.meters, mainSeconds: work.seconds }) : null;
}

export function levelLabel(level: ProposalLevel): string {
  return level === 'beginner' ? t('Beginner level') : level === 'intermediate' ? t('Intermediate level') : t('Advanced level');
}

/** One type's Library workouts from the smallest main part up: the ladder the proposal climbs. */
export function ladderFor(templates: readonly ProposalTemplate[], workoutType: string): ProposalTemplate[] {
  return templates
    .filter((template) => !template.sharpener && normalizeWorkoutType(template.workoutType) === workoutType && template.km > 0)
    .sort((a, b) => (a.runwalkStep ?? -1) - (b.runwalkStep ?? -1) || a.mainVolume - b.mainVolume || a.km - b.km || a.templateId.localeCompare(b.templateId));
}

/** The race pace a workout's code runs at ("TMPO · 8K@HM" → HM), else null. */
function codeRacePace(code: string): string | null {
  const match = /@(5K|10K|HM|M)\b/i.exec(code);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Where the next session of a type goes from the last one: a step up, the same step, or a step down, and why.
 * The score decides; a max-effort rating holds the step (coach's rule, 2026-11-14: never a step up, never lower for it).
 */
export function stepFromLast(
  last: WeekProposalHistory['recentQuality'][number],
  feedback: WeekProposalHistory['recentFeedback'] | undefined,
): { step: -1 | 0 | 1; why: string } {
  const score = last.executed ? last.score ?? LADDER_SAME_SCORE : 0;
  const byScore = score >= LADDER_UP_SCORE ? 1 : score >= LADDER_SAME_SCORE ? 0 : -1;
  const effort = last.executed ? effortOn(feedback, last.date) : 0;
  const held = effort >= MAX_EFFORT_RPE && byScore > 0;
  const step = held ? 0 : byScore;
  const why = held
    ? t('Same step: {score}% last time, rated {rpe} of 10', { score: Math.round(score), rpe: effort })
    : !last.executed
      ? t('A step down: the last one was not run')
      : step > 0
        ? t('A step up: {score}% last time', { score: Math.round(score) })
        : step === 0
          ? t('Same step: {score}% last time', { score: Math.round(score) })
          : t('A step down: {score}% last time', { score: Math.round(score) });
  return { step, why };
}

/** The pace anchor a workout's code runs at ("TMPO·8K@HM" → HM, "TMPO·6K@T" → T), else null (a session by feel). */
function codeAnchorOf(code: string | null | undefined): string | null {
  const match = /@(5K|10K|15K|HM|M|T|I|R)\b/i.exec(code ?? '');
  return match ? match[1].toUpperCase() : null;
}

/** Within 5% is the same size: a workout written another way is not "below" the coach's own. */
const COACH_FLOOR_SLACK = 0.95;

/**
 * The coach's floor (his answer, 2026-12-12): a session is never smaller than the last one of its type and pace the
 * coach gave the athlete himself (a session from an approved proposal is not his own choice). The plan's 5-7.5 km of
 * main work stood against the 12-15 km he scheduled. `isLong` leaves out a session that was the week's long run
 * (Aviv, 23 km at M on the long-run day: the live check of 2026-12-12 gave it again three days later).
 */
export function coachFloorSeconds(
  recent: WeekProposalHistory['recentQuality'],
  templates: readonly ProposalTemplate[],
  workoutType: string,
  anchor: string | null,
  isLong?: (date: string) => boolean,
): number | null {
  const last = [...recent].reverse().find((item) => !item.fromProposal && normalizeWorkoutType(item.workoutType) === workoutType && codeAnchorOf(item.code) === anchor && !isLong?.(sameDate(item.date)));
  if (!last) return null;
  const done = libraryOfLast(templates, last);
  const seconds = done ? workSeconds(done) : last.runSeconds ?? 0;
  return seconds > 0 ? seconds : null;
}

/** A pick under the coach's floor goes up to the smallest workout of its pace at the floor (the largest when none reaches it). */
export function raisedToCoachFloor<T extends { template: ProposalTemplate; why: string }>(
  pick: T,
  pool: readonly ProposalTemplate[],
  recent: WeekProposalHistory['recentQuality'],
  templates: readonly ProposalTemplate[],
  isLong?: (date: string) => boolean,
  feedback?: WeekProposalHistory['recentFeedback'],
): T {
  const anchor = codeAnchorOf(pick.template.code);
  const type = normalizeWorkoutType(pick.template.workoutType);
  // The floor is for a session that was not run. One that was run and went badly still comes down (Aviv, a fartlek
  // at 59%: the live check of 2026-12-14 raised it straight back to the 47 minutes he had just failed).
  const lastRun = [...recent].reverse().find((item) => normalizeWorkoutType(item.workoutType) === type);
  if (lastRun?.executed && stepFromLast(lastRun, feedback).step < 0) return pick;
  const floor = coachFloorSeconds(recent, templates, type, anchor, isLong);
  if (floor == null || workSeconds(pick.template) >= floor * COACH_FLOOR_SLACK) return pick;
  const same = pool.filter((template) => codeAnchorOf(template.code) === anchor).sort((a, b) => workSeconds(a) - workSeconds(b));
  const up = same.find((template) => workSeconds(template) >= floor * COACH_FLOOR_SLACK) ?? same[same.length - 1];
  if (!up || workSeconds(up) <= workSeconds(pick.template)) return pick;
  return { ...pick, template: up, why: `${pick.why} · ${t('not below the last one you gave ({minutes}m of work)', { minutes: Math.round(floor / 60) })}` };
}

/** "FRTK·4K·~9.0KM" and "FRTK·4K" are the same workout: the estimated km at the end is display only. */
function sameCode(a: string | null | undefined, b: string | null | undefined): boolean {
  const plain = (code: string | null | undefined) => (code ?? '').replace(/·~[\d.]+KM\+?$/i, '').replace(/\s+/g, '').toUpperCase();
  return plain(a) !== '' && plain(a) === plain(b);
}

/**
 * The Library workout a past session really was. Its source, unless the coach changed it before sending it (the
 * session's code is not the source's): then the Library workout with the session's code, or none. Chen, 2026-12-02:
 * FRTK·6×(3m@fast/2m) was built from FRTK·5×(1K@10K/1K), and the ladder climbed on from the 14 km source.
 */
export function libraryOfLast(
  templates: readonly ProposalTemplate[],
  last: Pick<WeekProposalHistory['recentQuality'][number], 'sourceTemplateId' | 'code' | 'runSeconds'>,
): ProposalTemplate | undefined {
  const source = last.sourceTemplateId ? templates.find((template) => template.templateId === last.sourceTemplateId) : undefined;
  if (!last.code?.trim() || (source && sameCode(source.code, last.code))) return source;
  // The code reads differently but the work is the source's ("INTV·15×(400@5K+200)" vs "INTV·15×(400m@5K/200m)").
  if (source && sameWork(source, last.runSeconds)) return source;
  return templates.find((template) => sameCode(template.code, last.code)) ?? (source && !source.code?.trim() ? source : undefined);
}

/** Within 5% of the template's work: the same session written another way. */
function sameWork(template: ProposalTemplate, runSeconds: number | null | undefined): boolean {
  const work = workSeconds(template);
  return runSeconds != null && runSeconds > 0 && work > 0 && Math.abs(work - runSeconds) <= work * 0.05;
}

/** The step whose work is nearest a changed session's own running. */
function nearestByWork(ladder: readonly ProposalTemplate[], seconds: number): number {
  return ladder.reduce((best, template, index) => (Math.abs(workSeconds(template) - seconds) < Math.abs(workSeconds(ladder[best]) - seconds) ? index : best), 0);
}

/** The last two sessions of a type were the same workout and both were run: the athlete is ready for the next step, however big. */
export function ranTwice(recent: WeekProposalHistory['recentQuality'], workoutType: string): boolean {
  const [last, before] = [...recent].reverse().filter((item) => normalizeWorkoutType(item.workoutType) === workoutType);
  if (!last || !before || !last.executed || !before.executed) return false;
  return sameCode(last.code, before.code) || (last.sourceTemplateId != null && last.sourceTemplateId === before.sourceTemplateId);
}

/** The last session of a type the athlete got from the Library, as the season pick reads it. */
export function lastOfType(
  recent: WeekProposalHistory['recentQuality'],
  workoutType: string,
  feedback: WeekProposalHistory['recentFeedback'] | undefined,
  templates?: readonly ProposalTemplate[],
): { templateId: string; step: -1 | 0 | 1; why: string; ranTwice?: boolean } | null {
  const found = [...recent].reverse().find((item) => normalizeWorkoutType(item.workoutType) === workoutType);
  if (!found || (!found.sourceTemplateId && !templates)) return null;
  const read = lastOfTypeRead(found, feedback, templates, workoutType);
  return read && { ...read, ranTwice: ranTwice(recent, workoutType) };
}

function lastOfTypeRead(
  last: WeekProposalHistory['recentQuality'][number],
  feedback: WeekProposalHistory['recentFeedback'] | undefined,
  templates: readonly ProposalTemplate[] | undefined,
  workoutType: string,
): { templateId: string; step: -1 | 0 | 1; why: string } | null {
  // A session the coach changed is not its source: the plan's size decides, not a step from the source.
  const done = templates ? libraryOfLast(templates, last) : undefined;
  if (templates && !done) {
    // Changed before it was sent, or built by hand: the workout of this type nearest the work it really had, or none.
    const ladder = ladderFor(templates, workoutType);
    if (!last.runSeconds || ladder.length === 0) return null;
    return { templateId: ladder[nearestByWork(ladder, last.runSeconds)].templateId, ...stepFromLast(last, feedback) };
  }
  return { templateId: done?.templateId ?? last.sourceTemplateId ?? '', ...stepFromLast(last, feedback) };
}

/**
 * The last long run the coach gave in the 13 days before the week was a strong one (a faster part: "LONG·15K›5K@M",
 * "LONG·7K@T"); a plain one is all easy ("LONG·20K", "LNG · 21K"). Strong and plain take turns (r-long 2026-11-29:
 * 13 strong of his 29 long runs).
 */
export function lastLongWasStrong(recent: WeekProposalHistory['recentQuality'] | null | undefined, weekStart: string): boolean {
  const from = addDays(weekStart, -13);
  const last = [...(recent ?? [])]
    .filter((item) => normalizeWorkoutType(item.workoutType) === 'long' && sameDate(item.date) >= from && sameDate(item.date) < weekStart)
    .sort((a, b) => sameDate(a.date).localeCompare(sameDate(b.date)))
    .pop();
  // Any part faster than plain easy ("@M", "@T", "@E-15s"); "@E" alone is the plain long run.
  return last != null && [...(last.code ?? '').matchAll(/@([A-Za-z0-9]+(?:[-+]\d+s?)?)/g)].some((match) => match[1].toUpperCase() !== 'E');
}

/**
 * No quality session under 12 minutes of work (the coach's rule, r-floor 2026-11-29): at a low volume one real
 * session instead of two tiny ones. Repetitions, strides and hills are short by nature (8×200 is 5 minutes, 6×10s
 * hill sprints less) and stay out.
 */
export const QUALITY_FLOOR_SECONDS = 12 * 60;
const FLOOR_FREE_TYPES = new Set(['repetitions', 'strides', 'hills']);

/** Variety (the coach, 2026-12-11): the types and structures done in this many weeks before the week are looked at. */
export const VARIETY_WEEKS = 3;

/** How many of the last 3 weeks hold a done session of the type. */
export function weeksDone(recent: WeekProposalHistory['recentQuality'], workoutType: string, weekStart: string): number {
  const start = Date.parse(weekStart);
  const weeks = new Set<number>();
  for (const item of recent) {
    if (!item.executed || normalizeWorkoutType(item.workoutType) !== workoutType) continue;
    const back = Math.floor((start - Date.parse(item.date.slice(0, 10))) / (7 * 86_400_000));
    if (back >= 0 && back < VARIETY_WEEKS) weeks.add(back);
  }
  return weeks.size;
}

/**
 * The paces a session's work runs at, easy and effort words left out ("TMPO·3×(3K@10K-5s+3m@E)" → "10K"): two
 * sessions of one week never run at the very same paces. A session by feel or at easy pace has none.
 */
export function workPaces(code: string | null | undefined): string {
  const found = new Set<string>();
  for (const match of (code ?? '').matchAll(/@(5K|10K|15K|HM|M|T|I|R)(?![A-Za-z0-9])/gi)) found.add(match[1].toUpperCase());
  return [...found].sort().join(',');
}

function ladderPick(input: LadderInput): { template: ProposalTemplate; why: string; options: string[]; floored?: boolean } | null {
  const all = ladderFor(input.templates, input.workoutType);
  // The goal race's pace first: its own ladder when the type has 2+ workouts at it.
  const atRacePace = input.racePace ? all.filter((template) => codeRacePace(template.code) === input.racePace) : [];
  // Long hills only by the coach's own choice (r-hills).
  const ladder = (atRacePace.length >= 2 ? atRacePace : all).filter(proposalMayGive);
  if (ladder.length === 0) return null;
  const basis = input.cap ?? { weeklyMinutes: weeklyMinutes(input.weeklyKm) };
  const last = [...input.recent].reverse().find((item) => normalizeWorkoutType(item.workoutType) === input.workoutType);
  const done = last ? libraryOfLast(all, last) : undefined;
  // The coach changed the last one before sending it and no Library workout has its code.
  const changed = last?.sourceTemplateId != null && !done;
  // Built by hand, not from the Library (and no Library workout has its code): the coach's own session.
  const handBuilt = last != null && last.sourceTemplateId == null && !done;
  let at = done ? ladder.findIndex((template) => template.templateId === done.templateId) : -1;
  // The last one is off the race-pace ladder: the step nearest its work.
  if (done && at < 0 && ladder !== all) at = nearestByWork(ladder, workSeconds(done));
  // Changed or built by hand: the step nearest the work it really had; without that, start again from the level.
  if ((changed || handBuilt) && last?.runSeconds) at = nearestByWork(ladder, last.runSeconds);
  const rank = (template: ProposalTemplate) => LEVELS.indexOf(templateLevel(template, basis));
  const own = input.level ? LEVELS.indexOf(input.level) : -1;
  // Never above the cap: the highest step whose work fits it (the lowest step when none does).
  const top = Math.max(0, ladder.reduce((last, template, index) => (capShare(template, basis) <= 1 ? index : last), -1));
  const atLevel = own >= 0 ? ladder.findIndex((template) => rank(template) >= own) : -1;
  let index = atLevel >= 0 ? Math.min(atLevel, top) : Math.min(top, Math.floor((ladder.length - 1) / 3));
  // A step up that the level, the cap or the end of the ladder holds on the same workout.
  let held = false;
  let why = changed
    ? t('The last one was changed before it was sent: starting again from the level')
    : atLevel >= 0 && input.level
      ? t('First time in 6 weeks: the first {level} step', { level: levelLabel(input.level) })
      : t('First time in 6 weeks: a low step');
  if (last && at >= 0) {
    const fromLast = stepFromLast(last, input.feedback);
    // The session the coach gave himself is the floor: not run is no reason to go under it (his answer, 2026-12-12).
    // One far above the cap still comes down into it.
    // (Not `held`: that one is a step up stopped on a workout the athlete ran, which gets another structure.)
    const keptSize = fromLast.step < 0 && !last.executed && !last.fromProposal && at <= top;
    const step = keptSize ? 0 : fromLast.step;
    const stepWhy = keptSize ? t('Same step: the last one was not run, and it is the size you gave') : fromLast.why;
    index = at + step;
    why = handBuilt ? `${t('From your own session: the step nearest its work')} · ${stepWhy}` : stepWhy;
    // A step up stays within one level above the athlete's.
    if (step > 0 && own >= 0 && index < ladder.length && rank(ladder[index]) > own + 1) {
      index = at;
      held = true;
      why = t('Same step: the top for the {level} level', { level: levelLabel(input.level!) });
    }
    // …and within 30% more work than the last one really had: a bigger jump waits on the same step, until that
    // step was run twice in a row (a ladder with a wide gap would otherwise never be climbed). Not `held`: the same
    // workout again is the point here, another structure would never make it "twice in a row". Only a step the cap
    // would let through waits: one above the cap is never climbed, so there the cap holds it and variety answers.
    const lastWork = last.runSeconds != null && last.runSeconds > 0 ? last.runSeconds : workSeconds(ladder[at]);
    if (step > 0 && index === at + 1 && index < ladder.length && index <= top && workSeconds(ladder[index]) > lastWork * (1 + RISE_MAX_SHARE) && !ranTwice(input.recent, input.workoutType)) {
      index = at;
      why = t('Same step: the next one is over {percent}% more work than the last one', { percent: Math.round(RISE_MAX_SHARE * 100) });
    }
    if (step > 0 && at === ladder.length - 1) held = true;
    // …and within the cap for this type, a step down too: the last one may have been far above it (Chen 2026-12-02,
    // 14 km not run). The same step stays: the athlete ran that size, it is their own.
    if (index > top && step !== 0) {
      const minutes = Math.round(typeCapSeconds(input.workoutType, basis) / 60);
      why = step > 0 && at <= top
        ? t('Same step: at the cap for this type ({minutes}m of work)', { minutes })
        : t('At the cap for this type ({minutes}m of work)', { minutes });
      index = step > 0 ? Math.min(at, top) : top;
      if (step > 0 && at <= top) held = true;
    }
  }
  if (input.lighter) {
    index -= 1;
    why = `${why} · ${input.lighterCause ? t('one step down: {cause}', { cause: input.lighterCause }) : t('lighter week')}`;
  }
  let final = Math.max(0, Math.min(ladder.length - 1, index));
  // The floor: a step under 12 minutes of work goes up to the smallest one at 12 or more (when the ladder has one).
  const floored = !input.noFloor && !FLOOR_FREE_TYPES.has(input.workoutType) && workSeconds(ladder[final]) < QUALITY_FLOOR_SECONDS;
  let raised = false;
  if (floored) {
    const up = ladder.reduce((best, template, at) => (workSeconds(template) >= QUALITY_FLOOR_SECONDS && (best < 0 || workSeconds(template) < workSeconds(ladder[best])) ? at : best), -1);
    if (up >= 0) {
      final = up;
      raised = true;
      why = `${why} · ${t('raised to {minutes}m of work: no quality session under 12 minutes', { minutes: Math.round(workSeconds(ladder[up]) / 60) })}`;
    }
  }
  // Held on the workout they ran last time: another structure instead of the same one again, between the step
  // below and the cap, nearest the last one's work and not one done in the last 3 weeks.
  if (held && !input.lighter && !raised && done && input.weekStart && ladder[final].templateId === done.templateId) {
    const from = addDays(input.weekStart, -7 * VARIETY_WEEKS);
    const doneLately = new Set(input.recent
      .filter((item) => item.executed && sameDate(item.date) >= from && sameDate(item.date) < input.weekStart! && normalizeWorkoutType(item.workoutType) === input.workoutType)
      .map((item) => libraryOfLast(all, item)?.templateId)
      .filter(Boolean));
    const least = workSeconds(ladder[Math.max(0, final - 1)]);
    const size = workSeconds(done);
    const other = ladder
      .map((template, at) => ({ template, at }))
      .filter(({ template, at }) => at !== final && at <= top && !doneLately.has(template.templateId) && workSeconds(template) >= least
        && !(own >= 0 && rank(template) > own + 1)
        && (FLOOR_FREE_TYPES.has(input.workoutType) || input.noFloor || workSeconds(template) >= QUALITY_FLOOR_SECONDS))
      .sort((a, b) => Math.abs(workSeconds(a.template) - size) - Math.abs(workSeconds(b.template) - size) || b.at - a.at)[0];
    if (other) {
      final = other.at;
      why = `${why} · ${t('another structure, not the same workout again')}`;
    }
  }
  // Sharing never takes the athlete below the last one of the type they ran, or the step below their pick if lower.
  const floor = raised ? workSeconds(ladder[final]) : Math.min(workSeconds(ladder[Math.max(0, final - 1)]), done ? workSeconds(done) : Infinity);
  const options = shareOptions(ladder[final], ladder, floor, workSeconds);
  // Raised above what the week holds for this type: the week keeps this one session only.
  return { ...withShared({ template: ladder[final], why }, options, input.workoutType, input.shared), ...(raised && capShare(ladder[final], basis) > 1 ? { floored: true } : {}) };
}

export function pickOnLadder(input: LadderInput): ProposalTemplate | null {
  return ladderPick(input)?.template ?? null;
}

type PainReport = { date: string; level: number | null; regions: string[] };

/** "21.10" */
function shortDate(iso: string): string {
  const [, month, day] = iso.slice(0, 10).split('-');
  return `${Number(day)}.${Number(month)}`;
}

function painText(report: PainReport): string {
  const where = report.regions.map(regionLabel).join(', ');
  return where
    ? t('pain reported on {date} ({where})', { date: shortDate(report.date), where })
    : t('pain reported on {date}', { date: shortDate(report.date) });
}

/**
 * Whether reported pain changes the week. It does when the latest feedback reports pain, when any report is level 2+
 * or when there are 2+ pain days. A single mild report followed by pain-free runs is a note only.
 * An older server without the feedback list: any pain day counts, as before.
 */
export function painEffect(history: WeekProposalHistory | undefined): { counts: boolean; report: PainReport } | null {
  const feedback = history?.recentFeedback;
  if (!feedback) {
    const dates = history?.painDates ?? [];
    return dates.length > 0 ? { counts: true, report: { date: dates[dates.length - 1], level: null, regions: [] } } : null;
  }
  const pains = feedback.filter((item) => item.pain);
  if (pains.length === 0) return null;
  const latest = pains[pains.length - 1];
  const counts = feedback[feedback.length - 1].pain
    || pains.some((item) => (item.painLevel ?? 0) >= 2)
    || new Set(pains.map((item) => item.date)).size >= 2;
  return { counts, report: { date: latest.date, level: latest.painLevel ?? null, regions: latest.painRegions ?? [] } };
}

/**
 * The past sessions as the ladder reads them. A coach's own session is often saved without a type: its Library
 * workout's type, else its code's prefix, else its name. The score is 0–100 (an older server sent 0–1).
 */
export function readableHistory(history: WeekProposalHistory | undefined, templates: readonly ProposalTemplate[]): WeekProposalHistory | undefined {
  if (!history) return history;
  const typeOf = new Map(templates.map((template) => [template.templateId, normalizeWorkoutType(template.workoutType)]));
  const resolve = (item: WeekProposalHistory['recentQuality'][number]) => {
    const own = normalizeWorkoutType(item.workoutType);
    if (own && own !== 'other') return own;
    return (item.sourceTemplateId ? typeOf.get(item.sourceTemplateId) : '') || codeTypeOf(item.code) || inferWorkoutTypeFromName(item.name) || own;
  };
  return {
    ...history,
    recentQuality: history.recentQuality.map((item) => ({
      ...item,
      workoutType: resolve(item),
      score: item.score != null && item.score <= 1 ? Math.round(item.score * 100) : item.score,
    })),
  };
}

/** The coach's own type needs this many sessions in the history before it leads the order. */
const FAVOURITE_MIN = 2;

/**
 * The coach's most given type leads, then the goal race's order, so a week mixes the two (e.g. intervals as the coach
 * gives them + tempo for a half). Of the goal race's types, one done in the 7 days before the week goes after the
 * others; the coach's own type stays first, since the coach gives it week after week. Variety (2026-12-11): a type
 * done in each of the last 3 weeks goes after all the others, the coach's own type too.
 */
export function typeOrder(types: readonly string[], recent: WeekProposalHistory['recentQuality'], weekStart: string): string[] {
  const counts = new Map<string, number>();
  // The coach's favourite is what the coach gave, not what the proposal gave and the coach approved.
  for (const item of recent) {
    const type = normalizeWorkoutType(item.workoutType);
    if (QUALITY_TYPES.has(type) && !item.fromProposal) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  const favourite = [...counts.entries()]
    .filter(([, count]) => count >= FAVOURITE_MIN)
    .sort((a, b) => b[1] - a[1] || rankIn(types, a[0]) - rankIn(types, b[0]))[0]?.[0];
  const mixed = favourite && types.length > 0 ? [favourite, ...types.filter((type) => type !== favourite)] : [...types];
  const from = addDays(weekStart, -7);
  const lastWeek = new Set(recent
    .filter((item) => item.date.slice(0, 10) >= from && item.date.slice(0, 10) < weekStart)
    .map((item) => normalizeWorkoutType(item.workoutType)));
  const late = (type: string) => Number(type !== favourite && lastWeek.has(type));
  const worn = (type: string) => Number(weeksDone(recent, type, weekStart) >= VARIETY_WEEKS);
  return [...mixed].sort((a, b) => worn(a) - worn(b) || late(a) - late(b) || mixed.indexOf(a) - mixed.indexOf(b));
}

function rankIn(types: readonly string[], type: string): number {
  const index = types.indexOf(type);
  return index < 0 ? types.length : index;
}

/** Free days for quality: not the long run's day or a day next to it, not next to another quality, not just before a race. */
export function qualityDates(input: {
  free: readonly string[];
  longDate: string | null;
  hardDates: ReadonlySet<string>;
  raceDates: readonly string[];
  count: number;
  /** Days kept clear of quality before a race; RACE_CLEAR_DAYS when not given. */
  clearDays?: (race: string) => number;
}): string[] {
  const picked: string[] = [];
  const blocked = (date: string) => {
    const near = [addDays(date, -1), date, addDays(date, 1)];
    if (input.longDate && near.includes(input.longDate)) return true;
    if (near.some((item) => input.hardDates.has(item) || picked.includes(item))) return true;
    return input.raceDates.some((race) => date <= race && addDays(date, input.clearDays?.(race) ?? RACE_CLEAR_DAYS) >= race);
  };
  const ordered = [...input.free].sort((a, b) => QUALITY_DAY_ORDER.indexOf(dayIndex(a)) - QUALITY_DAY_ORDER.indexOf(dayIndex(b)) || a.localeCompare(b));
  for (const date of ordered) {
    if (picked.length >= input.count) break;
    if (QUALITY_DAY_ORDER.includes(dayIndex(date)) && !blocked(date)) picked.push(date);
  }
  if (picked.length >= input.count) return picked.sort();
  // The favourite day can shut out the only pair that fits (Tuesday when just Monday and Wednesday are both free):
  // look for the largest set of days that keeps the same rules, the most preferred days first.
  const greedy = [...picked];
  picked.length = 0;
  const open = ordered.filter((date) => QUALITY_DAY_ORDER.includes(dayIndex(date)) && !blocked(date));
  const rank = (dates: readonly string[]) => dates.reduce((sum, date) => sum + QUALITY_DAY_ORDER.indexOf(dayIndex(date)), 0);
  let best = greedy;
  const search = (from: number, chosen: string[]) => {
    if (chosen.length > best.length || (chosen.length === best.length && chosen.length > 0 && rank(chosen) < rank(best))) best = [...chosen];
    if (chosen.length >= input.count) return;
    for (let index = from; index < open.length; index++) {
      const date = open[index];
      if (chosen.some((item) => Math.abs(Date.parse(item) - Date.parse(date)) <= 86_400_000)) continue;
      search(index + 1, [...chosen, date]);
    }
  };
  search(0, []);
  return [...best].sort();
}

/** The race pace a sharpener runs at for a race of this length. */
export function sharpenerAnchor(distanceKm: number | null | undefined): string {
  if (!distanceKm) return '10K';
  return distanceKm <= 6 ? '5K' : distanceKm <= 15 ? '10K' : distanceKm <= 30 ? 'HM' : 'M';
}

/**
 * ח2: the race week's one short session at race pace, 3 (else 4, else 2) days before the race, on a free day
 * away from the coach's own sessions. The 3-day quality rule does not apply: it is short and keeps the legs sharp.
 */
export function sharpenerPick(input: {
  templates: readonly ProposalTemplate[];
  raceDate: string;
  distanceKm: number | null | undefined;
  free: readonly string[];
  hardDates: ReadonlySet<string>;
}): { date: string; template: ProposalTemplate; daysBefore: number } | null {
  const anchor = sharpenerAnchor(input.distanceKm);
  const template = input.templates.find((item) => item.sharpener === anchor);
  if (!template) return null;
  for (const daysBefore of SHARPENER_DAYS) {
    const date = addDays(input.raceDate, -daysBefore);
    const near = [addDays(date, -1), date, addDays(date, 1)].filter((item) => item !== input.raceDate);
    if (input.free.includes(date) && !near.some((item) => input.hardDates.has(item))) return { date, template, daysBefore };
  }
  return null;
}

/** Out of run/walk: this many done sessions with 30 minutes of running without a walk. */
const RUNWALK_DONE_SECONDS = 30 * 60;
const RUNWALK_DONE_SESSIONS = 2;
/** The sessions that place an athlete on the ladder by their own running: the last few done ones. */
const RUNWALK_PLACE_SESSIONS = 3;

type RecentSession = WeekProposalHistory['recentQuality'][number];
const passedSession = (item: RecentSession) => item.executed && (item.score == null || item.score >= LADDER_SAME_SCORE);

/** The longest running without a walk of the athlete's last done sessions (any type), in seconds; 0 when unknown. */
function doneRunSeconds(recent: readonly RecentSession[]): number {
  return recent
    .filter((item) => passedSession(item) && (item.longestRunSeconds ?? 0) > 0)
    .slice(-RUNWALK_PLACE_SESSIONS)
    .reduce((best, item) => Math.max(best, item.longestRunSeconds ?? 0), 0);
}

/**
 * A run/walk athlete: ran a run/walk workout the coach gave in the last 6 weeks, and has not yet run 30 minutes
 * without a walk in two done sessions (then the regular proposal takes over). `done`: the coach marked the ladder
 * as finished.
 */
export function isRunwalkAthlete(history: WeekProposalHistory | undefined, done = false): boolean {
  // The coach decided the athlete finished the run/walk ladder: a runner, whatever the recent sessions say.
  if (done) return false;
  const recent = history?.recentQuality ?? [];
  if (!recent.some((item) => normalizeWorkoutType(item.workoutType) === RUNWALK)) return false;
  const nonStop = recent.filter((item) => passedSession(item) && (item.longestRunSeconds ?? 0) >= RUNWALK_DONE_SECONDS).length;
  return nonStop < RUNWALK_DONE_SESSIONS;
}

/**
 * ח4: the run/walk athlete's weekly session, one step a week up an ordered ladder (more running each step).
 * Run last week → the next step; not run, under 70% or a lighter week → the same step. The athlete's own running
 * places them too: a session the coach built (not on the ladder) with 22 minutes without a walk puts them on the
 * highest step that runs no longer than that, and the step above it is proposed. Nothing known → the first step.
 */
export function runwalkPick(input: { templates: readonly ProposalTemplate[]; recent: WeekProposalHistory['recentQuality']; lighter: boolean }): { template: ProposalTemplate; why: string } | null {
  const ladder = input.templates.filter((item) => item.runwalkStep != null).sort((a, b) => a.runwalkStep! - b.runwalkStep!);
  if (ladder.length === 0) return null;
  const last = [...input.recent].reverse().find((item) => normalizeWorkoutType(item.workoutType) === RUNWALK);
  const at = last
    ? ladder.findIndex((item) => item.templateId === last.sourceTemplateId || (item.code.trim() !== '' && item.code.trim() === (last.code ?? '').trim()))
    : -1;
  const ran = doneRunSeconds(input.recent);
  const byRun = ran > 0 ? ladder.reduce((found, item, index) => ((item.longestRunSeconds ?? Infinity) <= ran ? index : found), -1) : -1;
  if (byRun >= 0 && byRun > at) {
    const minutes = Math.round(ran / 60);
    // A lighter week, or the latest session not run (or under 70%): the step of what was run, not above it.
    const latest = input.recent[input.recent.length - 1];
    if (input.lighter || (latest && !passedSession(latest))) return { template: ladder[byRun], why: t('Run/walk ladder: the step of the {minutes} minutes run without a walk', { minutes }) };
    const next = Math.min(ladder.length - 1, byRun + 1);
    return {
      template: ladder[next],
      why: next > byRun ? t('Run/walk ladder: one step above the {minutes} minutes run without a walk', { minutes }) : t('Run/walk ladder: the top step'),
    };
  }
  if (!last || at < 0) return { template: ladder[0], why: t('Run/walk ladder: the first step') };
  const passed = passedSession(last);
  if (!passed || input.lighter) {
    return { template: ladder[at], why: !last.executed ? t('Run/walk ladder: the same step, the last one was not run') : t('Run/walk ladder: the same step') };
  }
  const next = Math.min(ladder.length - 1, at + 1);
  return { template: ladder[next], why: next > at ? t('Run/walk ladder: one step up') : t('Run/walk ladder: the top step') };
}

/** Run/walk sessions a week, by minutes, with no long run and no tempo (the coach's rule, r-runwalk 2026-11-29). */
export const RUNWALK_WEEK_SESSIONS = 3;

/**
 * The run/walk week: three sessions as the coach gives them (Chen and Idan, 8.11). The week opens on the step below
 * the week's step, then the week's step twice; on the first step all three are the first step.
 */
export function runwalkWeek(input: Parameters<typeof runwalkPick>[0], count = RUNWALK_WEEK_SESSIONS): Array<{ template: ProposalTemplate; why: string }> {
  const main = runwalkPick(input);
  if (!main || count <= 0) return [];
  if (count === 1) return [main];
  const ladder = input.templates.filter((item) => item.runwalkStep != null).sort((a, b) => a.runwalkStep! - b.runwalkStep!);
  const at = ladder.indexOf(main.template);
  const lead = at > 0 ? { template: ladder[at - 1], why: t('Run/walk ladder: the step below, to open the week') } : main;
  return [lead, ...Array.from({ length: count - 1 }, () => main)];
}

function reasonText(input: { phase: ProposalPhase; history: WeekProposalHistory | undefined; volumeKm: number; averageKm: number | null; deload: boolean; droppedKm?: number }): string {
  const race = input.history?.nextRace;
  const parts: string[] = [];
  if (race && input.phase !== 'maintenance') {
    parts.push(race.weeksOut <= 0
      ? t('Race this week')
      : t('{weeks} weeks to {race}', { weeks: race.weeksOut, race: race.title || t('the race') }));
  }
  const dropped = input.droppedKm ?? 0;
  parts.push(dropped > 0
    ? t('{km} km of the {target} the recent weeks give', { km: input.volumeKm - dropped, target: input.volumeKm })
    : input.averageKm != null
      ? t('{km} km (strongest of the last 3 weeks {avg})', { km: input.volumeKm, avg: input.averageKm })
      : t('{km} km', { km: input.volumeKm }));
  if (input.deload) parts.push(t('Lighter week after 3 building weeks'));
  return parts.join(' · ');
}

function whyLinesFor(input: {
  phase: ProposalPhase;
  history: WeekProposalHistory | undefined;
  volumeKm: number;
  averageKm: number | null;
  deload: boolean;
  longKm: number | undefined;
  qualityCount: number;
  mode: ProposalMode;
  runwalk?: boolean;
  afterRace?: 'short' | 'long';
  /** Km of the week's volume that fit nowhere: the volume line says what the week really holds. */
  droppedKm?: number;
}): string[] {
  const lines: string[] = [];
  const race = input.history?.nextRace;
  lines.push(race && input.phase !== 'maintenance'
    ? (race.weeksOut <= 0
      ? t('{phase}: the race is this week', { phase: phaseLabel(input.phase) })
      : t('{phase}: {weeks} weeks to {race}', { phase: phaseLabel(input.phase), weeks: race.weeksOut, race: race.title || t('the race') }))
    : race && !isGoalRace(race)
      ? t('{phase}: {race} is a C race, run through without a taper', { phase: phaseLabel(input.phase), race: race.title || t('the race') })
      : t('{phase}: no race ahead', { phase: phaseLabel(input.phase) }));
  if (input.runwalk) {
    lines.push(t('Run/walk athlete: three run/walk sessions by minutes, no long run, tempo or easy runs'));
    return lines;
  }
  const dropped = input.droppedKm ?? 0;
  lines.push(dropped > 0
    ? t('{km} km: the recent weeks give {target} km, and {dropped} km do not fit the free days', { km: input.volumeKm - dropped, target: input.volumeKm, dropped })
    : input.averageKm != null
      ? t('{km} km: the strongest of the last 3 weeks was {avg} km', { km: input.volumeKm, avg: input.averageKm })
      : t('{km} km: your weekly target', { km: input.volumeKm }));
  if (input.deload) lines.push(t('Lighter week after 3 building weeks'));
  if (input.afterRace === 'long') lines.push(t('The week after a long race: one light quality session and a plain long run'));
  if (input.afterRace === 'short') lines.push(t('The week after a short race: light speed'));
  if (input.mode === 'light') lines.push(t('You chose a light week'));
  const lastLong = input.history?.lastLongKm;
  if (input.longKm != null && lastLong != null && lastLong > 0) {
    lines.push(t('Long run {km} km: the last one was {last} km', { km: input.longKm, last: Math.round(lastLong) }));
  }
  lines.push(input.mode === 'no_quality'
    ? t('No quality this week, as you chose')
    : input.qualityCount === 1
      ? t('One quality session')
      : t('{count} quality sessions', { count: input.qualityCount }));
  return lines;
}

/** The current quality sessions as locks: the coach's earlier changes, or the proposal frozen as shown. */
export function frozenQuality(locks: AthleteLocks | undefined, shown: readonly AutofillSuggestion[]): QualityLock[] {
  if (locks?.quality) return locks.quality;
  return shown
    .filter((item) => item.kind === 'quality' && item.templateId)
    .map((item) => ({ date: item.date, templateId: item.templateId!, locked: false, why: item.why, custom: item.custom }));
}

/**
 * Changing one quality session (another Library workout, another day, or null to delete it): the others stay as
 * they are and the easy runs rebalance around them. A deleted day stays empty.
 */
export function editQualityLock(
  locks: AthleteLocks,
  shown: readonly AutofillSuggestion[],
  fromDate: string,
  change: { date?: string; templateId?: string; custom?: QualityCustom } | null,
): AthleteLocks {
  const current = frozenQuality(locks, shown);
  const own = current.find((item) => item.date === fromDate);
  if (!own) return locks;
  const rest = current.filter((item) => item !== own);
  if (change == null) {
    return { ...locks, quality: rest, skipDates: locks.skipDates.includes(fromDate) ? locks.skipDates : [...locks.skipDates, fromDate] };
  }
  const date = change.date ?? fromDate;
  return {
    ...locks,
    runs: locks.runs.filter((run) => run.date !== date),
    skipDates: locks.skipDates.filter((item) => item !== date),
    // Another workout drops the builder's version; a move keeps it.
    quality: [...rest.filter((item) => item.date !== date), {
      date,
      templateId: change.templateId ?? own.templateId,
      locked: true,
      custom: change.custom ?? (change.templateId && change.templateId !== own.templateId ? undefined : own.custom),
    }]
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/**
 * עריכה of an easy or long run in the workout builder (the same editor as a quality session; owner 2026-12-05:
 * "כל הריצות פותחות את הבנאי"): the coach's version stays in the suggestion, locked with its km, until it is
 * approved. `slot` tells a morning run from the evening one of the same day.
 */
export function editRunLock(locks: AthleteLocks, shown: readonly AutofillSuggestion[], date: string, slot: AutofillSuggestion['slot'], custom: QualityCustom): AthleteLocks {
  const own = shown.find((item) => item.date === date && item.slot === slot && (item.kind === 'long' || item.kind === 'easy'));
  if (!own) return locks;
  const km = nominalWorkoutKm(custom.steps);
  const run: AutofillSuggestion = {
    ...own,
    km: km > 0 ? Math.max(1, Math.round(km)) : own.km,
    code: custom.code || custom.name || own.code,
    name: custom.name || own.name,
    custom,
    locked: true,
  };
  return { ...locks, runs: [...locks.runs.filter((item) => !(item.date === date && item.slot === own.slot)), run] };
}

function toPick(date: string, template: ProposalTemplate, why: string | undefined, locked: boolean, custom?: QualityCustom, groupOptions?: string[]): AutofillSuggestion {
  const pick: AutofillSuggestion = {
    ...(groupOptions?.length ? { groupOptions } : {}),
    id: `sg:${date}:quality:single`,
    date,
    km: Math.max(1, Math.round(template.km)),
    kind: 'quality',
    slot: 'single',
    target: { mode: 'none' },
    locked,
    code: template.code || template.name,
    workoutType: normalizeWorkoutType(template.workoutType) || template.workoutType,
    templateId: template.templateId,
    name: template.name,
    why,
  };
  if (!custom) return pick;
  // The builder's version: its own code, name and km on the board, so the easy runs rebalance around it.
  const km = nominalWorkoutKm(custom.steps);
  // A generated code saved in the tab's draft before a code fix is regenerated from its steps, so approval sends the new form.
  const live = custom.code ? liveWorkoutCode({ code: custom.code, workoutType: codeTypeOf(custom.code) || pick.workoutType, steps: custom.steps, name: custom.name }) : '';
  const fresh = live && live !== custom.code ? { ...custom, code: live } : custom;
  return { ...pick, code: fresh.code || fresh.name || pick.code, name: fresh.name || pick.name, km: km > 0 ? Math.max(1, Math.round(km)) : pick.km, custom: fresh };
}

const sameDate = (value: string) => (value || '').slice(0, 10);

/**
 * The proposed week: quality sessions on free days by the layout rules, the long run from the last one, and the
 * autofill's easy runs for the rest of the volume. A "break" week proposes nothing.
 */
/**
 * What a week holds by its free days (the days not blocked in the calendar), as the coach set it: 7 days two quality
 * sessions and the long run, 5 days two quality sessions, 3 days one. Between his rows: 6 like 7, 4 like 3, and with
 * 2 or fewer easy runs only.
 */
export function weekShape(freeDays: number): { quality: number; long: boolean } {
  if (freeDays >= 6) return { quality: 2, long: true };
  if (freeDays === 5) return { quality: 2, long: false };
  if (freeDays >= 3) return { quality: 1, long: false };
  return { quality: 0, long: false };
}

/** The week's days the athlete is not blocked on ("not available" in the calendar; a race day is not a blocked day). */
export function freeDaysOf(blockedDates: WeekAutofillAthleteContext['blockedDates'] | undefined, weekStart: string): number {
  const days = new Set(Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)));
  const away = new Set((blockedDates ?? []).filter((item) => item.reason === 'unavailable').map((item) => sameDate(item.date)).filter((date) => days.has(date)));
  return 7 - away.size;
}

export function computeWeekProposal(input: ProposalInput): AutofillResult {
  const result = buildWeekProposal(input);
  const byId = new Map(input.templates.map((template) => [template.templateId, template]));
  return withProposalCheck({
    athlete: input.athlete,
    assignments: input.assignments,
    weekStart: input.weekStart,
    // Light speed (reps up to a minute, rest as long: the week after a race) is short by nature, like repetitions.
    workOf: (id) => { const template = byId.get(id); return template && !isLightSpeed(template) ? workSeconds(template) : null; },
    specificPhase: result.proposal?.phase === phaseLabel('specific'),
  }, result);
}

function buildWeekProposal(given: ProposalInput): AutofillResult {
  const byFeel = given.athlete.qualityByFeel === true;
  const input: ProposalInput = { ...given, templates: templatesFor(given.templates, byFeel) };
  const { athlete, assignments, weekStart, today } = input;
  const mode = input.mode ?? 'normal';
  if (athlete.season?.goalKind) return ladderProposal(input, athlete.season, mode);
  const history = withWeekRace(readableHistory(athlete.history, input.templates), athlete.blockedDates, weekStart, today);
  // The approved season plan's week, when it has numbers: the week is built from it, not grown from the recent load.
  const season = athlete.season && athlete.season.plannedKm != null && athlete.season.plannedKm > 0 ? withCalendarRaces(athlete.season, athlete.blockedDates, weekStart) : null;
  const racePhase = proposalPhase(history);
  // In a season only an A race makes a race week: a B or C race keeps the plan's week and takes the slot the coach chose.
  const seasonRaceWeek = racePhase === 'race' && (history?.nextRace?.priority ?? 'A').trim().toUpperCase() === 'A';
  const phase: ProposalPhase = season ? (seasonRaceWeek ? 'race' : seasonPhase(season)) : racePhase;
  // The week after a race, without a season plan (in a plan its own week after the race decides, and a B race in the
  // middle of it changes nothing); a race or taper week ahead keeps its own rules, and so does a B or C race on the
  // way to an A race (r-recovery: no; on 22.11 he gave Aviv a plain week after his B half).
  const afterRace = season || phase === 'race' || phase === 'taper' || mode === 'no_quality' || onTheWayToARace(history)
    ? null
    : afterRaceKind(history?.lastRaceDate, history?.lastRaceDistanceKm, input.weekStart);
  const volume = season
    ? seasonVolume(season, history, mode, athlete)
    : proposalVolume({ history, targetKm: athlete.targetKm != null && athlete.targetKm > 0 ? athlete.targetKm : null, phase, mode });
  const review: string[] = [];
  const notes: string[] = [];
  if (season && athlete.targetKm != null && athlete.targetKm > 0 && Math.abs(athlete.targetKm - season.plannedKm!) > TARGET_VS_SEASON_SHARE * season.plannedKm!) {
    review.push(t('The weekly target ({target} km) differs from the season plan ({km} km)', { target: athlete.targetKm, km: season.plannedKm }));
  }
  const strongestRecent = strongest(history?.recentWeeksKm ?? []);
  // A season week rises at most 30% above the strongest of the last 3 weeks; a number the coach typed for this very week stays.
  const typedTarget = athlete.targetKm != null && athlete.targetKm > 0 && !athlete.targetIsCarried && !athlete.targetFromSeason;
  const riseCapKm = strongestRecent != null ? Math.round(strongestRecent * (1 + RISE_MAX_SHARE)) : null;
  if (season && !typedTarget && riseCapKm != null && volume.km != null && volume.km > riseCapKm) {
    notes.push(t("A week of {km} km instead of the plan's {plan} km: at most {percent}% above the strongest of the last 3 weeks ({recent} km)", { km: riseCapKm, plan: volume.km, percent: Math.round(RISE_MAX_SHARE * 100), recent: Math.round(strongestRecent!) }));
    volume.km = riseCapKm;
  } else if (season && strongestRecent != null && season.plannedKm! > strongestRecent * (1 + SEASON_VOLUME_JUMP_SHARE)) {
    notes.push(t('The season plan gives {km} km this week; the strongest of the last 3 weeks was {recent} km', { km: Math.round(season.plannedKm!), recent: Math.round(strongestRecent) }));
  }
  const pain = painEffect(history);
  if (pain?.counts) review.push(painText(pain.report));
  else if (pain) notes.push(t('Mild {pain}, pain-free runs since: no change', { pain: painText(pain.report) }));
  const hardRuns = hardRatedRuns(history, weekStart);
  const tired = tiredTwoWeeks(history, weekStart);
  const tiredCause = t('easy runs rated {rpe} of 10 or more two weeks in a row', { rpe: HARD_RUN_RPE });
  if (tired) notes.push(t('Runs outside the quality days were rated {rpe} of 10 or more two weeks in a row: the first quality session is one step down. Worth checking the easy pace.', { rpe: HARD_RUN_RPE }));
  else if (hardRuns >= HARD_RUNS_A_WEEK) notes.push(t('{count} runs outside the quality days were rated {rpe} of 10 or more last week', { count: hardRuns, rpe: HARD_RUN_RPE }));
  const noRuns = !history || (average(history.recentWeeksKm) == null && history.lastLongKm == null);
  if (noRuns) review.push(t('No runs in the last 3 weeks'));
  // Nothing to grow from: a careful first week, never the coach's full target split over two days.
  if (noRuns && !season && volume.km != null && volume.km > NO_HISTORY_MAX_KM) {
    notes.push(t('No runs to read: a first week of {km} km instead of {target} km', { km: NO_HISTORY_MAX_KM, target: volume.km }));
    volume.km = NO_HISTORY_MAX_KM;
  }
  const runCaps = noRuns && !season ? noHistoryRunCaps(athlete.easyTarget.easySlowPaceSeconds) : undefined;
  const seasonInfo = season ? { weekNumber: season.weekNumber, totalWeeks: season.totalWeeks, raceName: season.raceName, plannedKm: season.plannedKm } : null;
  const sessions: SeasonSession[] = season ? seasonSessions(season) : [];

  const plain = computeWeekAutofill(input);
  if (volume.km == null) {
    const reason = t('No weekly target and no recent runs');
    return { ...plain, proposal: { phase: phaseLabel(phase), reason, mode, volumeKm: 0, review, notes, whyLines: [reason] } };
  }
  const info = (longKm?: number, qualityCount = 0, droppedKm = 0, placedSessions: readonly SeasonSession[] = sessions) => ({
    phase: phaseLabel(phase),
    reason: season
      ? t('Season plan: {race} · week {n} of {total} · {km} km', { race: season.noRace ? t('training block with no race') : season.raceName || t('the race'), n: season.weekNumber, total: season.totalWeeks, km: volume.km })
      : reasonText({ phase, history, volumeKm: volume.km!, averageKm: volume.averageKm, deload: volume.deload, droppedKm }),
    mode,
    volumeKm: mode === 'break' ? 0 : volume.km! - droppedKm,
    review,
    notes,
    season: seasonInfo,
    whyLines: mode === 'break'
      ? [t('A break week: nothing is proposed')]
      : season
        ? seasonWhyLines({ season, phaseLabel: phaseLabel(phase), volumeKm: volume.km!, longKm, sessions: placedSessions, mode, droppedKm })
        : whyLinesFor({ phase, history, volumeKm: volume.km!, averageKm: volume.averageKm, deload: volume.deload, longKm, qualityCount, mode, droppedKm, afterRace: afterRace ?? undefined }),
  });
  if (mode === 'break') {
    return { ...plain, targetKm: plain.targetKm, status: 'no_gap', suggestions: [], suggestedKm: 0, gapKm: 0, extension: null, proposal: info() };
  }

  const days = new Set(Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)));
  const live = assignments.filter((item) => isLiveAssignment(item) && days.has(sameDate(item.scheduledDate)));
  const coachQuality = live.filter((item) => !isAutofillOrigin(item) && (QUALITY_TYPES.has(normalizeWorkoutType(item.workoutType)) || normalizeWorkoutType(item.workoutType) === RUNWALK));
  const rejected = new Set(input.rejectedDates ?? []);
  const skip = new Set(input.locks?.skipDates ?? []);
  // The key sessions are placed as if nothing was rejected: a rejected day drops its session, it never moves it to
  // another day (QA 2026-11-21: "דחיית ההצעה" seemed to do nothing, the session came back one day earlier).
  const free = eligibleDates({ athlete, assignments, weekStart, today, ignore: new Set(input.removableIds ? Array.from(input.removableIds) : []) })
    .filter((date) => !skip.has(date) && !(input.locks?.runs ?? []).some((run) => run.date === date));
  const liveLong = live.some((item) => (item.workoutType ?? '').toLowerCase() === 'long');
  const hasLong = liveLong || (input.locks?.runs ?? []).some((run) => run.kind === 'long');
  // The race is the key session of its week: no long run, and none on a day too close to any race.
  const raceIsLong = Boolean(season && phase !== 'race' && (season.races ?? []).some((race) => race.replacesLong));
  // Days blocked in the calendar shrink the week: fewer free days hold fewer hard sessions.
  const freeDays = freeDaysOf(athlete.blockedDates, weekStart);
  const shape = weekShape(freeDays);
  const raceNoLong = phase === 'race' || raceIsLong;
  const placedLong = liveLong || raceNoLong || !shape.long ? null : pickLongDate(free, athlete);
  // A rejected long run: no long run this week, not one on another day.
  const longRejected = !hasLong && placedLong != null && rejected.has(placedLong);
  const noLong = raceNoLong || !shape.long || longRejected;
  // The sessions keep the places they had around the long run's day, rejected or not.
  const longDate = placedLong;
  if (!hasLong && raceIsLong) notes.push(t("No long run this week: the race takes its place, as the season plan says"));
  else if (!hasLong && raceNoLong) notes.push(t('No long run this week: the race is the key session'));
  else if (!hasLong && !longDate && !noLong && free.some((date) => [5, 6].includes(dayIndex(date)))) notes.push(t('No long run this week: a race is too close'));
  if (freeDays <= 5 && mode !== 'no_quality' && !isRunwalkAthlete(history, athlete.runwalkDone)) {
    notes.push(freeDays <= 2
      ? t('Only {n} free days this week: easy runs only', { n: freeDays })
      : freeDays <= 4
        ? t('Only {n} free days this week: one quality session, no long run', { n: freeDays })
        : t('Only {n} free days this week: two quality sessions, no long run', { n: freeDays }));
  }
  const raceDates = Array.from(raceDatesOf(athlete));
  // A season week is as light as the plan made it: the taper and the lighter weeks are already in its numbers.
  // A reduction week is not a lighter one: its volume is cut and nothing else (the sessions and the long run keep their size).
  const lighter = season ? (season.recovering || mode === 'light' || review.length > 0) : (phase === 'taper' || mode === 'light' || review.length > 0);
  // The real reason the week is lighter, never just "a lighter week".
  const lighterCause = pain?.counts ? painText(pain.report)
    : noRuns ? t('no runs in the last 3 weeks')
      : mode === 'light' ? t('a light week, as you chose')
        : volume.deload ? t('a lighter week after 3 building weeks')
          : phase === 'taper' ? t('taper before the race') : undefined;

  // A race this week that does not make it a race week (a B or C race) takes one quality session's place.
  const sideRace = phase !== 'race' && raceDates.some((date) => days.has(date));
  if (sideRace && !season && mode !== 'no_quality') notes.push(t('A B or C race this week: it keeps the week and takes one quality session\'s place'));
  const smallRaceDates = new Set((athlete.blockedDates ?? [])
    .filter((item) => item.reason === 'race' && ['B', 'C'].includes((item.racePriority ?? '').trim().toUpperCase()))
    .map((item) => sameDate(item.date)));
  // A run/walk athlete gets three run/walk sessions a week instead of quality (r-runwalk).
  const runwalk = isRunwalkAthlete(history, athlete.runwalkDone);
  const wanted = mode === 'no_quality' ? 0 : Math.max(0, Math.min(runwalk ? RUNWALK_WEEK_SESSIONS : shape.quality, runwalk ? (phase === 'race' ? 0 : RUNWALK_WEEK_SESSIONS) : season ? (phase === 'race' ? 0 : sessions.length) : Math.min(afterRace === 'long' ? 1 : 2, qualityCountFor(phase, ownQualityCount(history?.recentQuality, input.weekStart), maintenanceQuality(history?.lastRaceDate, input.weekStart, lighter, history?.lastRaceDistanceKm)))) - coachQuality.length - (sideRace && !runwalk && !season ? 1 : 0));
  // The caps measure work time against the athlete's week, with their own factor learned from the coach's sessions.
  const minutes = weeklyMinutes(volume.averageKm, athlete.easyTarget.easySlowPaceSeconds);
  const cap: CapBasis = { weeklyMinutes: minutes, factor: learnedCapFactor(history?.recentQuality ?? [], input.templates, minutes).factor };
  const picks: AutofillSuggestion[] = [];
  // The paces of the week's sessions so far (the coach's own and the picks): the next pick runs at another pace.
  const weekPaces = () => new Set([...coachQuality.map((item) => workPaces(item.code)), ...picks.map((item) => workPaces(item.code))].filter(Boolean));
  const otherPaceWhy = t("another pace than the week's other session");
  const awayDates = new Set((athlete.blockedDates ?? []).filter((item) => item.reason === 'unavailable').map((item) => sameDate(item.date)));
  // The season plan's sessions that were really placed this week (all of them until the placing says otherwise).
  let placedSeason: SeasonSession[] = [...sessions];
  const lockedQuality = mode === 'no_quality' ? undefined : input.locks?.quality;
  if (lockedQuality) {
    // The coach changed a quality session: exactly these stay, as kept or changed.
    const byId = new Map(input.templates.map((template) => [template.templateId, template]));
    for (const item of lockedQuality) {
      const template = byId.get(item.templateId);
      if (!template || !days.has(item.date)) continue;
      if (awayDates.has(item.date)) { notes.push(t('{name} was left out: its day is now marked not available', { name: template.code || template.name })); continue; }
      picks.push(toPick(item.date, template, item.locked ? t('Your choice') : item.why, item.locked, item.custom));
    }
  } else if (season && !runwalk && wanted > 0) {
    // The plan's sessions on the plan's days when they are free and clear; otherwise the next clear day.
    const hardDates = new Set(live.filter((item) => !isAutofillOrigin(item)).map((item) => sameDate(item.scheduledDate)));
    const placed: string[] = [];
    placedSeason = [];
    const longDay = athlete.longRunDay ?? 6;
    const nearLongRunDay = (date: string) => [0, 1, 6].includes((dayIndex(date) - longDay + 7) % 7);
    // A B or C race keeps the season's week (as the server's plan does): hard work up to two days before it.
    const smallRaces = new Set([
      ...(athlete.blockedDates ?? []).filter((item) => item.reason === 'race' && ['B', 'C'].includes((item.racePriority ?? '').trim().toUpperCase())).map((item) => sameDate(item.date)),
      ...(season.races ?? []).filter((race) => ['B', 'C'].includes(race.priority.trim().toUpperCase())).map((race) => sameDate(race.date)),
    ]);
    for (const fromPlan of unmatchedSessions(sessions, coachQuality).slice(0, wanted)) {
      // By feel: the plan's kind when the Library has it with no pace (a fartlek, hills), else a fartlek by feel.
      const session = byFeel && fromPlan.library && !fromPlan.code
        ? { ...fromPlan, library: { type: input.templates.some((item) => !item.sharpener && normalizeWorkoutType(item.workoutType) === fromPlan.library!.type) ? fromPlan.library.type : 'fartlek' } }
        : fromPlan;
      const date = seasonSessionDate({
        wanted: addDays(weekStart, session.day), free: free.filter((date) => date !== longDate), longDate, hardDates, raceDates, picked: placed,
        clearDays: (race) => (smallRaces.has(race) ? SMALL_RACE_CLEAR_DAYS : RACE_CLEAR_DAYS),
      });
      if (!date) { notes.push(t('No clear day this week for {kind} from the season plan', { kind: session.label })); continue; }
      // The plan sets the kind and its size; the athlete's last one of that type sets the step around it.
      const last = session.library ? lastOfType(history?.recentQuality ?? [], session.library.type, history?.recentFeedback, input.templates) : null;
      const lowered = tired && placed.length === 0;
      const taken = weekPaces();
      const planned = seasonPick(input.templates, session, last, lowered ? tiredCause : undefined, (template) => taken.has(workPaces(template.code)));
      // The plan sets the kind; the coach's own last session of it sets the least it may be (not his code, not a lighter week).
      const own = planned && planned.pool.length > 0 && !lowered && !lighter ? raisedToCoachFloor(planned, planned.pool, history?.recentQuality ?? [], input.templates, nearLongRunDay, history?.recentFeedback) : planned;
      if (!own) { notes.push(t('Season plan: {kind} has no Library workout, pick one by hand', { kind: session.label })); continue; }
      // The coach's own code for the week is never shared away; a Library pick may be (group quality).
      const type = normalizeWorkoutType(own.template.workoutType);
      const coachCode = !!session.code && (own.template.code === session.code || own.template.name === session.code);
      const lastDone = last ? input.templates.find((item) => item.templateId === last.templateId) : undefined;
      const floor = Math.min(workSeconds(own.below ?? own.template), lastDone ? workSeconds(lastDone) : Infinity);
      const pick = coachCode
        ? { ...own, options: [] }
        : withShared(own, shareOptions(own.template, own.pool, floor, workSeconds), type, input.shared);
      placed.push(date);
      placedSeason.push(session);
      picks.push(toPick(date, pick.template, pick.why, false, undefined, pick.options));
    }
  } else {
    const dates = qualityDates({
      // A run/walk week has no long run: its days are free for the three sessions.
      free: runwalk ? free : free.filter((date) => date !== longDate),
      longDate: runwalk ? null : longDate,
      hardDates: new Set(live.filter((item) => !isAutofillOrigin(item)).map((item) => sameDate(item.scheduledDate))),
      raceDates,
      count: wanted,
      // As in a season week: hard work up to two days before a B or C race.
      clearDays: (race) => (smallRaceDates.has(race) ? SMALL_RACE_CLEAR_DAYS : RACE_CLEAR_DAYS),
    });
    const recent = history?.recentQuality ?? [];
    const phaseTypes = typeOrder(qualityTypesFor(phase, raceClass(history?.nextRace?.distanceKm)), recent, weekStart);
    const types = byFeel && phase !== 'race' ? [...new Set([...phaseTypes, ...FEEL_TYPES])] : phaseTypes;
    const racePace = phase === 'specific' ? sharpenerAnchor(history?.nextRace?.distanceKm) : undefined;
    // A half or a marathon ahead: the tempo runs at the goal pace from the build phase on (his answer, 2026-12-12).
    const tempoPace = phase === 'build' && raceClass(history?.nextRace?.distanceKm) !== 'short' ? sharpenerAnchor(history?.nextRace?.distanceKm) : racePace;
    const used = new Set<string>();
    // The week after a race: light speed only, by the athlete's level (one step lower after a long race).
    const light = afterRace && !runwalk ? input.templates.filter(isLightSpeed) : [];
    const raceKm = history?.lastRaceDistanceKm;
    const lightWhy = raceKm != null && raceKm > 0
      ? t('The week after the {km} km race: light speed', { km: Math.round(raceKm * 10) / 10 })
      : t('The week after the race: light speed');
    const runwalkPicks = runwalk ? runwalkWeek({ templates: input.templates, recent, lighter }, dates.length) : [];
    let floorCut = false;
    for (const [index, date] of dates.entries()) {
      const lightPick = light.length > 0
        ? (['fartlek', 'repetitions'] as const)
          .filter((type) => !used.has(type))
          .map((type) => ladderPick({ templates: light, workoutType: type, noFloor: true, recent: [], lighter: afterRace === 'long', level: athleteLevel(volume.averageKm), cap, shared: input.shared }))
          .find((item) => item != null)
        : undefined;
      if (lightPick) {
        used.add(normalizeWorkoutType(lightPick.template.workoutType));
        picks.push(toPick(date, lightPick.template, lightWhy, false, undefined, lightPick.options));
        continue;
      }
      const taken = weekPaces();
      const byType = runwalk ? [] : types
        .filter((type) => !used.has(type))
        .map((type) => ladderPick({ templates: input.templates, workoutType: type, recent, ...(tired && !lighter && used.size === 0 ? { lighter: true, lighterCause: tiredCause } : { lighter, lighterCause }), level: athleteLevel(volume.averageKm), cap, racePace: type === 'tempo' ? tempoPace : racePace, feedback: history?.recentFeedback, shared: input.shared, weekStart }))
        .filter((item) => item != null);
      // Not at the very paces of a session already in the week, when another type gives another pace.
      const otherPace = byType.find((item) => !taken.has(workPaces(item.template.code)));
      const pick = runwalk ? runwalkPicks[index] : otherPace && otherPace !== byType[0] ? { ...otherPace, why: `${otherPace.why} · ${otherPaceWhy}` } : byType[0];
      if (!pick) break;
      used.add(normalizeWorkoutType(pick.template.workoutType));
      picks.push(toPick(date, pick.template, pick.why, false, undefined, 'options' in pick ? pick.options : undefined));
      // The volume cannot hold two sessions of 12 minutes of work: one real session instead of two tiny ones
      // (none of ours when the coach already placed one himself).
      if ('floored' in pick && pick.floored && (picks.length > 1 || coachQuality.length > 0 || wanted > 1)) {
        picks.splice(0, coachQuality.length > 0 ? picks.length : picks.length - 1);
        floorCut = true;
        break;
      }
    }
    if (floorCut) notes.push(t('One quality session this week: two would each be under 12 minutes of work'));
    const raceDate = raceDates.find((date) => days.has(date)) ?? (history?.nextRace && days.has(sameDate(history.nextRace.date)) ? sameDate(history.nextRace.date) : null);
    if (phase === 'race' && !runwalk && !byFeel && mode !== 'no_quality' && coachQuality.length === 0 && raceDate) {
      const sharpener = sharpenerPick({
        templates: input.templates,
        raceDate,
        distanceKm: history?.nextRace?.distanceKm,
        free: free.filter((date) => date !== longDate),
        hardDates: new Set(live.filter((item) => !isAutofillOrigin(item)).map((item) => sameDate(item.scheduledDate))),
      });
      if (sharpener) picks.push(toPick(sharpener.date, sharpener.template, t('Race week: a short sharpener {days} days before the race', { days: sharpener.daysBefore }), false));
    }
    if (wanted > 0 && picks.length < wanted && !floorCut) notes.push(t('Not enough free days or Library workouts for every quality session'));
  }
  // By feel: every proposed session says so (the coach's own locked choice keeps its reason).
  if (byFeel && !runwalk) {
    picks.forEach((pick, index) => {
      if (!pick.locked && !pick.custom) picks[index] = { ...pick, why: [pick.why, t('by feel, as you marked the athlete')].filter(Boolean).join(' · ') };
    });
  }
  // The coach rejected these sessions: they leave the week.
  for (let index = picks.length - 1; index >= 0; index--) {
    if (rejected.has(picks[index].date)) picks.splice(index, 1);
  }

  // A run/walk athlete gets the run/walk session only: no easy or long runs around it.
  if (runwalk) {
    const pickedKm = Math.round(picks.reduce((sum, pick) => sum + pick.km, 0) * 10) / 10;
    const runwalkInfo = info(undefined, picks.length + coachQuality.length);
    return {
      ...plain,
      targetKm: plain.targetKm ?? volume.km,
      targetIsProposal: plain.targetKm == null,
      status: picks.length > 0 ? 'ok' : 'no_gap',
      suggestions: picks,
      suggestedKm: pickedKm,
      gapKm: 0,
      unbalanced: false,
      extension: null,
      proposal: {
        ...runwalkInfo,
        volumeKm: pickedKm,
        whyLines: whyLinesFor({ phase, history, volumeKm: pickedKm, averageKm: volume.averageKm, deload: volume.deload, longKm: undefined, qualityCount: picks.length + coachQuality.length, mode, runwalk: true }),
      },
    };
  }

  // The picks count as planned sessions: the easy runs fill the rest of the volume around them.
  const asAssignments: AutofillAssignment[] = picks.map((pick) => ({
    assignedWorkoutId: `proposal:${pick.date}`,
    scheduledDate: pick.date,
    status: 'assigned',
    workoutType: pick.workoutType,
    code: pick.code,
    estimatedDistanceMeters: pick.km * 1000,
  }));
  const seasonLong = season && season.longKm != null && season.longKm > 0 ? Math.max(MIN_RUN_KM, Math.round(season.longKm)) : null;
  // The plan's long run was written weeks ago: it never jumps far past the longest run of the last 3 weeks.
  const longCap = seasonLong != null ? seasonLongCapKm(history?.lastLongKm) : null;
  if (seasonLong != null && longCap != null && seasonLong > longCap && !hasLong && !noLong) {
    notes.push(t('Long run {km} km instead of the plan\'s {plan} km: the longest run of the last 3 weeks was {last} km', { km: longCap, plan: seasonLong, last: Math.round(history!.lastLongKm!) }));
  }
  const longKm = seasonLong != null
    ? (longCap != null ? Math.min(seasonLong, longCap) : seasonLong)
    : proposalLongKm({ lastLongKm: history?.lastLongKm, volumeKm: volume.km, easySlowPaceSeconds: athlete.easyTarget.easySlowPaceSeconds, lighter });
  const result = computeWeekAutofill({
    ...input,
    athlete: { ...athlete, targetKm: volume.km },
    assignments: [...assignments, ...asAssignments],
    longKm,
    runCaps,
    noLong,
  });
  // The long run is a key session: always a Library (or catalog) workout with its tag, code and paces, never one
  // of the easy runs. Most weeks it finishes faster (progression): not in a lighter week, the taper or the race
  // week, when it is the plain long run at easy pace.
  const finishPace = history?.nextRace && isGoalRace(history.nextRace) && raceClass(history.nextRace.distanceKm) !== 'marathon' ? 'HM' : 'M';
  const longRuns = result.suggestions.map((item) => {
    // The coach's own version of the long run (edited in the builder) stays as he left it.
    if (item.kind !== 'long' || item.custom) return item;
    const km = Math.round(item.km);
    if (season) {
      // The plan says what the long run is; a long run the coach edited keeps its km.
      const choice = seasonLongChoice(input.templates, season, km, finishPace);
      if (!choice || (item.locked && choice.template.km !== km)) return item;
      return { ...item, km: choice.template.km, code: choice.template.code || choice.template.name, workoutType: 'long', templateId: choice.template.templateId, name: choice.template.name, why: choice.why };
    }
    // Strong and plain long runs take turns week by week; a strong one every week only in the specific phase (r-long).
    const turn = phase !== 'specific' && lastLongWasStrong(history?.recentQuality, weekStart);
    const finish = lighter || phase === 'taper' || phase === 'race' || afterRace === 'long' || turn
      ? undefined
      : input.templates.find((template) => template.longFinish === finishPace && template.km === km);
    const plain = finish ? undefined : nearestLongEasy(input.templates, km);
    const chosen = finish ?? plain;
    // A long run the coach edited keeps its km: it gets the workout of that km, or stays plain.
    if (!chosen || (item.locked && chosen.km !== km)) return item;
    return {
      ...item,
      km: chosen.km,
      code: chosen.code || chosen.name,
      workoutType: 'long',
      templateId: chosen.templateId,
      name: chosen.name,
      why: finish
        ? t('Long run with a faster finish: the last {km} km at {pace}', { km: Math.round(finish.mainVolume / 1000), pace: finishPace })
        : turn
          ? `${t('Long run at easy pace: {km} km', { km: chosen.km })} · ${t('last week\'s long run was strong: they take turns')}`
          : t('Long run at easy pace: {km} km', { km: chosen.km }),
    };
  });
  const suggestions = [...longRuns, ...picks].sort((a, b) => a.date.localeCompare(b.date));
  // Km that fit nowhere within the caps are left out, and the week says so instead of asking for a review.
  const dropped = result.droppedKm ?? 0;
  if (dropped > 0) notes.push(t('{km} km instead of {target}: the free days cannot take more', { km: Math.round(volume.km - dropped), target: volume.km }));
  const pickedKm = picks.reduce((sum, pick) => sum + pick.km, 0);
  return {
    ...result,
    // The coach's own target stays the target on the board; the proposal's volume is in `proposal`.
    targetKm: plain.targetKm ?? volume.km - dropped,
    targetIsProposal: plain.targetKm == null,
    plannedQualityKm: Math.round((result.plannedQualityKm - pickedKm) * 10) / 10,
    // Run-walk picks are not quality sessions: the week line never counted them.
    qualityCount: result.qualityCount - asAssignments.filter(isQualityAssignment).length,
    status: suggestions.length > 0 ? 'ok' : result.status,
    suggestions,
    suggestedKm: result.suggestedKm + pickedKm,
    // The season plan already decided the week's volume and its sessions: the week is measured against the plan,
    // so the alerts that compare it to the weeks before (quality share, a jump in the target) do not apply.
    warnings: result.warnings.filter((item) => !(dropped > 0 && item.code === 'cannot_place') && !(season && SEASON_SILENT_WARNINGS.has(item.code))),
    proposal: info(longRuns.find((item) => item.kind === 'long')?.km ?? (hasLong ? longKm : undefined), picks.length + coachQuality.length, dropped, placedSeason),
  };
}

/** A season long run is at most the last 3 weeks' longest run plus 30%, or plus 5 km when that is more. */
const SEASON_LONG_RISE_SHARE = 0.3;
const SEASON_LONG_RISE_KM = 5;

export function seasonLongCapKm(lastLongKm: number | null | undefined): number | null {
  if (lastLongKm == null || lastLongKm <= 0) return null;
  return Math.round(Math.max(lastLongKm * (1 + SEASON_LONG_RISE_SHARE), lastLongKm + SEASON_LONG_RISE_KM));
}

/** Over this share above the strongest of the last 3 weeks, a season week's volume gets a note for the coach. */
const SEASON_VOLUME_JUMP_SHARE = 0.25;

/** Alerts measured against the weeks before: silent in a week the approved season plan built. */
const SEASON_SILENT_WARNINGS: ReadonlySet<string> = new Set(['quality_over_30', 'target_jump']);

/** Over this share apart, the coach's weekly target and the season plan's week disagree: worth a look before approving. */
const TARGET_VS_SEASON_SHARE = 0.1;

/**
 * The km a season week is built to. The number next to the athlete's name on the board is the ceiling: a goal the
 * coach typed for this very week replaces the plan's km (higher or lower), and any other goal on the board (a
 * standing one, when the plan does not drive the goal) only caps it. 2026-11-28: the board showed 60 and the week
 * was filled to the plan's 66.
 */
export function seasonWeekKm(plannedKm: number, athlete: Pick<WeekAutofillAthleteContext, 'targetKm' | 'targetIsCarried' | 'targetFromSeason'>): number {
  const target = athlete.targetKm != null && athlete.targetKm > 0 ? athlete.targetKm : null;
  if (target == null || athlete.targetFromSeason) return plannedKm;
  return athlete.targetIsCarried ? Math.min(plannedKm, target) : target;
}

/** A season week's volume: the plan's km under the board's goal, lighter only when the coach chose a light week. */
function seasonVolume(season: NonNullable<WeekAutofillAthleteContext['season']>, history: WeekProposalHistory | undefined, mode: ProposalMode, athlete: WeekAutofillAthleteContext): { km: number | null; deload: boolean; averageKm: number | null } {
  const averageKm = strongest(history?.recentWeeksKm ?? []);
  let km = seasonWeekKm(season.plannedKm ?? 0, athlete);
  if (mode === 'light') km *= LIGHT_FACTOR;
  return { km: Math.round(km), deload: season.deload || season.recovering, averageKm: averageKm == null ? null : Math.round(averageKm) };
}

/**
 * A season plan for a goal with no race: the week is the plan's sessions only, in minutes, with a rest day between
 * every two. No km target, no easy runs around them and no quality: the coach's own sessions count as sessions.
 */
function ladderProposal(input: ProposalInput, season: NonNullable<WeekAutofillAthleteContext['season']>, mode: ProposalMode): AutofillResult {
  const { athlete, assignments, weekStart, today } = input;
  const plain = computeWeekAutofill(input);
  const days = new Set(Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)));
  const own = assignments.filter((item) => isLiveAssignment(item) && !isAutofillOrigin(item) && days.has(sameDate(item.scheduledDate)));
  const all = ladderWeekSessions(season, mode === 'light');
  const wanted = mode === 'break' ? [] : all.slice(0, Math.max(0, all.length - own.length));
  const rejected = new Set(input.rejectedDates ?? []);
  const skip = new Set(input.locks?.skipDates ?? []);
  // Placed as if nothing was rejected, so a rejected session leaves the week instead of moving to another day.
  const free = eligibleDates({ athlete, assignments, weekStart, today, ignore: new Set(input.removableIds ? Array.from(input.removableIds) : []) })
    .filter((date) => !skip.has(date));
  const dates = ladderDates({ weekStart, free, hardDates: new Set(own.map((item) => sameDate(item.scheduledDate))), count: wanted.length });
  const notes: string[] = [];
  if (dates.length < wanted.length) notes.push(t('Not enough free days for every session with a rest day between them'));
  // The long session lands on the last day.
  const ordered = dates.length < wanted.length ? wanted.filter((item) => item.kind !== 'long').slice(0, dates.length) : wanted;
  const picks: AutofillSuggestion[] = [];
  ordered.forEach((item, index) => {
    const type = season.ladderStep != null ? 'runwalk' : item.kind === 'long' ? 'long' : 'easy';
    const templateId = ladderTemplateId(input.templates, type);
    const template = input.templates.find((one) => one.templateId === templateId);
    if (!template || !dates[index] || rejected.has(dates[index])) return;
    const pick = toPick(dates[index], template, item.why, false, item.custom);
    picks.push({ ...pick, workoutType: type });
  });
  const minutes = Math.round(ordered.reduce((sum, item) => sum + item.minutes, 0) * 10) / 10;
  const pickedKm = Math.round(picks.reduce((sum, pick) => sum + pick.km, 0) * 10) / 10;
  const phase = seasonPlanPhaseLabel(season.phase as never);
  return {
    ...plain,
    targetKm: plain.targetKm,
    targetIsProposal: false,
    status: picks.length > 0 ? 'ok' : 'no_gap',
    suggestions: picks,
    suggestedKm: pickedKm,
    gapKm: 0,
    unbalanced: false,
    extension: null,
    proposal: {
      phase,
      reason: t('Season plan: {goal} · week {n} of {total} · {minutes}', { goal: goalKindLabel(season.goalKind, season.raceName), n: season.weekNumber, total: season.totalWeeks, minutes: minutesText(minutes) }),
      mode,
      volumeKm: mode === 'break' ? 0 : pickedKm,
      review: [],
      notes,
      season: { weekNumber: season.weekNumber, totalWeeks: season.totalWeeks, raceName: season.raceName },
      whyLines: mode === 'break' ? [t('A break week: nothing is proposed')] : ladderWhyLines(season, ordered, mode),
    },
  };
}

/** The plan's day for a session when it is free and clear of the long run, other sessions and races; else the nearest clear day. */
function seasonSessionDate(input: {
  wanted: string;
  free: readonly string[];
  longDate: string | null;
  hardDates: ReadonlySet<string>;
  raceDates: readonly string[];
  picked: readonly string[];
  clearDays: (race: string) => number;
}): string | null {
  const clear = (date: string) => {
    const near = [addDays(date, -1), date, addDays(date, 1)];
    if (input.longDate && near.includes(input.longDate)) return false;
    if (near.some((item) => input.hardDates.has(item) || input.picked.includes(item))) return false;
    return !input.raceDates.some((race) => date <= race && addDays(date, input.clearDays(race)) >= race);
  };
  if (input.free.includes(input.wanted) && clear(input.wanted)) return input.wanted;
  const byDistance = [...input.free]
    .filter((date) => QUALITY_DAY_ORDER.includes(dayIndex(date)) && clear(date))
    .sort((a, b) => Math.abs(dayIndex(a) - dayIndex(input.wanted)) - Math.abs(dayIndex(b) - dayIndex(input.wanted)) || a.localeCompare(b));
  return byDistance[0] ?? null;
}

/** The plain long run closest to the wanted km (the catalog has one per whole km; the Library's own stands in). */
function nearestLongEasy(templates: readonly ProposalTemplate[], km: number): ProposalTemplate | undefined {
  return templates
    .filter((template) => template.longEasy)
    .sort((x, y) => Math.abs(x.km - km) - Math.abs(y.km - km) || x.km - y.km)[0];
}

/** Ready to approve with the others: has something to approve and nothing to look at first. */
export function isProposalReady(result: AutofillResult | undefined): boolean {
  return Boolean(result?.proposal && result.proposal.review.length === 0 && result.suggestions.length > 0);
}

/**
 * A run step written as "pace -50s". Those offsets were measured from a comfortable pace; since 2026-10 the same field is
 * the threshold pace, so "-50s" now reads 50 s under threshold (3:00/km on a 3:50 threshold). Floats are not affected.
 */
function hasOutdatedRunPace(steps: ReadonlyArray<WorkoutStep> | null | undefined): boolean {
  return (steps ?? []).some((step) => (step.stepType === 'run' && OUTDATED_RUN_PACE.test((step.plannedNotes ?? '').trim())) || hasOutdatedRunPace(step.children));
}

const OUTDATED_RUN_PACE = /^pace\s*[+-]\s*\d+\s*s$/i;

/** Library workouts as the engine reads them, sized for one athlete's paces (time-only parts at 5:00/km). */
export function toProposalTemplates(
  templates: ReadonlyArray<{ templateId: string; name: string; code?: string | null; workoutType?: string | null; steps?: ReadonlyArray<WorkoutStep> | null }>,
  pace: AthletePaceContext,
): ProposalTemplate[] {
  return templates
    .filter((template) => QUALITY_TYPES.has(normalizeWorkoutType(template.workoutType ?? '')) || normalizeWorkoutType(template.workoutType ?? '') === RUNWALK)
    .filter((template) => !hasOutdatedRunPace(template.steps))
    .map((template) => {
      const estimate = estimateWorkoutForAthlete(template.steps ?? [], pace);
      const seconds = estimate.seconds ?? 0;
      const km = (estimate.meters ?? 0) > 0 ? (estimate.meters ?? 0) / 1000 : seconds / 300;
      const work = mainWork(template.steps, pace);
      return {
        templateId: template.templateId,
        name: template.name,
        // The code as the Library shows it: a generated code is regenerated from the steps, with every pace.
        code: liveWorkoutCode(template),
        workoutType: normalizeWorkoutType(template.workoutType ?? ''),
        km: Math.round(km * 10) / 10,
        mainVolume: Math.round(work.meters),
        mainSeconds: Math.round(work.seconds),
      };
    })
    // A tempo or progression under 1 km of work is saved under the wrong type (TMPO·200@5K): never proposed.
    .filter((template) => template.km > 0 && !(SUSTAINED_TYPES.has(template.workoutType) && template.mainVolume > 0 && template.mainVolume < SUSTAINED_MIN_METERS));
}

const SUSTAINED_TYPES = new Set(['tempo', 'progression']);
const SUSTAINED_MIN_METERS = 1000;
