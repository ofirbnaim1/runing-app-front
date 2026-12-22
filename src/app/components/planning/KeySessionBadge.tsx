import { Star } from 'lucide-react';
import { ToneBadge } from '../glass';
import { keySessionLabel } from './key-session';

type KeySessionWorkout = { workoutType?: string | null; code?: string | null; name?: string | null };

/** A key session the coach marked (B5), named for what it is: "Quality session", or "Long run" on a long run. */
export function KeySessionBadge({ workout, className }: { workout?: KeySessionWorkout | null; className?: string }) {
  return (
    <ToneBadge tone="partial" plain className={className}>
      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
      {keySessionLabel(workout)}
    </ToneBadge>
  );
}
