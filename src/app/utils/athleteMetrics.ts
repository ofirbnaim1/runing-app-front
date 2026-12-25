// Pure helpers for the training metrics, their sources and the proposals that wait for the coach
// (api/athlete-metrics.ts). No React, so they run under `node --test`.
import type {
  ApproveMetricProposalResponseDto,
  AthleteMetricHistoryEntryDto,
  AthleteMetricKey,
  AthleteMetricSource,
  MetricProposalDto,
} from '../api/athlete-metrics';
import { t, tk } from '../i18n/i18n.ts';
import type { GlassTone } from '../components/glass/glass-utils.ts';
import { formatAppDate } from './formatters.ts';
import { formatProfileTime, parseOptionalProfileTime } from './profileTimeValidation.ts';

/** Display order: the pace first (it drives most targets), then the heart-rate anchors. */
export const ATHLETE_METRIC_KEYS: readonly AthleteMetricKey[] = ['thresholdPaceSeconds', 'maxHr', 'restingHr', 'lthr'];

const METRIC_LABELS: Readonly<Record<AthleteMetricKey, string>> = {
  thresholdPaceSeconds: tk('Threshold pace'),
  easyPaceSeconds: tk('Easy pace'),
  maxHr: tk('Max HR'),
  restingHr: tk('Resting HR'),
  lthr: tk('LTHR'),
};

/** The same bounds the server enforces (backend docs/garmin-metrics.md). */
export const METRIC_RANGES: Readonly<Record<AthleteMetricKey, { min: number; max: number }>> = {
  thresholdPaceSeconds: { min: 150, max: 600 },
  maxHr: { min: 100, max: 230 },
  restingHr: { min: 25, max: 120 },
  lthr: { min: 80, max: 230 },
};

const SOURCE_LABELS: Readonly<Record<AthleteMetricSource, string>> = {
  coach: tk('Coach'),
  garmin: tk('Garmin'),
  derived: tk('Calculated'),
  athlete: tk('Athlete'),
};

const SOURCE_TONES: Readonly<Record<AthleteMetricSource, GlassTone>> = {
  coach: 'brand',
  garmin: 'planned',
  derived: 'neutral',
  athlete: 'neutral',
};

export function metricLabel(metric: AthleteMetricKey): string {
  return t(METRIC_LABELS[metric] ?? metric);
}

export function metricSourceLabel(source: AthleteMetricSource | null | undefined): string {
  return source ? t(SOURCE_LABELS[source] ?? source) : '';
}

export function metricSourceTone(source: AthleteMetricSource | null | undefined): GlassTone {
  return (source && SOURCE_TONES[source]) || 'neutral';
}

export function isPaceMetric(metric: AthleteMetricKey): boolean {
  return metric === 'thresholdPaceSeconds' || metric === 'easyPaceSeconds';
}

/** "172 bpm" / "4:35 /km"; an empty value is an em dash. */
export function formatMetricValue(metric: AthleteMetricKey, value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  if (isPaceMetric(metric)) return `${formatPaceSeconds(value)} ${t('/km')}`;
  return t('{bpm} bpm', { bpm: Math.round(value) });
}

/** Whole seconds per km -> "4:35" (no leading zero on the minutes). */
export function formatPaceSeconds(seconds: number): string {
  return formatProfileTime(Math.round(seconds), 'mm:ss').replace(/^0(\d:)/, '$1');
}

/**
 * The change a proposal makes, signed the way a runner reads it: for heart rate the bpm
 * difference; for pace faster or slower per km. `null` when there is no current value.
 */
export function describeMetricChange(metric: AthleteMetricKey, from: number | null | undefined, to: number): { text: string; tone: GlassTone } | null {
  if (from == null || !Number.isFinite(from)) return null;
  const diff = Math.round(to) - Math.round(from);
  if (diff === 0) return { text: t('No change'), tone: 'neutral' };
  if (isPaceMetric(metric)) {
    const amount = formatPaceSeconds(Math.abs(diff));
    return diff < 0
      ? { text: t('{amount} faster per km', { amount }), tone: 'good' }
      : { text: t('{amount} slower per km', { amount }), tone: 'partial' };
  }
  return { text: diff > 0 ? `+${diff}` : `−${Math.abs(diff)}`, tone: 'neutral' };
}

