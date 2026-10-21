// Accounts signed in on this device, so a person with two roles (say an athlete and a coach
// account) switches between them without typing a password again. Each entry keeps that
// account's own access token; the server ends it on sign-out, password change or 60 idle days.

const SAVED_ACCOUNTS_KEY = 'runcompare_saved_accounts';
const MAX_SAVED_ACCOUNTS = 5;

export type SavedAccountRole = 'athlete' | 'coach' | 'owner';

export type SavedAccount = {
  email: string;
  name: string;
  role: SavedAccountRole;
  imageUrl: string;
  /** Empty once the server rejected it: the account is listed, but needs its password again. */
  token: string;
  lastUsedAt: number;
  /** The server lets this account switch: while it is saved here, the device keeps the accounts added from it. */
  canSwitch?: boolean;
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function storage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function normalizeEmail(email: string | null | undefined) {
  return (email ?? '').trim().toLowerCase();
}

function isSavedAccount(value: unknown): value is SavedAccount {
  const entry = value as SavedAccount | null;
  return Boolean(entry) && typeof entry!.email === 'string' && entry!.email.length > 0 && typeof entry!.token === 'string';
}

export function listSavedAccounts(store: StorageLike | null = storage()): SavedAccount[] {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(SAVED_ACCOUNTS_KEY) ?? '[]');
    return Array.isArray(parsed)
      ? parsed.filter(isSavedAccount).sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))
      : [];
  } catch {
    return [];
  }
}

function writeSavedAccounts(accounts: SavedAccount[], store: StorageLike | null) {
  try {
    if (accounts.length === 0) store?.removeItem(SAVED_ACCOUNTS_KEY);
    else store?.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(accounts.slice(0, MAX_SAVED_ACCOUNTS)));
  } catch {
    // Storage full or blocked: switching is a convenience, signing in still works.
  }
}

/** Adds or refreshes the signed-in account and makes it the most recent one. */
export function rememberAccount(
  entry: { email: string; name?: string; role: SavedAccountRole; imageUrl?: string; token: string; canSwitch?: boolean },
  now = Date.now(),
  store: StorageLike | null = storage(),
) {
  const email = normalizeEmail(entry.email);
  const token = entry.token.trim();
  if (!email || !token) return;
  const others = listSavedAccounts(store).filter((account) => account.email !== email);
  writeSavedAccounts([{ email, name: entry.name?.trim() ?? '', role: entry.role, imageUrl: entry.imageUrl?.trim() ?? '', token, lastUsedAt: now, canSwitch: Boolean(entry.canSwitch) }, ...others], store);
}

/**
 * Switching works on a device while an account the server lets switch (the global owner, or a user
 * the owner turned it on for) is saved on it, so the other accounts it added switch back and forth too.
 */
export function deviceAllowsSwitching(store: StorageLike | null = storage()) {
  return listSavedAccounts(store).some((account) => account.canSwitch === true);
}

/** Sign-out: the account leaves this device, and the accounts it added leave with the last one allowed to switch. */
export function forgetAccount(email: string | null | undefined, store: StorageLike | null = storage()) {
  const normalized = normalizeEmail(email);
  const remaining = listSavedAccounts(store).filter((account) => account.email !== normalized);
  writeSavedAccounts(remaining.some((account) => account.canSwitch === true) ? remaining : [], store);
}

/** The server rejected this token: keep the account listed, it signs in with its password next time. */
export function dropSavedToken(token: string | null | undefined, store: StorageLike | null = storage()) {
  const normalized = (token ?? '').trim();
  if (!normalized) return;
  const accounts = listSavedAccounts(store);
  if (!accounts.some((account) => account.token === normalized)) return;
  writeSavedAccounts(accounts.map((account) => (account.token === normalized ? { ...account, token: '' } : account)), store);
}

export function findSavedAccount(email: string | null | undefined, store: StorageLike | null = storage()) {
  const normalized = normalizeEmail(email);
  return listSavedAccounts(store).find((account) => account.email === normalized) ?? null;
}

export function savedAccountRole(role: string | null | undefined, isOwnerOnly = false): SavedAccountRole {
  if (isOwnerOnly) return 'owner';
  return (role ?? '').trim().toLowerCase() === 'athlete' ? 'athlete' : 'coach';
}
