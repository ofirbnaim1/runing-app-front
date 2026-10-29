import type { WeekAutofillAthleteContext, WeekProposalHistory, WorkoutStep } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { normalizeWorkoutType } from '../planning/workout-code.ts';
import { estimateWorkoutForAthlete, type AthletePaceContext } from './athlete-estimate.ts';
import {
  addDays,
  computeWeekAutofill,
  dayIndex,
  eligibleDates,
  isAutofillOrigin,
  isLiveAssignment,
  longRunCapKm,
  MIN_RUN_KM,
  type AutofillAssignment,
  type AutofillInput,
  type AutofillResult,
  type AutofillSuggestion,
  type ProposalMode,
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
  /** Size of the main part (meters, or seconds as meters at 5:00/km): the ladder order. */
  mainVolume: number;
};

export type ProposalInput = AutofillInput & {
  templates: readonly ProposalTemplate[];
  mode?: ProposalMode;
};

/** Weekly growth: 8% of the recent average, at most 5 km. */
const GROWTH_SHARE = 0.08;
const GROWTH_MAX_KM = 5;
const DELOAD_FACTOR = 0.8;
const TAPER_FACTOR = 0.75;
const RACE_WEEK_FACTOR = 0.6;
const LIGHT_FACTOR = 0.8;
const LONG_MAX_SHARE = 0.35;
/** No quality in the 3 days before a race. */
const RACE_CLEAR_DAYS = 3;
/** Under this average a week holds one quality session at most. */
const ONE_QUALITY_UNDER_KM = 25;
const LADDER_UP_SCORE = 90;
const LADDER_SAME_SCORE = 70;

const QUALITY_TYPES = new Set(['tempo', 'intervals', 'repetitions', 'fartlek', 'progression', 'hills']);
/** Quality days in preference order: Tuesday, Thursday, Wednesday, Monday, Sunday, Friday. */
const QUALITY_DAY_ORDER = [2, 4, 3, 1, 0, 5];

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