/** Evidence values come from DynamoDB as whole numbers or doubles; read each one defensively. */
function evidenceNumber(value: unknown): number | null {
  const parsed = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) ? parsed : null;
}

function formatEvidenceNumber(value: number): string {
  return (Math.round(value * 10) / 10).toString();
}

/** A personal record's standard distance: "10 km", "Half marathon", "Marathon". */
export function recordDistanceLabel(km: number): string {
  if (Math.abs(km - 21.0975) < 0.5) return t('Half marathon');
  if (Math.abs(km - 42.195) < 0.5) return t('Marathon');
  return t('{km} km', { km: formatEvidenceNumber(km) });
}

/** Coach inbox tag "Personal record · 10 km" when approving the race writes a new personal record; else null. */
export function newRecordTag(proposal: Pick<MetricProposalDto, 'reason' | 'evidence'>): string | null {
  const km = evidenceNumber(proposal.evidence?.distanceKm);
  if (proposal.reason !== 'race_result' || km == null) return null;
  if (proposal.evidence?.newPersonalRecord !== true && !isEnteredRecord(proposal)) return null;
  return `${t('Personal record')} · ${recordDistanceLabel(km)}`;
}

/** A record the athlete typed in the profile (not a race run): the coach decides only whether it is right. */
export function isEnteredRecord(proposal: Pick<MetricProposalDto, 'reason' | 'evidence'>): boolean {
  return proposal.reason === 'race_result' && proposal.evidence?.origin === 'personal_record' && proposal.evidence?.athleteEntered === true;
}

/** "10 km in 51:58": the record that sets the threshold pace, when it is not the one being decided. */
export function settingRecordText(evidence: Record<string, unknown> | null | undefined): string {
  const km = evidenceNumber(evidence?.bestDistanceKm);
  const seconds = evidenceNumber(evidence?.bestTimeSeconds);
  if (km == null || seconds == null || seconds <= 0) return '';
  return t('{distance} in {time}', { distance: recordDistanceLabel(km), time: formatProfileTime(seconds, seconds >= 3600 ? 'h:mm:ss' : 'mm:ss') });
}

/** "12.10" from "2026-10-12"; empty when the date is missing or malformed. */
function describeRaceDate(value: unknown): string {
  const match = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return match ? `${match[3]}.${match[2]}` : '';
}

/** "Marathon in 3:21:10, run on 27/02/2026": the result the athlete typed, with whatever parts it has. */
function describeEnteredResult(evidence: Record<string, unknown>, date: string): string {
  const seconds = evidenceNumber(evidence.timeSeconds);
  const km = evidenceNumber(evidence.distanceKm);
  const distance = km != null ? recordDistanceLabel(km) : '';
  const time = seconds != null && seconds > 0 ? formatProfileTime(seconds, seconds >= 3600 ? 'h:mm:ss' : 'mm:ss') : '';
  const result = distance && time ? t('{distance} in {time}', { distance, time }) : distance || time;
  if (!result) return '';
  return date ? t('{result}, run on {date}', { result, date }) : result;
}

