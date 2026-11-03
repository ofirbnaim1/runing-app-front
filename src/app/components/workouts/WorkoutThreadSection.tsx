// The conversation card wired to the signed-in user: who is writing, and for which athlete.
import { t } from '../../i18n/i18n.ts';
import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router';
import type { WorkoutThreadKind } from '../../api/contracts';
import { useSession } from '../../session-provider';
import { WORKOUT_THREAD_ID, WorkoutThread } from './WorkoutThread';

export function WorkoutThreadSection({ kind, id, athleteEmail, onUnreadChange, embedded, onSent, athleteName, fullScreen, onOtherSideName, onEditFeedback, reloadKey }: { kind: WorkoutThreadKind; id: string; athleteEmail: string; onUnreadChange?: (unreadCount: number) => void; embedded?: boolean; onSent?: () => void; athleteName?: string; fullScreen?: boolean; onOtherSideName?: (name: string) => void; onEditFeedback?: () => void; reloadKey?: number }) {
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

  // Arriving from a "new message" link (#workout-conversation): bring the conversation into view.
  const { hash } = useLocation();
  const wantsThread = hash === `#${WORKOUT_THREAD_ID}`;
  useEffect(() => {
    if (!wantsThread || !id) return undefined;
    const timer = window.setTimeout(() => document.getElementById(WORKOUT_THREAD_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    return () => window.clearTimeout(timer);
  }, [wantsThread, id]);

  if (!id || !athleteEmail) return null;
  return <WorkoutThread kind={kind} id={id} athleteEmail={athleteEmail} viewer={viewer} onUnreadChange={onUnreadChange} embedded={embedded} onSent={onSent} athleteName={athleteName} fullScreen={fullScreen} onOtherSideName={onOtherSideName} onEditFeedback={onEditFeedback} reloadKey={reloadKey} />;
}
