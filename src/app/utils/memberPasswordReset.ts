import { t, tk } from '../i18n/i18n.ts';

// Mirrors the backend rule: in a club, a member resets passwords only for members whose role ranks below theirs.
const ROLE_RANK: Record<string, number> = { owner: 3, admin: 2, coach: 1, athlete: 0 };

export function roleRank(role: string | null | undefined): number {
  return ROLE_RANK[(role ?? '').trim().toLowerCase()] ?? -1;
}

export function canResetMemberPassword(
  actorRole: string | null | undefined,
  targetRole: string | null | undefined,
  isSelf: boolean,
): boolean {
  const actor = roleRank(actorRole);
  const target = roleRank(targetRole);
  return !isSelf && actor >= ROLE_RANK.coach && target >= 0 && target < actor;
}

export const COPY_DONE_MESSAGE = tk('Copied.');
export const COPY_FAILED_MESSAGE = tk('Copy failed. Select the password and copy it manually.');

export async function copyText(text: string, writeText: (value: string) => Promise<void>): Promise<string> {
  try {
    await writeText(text);
    return t(COPY_DONE_MESSAGE);
  } catch {
    return t(COPY_FAILED_MESSAGE);
  }
}