/** One line on why the proposal exists, built from its evidence: who entered it, when and from where. */
export function describeProposalReason(proposal: MetricProposalDto): string {
  const evidence = (proposal.evidence ?? {}) as Record<string, unknown>;
  const date = typeof evidence.date === 'string' && evidence.date ? formatAppDate(evidence.date) : '';
  const who = proposal.athleteName?.trim() || t('The athlete');
  const entered = proposal.createdAt ? formatAppDate(proposal.createdAt) : '';
  switch (proposal.reason) {
    case 'garmin_resting_hr': {
      const days = evidenceNumber(evidence.days);
      return days
        ? t('Garmin {days}-day resting HR average', { days: Math.round(days) })
        : t('Garmin resting HR average');
    }
    case 'garmin_vo2max': {
      const vo2Max = evidenceNumber(evidence.vo2Max);
      const previous = evidenceNumber(evidence.previousVo2Max);
      const vdot = evidenceNumber(evidence.vdot);
      if (vo2Max == null) return t('Garmin VO2max changed');
      const to = formatEvidenceNumber(vo2Max);
      if (previous != null) {
        const from = formatEvidenceNumber(previous);
        return vdot != null
          ? t('Garmin VO2max {from} → {to}, about VDOT {vdot}', { from, to, vdot: formatEvidenceNumber(vdot) })
          : t('Garmin VO2max {from} → {to}', { from, to });
      }
      return vdot != null
        ? t('Garmin VO2max {to}, about VDOT {vdot}', { to, vdot: formatEvidenceNumber(vdot) })
        : t('Garmin VO2max {to}', { to });
    }
    case 'activity_max_hr_review':
      // A max HR that waits for the coach: a jump of more than 5 bpm, or a run imported from the past.
      if (evidence.imported === true)
        return date ? t('Measured in an imported run on {date}', { date }) : t('Measured in an imported run');
      return date ? t('Measured in a run on {date}', { date }) : t('Measured in a run');
    case 'activity_max_hr':
      return date
        ? t('Measured in a run on {date}', { date })
        : t('Measured in a run');
    case 'easy_runs': {
      const runs = evidenceNumber(evidence.runCount);
      const median = evidenceNumber(evidence.medianPaceSeconds);
      return runs && median
        ? t('{count} easy runs in the last 8 weeks · median {pace}', { count: Math.round(runs), pace: formatPaceSeconds(median) })
        : t('From the easy runs of the last 8 weeks');
    }
    case 'race_result': {
      if (evidence.origin === 'personal_record' && evidence.athleteEntered === true) {
        const result = describeEnteredResult(evidence, date);
        const head = entered
          ? t('{who} entered a personal record in the profile on {entered}', { who, entered })
          : t('{who} entered a personal record in the profile', { who });
        return result ? `${head}: ${result}.` : `${head}.`;
      }
      const distanceKm = evidenceNumber(evidence.distanceKm);
      const day = describeRaceDate(evidence.date);
      const parts = [t('From a race')];
      if (distanceKm != null) parts.push(t('{km} km', { km: formatEvidenceNumber(distanceKm) }));
      if (day) parts.push(day);
      const source = evidence.origin === 'personal_record' ? t('Personal record') : '';
      return [...parts, source].filter(Boolean).join(' · ');
    }
    case 'onboarding_result': {
      const result = describeEnteredResult(evidence, date);
      const vdot = evidenceNumber(evidence.vdot);
      const head = entered
        ? t('{who} entered a result when signing up to the app on {entered}', { who, entered })
        : t('{who} entered a result when signing up to the app', { who });
      const why = vdot != null
        ? t('The pace is worked out from this result (VDOT {vdot}). The result is more than six months old, so the pace is provisional.', { vdot: formatEvidenceNumber(vdot) })
        : t('The pace is worked out from this result. The result is more than six months old, so the pace is provisional.');
      return `${result ? `${head}: ${result}.` : `${head}.`} ${why}`;
    }
    case 'athlete_edit': {
      if (evidence.origin !== 'onboarding') {
        // 2026-12-25 owner: "updated the profile" did not say where the value came from — the athlete typed it.
        const head = isPaceMetric(proposal.metric)
          ? t('{who} entered the pace in the profile themselves', { who })
          : t('{who} entered the heart rate in the profile themselves', { who });
        // The dot stays with the date when the line wraps on a phone.
        return entered ? `${head} ·\u00A0${entered}` : head;
      }
      const easy = evidenceNumber(evidence.easyPaceSeconds);
      const vdot = evidenceNumber(evidence.vdot);
      const head = entered
        ? t('{who} entered this when signing up to the app on {entered}', { who, entered })
        : t('{who} entered this when signing up to the app', { who });
      return easy != null && vdot != null
        ? `${head}: ${t('easy pace {pace} (VDOT {vdot})', { pace: formatPaceSeconds(easy), vdot })}.`
        : `${head}.`;
    }
    default:
      return '';
  }
}

/** The server's range message for a value outside its bounds, or null when the value fits. */
export function metricRangeError(metric: AthleteMetricKey, value: number): string | null {
  const range = METRIC_RANGES[metric];
  if (value >= range.min && value <= range.max) return null;
  return isPaceMetric(metric)
    ? t('Pace must be between {min} and {max} per km.', { min: formatPaceSeconds(range.min), max: formatPaceSeconds(range.max) })
    : t('{label} must be between {min} and {max} bpm.', { label: metricLabel(metric), min: range.min, max: range.max });
}

