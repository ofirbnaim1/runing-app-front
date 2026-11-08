import type {
  SaveSeasonPlanRequest,
  SeasonBlock,
  SeasonDeviation,
  SeasonPhase,
  SeasonPlan,
  SeasonPlanWarning,
  SeasonProgress,
  SeasonSessionActual,
  SeasonWeek,
  SeasonWeekRace,
  SeasonWeekProgress,
  SeasonWeekStatus,
} from '../api/planning-contracts';
import { t, tn } from '../i18n/i18n.ts';
import { formatMonthDay } from './coachGlass.ts';
import { weekdayName } from './progressText.ts';

// Pure rules of the coach's season plan screens. The server owns the calendar; this reads it for display.

export const SESSION_KINDS = [
  'repetitions', 'intervals', 'intervals_5k', 'intervals_10k', 'tempo_t', 'tempo_15k', 'tempo_hm', 'tempo_m', 'progression',
  'fartlek', 'hills', 'test', 'runwalk', 'easy', 'recovery', 'strides', 'long', 'none', 'other',
] as const;
export const LONG_RUN_KINDS = ['easy', 'progressive_finish', 'marathon_part', 'half_part', 'part_15k', 'other'] as const;

const MARATHON_FROM_KM = 30;

export function phaseLabel(phase: SeasonPhase): string {
  if (phase === 'specific') return t('Specific');
  if (phase === 'taper') return t('Taper');
  return t('Build');
}

export function sessionLabel(kind: string | null | undefined, other?: string | null): string {
  switch (kind) {
    case 'repetitions': return t('Repetitions');
    case 'intervals': return t('Intervals');
    case 'intervals_5k': return t('Intervals at 5K pace');
    case 'intervals_10k': return t('Intervals at 10K pace');
    case 'tempo_t': return t('Tempo T');
    case 'tempo_15k': return t('Tempo 15K');
    case 'tempo_hm': return t('Tempo HM');
    case 'tempo_m': return t('Tempo M');
    case 'progression': return t('Progression');
    case 'fartlek': return t('Fartlek');
    case 'hills': return t('Hills');
    case 'test': return t('Test');
    case 'runwalk': return t('Run-walk');
    case 'easy': return t('Easy');
    case 'recovery': return t('Recovery');
    case 'strides': return t('Strides');
    case 'long': return t('Long run');
    case 'none': return t('None');
    case 'other': return other?.trim() || t('Other');
    default: return '';
  }
}

/** A block's row: the main kind and whatever takes its turn after it. */
export function sessionWithAlternates(kind: string, alternates: string[] | undefined, other?: string | null): string {
  const main = sessionLabel(kind, other);
  if (!main || !alternates?.length) return main;
  const others = alternates.map((item) => sessionLabel(item, other)).join(', ');
  return t('{session}, alternates with {others}', { session: main, others });
}

/** Adds or removes one kind; the order picked is the order of the turns. */
export function toggleAlternate(alternates: string[] | undefined, kind: string): string[] {
  const list = alternates ?? [];
  return list.includes(kind) ? list.filter((item) => item !== kind) : [...list, kind];
}

/** The progressive long run always ends around the goal: M for a marathon, HM for anything shorter. */
export function longRunLabel(kind: string | null | undefined, other?: string | null, raceKm?: number | null): string {
  switch (kind) {
    case 'easy': return t('Easy');
    case 'progressive_finish':
      if (raceKm == null) return t('Progressive finish');
      return raceKm >= MARATHON_FROM_KM ? t('Progressive finish to M pace') : t('Progressive finish to HM pace');
    case 'marathon_part': return t('Part at marathon pace');
    case 'half_part': return t('Part at half marathon pace');
    case 'part_15k': return t('Part at 15K pace');
    case 'other': return other?.trim() || t('Other');
    default: return '';
  }
}

export function blockOf(plan: SeasonPlan, week: SeasonWeek): SeasonBlock | undefined {
  return plan.blocks.find((block) => block.phase === week.phase);
}

/** A session of this week as it reads in the list: nothing for "none", and the taper's sessions are short ones. */
function weekSession(week: SeasonWeek, kind: string | null | undefined, other?: string | null): string {
  if (kind === 'none') return '';
  const label = sessionLabel(kind, other);
  return label && week.phase === 'taper' ? t('{session}, short', { session: label }) : label;
}

