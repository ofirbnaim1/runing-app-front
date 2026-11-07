import type {
  SaveSeasonPlanRequest,
  SeasonBlock,
  SeasonPhase,
  SeasonPlan,
  SeasonPlanWarning,
  SeasonWeek,
} from '../api/planning-contracts';
import { t, tn } from '../i18n/i18n.ts';
import { formatMonthDay } from './coachGlass.ts';

// Pure rules of the coach's season plan screens. The server owns the calendar; this reads it for display.

export const SESSION_KINDS = ['tempo_t', 'tempo_m', 'intervals', 'progression', 'intervals_progression', 'other'] as const;
export const LONG_RUN_KINDS = ['easy', 'progressive_finish', 'marathon_part', 'other'] as const;

export function phaseLabel(phase: SeasonPhase): string {
  if (phase === 'specific') return t('Specific');
  if (phase === 'taper') return t('Taper');
  return t('Build');
}

export function sessionLabel(kind: string | null | undefined, other?: string | null): string {
  switch (kind) {
    case 'tempo_t': return t('Tempo T');
    case 'tempo_m': return t('Tempo M');
    case 'intervals': return t('Intervals');
    case 'progression': return t('Progression');
    case 'intervals_progression': return t('Alternating');
    case 'other': return other?.trim() || t('Other');
    default: return '';
  }
}

export function longRunLabel(kind: string | null | undefined, other?: string | null): string {
  switch (kind) {
    case 'easy': return t('Easy');
    case 'progressive_finish': return t('Progressive finish');
    case 'marathon_part': return t('Part at marathon pace');
    case 'other': return other?.trim() || t('Other');
    default: return '';
  }
}

export function blockOf(plan: SeasonPlan, week: SeasonWeek): SeasonBlock | undefined {
  return plan.blocks.find((block) => block.phase === week.phase);
}

/** What this week trains: its own choice, else its block's. A race takes the key slot and leaves no second session. */
export function weekSessions(plan: SeasonPlan, week: SeasonWeek): { key: string; second: string; longRun: string } {
  const block = blockOf(plan, week);
  const race = week.races.find((item) => item.replacesKeySession);
  const longRun = week.longRun
    ? longRunLabel(week.longRun, week.longRun === block?.longRun ? block?.longRunOther : null)
    : longRunLabel(block?.longRun, block?.longRunOther);
  if (race) return { key: race.name, second: '', longRun };
  return {
    key: week.keySessionCode || sessionLabel(block?.keySession, block?.keySessionOther),
    second: week.secondSession
      ? sessionLabel(week.secondSession, week.secondSession === block?.secondSession ? block?.secondSessionOther : null)
      : sessionLabel(block?.secondSession, block?.secondSessionOther),
    longRun,
  };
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

export type ArcBar = { number: number; phase: SeasonPhase; height: number; race: boolean; deload: boolean; pending: boolean };

const ARC_FLAT = 0.7;
const ARC_LIGHT = 0.46;
const ARC_FLOOR = 0.12;

/**
 * The arc's bars. A week with a number is scaled to the biggest week; a week still without one keeps a neutral
 * flat shape (lighter weeks shorter, taper stepping down), never a made-up volume.
 */
export function arcBars(plan: SeasonPlan): ArcBar[] {
  const peak = Math.max(0, ...plan.weeks.map((week) => week.plannedKm ?? 0));
  const taper = plan.weeks.filter((week) => week.phase === 'taper');
  return plan.weeks.map((week) => {
    const pending = week.plannedKm == null;
    const race = week.races.length > 0;
    let height = ARC_FLAT;
    if (!pending && peak > 0) height = Math.max(ARC_FLOOR, week.plannedKm! / peak);
    else if (week.phase === 'taper') height = ARC_FLAT * (1 - (taper.indexOf(week) + 1) / (taper.length + 1));
    else if (week.deload || race) height = ARC_LIGHT;
    return { number: week.number, phase: week.phase, height, race, deload: week.deload, pending };
  });
}

export function toSaveRequest(plan: SeasonPlan): SaveSeasonPlanRequest {
  return {
    raceGoalId: plan.raceGoalId,
    startWeek: plan.startWeek,
    deloadEvery: plan.deloadEvery,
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

const COACH_NUMBERS = ['plannedKm', 'longKm', 'marathonKmInLong'] as const;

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

const MAX_WEEKLY_TARGET_KM = 300;

/** The km to write to the weekly target, or null when the typed text is not a new valid target. */
export function peakToSave(text: string, current: number | null | undefined): number | null {
  const km = parseKm(text);
  return km == null || km <= 0 || km > MAX_WEEKLY_TARGET_KM || km === current ? null : km;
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
    case 'block_no_key_session':
      return t('A block starting in week {week} has no key session', { week: warning.weekNumber ?? '' });
    case 'race_in_taper':
      return t('{race} falls inside the taper, in week {week}', { race: warning.raceName ?? '', week: warning.weekNumber ?? '' });
    case 'races_under_week':
      return t('{race} and {other} are less than a week apart', { race: warning.raceName ?? '', other: warning.otherRaceName ?? '' });
    default:
      return '';
  }
}
