import type { NewPersonalRecordDto } from '../../api/athlete-metrics';
import { formatDuration } from '../../utils/formatters.ts';
import { recordDistanceLabel } from '../../utils/athleteMetrics.ts';

// "New personal record!": once the coach approves a race as the athlete's new record, Home celebrates it once.
// The server sends the record while it still stands (30 days); the athlete's device remembers it was shown.

/** The record to celebrate now, or null when there is none or this device already showed it. */
export function recordToCelebrate(record: NewPersonalRecordDto | null | undefined, seen: readonly string[]): NewPersonalRecordDto | null {
  if (!record?.proposalId || !(record.timeSeconds > 0) || !(record.distanceKm > 0)) return null;
  return seen.includes(record.proposalId) ? null : record;
}

/** The seen list with this record added, newest last, at most 10 kept. */
export function markRecordSeen(seen: readonly string[], proposalId: string): string[] {
  return [...seen.filter((id) => id !== proposalId), proposalId].slice(-10);
}

/** "41:20" and "10 ק"מ" / "חצי מרתון", shown side by side. */
export function recordLine(record: Pick<NewPersonalRecordDto, 'distanceKm' | 'timeSeconds'>): { time: string; distance: string } {
  return { time: formatDuration(record.timeSeconds), distance: recordDistanceLabel(record.distanceKm) };
}

export type ConfettiPiece = { left: number; delay: number; duration: number; drift: number; spin: number; color: string; round: boolean };

const CONFETTI_COLORS = ['#f7cbff', '#e3a0ff', '#c177ff', '#5fd3a0', '#ffd27a', '#8fd0ff', '#ffffff'];

/** Fixed, evenly spread confetti (no randomness, so every render is the same). */
export function confettiPieces(count = 36): ConfettiPiece[] {
  return Array.from({ length: count }, (_, index) => {
    const step = (index * 37) % count;
    return {
      left: Math.round(((step + 0.5) / count) * 1000) / 10,
      delay: Math.round(((index * 53) % 17) * 0.09 * 100) / 100,
      duration: 2.6 + ((index * 29) % 7) * 0.2,
      drift: ((index * 41) % 9) * 6 - 24,
      spin: 360 + ((index * 23) % 5) * 180,
      color: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
      round: index % 3 === 0,
    };
  });
}
