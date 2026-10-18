import { t, tk } from '../i18n/i18n.ts';

// Pure helpers for the coach race calculator: time parsing/formatting, pace <-> speed conversion
// and the race-plan split table. The VDOT prediction itself comes from the backend
// (POST /api/coach/tools/race-calculator) so the Daniels table has a single source of truth.

export const MILE_KM = 1.609344;
export const HALF_MARATHON_KM = 21.0975;
export const MARATHON_KM = 42.195;

export type RaceDistanceKey = '1500' | 'mile' | '3k' | '5k' | '10k' | '15k' | 'half' | 'marathon';

export const RACE_DISTANCES: ReadonlyArray<{ key: RaceDistanceKey; meters: number; label: string }> = [
  { key: '1500', meters: 1500, label: tk('1500 m') },
  { key: 'mile', meters: 1609.344, label: tk('Mile') },
  { key: '3k', meters: 3000, label: tk('3K') },
  { key: '5k', meters: 5000, label: tk('5K') },
  { key: '10k', meters: 10000, label: tk('10K') },
  { key: '15k', meters: 15000, label: tk('15K') },
  { key: 'half', meters: 21097.5, label: tk('Half marathon') },
  { key: 'marathon', meters: 42195, label: tk('Marathon') },
];

export function raceDistanceMeters(key: string) {
  return RACE_DISTANCES.find((item) => item.key === key)?.meters ?? null;
}

/** "4:05", "1:45:30" or "45:10.5" -> whole seconds, or null when it is not a time. */
export function parseClock(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return null;
  const parts = normalized.split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  if (!parts.every((part, index) => (index === parts.length - 1 ? /^\d+(\.\d+)?$/.test(part) : /^\d+$/.test(part)))) return null;
  const numbers = parts.map(Number);
  const seconds = numbers[numbers.length - 1];
  if (seconds >= 60) return null;
  if (parts.length === 3 && numbers[1] >= 60) return null;
  const total = parts.length === 3
    ? numbers[0] * 3600 + numbers[1] * 60 + seconds
    : numbers[0] * 60 + seconds;
  const rounded = Math.round(total);
  return rounded > 0 ? rounded : null;
}

/** 3725 -> "1:02:05", 245 -> "4:05". */
export function formatClock(totalSeconds: number) {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const two = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}

/** Pace in seconds per km -> "4:59". */
export function formatPaceClock(secondsPerKm: number) {
  return formatClock(secondsPerKm);
}

export function paceToSpeedKmh(secondsPerKm: number) {
  return secondsPerKm > 0 ? 3600 / secondsPerKm : 0;
}

export function speedKmhToPace(kmh: number) {
  return kmh > 0 ? 3600 / kmh : 0;
}

export function paceKmToMile(secondsPerKm: number) {
  return secondsPerKm * MILE_KM;
}

/** Parses a speed such as "12.5" or "12,5" (km/h). */
export function parseSpeed(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return parsed > 0 && parsed < 60 ? parsed : null;
}

/** Parses a distance in km ("21.1", "21,1"). */
export function parseDistanceKm(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return parsed >= 0.4 && parsed <= 100 ? parsed : null;
}

// ---------------------------------------------------------------------------------------------
// Race plan

export type PlanStrategy = 'even' | 'negative' | 'custom';

export type PlanInput = {
  distanceKm: number;
  goalSeconds: number;
  strategy: PlanStrategy;
  /** Negative split: how many seconds per km faster the second half is than the first. */
  negativeSplitSecPerKm?: number;
  /** Custom: the planned time of the first half. */
  firstHalfSeconds?: number;
  fuelling?: boolean;
  /** Override the row size in km (default: planSegmentKm). The runner table asks for 1 and groups by 5 itself. */
  segmentKm?: number;
};

export type PlanNote =
  | { kind: 'start' }
  | { kind: 'half'; km: number; seconds: number }
  | { kind: 'gel'; minute: number }
  | { kind: 'finish' };

