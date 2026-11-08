// Pure helpers of the coach "Athletes" screen (C3): tabs, payment dot, desktop column choice,
// nearest-goal text, reason chip and the invite message. No React, so they run under `node --test`.

import { t, tn } from '../i18n/i18n.ts';
import { getAttentionReasonInfo, sortReasonsByUrgency } from './needsAttention.ts';
import { threadWorkoutType } from './athlete-conversations.ts';
import { workoutTypeLabel } from './athleteWeek.ts';

// ---------------------------------------------------------------------------------------------
// Tabs

export const ATHLETES_TABS = ['roster', 'groups', 'payments', 'health'] as const;
export type AthletesTab = (typeof ATHLETES_TABS)[number];

/** `?tab=groups` / `?tab=payments` / `?tab=health`; anything else (or nothing) is the roster. */
export function resolveAthletesTab(search: string): AthletesTab {
  const raw = new URLSearchParams(search).get('tab');
  return (ATHLETES_TABS as readonly string[]).includes(raw ?? '') ? (raw as AthletesTab) : 'roster';
}

// ---------------------------------------------------------------------------------------------
// Payment dot (coach only; it carries a status, never an amount)

export type PaymentDotTone = 'good' | 'bad' | 'partial' | 'neutral';
export type PaymentDot = { tone: PaymentDotTone; label: string };

/** Unknown / not applicable statuses show no dot. */
export function describePaymentDot(status: string | null | undefined): PaymentDot | null {
  switch (status) {
    case 'paid': return { tone: 'good', label: t('Paid') };
    case 'unpaid': return { tone: 'bad', label: t('Unpaid') };
    case 'partial': return { tone: 'partial', label: t('Partial') };
    case 'exempt': return { tone: 'neutral', label: t('Exempt') };
    default: return null;
  }
}

export function paymentStatusByAthlete(rows: ReadonlyArray<{ athleteId: string; status: string }> | null | undefined): Map<string, string> {
  return new Map((rows ?? []).map((row) => [row.athleteId, row.status]));
}

// ---------------------------------------------------------------------------------------------
// Desktop columns (the coach chooses which to show; the name column is always there)

// The default reads ספורטאי/ת (group under the name, Garmin/unpaid dots on the avatar) · השבוע (ring + 7 days) ·
// הבא · לטיפול · יעד קרוב; the others are optional. The table follows this order.
export const ROSTER_COLUMN_IDS = ['week', 'next', 'reason', 'goal', 'group', 'garmin', 'payment', 'vdot', 'adherence', 'compliance', 'lastRun', 'health'] as const;
export type RosterColumnId = (typeof ROSTER_COLUMN_IDS)[number];

export const DEFAULT_ROSTER_COLUMNS: readonly RosterColumnId[] = ['week', 'next', 'reason', 'goal'];

// v2: the 2026-11-01 columns (a coach's v1 choice is not carried over, so everyone starts from the new default).
export const ROSTER_COLUMNS_STORAGE_KEY = 'runcompare.athletes.columns.v2';

export function parseRosterColumns(raw: string | null | undefined): RosterColumnId[] {
  if (!raw) return [...DEFAULT_ROSTER_COLUMNS];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_ROSTER_COLUMNS];
    const known = parsed.filter((id): id is RosterColumnId => (ROSTER_COLUMN_IDS as readonly string[]).includes(id));
    return ROSTER_COLUMN_IDS.filter((id) => known.includes(id));
  } catch {
    return [...DEFAULT_ROSTER_COLUMNS];
  }
}

export function toggleRosterColumn(current: ReadonlyArray<RosterColumnId>, id: RosterColumnId, visible: boolean): RosterColumnId[] {
  const next = new Set(current);
  if (visible) next.add(id); else next.delete(id);
  return ROSTER_COLUMN_IDS.filter((column) => next.has(column));
}

// ---------------------------------------------------------------------------------------------
// Text

/** "32/48 km" with a target, "32 km" without; whole numbers from 10 up, one decimal below. */
export function formatWeekKm(distanceKm: number | null | undefined, targetKm: number | null | undefined): string {
  const km = (value: number) => (value >= 10 ? String(Math.round(value)) : String(Math.round(value * 10) / 10));
  const distance = km(distanceKm ?? 0);
  return targetKm !== null && targetKm !== undefined && targetKm > 0
    ? t('{distance}/{target} km', { distance, target: km(targetKm) })
    : t('{distance} km', { distance });
}

