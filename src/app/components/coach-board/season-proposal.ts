import type { SeasonPlan, SeasonWeek, WeekProposalSeason } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { sessionLabel } from '../../utils/seasonPlan.ts';
import { normalizeWorkoutType } from '../planning/workout-code.ts';
import { codeTypeOf } from '../planning/workout-code-reading.ts';
import { fallbackFastKm, hasFastPart, longRunText, readShape, shapePace } from '../../utils/longRunShapes.ts';
import type { ProposalTemplate } from './week-proposal.ts';
import { proposalMayGive } from './short-hills.ts';
import { PROPOSAL_CHECK, QUALITY_FLOOR_FREE, RISE_MAX_SHARE } from './proposal-check.ts';
import { LONG_SHAPE_PICK_PREFIX, longSegmentsCandidate, longShapeCell } from './season-long-shapes.ts';
import { fixedKm, segmentText } from '../../utils/longSegments.ts';

// The weekly proposal built from the approved season plan: the week's volume, long run and sessions are the plan's,
// the Library gives each session its workout. Pure helpers, tested in week-proposal.test.ts.

/** A season session kind as the Library knows it: the type of its ladder and the pace anchor its code carries. */
const KIND_TYPES: Record<string, { type: string; pace?: string }> = {
  repetitions: { type: 'repetitions', pace: 'R' },
  intervals: { type: 'intervals', pace: 'I' },
  intervals_5k: { type: 'intervals', pace: '5K' },
  intervals_10k: { type: 'intervals', pace: '10K' },
  tempo_t: { type: 'tempo', pace: 'T' },
  tempo_15k: { type: 'tempo', pace: '15K' },
  tempo_hm: { type: 'tempo', pace: 'HM' },
  tempo_m: { type: 'tempo', pace: 'M' },
  progression: { type: 'progression' },
  fartlek: { type: 'fartlek' },
  hills: { type: 'hills' },
};

/** Kinds that are a quality session of the week but have no Library family to pick from: the coach chooses by hand. */
const HAND_PICKED_KINDS = new Set(['test', 'other']);

const KEY_DAY = 1;
const SECOND_DAY = 3;

const firstKind = (...candidates: Array<string | null | undefined>) => candidates.find((value) => value) ?? null;

/**
 * A week of a season plan as the weekly proposal reads it, draft or approved: the same mapping as the server's
 * SeasonWeekForProposal, so the season editor can show the week the proposal will build before the plan is saved.
 */
export function seasonWeekForProposal(plan: SeasonPlan, week: SeasonWeek): WeekProposalSeason {
  const block = plan.blocks.find((item) => item.phase === week.phase);
  const keyKind = firstKind(week.keySessionTurn, block?.keySession);
  const secondKind = firstKind(week.secondSession, week.secondSessionTurn, block?.secondSession);
  const longKind = firstKind(week.longRun, week.longRunTurn, block?.longRun);
  return {
    weekNumber: week.number,
    totalWeeks: plan.weeks.length,
    phase: week.phase,
    deload: week.deload,
    recovering: Boolean(week.recovering),
    postRace: week.postRace,
    raceName: plan.raceName,
    raceDate: plan.raceDate,
    raceDistanceKm: plan.raceDistanceKm ?? null,
    plannedKm: week.plannedKm ?? null,
    longKm: week.longKm ?? null,
    longRun: longKind,
    longRunOther: longKind === 'other' ? block?.longRunOther ?? null : null,
    marathonKmInLong: week.marathonKmInLong ?? null,
    halfMarathonKmInLong: week.halfMarathonKmInLong ?? null,
    keySession: keyKind,
    keySessionOther: keyKind === 'other' ? block?.keySessionOther ?? null : null,
    keySessionCode: week.keySessionCode ?? null,
    keySessionKm: week.keySessionKm ?? null,
    keySessionDay: week.keySessionDay ?? KEY_DAY,
    marathonKmInKey: week.marathonKmInKey ?? null,
    secondSession: secondKind,
    secondSessionOther: secondKind === 'other' ? block?.secondSessionOther ?? null : null,
    secondSessionKm: week.secondSessionKm ?? null,
    secondSessionDay: week.secondSessionDay ?? SECOND_DAY,
    note: week.note ?? null,
    races: week.races.map((race) => ({
      name: race.name,
      date: race.date,
      distanceKm: race.distanceKm ?? null,
      priority: race.priority,
      replacesKeySession: race.replacesKeySession,
      replacesLong: Boolean(race.replacesLong),
    })),
  };
}