export type PlanRow = {
  /** Distance marker at the end of the segment (km). */
  endKm: number;
  segmentKm: number;
  segmentSeconds: number;
  paceSecondsPerKm: number;
  cumulativeSeconds: number;
  half: 1 | 2;
  notes: PlanNote[];
};

export type RacePlan = {
  ok: true;
  distanceKm: number;
  goalSeconds: number;
  segmentKm: number;
  averagePace: number;
  firstHalfSeconds: number;
  secondHalfSeconds: number;
  firstHalfPace: number;
  secondHalfPace: number;
  /** Plus/minus seconds per km around each half pace. */
  bandSeconds: number;
  rows: PlanRow[];
};

export type RacePlanError = {
  ok: false;
  error: 'distance' | 'goal' | 'split' | 'first_half';
};

export const GEL_INTERVAL_MINUTES = 40;
const GEL_MIN_DISTANCE_KM = 21;
const NO_GEL_LAST_MINUTES = 10;

/** Per-km rows up to 25 km, per-5K rows beyond. */
export function planSegmentKm(distanceKm: number) {
  return distanceKm <= 25 ? 1 : 5;
}

export function buildRacePlan(input: PlanInput): RacePlan | RacePlanError {
  const { distanceKm, goalSeconds } = input;
  if (!Number.isFinite(distanceKm) || distanceKm < 0.4 || distanceKm > 100) return { ok: false, error: 'distance' };
  if (!Number.isFinite(goalSeconds) || goalSeconds <= 0) return { ok: false, error: 'goal' };

  const half = distanceKm / 2;
  const average = goalSeconds / distanceKm;
  let firstPace = average;
  let secondPace = average;

  if (input.strategy === 'negative') {
    const delta = input.negativeSplitSecPerKm ?? 0;
    if (!Number.isFinite(delta) || delta < 0) return { ok: false, error: 'split' };
    firstPace = average + delta / 2;
    secondPace = average - delta / 2;
    if (secondPace <= 0) return { ok: false, error: 'split' };
  } else if (input.strategy === 'custom') {
    const first = input.firstHalfSeconds;
    if (!first || !Number.isFinite(first) || first <= 0 || first >= goalSeconds) return { ok: false, error: 'first_half' };
    firstPace = first / half;
    secondPace = (goalSeconds - first) / half;
  }

  // Elapsed time at a distance marker: the first half runs at firstPace, the second at secondPace.
  const elapsedAt = (km: number) => (km <= half
    ? km * firstPace
    : half * firstPace + (km - half) * secondPace);

  const size = input.segmentKm && input.segmentKm > 0 ? input.segmentKm : planSegmentKm(distanceKm);
  const fuelling = Boolean(input.fuelling) && distanceKm >= GEL_MIN_DISTANCE_KM;
  const markers: number[] = [];
  for (let marker = size; marker < distanceKm - 0.0005; marker += size) markers.push(Number(marker.toFixed(4)));
  markers.push(distanceKm);

  const rows: PlanRow[] = [];
  let previousKm = 0;
  let previousCumulative = 0;
  let nextGelMinute = GEL_INTERVAL_MINUTES;
  const lastGelSecond = goalSeconds - NO_GEL_LAST_MINUTES * 60;
  let halfMarked = false;

  markers.forEach((endKm, index) => {
    const isLast = index === markers.length - 1;
    const cumulative = isLast ? Math.round(goalSeconds) : Math.round(elapsedAt(endKm));
    const segmentSeconds = cumulative - previousCumulative;
    const segmentKm = endKm - previousKm;
    const notes: PlanNote[] = [];
    if (index === 0) notes.push({ kind: 'start' });
    if (!halfMarked && endKm >= half - 0.0005 && !isLast) {
      notes.push({ kind: 'half', km: half, seconds: Math.round(elapsedAt(half)) });
      halfMarked = true;
    }
    while (fuelling && nextGelMinute * 60 <= cumulative && nextGelMinute * 60 <= lastGelSecond) {
      notes.push({ kind: 'gel', minute: nextGelMinute });
      nextGelMinute += GEL_INTERVAL_MINUTES;
    }
    if (isLast) notes.push({ kind: 'finish' });
    rows.push({
      endKm,
      segmentKm,
      segmentSeconds,
      paceSecondsPerKm: segmentKm > 0 ? segmentSeconds / segmentKm : 0,
      cumulativeSeconds: cumulative,
      half: (previousKm + segmentKm / 2) < half ? 1 : 2,
      notes,
    });
    previousKm = endKm;
    previousCumulative = cumulative;
  });

  const firstHalfSeconds = Math.round(elapsedAt(half));
  return {
    ok: true,
    distanceKm,
    goalSeconds,
    segmentKm: size,
    averagePace: average,
    firstHalfSeconds,
    secondHalfSeconds: Math.round(goalSeconds) - firstHalfSeconds,
    firstHalfPace: firstPace,
    secondHalfPace: secondPace,
    bandSeconds: Math.max(2, Math.round(average * 0.01)),
    rows,
  };
}

