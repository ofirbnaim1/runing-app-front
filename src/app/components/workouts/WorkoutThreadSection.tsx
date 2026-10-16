// The conversation card wired to the signed-in user: who is writing, and for which athlete.
import { t } from '../../i18n/i18n.ts';
import { useMemo } from 'react';
import type { WorkoutThreadKind } from '../../api/contracts';
import { useSession } from '../../session-provider';
import { WorkoutThread } from './WorkoutThread';

export function WorkoutThreadSection({ kind, id, athleteEmail }: { kind: WorkoutThreadKind; id: string; athleteEmail: string }) {
  const { authContext } = useSession();
  const role = (authContext?.role || '').trim().toLowerCase() === 'athlete' ? 'athlete' : 'coach';
  const user = authContext?.user;
  const viewer = useMemo(
    () => ({
      role,
      name: user?.displayName || user?.fullName || user?.email || t('You'),
      imageUrl: user?.profileImageUrl || null,
    }),
    [role, user?.displayName, user?.fullName, user?.email, user?.profileImageUrl],
  );

  if (!id || !athleteEmail) return null;
  return <WorkoutThread kind={kind} id={id} athleteEmail={athleteEmail} viewer={viewer} />;
}