/**
 * What this week trains: its own choice, else whose turn it is, else its block's.
 * A race takes the key slot and leaves no second session.
 */
export function weekSessions(plan: SeasonPlan, week: SeasonWeek): { key: string; second: string; longRun: string; keyText: string; secondText: string } {
  const block = blockOf(plan, week);
  const race = week.races.find((item) => item.replacesKeySession);
  const raceLong = week.races.find((item) => item.replacesLong);
  const plainLong = raceLong
    ? raceLong.name
    : longRunLabel(week.longRun || week.longRunTurn || block?.longRun, block?.longRunOther, plan.raceDistanceKm);
  const longRun = week.halfMarathonKmInLong != null
    ? t('{long}, {km} km at half marathon pace', { long: plainLong, km: shownKm(week.halfMarathonKmInLong) })
    : plainLong;
  if (race) return { key: race.name, second: '', longRun, keyText: race.name, secondText: '' };
  const keyKind = week.keySessionTurn || block?.keySession;
  // A marathon-pace session the week has no marathon km for was computed as a tempo, so it reads as one.
  const tempoInstead = keyKind === 'tempo_m' && week.keySessionKm != null && week.marathonKmInKey == null;
  const key = week.keySessionCode || weekSession(week, tempoInstead ? 'tempo_t' : keyKind, block?.keySessionOther);
  const strides = week.stridesDay != null && !week.secondSession;
  const second = strides
    ? t('Easy with Strides')
    : weekSession(week, week.secondSession || week.secondSessionTurn || block?.secondSession, block?.secondSessionOther);
  return {
    key,
    second,
    longRun: week.halfMarathonKmInLong != null
      ? t('{long}, {km} km at half marathon pace', { long: longRun, km: shownKm(week.halfMarathonKmInLong) })
      : longRun,
    keyText: sessionText(key, week.keySessionKm, week.keySessionDay),
    secondText: sessionText(second, strides ? null : week.secondSessionKm, strides ? week.stridesDay : week.secondSessionDay),
  };
}

/** What a race of the week stands in for. "other" = neither: it comes on top of the week. */
export const RACE_SLOTS = ['key', 'long', 'both', 'other'] as const;
export type RaceSlot = (typeof RACE_SLOTS)[number];

export function raceSlot(race: Pick<SeasonWeekRace, 'replacesKeySession' | 'replacesLong'>): RaceSlot {
  if (race.replacesKeySession && race.replacesLong) return 'both';
  if (race.replacesLong) return 'long';
  return race.replacesKeySession ? 'key' : 'other';
}

export function raceSlotFlags(slot: RaceSlot): { replacesKeySession: boolean; replacesLong: boolean } {
  return { replacesKeySession: slot === 'key' || slot === 'both', replacesLong: slot === 'long' || slot === 'both' };
}

export function raceSlotLabel(slot: RaceSlot): string {
  return slot === 'key' ? t('The key session') : slot === 'long' ? t('The long run') : slot === 'both' ? t('Both') : t('Other');
}

/** The short words on a week: its races and what makes it unusual. */
export function weekTags(week: SeasonWeek): string[] {
  return [
    ...week.races.map((race) => race.name),
    week.deload ? t('Lighter') : '',
    week.recovering ? t('Recovery week') : week.postRace ? t('After race') : '',
    week.doubleRunHelps ? t('Double run possible') : '',
  ].filter(Boolean);
}

/**
 * "Tempo T: 8 km, Tuesday": what the formulas gave the session. The label is isolated, or a Latin letter at its end
 * pulls the number after it across in a right-to-left line. 2023-01-01 was a Sunday, so day 0 lands on it.
 */
function sessionText(label: string, km: number | null | undefined, day: number | null | undefined): string {
  if (!label) return '';
  const details = [
    km != null ? `${shownKm(km)} ${t('km')}` : '',
    day != null ? weekdayName(`2023-01-0${day + 1}`) : '',
  ].filter(Boolean).join(', ');
  return details ? `\u2068${label}\u2069: ${details}` : label;
}

export type SeasonPosition =
  | { state: 'before'; week: SeasonWeek }
  | { state: 'during'; week: SeasonWeek }
  | { state: 'after' };