export type MetricInputResult = { value: number; error?: undefined } | { value?: undefined; error: string };

/** Parses a coach's or athlete's entry for one metric ("172", or "4:35" for pace) within the server range. */
export function parseMetricInput(metric: AthleteMetricKey, raw: string): MetricInputResult {
  const text = raw.trim();
  if (isPaceMetric(metric)) {
    let seconds: number | null = null;
    try {
      seconds = parseOptionalProfileTime(text, 'mm:ss');
    } catch {
      seconds = null;
    }
    if (seconds == null) return { error: t('Use mm:ss per km, for example 05:30.') };
    const error = metricRangeError(metric, seconds);
    return error ? { error } : { value: seconds };
  }
  if (!/^\d+$/.test(text)) return { error: t('Enter a whole number.') };
  const value = Number(text);
  const error = metricRangeError(metric, value);
  return error ? { error } : { value };
}

/** The value as the edit field shows it ("172", "4:35"). */
export function metricInputValue(metric: AthleteMetricKey, value: number | null | undefined): string {
  if (value == null) return '';
  return isPaceMetric(metric) ? formatPaceSeconds(value) : String(Math.round(value));
}

/** Pending proposals oldest first, so the coach decides in the order they arrived. */
export function sortPendingProposals(items: readonly MetricProposalDto[]): MetricProposalDto[] {
  return items
    .filter((item) => item.status === 'pending')
    .slice()
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.proposalId.localeCompare(b.proposalId));
}

/** The athlete's own pending proposal per metric (the newest wins). */
export function pendingByMetric(items: readonly MetricProposalDto[]): Partial<Record<AthleteMetricKey, MetricProposalDto>> {
  const out: Partial<Record<AthleteMetricKey, MetricProposalDto>> = {};
  for (const item of items) {
    if (item.status !== 'pending') continue;
    const existing = out[item.metric];
    if (!existing || existing.createdAt < item.createdAt) out[item.metric] = item;
  }
  return out;
}

export type MetricHistoryLine = {
  key: string;
  date: string;
  metric: string;
  /** Old and new value; both null on a rejected proposal (the server keeps no proposed value). */
  from: string | null;
  to: string | null;
  source: string;
  rejected: boolean;
};

/** History rows for display, newest first as the server sends them. */
export function buildMetricHistoryLines(entries: readonly AthleteMetricHistoryEntryDto[]): MetricHistoryLine[] {
  return entries.map((entry, index) => {
    const rejected = entry.newValue == null;
    return {
      key: `${entry.at}-${entry.metric}-${entry.proposalId ?? index}`,
      date: formatAppDate(entry.at),
      metric: metricLabel(entry.metric),
      from: rejected ? null : formatMetricValue(entry.metric, entry.oldValue),
      to: rejected ? null : formatMetricValue(entry.metric, entry.newValue),
      // A value from another source reached the profile through the coach's approval, unless the server applied it
      // without the coach (actor "auto": a run's max HR).
      source: rejected || entry.source === 'coach' || entry.actor === 'auto'
        ? metricSourceLabel(entry.source)
        : t('{source}, approved by the coach', { source: metricSourceLabel(entry.source) }),
      rejected,
    };
  });
}

export type CoreMetricEdit = { metric: AthleteMetricKey; value: number };

/** Profile form fields (PUT /api/profile/me) that are training anchors and now need the coach. */
const PROFILE_FIELD_METRICS = {
  base10kPaceSeconds: 'thresholdPaceSeconds',
  maxHr: 'maxHr',
  restingHr: 'restingHr',
  lthr: 'lthr',
} as const satisfies Record<string, AthleteMetricKey>;

type CoreProfileField = keyof typeof PROFILE_FIELD_METRICS;

/**
 * Splits the athlete's changed profile fields: the training anchors become proposals for the
 * coach, everything else still saves directly. A cleared anchor cannot be proposed (only the
 * coach clears values), so it is reported in `cleared`.
 */