export function proposalPhase(history: WeekProposalHistory | undefined): ProposalPhase {
  const race = history?.nextRace;
  if (!race) return 'maintenance';
  if (race.weeksOut <= 0) return 'race';
  const weeks = PHASE_WEEKS[raceClass(race.distanceKm)];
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

function qualityTypesFor(phase: ProposalPhase, race: RaceClass): string[] {
  switch (phase) {
    case 'build': return ['intervals', 'tempo', 'hills'];
    case 'specific': return race === 'short' ? ['intervals', 'tempo', 'repetitions'] : ['tempo', 'progression', 'intervals'];
    case 'taper': return ['intervals', 'tempo'];
    case 'race': return [];
    default: return ['fartlek', 'tempo', 'hills', 'progression', 'intervals'];
  }
}

function qualityCountFor(phase: ProposalPhase, averageKm: number | null): number {
  const count = phase === 'build' || phase === 'specific' ? 2 : phase === 'race' ? 0 : 1;
  return averageKm != null && averageKm < ONE_QUALITY_UNDER_KM ? Math.min(1, count) : count;
}

function average(values: readonly number[]): number | null {
  const run = values.filter((value) => value > 0);
  return run.length === 0 ? null : run.reduce((sum, value) => sum + value, 0) / run.length;
}

/** Three weeks in a row that did not drop: the fourth is a lighter one. */
export function isDeloadWeek(recent: readonly number[]): boolean {
  if (recent.length < 3 || recent.some((km) => km <= 0)) return false;
  return recent[0] >= recent[1] && recent[1] >= recent[2];
}

/** The week's km: the recent average grown by 8% (at most 5 km), then the phase and mode factors, at most the coach's target. */
export function proposalVolume(input: {
  history: WeekProposalHistory | undefined;
  targetKm: number | null;
  phase: ProposalPhase;
  mode: ProposalMode;
}): { km: number | null; deload: boolean; averageKm: number | null } {
  const recent = input.history?.recentWeeksKm ?? [];
  const averageKm = average(recent);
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
export function pickOnLadder(input: {
  templates: readonly ProposalTemplate[];
  workoutType: string;
  recent: WeekProposalHistory['recentQuality'];
  lighter: boolean;
}): ProposalTemplate | null {
  const ladder = input.templates
    .filter((template) => normalizeWorkoutType(template.workoutType) === input.workoutType && template.km > 0)
    .sort((a, b) => a.mainVolume - b.mainVolume || a.km - b.km || a.templateId.localeCompare(b.templateId));
  if (ladder.length === 0) return null;
  const last = [...input.recent].reverse().find((item) => normalizeWorkoutType(item.workoutType) === input.workoutType);
  const at = last?.sourceTemplateId ? ladder.findIndex((template) => template.templateId === last.sourceTemplateId) : -1;
  let index = Math.floor((ladder.length - 1) / 3);
  if (last && at >= 0) {
    const score = last.executed ? last.score ?? LADDER_SAME_SCORE : 0;
    const step = score >= LADDER_UP_SCORE ? 1 : score >= LADDER_SAME_SCORE ? 0 : -1;
    index = at + step;
  }
  if (input.lighter) index -= 1;
  return ladder[Math.max(0, Math.min(ladder.length - 1, index))];
}

/** Types in rotation order, the least recently done first. */
function rotate(types: readonly string[], recent: WeekProposalHistory['recentQuality']): string[] {
  const lastSeen = (type: string) => {
    for (let index = recent.length - 1; index >= 0; index -= 1) {
      if (normalizeWorkoutType(recent[index].workoutType) === type) return index;
    }
    return -1;
  };
  return [...types].sort((a, b) => lastSeen(a) - lastSeen(b) || types.indexOf(a) - types.indexOf(b));
}

/** Free days for quality: not the long run's day or a day next to it, not next to another quality, not just before a race. */
export function qualityDates(input: {
  free: readonly string[];
  longDate: string | null;
  hardDates: ReadonlySet<string>;
  raceDates: readonly string[];
  count: number;
}): string[] {
  const picked: string[] = [];
  const blocked = (date: string) => {
    const near = [addDays(date, -1), date, addDays(date, 1)];
    if (input.longDate && near.includes(input.longDate)) return true;
    if (near.some((item) => input.hardDates.has(item) || picked.includes(item))) return true;
    return input.raceDates.some((race) => date <= race && addDays(date, RACE_CLEAR_DAYS) >= race);
  };
  const ordered = [...input.free].sort((a, b) => QUALITY_DAY_ORDER.indexOf(dayIndex(a)) - QUALITY_DAY_ORDER.indexOf(dayIndex(b)) || a.localeCompare(b));
  for (const date of ordered) {
    if (picked.length >= input.count) break;
    if (QUALITY_DAY_ORDER.includes(dayIndex(date)) && !blocked(date)) picked.push(date);
  }
  return picked.sort();
}

function predictedLongDate(free: readonly string[], athlete: WeekAutofillAthleteContext): string | null {
  const preferred = athlete.longRunDay === 5 ? 5 : 6;
  const other = preferred === 6 ? 5 : 6;
  return free.find((date) => dayIndex(date) === preferred) ?? free.find((date) => dayIndex(date) === other) ?? null;
}

function reasonText(input: { phase: ProposalPhase; history: WeekProposalHistory | undefined; volumeKm: number; averageKm: number | null; deload: boolean }): string {
  const race = input.history?.nextRace;
  const parts: string[] = [];
  if (race && input.phase !== 'maintenance') {
    parts.push(race.weeksOut <= 0
      ? t('Race this week')
      : t('{weeks} weeks to {race}', { weeks: race.weeksOut, race: race.title || t('the race') }));
  }
  parts.push(input.averageKm != null
    ? t('{km} km (3-week average {avg})', { km: input.volumeKm, avg: input.averageKm })
    : t('{km} km', { km: input.volumeKm }));
  if (input.deload) parts.push(t('Lighter week after 3 building weeks'));
  return parts.join(' · ');
}

const sameDate = (value: string) => (value || '').slice(0, 10);

/**
 * The proposed week: quality sessions on free days by the layout rules, the long run from the last one, and the
 * autofill's easy runs for the rest of the volume. A "break" week proposes nothing.
 */
export function computeWeekProposal(input: ProposalInput): AutofillResult {
  const { athlete, assignments, weekStart, today } = input;
  const mode = input.mode ?? 'normal';
  const history = athlete.history;
  const phase = proposalPhase(history);
  const volume = proposalVolume({ history, targetKm: athlete.targetKm != null && athlete.targetKm > 0 ? athlete.targetKm : null, phase, mode });
  const review: string[] = [];
  const notes: string[] = [];
  if ((history?.painDates.length ?? 0) > 0) review.push(t('Reported pain in the last 10 days'));
  if (!history || (average(history.recentWeeksKm) == null && history.lastLongKm == null)) review.push(t('No runs in the last 3 weeks'));

  const plain = computeWeekAutofill(input);
  if (volume.km == null) {
    return { ...plain, proposal: { phase: phaseLabel(phase), reason: t('No weekly target and no recent runs'), mode, volumeKm: 0, review, notes } };
  }
  const info = () => ({
    phase: phaseLabel(phase),
    reason: reasonText({ phase, history, volumeKm: volume.km!, averageKm: volume.averageKm, deload: volume.deload }),
    mode,
    volumeKm: mode === 'break' ? 0 : volume.km!,
    review,
    notes,
  });
  if (mode === 'break') {
    return { ...plain, targetKm: plain.targetKm, status: 'no_gap', suggestions: [], suggestedKm: 0, gapKm: 0, extension: null, proposal: info() };
  }

  const days = new Set(Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)));
  const live = assignments.filter((item) => isLiveAssignment(item) && days.has(sameDate(item.scheduledDate)));
  const coachQuality = live.filter((item) => !isAutofillOrigin(item) && QUALITY_TYPES.has(normalizeWorkoutType(item.workoutType)));
  const rejected = new Set(input.rejectedDates ?? []);
  const skip = new Set(input.locks?.skipDates ?? []);
  const free = eligibleDates({ athlete, assignments, weekStart, today, ignore: new Set(input.removableIds ? Array.from(input.removableIds) : []) })
    .filter((date) => !rejected.has(date) && !skip.has(date) && !(input.locks?.runs ?? []).some((run) => run.date === date));
  const longDate = live.some((item) => (item.workoutType ?? '').toLowerCase() === 'long') ? null : predictedLongDate(free, athlete);
  const raceDates = (athlete.blockedDates ?? []).filter((item) => item.reason === 'race').map((item) => sameDate(item.date));
  const lighter = volume.deload || phase === 'taper' || mode === 'light' || review.length > 0;

  const wanted = mode === 'no_quality' ? 0 : Math.max(0, qualityCountFor(phase, volume.averageKm) - coachQuality.length);
  const dates = qualityDates({
    free: free.filter((date) => date !== longDate),
    longDate,
    hardDates: new Set(live.filter((item) => !isAutofillOrigin(item)).map((item) => sameDate(item.scheduledDate))),
    raceDates,
    count: wanted,
  });
  const recent = history?.recentQuality ?? [];
  const types = rotate(qualityTypesFor(phase, raceClass(history?.nextRace?.distanceKm)), recent);
  const picks: AutofillSuggestion[] = [];
  const used = new Set<string>();
  for (const date of dates) {
    const template = types
      .filter((type) => !used.has(type))
      .map((type) => pickOnLadder({ templates: input.templates, workoutType: type, recent, lighter }))
      .find((item): item is ProposalTemplate => item != null);
    if (!template) break;
    used.add(normalizeWorkoutType(template.workoutType));
    picks.push({
      id: `sg:${date}:quality:single`,
      date,
      km: Math.max(1, Math.round(template.km)),
      kind: 'quality',
      slot: 'single',
      target: { mode: 'none' },
      locked: false,
      code: template.code || template.name,
      workoutType: normalizeWorkoutType(template.workoutType) || template.workoutType,
      templateId: template.templateId,
      name: template.name,
    });
  }
  if (wanted > 0 && picks.length < wanted) notes.push(t('Not enough free days or Library workouts for every quality session'));

  // The picks count as planned sessions: the easy runs fill the rest of the volume around them.
  const asAssignments: AutofillAssignment[] = picks.map((pick) => ({
    assignedWorkoutId: `proposal:${pick.date}`,
    scheduledDate: pick.date,
    status: 'assigned',
    workoutType: pick.workoutType,
    code: pick.code,
    estimatedDistanceMeters: pick.km * 1000,
  }));
  const result = computeWeekAutofill({
    ...input,
    athlete: { ...athlete, targetKm: volume.km },
    assignments: [...assignments, ...asAssignments],
    longKm: proposalLongKm({ lastLongKm: history?.lastLongKm, volumeKm: volume.km, easySlowPaceSeconds: athlete.easyTarget.easySlowPaceSeconds, lighter }),
  });
  const suggestions = [...result.suggestions, ...picks].sort((a, b) => a.date.localeCompare(b.date));
  const pickedKm = picks.reduce((sum, pick) => sum + pick.km, 0);
  return {
    ...result,
    // The coach's own target stays the target on the board; the proposal's volume is in `proposal`.
    targetKm: plain.targetKm ?? volume.km,
    plannedQualityKm: Math.round((result.plannedQualityKm - pickedKm) * 10) / 10,
    qualityCount: result.qualityCount - picks.length,
    status: suggestions.length > 0 ? 'ok' : result.status,
    suggestions,
    suggestedKm: result.suggestedKm + pickedKm,
    proposal: info(),
  };
}

