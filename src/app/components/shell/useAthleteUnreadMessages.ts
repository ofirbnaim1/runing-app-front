// The number on the athlete's Messages tab: coach messages the athlete has not opened yet (messages, not
// workouts). One request (GET /api/workout-threads/unread), refreshed on a timer, on every route change (a thread
// read on a workout page clears it), when the tab comes back, and at once on CONVERSATIONS_CHANGED_EVENT.
// It fails quietly: a missing number must never break the shell.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { fetchUnreadWorkoutThreads } from '../../api/workout-threads';
import { CONVERSATIONS_CHANGED_EVENT, countUnreadMessages } from '../../utils/conversations.ts';
import { UNREAD_POLL_MS } from './useCoachUnreadConversations';

export function useAthleteUnreadMessages(athleteEmail: string | null | undefined): number {
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  const email = athleteEmail?.trim() || '';

  useEffect(() => {
    if (!email) {
      setCount(0);
      return undefined;
    }
    let cancelled = false;
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      fetchUnreadWorkoutThreads(email)
        .then((result) => { if (!cancelled) setCount(countUnreadMessages(result?.items ?? [])); })
        .catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, UNREAD_POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener(CONVERSATIONS_CHANGED_EVENT, refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener(CONVERSATIONS_CHANGED_EVENT, refresh);
    };
  }, [email, pathname]);

  return count;
}
