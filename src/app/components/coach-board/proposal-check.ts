import type { WeekAutofillAthleteContext } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { normalizeWorkoutType } from '../planning/workout-code.ts';
import { longestClimbSeconds, HILL_CLIMB_MAX_SECONDS } from './short-hills.ts';
import { addDays, dayIndex, easyDayCapKm, type AutofillAssignment, type AutofillResult } from './week-autofill.ts';

/**
 * One check of the coach's rules on every proposed week, whatever path built it (run/walk ladder, first week, season
 * plan, the plain week). It reads only the result, not how it was built, so a path that forgets a rule is caught here.
 * Nothing is blocked: a finding goes to "worth a look before approving" and keeps the week out of "approve all".
 * Wave 2 of the auto-proposal work, 2026-11-29.
 */

export type ProposalCheckRule = 'back_to_back' | 'too_many_hard' | 'easy_over_long' | 'under_floor' | 'long_hill' | 'strong_long_twice' | 'on_a_day_off';

export type ProposalCheckFinding = { rule: ProposalCheckRule; date?: string; text: string };

/** The coach's own numbers (week-build method 2026-11-14 and the wave-2 rules of 2026-11-29). */
/**
 * The most one week may rise above what was really done (the coach's answer, 2026-12-12): a step up is at most 30%
 * more work than the last session of its type had, and a season week at most 30% more km than the strongest of the
 * last 3 weeks. Michael got 12×1m after 9×45s; Tamara's plan gave 22 km after a strongest week of 10.
 */
export const RISE_MAX_SHARE = 0.3;

export const PROPOSAL_CHECK = {
  /** Quality sessions and the long run together, at most. */
  hardPerWeek: 3,
  /** Work of a quality session, at least (repetitions, strides and hills are short by nature). */
  floorSeconds: 12 * 60,
  /** The last long run looked at for the turn. */
  longTurnDays: 13,
} as const;

export const QUALITY_FLOOR_FREE: ReadonlySet<string> = new Set(['repetitions', 'strides', 'hills']);
const NOT_HARD = new Set(['', 'easy', 'recovery', 'runwalk', 'strides', 'other']);

type CheckInput = {
  athlete: WeekAutofillAthleteContext;
  assignments: readonly AutofillAssignment[];
  weekStart: string;
  /** The work of the main part of each Library workout, in seconds (the floor needs it). */
  workOf?: (templateId: string) => number | null;
  /** The proposal's phase is the specific one: a strong long run every week is the plan. */
  specificPhase?: boolean;
};

const dayLabel = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;
const isLong = (type: string | null | undefined, code: string | null | undefined) =>
  normalizeWorkoutType(type) === 'long' || /^(LONG|LNG)\b/i.test((code ?? '').trim());
/** A part faster than plain easy: "@M", "@T", "@E-15s". */
const strongLong = (code: string | null | undefined) =>
  [...(code ?? '').matchAll(/@([A-Za-z0-9]+(?:[-+]\d+s?)?)/g)].some((match) => match[1].toUpperCase() !== 'E');