export function formatKm(km: number) {
  return Number.isInteger(km) ? String(km) : String(Number(km.toFixed(2)));
}

export function strategyLabel(strategy: PlanStrategy, negativeSplitSecPerKm?: number) {
  if (strategy === 'negative') return t('Negative split ({sec} s/km faster in the second half)', { sec: negativeSplitSecPerKm ?? 0 });
  if (strategy === 'custom') return t('Custom first half');
  return t('Even pace');
}

export function noteText(note: PlanNote) {
  switch (note.kind) {
    case 'start': return t('Start relaxed, hold back');
    case 'half': return t('Halfway (km {km}) {time}', { km: Number(note.km.toFixed(1)), time: formatClock(note.seconds) });
    case 'gel': return t('Gel (minute {minute})', { minute: note.minute });
    case 'finish': return t('Finish');
  }
}

/** Plain text of a plan for WhatsApp. */
export function planToText(plan: RacePlan, options: { distanceLabel: string; strategy: PlanStrategy; negativeSplitSecPerKm?: number }) {
  const lines: string[] = [
    t('Race plan · {distance}', { distance: options.distanceLabel }),
    t('Goal {time} · average pace {pace}/km', { time: formatClock(plan.goalSeconds), pace: formatPaceClock(plan.averagePace) }),
    t('Strategy: {strategy}', { strategy: strategyLabel(options.strategy, options.negativeSplitSecPerKm) }),
    t('First half {time} ({pace}/km) · second half {time2} ({pace2}/km)', {
      time: formatClock(plan.firstHalfSeconds),
      pace: formatPaceClock(plan.firstHalfPace),
      time2: formatClock(plan.secondHalfSeconds),
      pace2: formatPaceClock(plan.secondHalfPace),
    }),
    '',
  ];
  for (const row of plan.rows) {
    const notes = row.notes.map(noteText).join(', ');
    const head = plan.segmentKm === 1 && Number.isInteger(row.endKm)
      ? `${t('km')} ${formatKm(row.endKm)}`
      : `${formatKm(row.endKm)} ${t('km')}`;
    lines.push(`${head}: ${formatClock(row.cumulativeSeconds)} (${formatPaceClock(row.paceSecondsPerKm)}/${t('km')})${notes ? ` · ${notes}` : ''}`);
  }
  return lines.join('\n');
}

export type SplitTimeRow = { key: RaceDistanceKey; label: string; seconds: number };

/** Times for the standard distances at a constant pace (converter section). */
export function timesAtPace(secondsPerKm: number): SplitTimeRow[] {
  return RACE_DISTANCES
    .filter((item) => ['5k', '10k', '15k', 'half', 'marathon'].includes(item.key))
    .map((item) => ({ key: item.key, label: item.label, seconds: Math.round(secondsPerKm * (item.meters / 1000)) }));
}