export type SeasonSession = {
  role: 'key' | 'second';
  kind: string;
  label: string;
  /** Main part km the plan gave the session; null when the plan has no number for it. */
  km: number | null;
  /** 0 = Sunday. */
  day: number;
  /** The ladder type and pace anchor; null for a kind the Library cannot serve. `fallbackPace`: the pace to pick at when the Library has nothing at `pace`. */
  library: { type: string; pace?: string; fallbackPace?: string } | null;
  /** A Library code the coach chose for this week only. */
  code?: string | null;
};

/** The week's quality sessions by the season plan, the key one first. A race in the week takes the key session's place. */
export function seasonSessions(season: WeekProposalSeason): SeasonSession[] {
  const raceReplacesKey = (season.races ?? []).some((race) => race.replacesKeySession !== false);
  const sessions: SeasonSession[] = [];
  // The plan sized this week's work: a Library session it gave no km to is one the plan left out (a low-volume week
  // holds one quality session), not a session of any size.
  const sized = (season.keySessionKm ?? 0) > 0 || (season.secondSessionKm ?? 0) > 0;
  const add = (role: 'key' | 'second', kind: string | null | undefined, other: string | null | undefined, km: number | null | undefined, day: number, code?: string | null) => {
    if (!kind || !(kind in KIND_TYPES || HAND_PICKED_KINDS.has(kind))) return;
    if (sized && !code && kind in KIND_TYPES && !((km ?? 0) > 0)) return;
    sessions.push({ role, kind, label: sessionLabel(kind, other), km: km ?? null, day, library: KIND_TYPES[kind] ?? null, code });
  };
  if (!raceReplacesKey) add('key', season.keySession, season.keySessionOther, season.keySessionKm, season.keySessionDay, season.keySessionCode);
  add('second', season.secondSession, season.secondSessionOther, season.secondSessionKm, season.secondSessionDay);
  return atGoalPace(sessions, season);
}

/**
 * A half or a marathon as the goal: a threshold tempo of the build and specific weeks runs at the goal pace instead
 * (his answer, 2026-12-12: "the tempo at goal pace from the build phase"; Michael, a half ahead, got tempo at T).
 * The coach's own code for the week stays, and so does a week that already has a tempo at the goal pace.
 */
function atGoalPace(sessions: SeasonSession[], season: WeekProposalSeason): SeasonSession[] {
  const km = season.raceDistanceKm ?? 0;
  const goal = km >= 40 ? 'tempo_m' : km >= 20 ? 'tempo_hm' : null;
  if (!goal || !['build', 'specific'].includes(season.phase) || sessions.some((session) => session.kind === goal)) return sessions;
  const at = sessions.findIndex((session) => session.kind === 'tempo_t' && !session.code);
  if (at < 0) return sessions;
  return sessions.map((session, index) => (index === at ? { ...session, kind: goal, label: sessionLabel(goal, null), library: { ...KIND_TYPES[goal], fallbackPace: 'T' } } : session));
}

/** The long-run day (Saturday) and the days next to it: a race there takes the long's place (server SeasonPlanShape.NearLongDay). */
function nearLongDay(date: string): boolean {
  const day = new Date(`${date.slice(0, 10)}T12:00:00Z`).getUTCDay();
  return day === 5 || day === 6 || day === 0;
}

/**
 * The coach, 2026-11-28: a race in the calendar must affect the season plan. A B or C race of this week that the
 * stored plan does not hold yet (entered after the plan was built, or in a week already running) joins the plan's
 * week exactly as the plan's own races do: next to the long-run day it takes the long's place, on any other day the
 * key session's. An A race is the plan's goal and makes a race week on its own; a race with no priority counts as B.
 */
