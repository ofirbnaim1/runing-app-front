import { useCallback, useState } from 'react';
import { FAVORITES_KEY, RECENT_KEY, pushRecent, readIds, toggleId, writeIds } from './library-panel';

/** The coach's favorite and recently used Library workouts, remembered in this browser. */
export function useLibraryPrefs() {
  const [favorites, setFavorites] = useState<string[]>(() => readIds(FAVORITES_KEY));
  const [recent, setRecent] = useState<string[]>(() => readIds(RECENT_KEY));

  const toggleFavorite = useCallback((templateId: string) => {
    setFavorites((current) => {
      const next = toggleId(current, templateId);
      writeIds(FAVORITES_KEY, next);
      return next;
    });
  }, []);

  const markUsed = useCallback((templateId: string) => {
    setRecent((current) => {
      const next = pushRecent(current, templateId);
      writeIds(RECENT_KEY, next);
      return next;
    });
  }, []);

  return { favorites, recent, toggleFavorite, markUsed };
}
