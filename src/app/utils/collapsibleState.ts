// Remembers which collapsible cards are open (per device). Storage can be missing or throw
// (private windows, blocked site data), so every access is wrapped and the default always works.

const PREFIX = 'runningapp.card.';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

export function cardStorageKey(cardId: string): string {
  return `${PREFIX}${cardId}`;
}

export function readCardOpen(cardId: string, defaultOpen: boolean, storage: StorageLike | null = defaultStorage()): boolean {
  try {
    const value = storage?.getItem(cardStorageKey(cardId));
    if (value === '1') return true;
    if (value === '0') return false;
  } catch { /* fall through to the default */ }
  return defaultOpen;
}

export function writeCardOpen(cardId: string, open: boolean, storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(cardStorageKey(cardId), open ? '1' : '0');
  } catch { /* the state just is not remembered */ }
}
