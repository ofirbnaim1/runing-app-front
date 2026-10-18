// The number on the coach top-bar inbox icon: conversations with an athlete message nobody on the coach side
// has opened. One cheap request (GET /api/coach/conversations/unread-count), refreshed on a timer, when the tab
// comes back, and at once when the inbox reads or answers a conversation (CONVERSATIONS_CHANGED_EVENT).
// It fails quietly: a missing number must never break the shell.
import { useEffect, useState } from 'react';
import { fetchCoachConversationUnreadCount } from '../../api/workout-threads';
import { CONVERSATIONS_CHANGED_EVENT, normalizeUnread } from '../../utils/conversations.ts';

export const UNREAD_POLL_MS = 45_000;

export function useCoachUnreadConversations(enabled: boolean): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setCount(0);
      return undefined;
    }
    let cancelled = false;
    let stopped = false;
    const refresh = () => {
      if (stopped || document.visibilityState === 'hidden') return;
      fetchCoachConversationUnreadCount()
        .then((result) => { if (!cancelled) setCount(normalizeUnread(result?.unreadConversations)); })
        .catch((error) => {
          // The account has no coach inbox (403 / 404): stop asking.
          const status = (error as { response?: { status?: number } } | null)?.response?.status;
          if (status === 403 || status === 404) { stopped = true; if (!cancelled) setCount(0); }
        });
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
  }, [enabled]);

  return count;
}