/** Where today falls in the season. Weeks are Sunday to Saturday, so ISO strings compare by day. */
export function seasonPosition(plan: SeasonPlan, todayIso: string): SeasonPosition {
  const first = plan.weeks[0];
  if (!first || todayIso > plan.raceDate) return { state: 'after' };
  if (todayIso < first.weekStart) return { state: 'before', week: first };
  const current = [...plan.weeks].reverse().find((week) => week.weekStart <= todayIso);
  return { state: 'during', week: current ?? first };
}

export type ArcBar = {
  number: number;
  phase: SeasonPhase;
  height: number;
  race: boolean;
  deload: boolean;
  pending: boolean;
  /** Share of the bar that was run, 0 to 1; null = nothing to show yet. */
  fill: number | null;
  status: SeasonWeekStatus | null;
  donePercent: number | null;
};

const ARC_FLAT = 0.7;
const ARC_LIGHT = 0.46;
const ARC_FLOOR = 0.12;

/**
 * The arc's bars. A week with a number is scaled to the biggest week; a week still without one keeps a neutral
 * flat shape (lighter weeks shorter, taper stepping down), never a made-up volume.
 */
export function arcBars(plan: SeasonPlan, progress?: SeasonProgress | null): ArcBar[] {
  const done = progressByWeek(progress);
  const peak = Math.max(0, ...plan.weeks.map((week) => week.plannedKm ?? 0));
  const taper = plan.weeks.filter((week) => week.phase === 'taper');
  return plan.weeks.map((week) => {
    const pending = week.plannedKm == null;
    const race = week.races.length > 0;
    let height = ARC_FLAT;
    if (!pending && peak > 0) height = Math.max(ARC_FLOOR, week.plannedKm! / peak);
    else if (week.phase === 'taper') height = ARC_FLAT * (1 - (taper.indexOf(week) + 1) / (taper.length + 1));
    else if (week.deload || race) height = ARC_LIGHT;
    const actual = done.get(week.weekStart);
    const started = Boolean(actual && (actual.finished || actual.doneKm > 0));
    return {
      number: week.number,
      phase: week.phase,
      height,
      race,
      deload: week.deload,
      pending,
      fill: started && !pending && week.plannedKm! > 0 ? Math.min(1, actual!.doneKm / week.plannedKm!) : null,
      status: actual?.status ?? null,
      donePercent: actual?.donePercent ?? null,
    };
  });
}

export function progressByWeek(progress?: SeasonProgress | null): Map<string, SeasonWeekProgress> {
  return new Map((progress?.weeks ?? []).map((week) => [week.weekStart, week]));
}

/** The server's distances can carry long fractions: one decimal is what the screens show. */
export function shownKm(value: number | null | undefined): number | null {
  return value == null ? null : Math.round(value * 10) / 10;
}

export function deviationText(deviation: SeasonDeviation): string {
  const reasons = deviation.reasons.map((reason) => {
    if (reason === 'volume') return t('Volume under the plan');
    if (reason === 'long_run') return t('Long run under the plan');
    return t('Key session missed');
  });
  return t('{reasons} · weeks {from}–{to}', { reasons: reasons.join(', '), from: deviation.fromWeek, to: deviation.toWeek });
}

/** Status tags are only ever done / not done; a session still ahead has none. */
export function sessionDone(session: SeasonSessionActual): boolean | null {
  if (session.status === 'completed' || session.status === 'partial') return true;
  return session.status === 'missed' ? false : null;
}

export function toSaveRequest(plan: SeasonPlan): SaveSeasonPlanRequest {
  return {
    raceGoalId: plan.raceGoalId,
    raceDistanceKm: plan.raceDistanceKm ?? null,
    startWeek: plan.startWeek,
    deloadEvery: plan.deloadEvery,
    startingWeeklyKm: plan.startingWeeklyKm ?? null,
    startingLongestKm: plan.startingLongestKm ?? null,
    peakWeeklyKm: plan.peakWeeklyKm ?? null,
    peakLongKm: plan.peakLongKm ?? null,
    deloadSizePercent: plan.deloadSizePercent ?? null,
    taperStepsPercent: plan.taperStepsPercent ?? null,
    marathonShareCapPercent: plan.marathonShareCapPercent ?? null,
    longMarathonShareCapPercent: plan.longMarathonShareCapPercent ?? null,
    weeklyRiseCapPercent: plan.weeklyRiseCapPercent ?? null,
    riseCapAfterLightWeekPercent: plan.riseCapAfterLightWeekPercent ?? null,
    blocks: plan.blocks,
    weeks: plan.weeks,
  };
}