export function withCalendarRaces(season: WeekProposalSeason, blocked: ReadonlyArray<{ date: string; reason: string; title?: string | null; distanceKm?: number | null; racePriority?: string | null }> | null | undefined, weekStart: string): WeekProposalSeason {
  const start = Date.parse(`${weekStart.slice(0, 10)}T12:00:00Z`);
  const inWeek = (date: string) => {
    const offset = Math.round((Date.parse(`${date.slice(0, 10)}T12:00:00Z`) - start) / 86_400_000);
    return offset >= 0 && offset < 7;
  };
  const known = new Set((season.races ?? []).map((race) => race.date.slice(0, 10)));
  const extra = (blocked ?? [])
    .filter((item) => item.reason === 'race' && inWeek(item.date) && !known.has(item.date.slice(0, 10)))
    .map((item) => ({ item, priority: (item.racePriority ?? '').trim().toUpperCase() || 'B' }))
    .filter(({ priority }) => priority === 'B' || priority === 'C')
    .map(({ item, priority }) => ({
      name: item.title ?? '',
      date: item.date.slice(0, 10),
      distanceKm: item.distanceKm ?? null,
      priority,
      replacesKeySession: !nearLongDay(item.date),
      replacesLong: nearLongDay(item.date),
    }));
  return extra.length ? { ...season, races: [...(season.races ?? []), ...extra] } : season;
}

/**
 * The plan's sessions the coach has not already covered: each quality session he scheduled himself this week takes
 * out the plan's session of its type (at its pace when two share the type), else the plan's last session. Without
 * it a tempo he put on Tuesday left the plan's tempo in place and the week got two (Aviv, 2026-11-28).
 */
export function unmatchedSessions(sessions: readonly SeasonSession[], coach: ReadonlyArray<{ workoutType?: string | null; code?: string | null }>): SeasonSession[] {
  const left = [...sessions];
  for (const item of coach) {
    if (left.length === 0) break;
    const type = normalizeWorkoutType(item.workoutType) || codeTypeOf(item.code);
    const anchor = codeAnchor(item.code ?? '');
    const sameType = left.filter((session) => session.library?.type === type);
    const match = sameType.find((session) => anchor != null && session.library?.pace === anchor) ?? sameType[0] ?? left[left.length - 1];
    left.splice(left.indexOf(match), 1);
  }
  return left;
}

/** The pace anchor a workout's code runs at ("TMPO · 8K@HM" → HM), else null. */
function codeAnchor(code: string): string | null {
  const match = /@(5K|10K|15K|HM|M|T|I|R)\b/i.exec(code);
  return match ? match[1].toUpperCase() : null;
}

/**
 * The Library workout for a season session: of its type, at its pace when the Library has one, the one whose main
 * part is nearest the plan's km. The coach's own code for the week wins over all of it.
 */
/** How far from the plan's km the athlete's own step may take a season session. */
export const SEASON_STEP_BAND = 0.2;

/** The athlete's last session of the type: the Library workout they got, and the step their run and rating give. */
export type SeasonLast = { templateId: string; step: -1 | 0 | 1; why: string; ranTwice?: boolean };

/** `below`: the next smaller workout of the same kind and pace, the one the athlete may take to share a session. */
/** `samePace`: a workout at the very paces of a session already in the week; left out when the kind has others. */
export function seasonPick(templates: readonly ProposalTemplate[], session: SeasonSession, last?: SeasonLast | null, lowerCause?: string, samePace?: (template: ProposalTemplate) => boolean): { template: ProposalTemplate; why: string; below?: ProposalTemplate; pool: ProposalTemplate[] } | null {
  const step = seasonStep(templates, session, last, samePace);
  if (!step) return null;
  const pick = floored(step, session);
  const pool = pick.pool;
  const floorFree = !session.library || QUALITY_FLOOR_FREE.has(session.library.type);
  const belowOf = (template: ProposalTemplate) => {
    const smaller = pool.filter((item) => item.mainVolume < template.mainVolume && (floorFree || work(item) >= PROPOSAL_CHECK.floorSeconds));
    return smaller[smaller.length - 1];
  };
  if (!lowerCause || pool.length === 0) return { template: pick.template, why: pick.why, below: belowOf(pick.template), pool };
  // One step down for a cause of the week (a tired athlete): the next smaller workout of the same kind and pace.
  const lower = belowOf(pick.template);
  if (!lower) return { template: pick.template, why: pick.why, pool };
  return { template: lower, why: `${pick.why} · ${t('one step down: {cause}', { cause: lowerCause })}`, below: belowOf(lower), pool };
}