/** "10K · 12.12" for the athlete's nearest goal (the server's nearestGoal) while still ahead (today counts); empty when there is none. */
export function formatNearestGoal(goal: { name?: string | null; date?: string | null } | null | undefined, todayIso: string): string {
  const name = (goal?.name ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((goal?.date ?? '').trim());
  if (!name || !match) return '';
  if (`${match[1]}-${match[2]}-${match[3]}` < todayIso) return '';
  return `${name} · ${match[3]}.${match[2]}`;
}

const dayIndex = (iso: string) => Math.round(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86_400_000);
const kmText = (km: number) => String(Math.round(km * 10) / 10);

export type NearestGoalView = { name: string; date: string; countdown: string; soon: boolean };

/** The computer roster's "יעד קרוב": the race name over "DD.MM · בעוד N ימים"; soon = a week or less. Null when none is ahead. */
export function describeNearestGoal(goal: { name?: string | null; date?: string | null } | null | undefined, todayIso: string): NearestGoalView | null {
  const name = (goal?.name ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((goal?.date ?? '').trim());
  if (!name || !match || !/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return null;
  const day = `${match[1]}-${match[2]}-${match[3]}`;
  if (day < todayIso) return null;
  const days = dayIndex(day) - dayIndex(todayIso);
  const countdown = days === 0 ? t('Today') : tn(days, 'in {count} day', 'in {count} days');
  return { name, date: `${match[3]}.${match[2]}`, countdown, soon: days <= 7 };
}

export type NextWorkoutView = { when: string; isToday: boolean; title: string; code: string | null };

/**
 * The computer roster's "הבא": a day tag (today / tomorrow / DD.MM), the Library type name with the planned km
 * ("פארטלק · 11.2 ק"מ"), and the full code under it. A code with no known type keeps the name as its title.
 */
export function describeNextWorkout(
  next: { name?: string | null; code?: string | null; date?: string | null; plannedDistanceKm?: number | null } | null | undefined,
  todayIso: string,
): NextWorkoutView | null {
  const base = formatNextWorkout(next, todayIso);
  if (!base) return null;
  const code = (next?.code ?? '').trim();
  const name = (next?.name ?? '').trim();
  const type = threadWorkoutType(code || name);
  const fromCode = /~\s*(\d+(?:\.\d+)?)\s*KM\b/i.exec(code);
  const km = next?.plannedDistanceKm && next.plannedDistanceKm > 0 ? next.plannedDistanceKm : fromCode ? Number(fromCode[1]) : null;
  const typeName = type !== 'other' ? workoutTypeLabel(type) : '';
  const head = typeName || name || code;
  const title = km ? `${head} · ${t('{distance} km', { distance: kmText(km) })}` : head;
  return { when: base.when, isToday: base.when === t('Today'), title, code: code && code !== head ? code : null };
}

/** The roster's "הבא": the workout's code (else its name) and when: today, tomorrow, else DD.MM. Null = nothing planned. */
export function formatNextWorkout(next: { name?: string | null; code?: string | null; date?: string | null } | null | undefined, todayIso: string): { label: string; when: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((next?.date ?? '').trim());
  const label = (next?.code ?? '').trim() || (next?.name ?? '').trim();
  if (!match || !label) return null;
  const day = `${match[1]}-${match[2]}-${match[3]}`;
  if (day < todayIso) return null;
  const tomorrow = new Date(`${todayIso}T12:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const when = day === todayIso ? t('Today') : day === tomorrow.toISOString().slice(0, 10) ? t('Tomorrow') : `${match[3]}.${match[2]}`;
  return { label, when };
}

export type ReasonChip = { reason: string; label: string; extra: number };

/** One chip per athlete: the most urgent reason; the others are counted ("+2"). */
export function pickReasonChip(flags: ReadonlyArray<string> | null | undefined): ReasonChip | null {
  const sorted = sortReasonsByUrgency(flags);
  if (sorted.length === 0) return null;
  return { reason: sorted[0], label: getAttentionReasonInfo(sorted[0]).label, extra: sorted.length - 1 };
}

/** The computer roster's "לטיפול" leaves the race out: a goal is not something to handle, it shows under "יעד קרוב". */
export function rosterReasonFlags(flags: ReadonlyArray<string> | null | undefined): string[] {
  return (flags ?? []).filter((flag) => flag !== 'race_soon');
}

export function reasonChipText(chip: ReasonChip): string {
  return chip.extra > 0 ? `${chip.label} +${chip.extra}` : chip.label;
}

/** The message the coach copies or shares with a new athlete. Link, email, then the temporary password. */
export function buildInviteMessage(input: { link: string; email: string; temporaryPassword?: string | null; name?: string }): string {
  const lines = [
    input.name ? t('Hi {name}, you were added to the club.', { name: input.name }) : t('You were added to the club.'),
    t('Sign in: {link}', { link: input.link }),
    t('Email: {email}', { email: input.email }),
  ];
  if (input.temporaryPassword?.trim()) lines.push(t('Temporary password: {password}', { password: input.temporaryPassword.trim() }));
  return lines.join('\n');
}

export const LONG_PRESS_MS = 500;