/** A new distance means another session table, but a distance that did not change, or the first one set over the coach's own choices, keeps them. */
export function blocksForDistance<T extends { keySession?: string | null }>(blocks: T[], before: number | null, km: number | null): T[] {
  if (km === before) return blocks;
  return before == null && blocks.some((block) => block.keySession) ? blocks : [];
}

const COACH_NUMBERS = ['plannedKm', 'longKm', 'marathonKmInLong', 'halfMarathonKmInLong'] as const;

/** What keeps the weeks empty: the coach needs it on the first step, before any review. */
export function missingForNumbers(warnings: SeasonPlanWarning[]): SeasonPlanWarning[] {
  return warnings.filter((warning) => ['no_race_distance', 'no_weekly_target', 'no_easy_pace'].includes(warning.code));
}

/** Replaces one week. A number the coach changed is marked as theirs, so it stays visible against computed ones. */
export function applyWeekEdit(weeks: SeasonWeek[], edited: SeasonWeek): SeasonWeek[] {
  return weeks.map((week) => {
    if (week.weekStart !== edited.weekStart) return week;
    const sources = { ...week.sources };
    for (const field of COACH_NUMBERS) {
      if (edited[field] === week[field]) continue;
      if (edited[field] == null) delete sources[field];
      else sources[field] = 'coach';
    }
    return {
      ...edited,
      sources,
      deloadByCoach: week.deloadByCoach || edited.deload !== week.deload,
    };
  });
}

/** A typed km value: '' clears it, anything unreadable stays null. */
export function parseKm(value: string): number | null {
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function kmText(value: number | null | undefined): string {
  return value == null ? '' : String(value);
}

/** "8/11 – 14/11", Sunday to Saturday. */
export function weekDates(weekStart: string): string {
  const end = new Date(`${weekStart}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  return `${formatMonthDay(weekStart)} – ${formatMonthDay(end.toISOString().slice(0, 10))}`;
}

/** Moves a Sunday by whole weeks. */
export function shiftWeek(weekStart: string, weeks: number): string {
  const date = new Date(`${weekStart}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}

export function warningText(warning: SeasonPlanWarning): string {
  switch (warning.code) {
    case 'numbers_pending':
      return tn(warning.count ?? 0, 'One week is still without numbers', '{count} weeks are still without numbers');
    case 'no_weekly_target':
      return t('Set a peak volume for the plan to compute the weeks');
    case 'no_easy_pace':
      return t('Set an easy pace for the athlete to compute the weeks');
    case 'no_race_distance':
      return t('Set the race distance to compute the weeks');
    case 'no_run_days':
      return t('Every day of the week is a rest day for the athlete, so the weeks cannot be computed');
    case 'peak_not_reached':
      return t('The season reaches {km} km a week, below the peak volume', { km: warning.count ?? '' });
    case 'peak_long_not_reached':
      return t('The longest run of the season reaches {km} km, below the peak long run', { km: warning.count ?? '' });
    case 'volume_low_for_distance':
      return t('The peak volume is low for this distance: the long run stays under {km} km. A higher peak long run can be typed by hand', { km: warning.count ?? '' });
    case 'block_no_key_session':
      return t('A block starting in week {week} has no key session', { week: warning.weekNumber ?? '' });
    case 'race_in_taper':
      return t('{race} falls inside the taper, in week {week}', { race: warning.raceName ?? '', week: warning.weekNumber ?? '' });
    case 'races_under_week':
      return t('{race} and {other} are less than a week apart', { race: warning.raceName ?? '', other: warning.otherRaceName ?? '' });
    case 'race_in_sent_week':
      return t('{race} falls in week {week}, which was already sent', { race: warning.raceName ?? '', week: warning.weekNumber ?? '' });
    default:
      return '';
  }
}