/** Seconds of work, as `workSeconds` in week-proposal.ts reads it (importing it would be circular). */
const work = (template: ProposalTemplate) => template.mainSeconds ?? template.mainVolume * 0.3;

/**
 * No quality session under 12 minutes of work (r-floor), on the season path too: a plan's small key session (Tamara,
 * 1 km of fartlek, 7 minutes) goes up to the smallest Library workout of its kind at 12 minutes. The coach's own code
 * for the week stays as he wrote it.
 */
function floored(pick: { template: ProposalTemplate; why: string; pool: ProposalTemplate[] }, session: SeasonSession) {
  if (pick.pool.length === 0 || !session.library || QUALITY_FLOOR_FREE.has(session.library.type) || work(pick.template) >= PROPOSAL_CHECK.floorSeconds) return pick;
  const up = pick.pool.filter((item) => work(item) >= PROPOSAL_CHECK.floorSeconds).sort((a, b) => work(a) - work(b))[0];
  if (!up) return pick;
  return { ...pick, template: up, why: `${pick.why} · ${t('raised to {minutes}m of work: no quality session under 12 minutes', { minutes: Math.round(work(up) / 60) })}` };
}

function seasonStep(templates: readonly ProposalTemplate[], session: SeasonSession, last?: SeasonLast | null, samePace?: (template: ProposalTemplate) => boolean): { template: ProposalTemplate; why: string; pool: ProposalTemplate[] } | null {
  if (session.code) {
    const own = templates.find((template) => template.code === session.code || template.name === session.code);
    if (own) return { template: own, why: t('Season plan: {kind}, your code for this week', { kind: session.label }), pool: [] };
  }
  if (!session.library) return null;
  const ofType = templates.filter((template) => !template.sharpener && !template.longEasy && !template.longFinish && proposalMayGive(template)
    && normalizeWorkoutType(template.workoutType) === session.library!.type && template.km > 0);
  const paced = (pace: string | undefined) => (pace ? ofType.filter((template) => codeAnchor(template.code) === pace) : []);
  const atPace = paced(session.library.pace).length > 0 ? paced(session.library.pace) : paced(session.library.fallbackPace);
  const ofKind = atPace.length > 0 ? atPace : ofType;
  // Two sessions of one week never run at the very same paces: the kind's workouts at another pace, when it has some.
  const otherPace = samePace ? ofKind.filter((template) => !samePace(template)) : ofKind;
  const pool = otherPace.length > 0 ? otherPace : ofKind;
  if (pool.length === 0) return null;
  const sorted = [...pool].sort((a, b) => a.mainVolume - b.mainVolume || a.templateId.localeCompare(b.templateId));
  const wanted = session.km != null && session.km > 0 ? session.km * 1000 : null;
  const template = wanted == null
    ? sorted[Math.floor((sorted.length - 1) / 2)]
    : sorted.reduce((best, item) => (Math.abs(item.mainVolume - wanted) < Math.abs(best.mainVolume - wanted) ? item : best), sorted[0]);
  const why = wanted == null
    ? t('Season plan: {kind}', { kind: session.label })
    : t('Season plan: {kind}, {km} km of work', { kind: session.label, km: session.km });
  // The athlete's own step: from the workout they last got of this type, one step by their run and their rating,
  // kept near the plan's km so the plan still sets the size of the week's work.
  const done = last ? templates.find((item) => item.templateId === last.templateId) : undefined;
  if (!last || !done || normalizeWorkoutType(done.workoutType) !== session.library.type) return { template, why, pool: sorted };
  const exact = sorted.findIndex((item) => item.templateId === last.templateId);
  const at = exact >= 0 ? exact : sorted.reduce((best, item, index) => (Math.abs(item.mainVolume - done.mainVolume) < Math.abs(sorted[best].mainVolume - done.mainVolume) ? index : best), 0);
  const next = sorted[Math.max(0, Math.min(sorted.length - 1, at + last.step))];
  // A step up of over 30% more work than the last one waits a week on the same step.
  const jump = last.step > 0 && !last.ranTwice && work(next) > work(done) * (1 + RISE_MAX_SHARE);
  const stepped = jump ? sorted[at] : next;
  if (jump) last = { ...last, why: t('Same step: the next one is over {percent}% more work than the last one', { percent: Math.round(RISE_MAX_SHARE * 100) }) };
  if (wanted == null) return { template: stepped, why: `${why} · ${last.why}`, pool: sorted };
  const near = sorted.filter((item) => Math.abs(item.mainVolume - wanted) <= wanted * SEASON_STEP_BAND);
  const band = near.length > 0 ? near : [template];
  if (band.includes(stepped)) return { template: stepped, why: `${why} · ${last.why}`, pool: sorted };
  const held = band.reduce((best, item) => (Math.abs(item.mainVolume - stepped.mainVolume) < Math.abs(best.mainVolume - stepped.mainVolume) ? item : best), band[0]);
  return { template: held, why: `${why} · ${t("{step}, kept within {percent}% of the plan's size", { step: last.why, percent: Math.round(SEASON_STEP_BAND * 100) })}`, pool: sorted };
}

