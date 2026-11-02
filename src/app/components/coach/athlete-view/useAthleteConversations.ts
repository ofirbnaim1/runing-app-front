import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CoachConversationDto } from '../../../api/contracts';
import { fetchCoachConversations } from '../../../api/workout-threads';
import { CONVERSATIONS_CHANGED_EVENT, markRowRead, type ConversationRef } from '../../../utils/conversations.ts';
import { athleteThreads, unreadThreadCount } from '../../../utils/athlete-conversations.ts';

const LIST_LIMIT = 100;
const REFRESH_MS = 60_000;

/**
 * This athlete's conversations (the coach inbox, cut to one athlete): the threads with messages, newest first, and the
 * number of unread ones. The page header can read `unreadCount` for the tab badge.
 */
export function useAthleteConversations(athleteEmail: string, reloadKey = 0) {
  const [all, setAll] = useState<CoachConversationDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(async (silent: boolean) => {
    if (!athleteEmail) return;
    if (!silent) setStatus('loading');
    try {
      const result = await fetchCoachConversations(LIST_LIMIT);
      setAll(result.items ?? []);
      setStatus('ready');
    } catch {
      if (!silent) setStatus('error');
    }
  }, [athleteEmail]);

  useEffect(() => { void load(false); }, [load, reloadKey]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void load(true); };
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load]);

  const threads = useMemo(() => athleteThreads(all, athleteEmail), [all, athleteEmail]);
  const unreadCount = useMemo(() => unreadThreadCount(threads), [threads]);
  const markRead = useCallback((ref: ConversationRef) => setAll((current) => markRowRead(current, ref)), []);
  const reload = useCallback(() => load(true), [load]);
  const retry = useCallback(() => load(false), [load]);
  return { threads, status, unreadCount, markRead, reload, retry };
}
