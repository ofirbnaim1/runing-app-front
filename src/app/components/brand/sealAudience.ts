// The owner's devices: what is tried on them before it opens to everyone. Pure, no React.
//
// The club seal itself is for everyone since 2026-12-12. What is still owner-first is the installed-app cure of
// the sign-in screens (app-screen--still). A sign-in of his account marks the device, and the mark stays after
// sign-out, so the signed-out screens of that device are covered too. The key keeps its first name.

export const SEAL_DEVICE_KEY = 'rc.seal.v1';

/** FNV-1a of the address, so the audience list is not readable addresses in the bundle. */
export function emailHash(email: string): string {
  let hash = 0x811c9dc5;
  for (const char of email.trim().toLowerCase()) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

const AUDIENCE = new Set(['be281d81']);

export function isSealAudience(account: { email?: string | null; isGlobalOwner?: boolean | null } | null | undefined): boolean {
  if (!account) return false;
  if (account.isGlobalOwner) return true;
  const email = account.email?.trim();
  return Boolean(email) && AUDIENCE.has(emailHash(email!));
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const deviceStore = (): Store | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** Marks this device when an audience account signs in. Never clears the mark. */
export function noteSealAccount(account: Parameters<typeof isSealAudience>[0], store: Store | null = deviceStore()): void {
  if (!store || !isSealAudience(account)) return;
  try {
    store.setItem(SEAL_DEVICE_KEY, '1');
  } catch {
    // A full or blocked storage only means the device stays unmarked.
  }
}

export function isSealDevice(store: Store | null = deviceStore()): boolean {
  try {
    return store?.getItem(SEAL_DEVICE_KEY) === '1';
  } catch {
    return false;
  }
}