export type SeasonLongChoice = { template: ProposalTemplate; why: string } | null;

/**
 * The long run of the week by the plan's shape (2026-11-21): the shape, its pace and the week's fast km pick the cell
 * of its Library family, and a Library workout with the same code stands in. A plain easy long, "other" or a cell
 * beyond the caps is the plain long run at easy pace.
 */
export function seasonLongChoice(
  templates: readonly ProposalTemplate[],
  season: WeekProposalSeason,
  km: number,
  progressionPace: 'M' | 'HM',
): SeasonLongChoice {
  const plain = () => {
    const easies = templates.filter((template) => template.longEasy);
    if (easies.length === 0) return null;
    const easy = easies.reduce((best, item) => (Math.abs(item.km - km) < Math.abs(best.km - km) ? item : best), easies[0]);
    return { template: easy, why: t('Long run {km} km from the season plan', { km: easy.km }) };
  };
  const { shape, pace: saved } = readShape(season.longRun, season.longRunPace);
  // The coach's segments (sized for the week by the server): their own workout, or the Library's with the same code.
  if (season.longRunSegments?.length && shape !== 'other') {
    const built = longSegmentsCandidate(season.longRunSegments, shape === 'easy' && Boolean(season.longRunStrides));
    const own = templates.find((template) => template.code === built.code && normalizeWorkoutType(template.workoutType) === 'long'
      && !template.templateId.startsWith(LONG_SHAPE_PICK_PREFIX));
    const fast = season.longRunSegments.find((segment) => segment.pace === 'M' || segment.pace === 'HM' || segment.pace === 'T');
    const template: ProposalTemplate = {
      templateId: own?.templateId ?? built.templateId,
      name: own?.name ?? built.name,
      code: built.code,
      workoutType: 'long',
      km: built.km,
      mainVolume: (fixedKm(season.longRunSegments) || built.km) * 1000,
      ...(fast ? { longFinish: fast.pace as 'M' | 'HM' | 'T' } : { longEasy: true }),
    };
    return { template, why: `${t('Long run {km} km from the season plan', { km: built.km })} · ${segmentsWhy(season)}` };
  }
  if (!shape || shape === 'other' || (shape === 'easy' && !season.longRunStrides)) return plain();
  const pace = hasFastPart(shape) ? (shapePace(shape, saved, season.raceDistanceKm) ?? progressionPace) : null;
  const fastKm = pace ? season.longFastKm ?? fallbackFastKm(pace, km) : null;
  const cell = longShapeCell({ shape, pace, km, fastKm, strides: season.longRunStrides });
  if (!cell) return plain();
  const own = templates.find((template) => template.code === cell.code && normalizeWorkoutType(template.workoutType) === 'long'
    && !template.templateId.startsWith(LONG_SHAPE_PICK_PREFIX));
  const template: ProposalTemplate = {
    templateId: own?.templateId ?? `${LONG_SHAPE_PICK_PREFIX}${cell.key}`,
    name: own?.name ?? cell.code,
    code: cell.code,
    workoutType: 'long',
    km,
    mainVolume: (fastKm ?? km) * 1000,
    ...(pace ? { longFinish: pace } : { longEasy: true }),
  };
  const why = fastKm && (pace === 'M' || pace === 'HM' || pace === 'T')
    ? t('Long run {km} km from the season plan, {part} km at {pace}', { km, part: fastKm, pace })
    : t('Long run {km} km from the season plan', { km });
  const shown = longRunText({ kind: shape, pace, paceOther: season.longRunPaceOther, strides: season.longRunStrides, raceKm: season.raceDistanceKm });
  return { template, why: `${why} · ${shown}` };
}