/** Ready to approve with the others: has something to approve and nothing to look at first. */
export function isProposalReady(result: AutofillResult | undefined): boolean {
  return Boolean(result?.proposal && result.proposal.review.length === 0 && result.suggestions.length > 0);
}

/** Library workouts as the engine reads them, sized for one athlete's paces (time-only parts at 5:00/km). */
export function toProposalTemplates(
  templates: ReadonlyArray<{ templateId: string; name: string; code?: string | null; workoutType?: string | null; steps?: ReadonlyArray<WorkoutStep> | null }>,
  pace: AthletePaceContext,
): ProposalTemplate[] {
  return templates
    .filter((template) => QUALITY_TYPES.has(normalizeWorkoutType(template.workoutType ?? '')))
    .map((template) => {
      const estimate = estimateWorkoutForAthlete(template.steps ?? [], pace);
      const main = estimate.parts.main;
      const asMeters = (part: { meters: number; seconds: number } | null) => (part ? part.meters || (part.seconds * 1000) / 300 : 0);
      const seconds = estimate.seconds ?? 0;
      const km = (estimate.meters ?? 0) > 0 ? (estimate.meters ?? 0) / 1000 : seconds / 300;
      return {
        templateId: template.templateId,
        name: template.name,
        code: template.code ?? '',
        workoutType: normalizeWorkoutType(template.workoutType ?? ''),
        km: Math.round(km * 10) / 10,
        mainVolume: Math.round(asMeters(main)),
      };
    })
    .filter((template) => template.km > 0);
}