export function checkProposal(input: CheckInput, result: AutofillResult): ProposalCheckFinding[] {
  const findings: ProposalCheckFinding[] = [];
  const add = (rule: ProposalCheckRule, text: string, date?: string) => findings.push({ rule, text, date });
  const weekEnd = addDays(input.weekStart, 6);
  const inWeek = (date: string) => date >= input.weekStart && date <= weekEnd;
  const live = input.assignments.filter((item) => inWeek(item.scheduledDate.slice(0, 10)) && item.status !== 'cancelled' && !(result.removableIds ?? []).includes(item.assignedWorkoutId));
  const proposed = result.suggestions.filter((item) => inWeek(item.date));

  // The hard days of the week: the coach's own sessions and the proposed ones.
  const hard = [
    ...live.filter((item) => !NOT_HARD.has(normalizeWorkoutType(item.workoutType)) || isLong(item.workoutType, item.code)).map((item) => item.scheduledDate.slice(0, 10)),
    ...proposed.filter((item) => item.kind === 'quality' || item.kind === 'long').map((item) => item.date),
  ];
  const hardDays = [...new Set(hard)].sort();
  const proposedHard = new Set(proposed.filter((item) => item.kind !== 'easy').map((item) => item.date));
  for (let index = 1; index < hardDays.length; index += 1) {
    const [before, day] = [hardDays[index - 1], hardDays[index]];
    // Only when the proposal made it: two the coach placed himself are his choice.
    if (addDays(before, 1) === day && (proposedHard.has(before) || proposedHard.has(day))) {
      add('back_to_back', t('Two hard days in a row: {first} and {second}', { first: dayLabel(before), second: dayLabel(day) }), day);
    }
  }
  if (hard.length > PROPOSAL_CHECK.hardPerWeek && proposedHard.size > 0) {
    add('too_many_hard', t('{count} hard sessions this week with the long run (at most {max})', { count: hard.length, max: PROPOSAL_CHECK.hardPerWeek }));
  }

  // An easy run at most the approved cap: the higher of 60% of the long run and 20% of the week (never under the
  // shortest run the app gives), the same cap the engine sizes with.
  const longKm = Math.max(0, ...proposed.filter((item) => item.kind === 'long').map((item) => item.km),
    ...live.filter((item) => isLong(item.workoutType, item.code)).map((item) => (item.estimatedDistanceMeters ?? 0) / 1000));
  if (longKm > 0) {
    const capKm = easyDayCapKm(result.targetKm ?? result.suggestedKm, longKm);
    for (const easy of proposed.filter((item) => item.kind === 'easy')) {
      if (easy.km > capKm + 0.5) {
        add('easy_over_long', t('Easy run of {km} km on {day}: over the {cap} km cap (60% of the long run or 20% of the week)', { km: easy.km, day: dayLabel(easy.date), cap: capKm }), easy.date);
      }
    }
  }

  for (const item of proposed.filter((entry) => entry.kind === 'quality')) {
    const type = normalizeWorkoutType(item.workoutType);
    const work = item.templateId && input.workOf ? input.workOf(item.templateId) : null;
    if (!QUALITY_FLOOR_FREE.has(type) && work != null && work > 0 && work < PROPOSAL_CHECK.floorSeconds) {
      add('under_floor', t('{code} on {day}: {minutes}m of work, under 12 minutes', { code: item.code || item.name || '', day: dayLabel(item.date), minutes: Math.round(work / 60) }), item.date);
    }
    if (type === 'hills' && longestClimbSeconds(item.code ?? '') > HILL_CLIMB_MAX_SECONDS) {
      add('long_hill', t('{code} on {day}: a climb over {seconds} seconds', { code: item.code ?? '', day: dayLabel(item.date), seconds: HILL_CLIMB_MAX_SECONDS }), item.date);
    }
  }

  // Strong and plain long runs take turns, outside the specific phase.
  const long = proposed.find((item) => item.kind === 'long');
  if (long && !input.specificPhase && strongLong(long.code)) {
    const from = addDays(input.weekStart, -PROPOSAL_CHECK.longTurnDays);
    const last = (input.athlete.history?.recentQuality ?? [])
      .filter((item) => isLong(item.workoutType, item.code) && item.date.slice(0, 10) >= from && item.date.slice(0, 10) < input.weekStart)
      .sort((a, b) => a.date.localeCompare(b.date))
      .pop();
    if (last && strongLong(last.code)) {
      add('strong_long_twice', t('A strong long run again on {day}: the last one ({last}) was strong too', { day: dayLabel(long.date), last: dayLabel(last.date.slice(0, 10)) }), long.date);
    }
  }

  // Nothing on a day the athlete is away, or on a rest day.
  const rest = new Set(input.athlete.restDaysThisWeek ?? input.athlete.restDays ?? []);
  const blocked = new Set((input.athlete.blockedDates ?? []).map((item) => item.date.slice(0, 10)));
  for (const item of proposed) {
    if (blocked.has(item.date) || rest.has(dayIndex(item.date))) {
      add('on_a_day_off', t('A run proposed on {day}, a day off', { day: dayLabel(item.date) }), item.date);
    }
  }
  return findings;
}

/** The findings, as lines of "worth a look before approving". */
export function withProposalCheck(input: CheckInput, result: AutofillResult): AutofillResult {
  if (!result.proposal) return result;
  const findings = checkProposal(input, result);
  if (findings.length === 0) return result;
  return { ...result, proposal: { ...result.proposal, review: [...result.proposal.review, ...findings.map((item) => item.text)] } };
}