/** The coach's segments in a line, the filler left out: "5 ק"מ בקצב HM". */
function segmentsWhy(season: WeekProposalSeason): string {
  const shown = (season.longRunSegments ?? []).filter((segment) => !segment.fill || (season.longRunSegments ?? []).length === 1);
  return shown.map((segment) => segmentText(segment, null)).join(' · ');
}

/** The season phase as the proposal names its phases. */
export function seasonPhase(season: WeekProposalSeason): 'build' | 'specific' | 'taper' {
  return season.phase === 'specific' || season.phase === 'taper' ? season.phase : 'build';
}

/** "Why this week" for a week built from the season plan. */
export function seasonWhyLines(input: {
  season: WeekProposalSeason;
  phaseLabel: string;
  volumeKm: number;
  longKm: number | undefined;
  sessions: readonly SeasonSession[];
  mode: 'normal' | 'light' | 'no_quality' | 'break';
  /** Km of the plan's week that fit nowhere. */
  droppedKm?: number;
}): string[] {
  const { season } = input;
  // A training block has no race to name: saying "to the race" would be false.
  const lines = [season.noRace
    ? t('{phase}: week {n} of {total} in the training block', { phase: input.phaseLabel, n: season.weekNumber, total: season.totalWeeks })
    : t('{phase}: week {n} of {total} in the season plan to {race}', {
      phase: input.phaseLabel, n: season.weekNumber, total: season.totalWeeks, race: season.raceName || t('the race'),
    })];
  const dropped = input.droppedKm ?? 0;
  lines.push(dropped > 0
    ? t('{km} km: the season plan gives {target} km, and {dropped} km do not fit the free days', { km: input.volumeKm - dropped, target: input.volumeKm, dropped })
    : t("{km} km: the week's volume in the season plan", { km: input.volumeKm }));
  if (season.recovering) lines.push(t('Recovery week after the race, in the season plan'));
  else if (season.deload) lines.push(t('Lighter week in the season plan'));
  if (input.mode === 'light') lines.push(t('You chose a light week'));
  if (input.longKm != null && season.longRunSegments?.length) {
    lines.push(`${t('Long run {km} km from the season plan', { km: input.longKm })} · ${segmentsWhy(season)}`);
  } else if (input.longKm != null) {
    const { shape, pace: saved } = readShape(season.longRun, season.longRunPace);
    const pace = shapePace(shape, saved, season.raceDistanceKm);
    const part = pace && season.longFastKm && (pace === 'M' || pace === 'HM' || pace === 'T') ? { part: season.longFastKm, pace } : null;
    lines.push(part
      ? t('Long run {km} km from the season plan, {part} km at {pace}', { km: input.longKm, part: part.part, pace: part.pace })
      : t('Long run {km} km from the season plan', { km: input.longKm }));
  }
  if ((season.races ?? []).some((race) => race.replacesKeySession !== false)) lines.push(t("A race this week takes the key session's place, as the season plan says"));
  if (input.mode === 'no_quality') lines.push(t('No quality this week, as you chose'));
  else if (input.sessions.length > 0) lines.push(input.sessions.map((session) => session.label).join(' · '));
  return lines;
}
