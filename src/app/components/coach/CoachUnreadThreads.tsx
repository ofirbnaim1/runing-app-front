// Coach side: workouts where the athlete wrote and the coach has not read it yet. One request per athlete page
// (GET /api/workout-threads/unread?athleteEmail=); it fails quietly because it is only a pointer to the thread.
import { useEffect, useRef, useState } from 'react';
import type { WorkoutThreadUnreadItemDto } from '../../api/contracts';
import { fetchUnreadWorkoutThreads } from '../../api/workout-threads';
import { t } from '../../i18n/i18n.ts';
import { UnreadThreadsCard } from '../home/UnreadThreadsCard';

export type CoachUnreadThreadsProps = {
  athleteEmail: string;
  /** Opened from a "new message" alert: a single unread conversation opens at once. */
  autoOpenSingle?: boolean;
  titleFor: (item: WorkoutThreadUnreadItemDto) => string | undefined;
  onOpen: (item: WorkoutThreadUnreadItemDto) => void;
};

export function CoachUnreadThreads({ athleteEmail, autoOpenSingle = false, titleFor, onOpen }: CoachUnreadThreadsProps) {
  const [items, setItems] = useState<WorkoutThreadUnreadItemDto[]>([]);
  const autoOpened = useRef(false);
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useEffect(() => {
    if (!athleteEmail) {
      setItems([]);
      return undefined;
    }
    let cancelled = false;
    fetchUnreadWorkoutThreads(athleteEmail)
      .then((result) => {
        if (cancelled) return;
        const next = result.items ?? [];
        setItems(next);
        if (autoOpenSingle && next.length === 1 && !autoOpened.current) {
          autoOpened.current = true;
          onOpenRef.current(next[0]);
        }
      })
      .catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, [athleteEmail, autoOpenSingle]);

  return (
    <UnreadThreadsCard
      heading={t('New messages from the athlete')}
      rows={items.map((item) => ({ key: item.threadKey, title: titleFor(item) || t('A workout') }))}
      onOpen={(key) => {
        const item = items.find((entry) => entry.threadKey === key);
        if (item) onOpen(item);
      }}
    />
  );
}
