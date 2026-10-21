import type { GarminConnectionStatusDto, GarminHistoryNotice } from '../api/contracts';

// Home notices about the Garmin history. The server decides which notice applies and never returns
// one the athlete dismissed for good; "Not now" on the missing-history card is only remembered on
// this device for a week.

export const GARMIN_HISTORY_SNOOZE_KEY = 'runningapp.garminHistory.missingSnoozeUntil';
export const GARMIN_HISTORY_SNOOZE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

export function readHistorySnoozeUntil(storage: StorageLike | null = defaultStorage()): number {
  try {
    const value = Number(storage?.getItem(GARMIN_HISTORY_SNOOZE_KEY));
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

export function snoozeHistoryNotice(now: number = Date.now(), storage: StorageLike | null = defaultStorage()): number {
  const until = now + GARMIN_HISTORY_SNOOZE_DAYS * DAY_MS;
  try {
    storage?.setItem(GARMIN_HISTORY_SNOOZE_KEY, String(until));
  } catch { /* the snooze just is not remembered */ }
  return until;
}

export type HistoryNoticeState = {
  /** Epoch ms until which the "missing" card stays hidden on this device. */
  snoozedUntil: number;
  /** Notices dismissed in this session, before the server status catches up. */
  dismissed: ReadonlyArray<GarminHistoryNotice>;
  now: number;
};

/** Which history notice Home shows, if any. */
export function resolveHistoryNotice(
  garmin: Pick<GarminConnectionStatusDto, 'historyNotice'> | null | undefined,
  state: HistoryNoticeState,
): GarminHistoryNotice | null {
  const notice = garmin?.historyNotice;
  if (notice !== 'missing' && notice !== 'syncing') return null;
  if (state.dismissed.includes(notice)) return null;
  if (notice === 'missing' && state.snoozedUntil > state.now) return null;
  return notice;
}

export function garminReconnectLink(origin: string): string {
  return `${origin}/connect-garmin?reconnect=1`;
}

/** The reminder was sent on the same local day as `now`. */
export function isReminderSentToday(sentAt: string | null | undefined, now: Date = new Date()): boolean {
  if (!sentAt) return false;
  const sent = new Date(sentAt);
  if (Number.isNaN(sent.getTime())) return false;
  return sent.getFullYear() === now.getFullYear() && sent.getMonth() === now.getMonth() && sent.getDate() === now.getDate();
}
