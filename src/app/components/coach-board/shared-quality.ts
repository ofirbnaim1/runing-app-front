import { t } from '../../i18n/i18n.ts';
import { normalizeWorkoutType } from '../planning/workout-code.ts';
import type { AutofillResult } from './week-autofill.ts';
import type { ProposalTemplate } from './week-proposal.ts';

/**
 * Group quality (2026-11-29, approved by the coach): athletes due the same type of session in a week get the same
 * Library workout, each at their own paces, the way he gives one session to several athletes (49% of his quality
 * sessions). No groups to set up: the engine finds who is due the same type. The athlete's own sizes still hold: a
 * shared workout is at the same paces as their own pick, never larger than it, and never smaller than the last one
 * of the type they ran (or the step below their pick, when that is lower).
 */
export type SharedPick = { templateId: string; names: string };

/** For one athlete: by workout type, the Library workout they share and with whom. */
export type SharedQuality = Readonly<Record<string, SharedPick>>;

/** The paces a workout's code runs at ("INTV·4×(1K@T+1m)›4×(1K@T-10s)" → T), in order. */
export function paceAnchors(code: string): string {
  const found = new Set<string>();
  for (const match of code.matchAll(/@(5K|10K|15K|HM|M|T|I|R|E|FEEL|fast)\b/gi)) found.add(match[1].toUpperCase());
  return [...found].sort().join(',');
}

/**
 * The workouts an athlete may share in place of their pick: of its type and paces, no longer than it, with work
 * between `floor` and the pick's (by `size`). The pick first, then larger to smaller.
 */
export function shareOptions(
  pick: ProposalTemplate,
  pool: readonly ProposalTemplate[],
  floor: number,
  size: (template: ProposalTemplate) => number,
): ProposalTemplate[] {
  const type = normalizeWorkoutType(pick.workoutType);
  const anchors = paceAnchors(pick.code);
  const top = size(pick);
  const others = pool.filter((item) => item.templateId !== pick.templateId
    && !item.sharpener && !item.longEasy && !item.longFinish && item.runwalkStep == null
    && normalizeWorkoutType(item.workoutType) === type && paceAnchors(item.code) === anchors
    && item.km > 0 && item.km <= pick.km && size(item) <= top && size(item) >= floor);
  return [pick, ...others.sort((a, b) => size(b) - size(a) || a.templateId.localeCompare(b.templateId))];
}

/** The pick, or the shared workout when it is one of the athlete's options; `options` go to the week's grouping. */
export function withShared(
  pick: { template: ProposalTemplate; why: string },
  options: readonly ProposalTemplate[],
  type: string,
  shared: SharedQuality | undefined,
): { template: ProposalTemplate; why: string; options: string[] } {
  const ids = options.map((item) => item.templateId);
  const share = shared?.[type];
  const joined = share ? options.find((item) => item.templateId === share.templateId) : undefined;
  if (!share || !joined) return { ...pick, options: ids };
  if (joined.templateId === pick.template.templateId) {
    return { ...pick, why: `${pick.why} · ${t('the same session as {names}', { names: share.names })}`, options: ids };
  }
  return { template: joined, why: `${pick.why} · ${t('a smaller size, to do the same session as {names}', { names: share.names })}`, options: ids };
}

type Candidate = { athleteId: string; type: string; options: readonly string[] };

/**
 * Who shares which workout this week. By type: the workout most athletes can take (2 at least); on a tie the one
 * nearest their own picks; then again for the athletes left. A session the coach changed or locked is left out.
 */
export function sharedQuality(
  results: ReadonlyMap<string, AutofillResult>,
  nameOf: (athleteId: string) => string,
): Map<string, SharedQuality> {
  const candidates: Candidate[] = [];
  results.forEach((result, athleteId) => {
    for (const pick of result.suggestions) {
      if (pick.kind !== 'quality' || pick.locked || pick.custom || !pick.workoutType || !pick.groupOptions?.length) continue;
      candidates.push({ athleteId, type: pick.workoutType, options: pick.groupOptions });
    }
  });
  const out = new Map<string, Record<string, SharedPick>>();
  const types = [...new Set(candidates.map((item) => item.type))].sort();
  for (const type of types) {
    let left = candidates.filter((item) => item.type === type);
    for (;;) {
      const support = new Map<string, Candidate[]>();
      for (const item of left) {
        for (const id of item.options) support.set(id, [...(support.get(id) ?? []), item]);
      }
      // How far below their own picks it takes the group: the sum of its place in each member's options.
      const distance = (id: string, members: Candidate[]) => members.reduce((sum, member) => sum + member.options.indexOf(id), 0);
      const ranked = [...support.entries()]
        .filter(([, members]) => new Set(members.map((member) => member.athleteId)).size >= 2)
        .sort(([a, left], [b, right]) => right.length - left.length || distance(a, left) - distance(b, right) || a.localeCompare(b));
      if (ranked.length === 0) break;
      const [templateId, members] = ranked[0];
      const ids = [...new Set(members.map((member) => member.athleteId))];
      for (const athleteId of ids) {
        const others = ids.filter((id) => id !== athleteId).map(nameOf).join(', ');
        out.set(athleteId, { ...(out.get(athleteId) ?? {}), [type]: { templateId, names: others } });
      }
      left = left.filter((item) => !ids.includes(item.athleteId));
    }
  }
  return out;
}

/** An athlete's first name, for the shared session's line. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