export function splitCoreMetricChanges<T extends Partial<Record<CoreProfileField, unknown>>>(changes: T): {
  rest: Omit<T, CoreProfileField>;
  edits: CoreMetricEdit[];
  cleared: AthleteMetricKey[];
} {
  const rest: Record<string, unknown> = { ...changes };
  const edits: CoreMetricEdit[] = [];
  const cleared: AthleteMetricKey[] = [];
  for (const field of Object.keys(PROFILE_FIELD_METRICS) as CoreProfileField[]) {
    if (!(field in changes)) continue;
    delete rest[field];
    const metric = PROFILE_FIELD_METRICS[field];
    const value = changes[field];
    if (typeof value === 'number' && Number.isFinite(value)) edits.push({ metric, value: Math.round(value) });
    else cleared.push(metric);
  }
  edits.sort((a, b) => ATHLETE_METRIC_KEYS.indexOf(a.metric) - ATHLETE_METRIC_KEYS.indexOf(b.metric));
  return { rest: rest as Omit<T, CoreProfileField>, edits, cleared };
}

export type MetricProposalDecision =
  | { kind: 'approved'; proposal: MetricProposalDto; result: ApproveMetricProposalResponseDto }
  /** recordKept: a race whose result was saved as the record while its paces were kept. */
  | { kind: 'rejected'; proposal: MetricProposalDto; recordKept?: boolean };

/** The status line after the coach decides, e.g. "Approved: Dana's resting HR is now 52 bpm." */
export function describeDecision(decision: MetricProposalDecision, options: { withAthlete?: boolean } = {}): string {
  const { proposal } = decision;
  const metric = metricLabel(proposal.metric);
  const name = proposal.athleteName?.trim();
  const named = Boolean(options.withAthlete && name);
  if (decision.kind === 'rejected') {
    const value = formatMetricValue(proposal.metric, proposal.currentValue);
    if (decision.recordKept) {
      return named
        ? t('Record saved. {name}: {metric} stays {value}.', { name, metric, value })
        : t('Record saved. {metric} stays {value}.', { metric, value });
    }
    return named
      ? t('Rejected. {name}: {metric} stays {value}.', { name, metric, value })
      : t('Rejected. {metric} stays {value}.', { metric, value });
  }
  const value = formatMetricValue(decision.result.applied.metric, decision.result.applied.value);
  const base = named
    ? t('Approved. {name}: {metric} is now {value}.', { name, metric, value })
    : t('Approved. {metric} is now {value}.', { metric, value });
  return decision.result.recomputeQueued ? `${base} ${t('Future workouts will be updated to match.')}` : base;
}

/** Quiet status text next to an athlete's personal record that the coach has not confirmed; null when confirmed. */
export function personalRecordApprovalLabel(status: string | null | undefined): string | null {
  if (status === 'pending') return t('Waiting for coach approval');
  if (status === 'rejected') return t('Not approved by the coach');
  return null;
}

/** Approval status of the four saved personal records, keyed like the profile form fields. */
export function personalRecordStatuses(
  records: { fiveKm?: { approvalStatus?: string | null }; tenKm?: { approvalStatus?: string | null }; fifteenKm?: { approvalStatus?: string | null }; halfMarathon?: { approvalStatus?: string | null }; marathon?: { approvalStatus?: string | null } } | null | undefined,
): Record<'pb5k' | 'pb10k' | 'pb15k' | 'pbHalf' | 'pbMarathon', string> {
  return {
    pb5k: records?.fiveKm?.approvalStatus || '',
    pb10k: records?.tenKm?.approvalStatus || '',
    pb15k: records?.fifteenKm?.approvalStatus || '',
    pbHalf: records?.halfMarathon?.approvalStatus || '',
    pbMarathon: records?.marathon?.approvalStatus || '',
  };
}

/** An easy_runs proposal as the paces card shows it; the range reads fast–slow ("5:20–5:50"). */
export function readEasyPaceProposal(proposal: MetricProposalDto) {
  const evidence = proposal.evidence ?? {};
  const fast = evidenceNumber(evidence.rangeFastSeconds);
  const slow = evidenceNumber(evidence.rangeSlowSeconds);
  const runs = evidenceNumber(evidence.runCount);
  return {
    paceSeconds: proposal.proposedValue,
    currentSeconds: proposal.currentValue,
    runCount: runs ? Math.round(runs) : null,
    medianSeconds: evidenceNumber(evidence.medianPaceSeconds),
    range: fast && slow ? `${formatPaceSeconds(fast)}–${formatPaceSeconds(slow)}` : null,
    vdotLow: evidence.vdotLow === true,
  };
}
