import { Star } from 'lucide-react';
import { ToneBadge } from '../glass';

/** "Key" with a star: a workout the coach marked as a key session (B5). */
export function KeySessionBadge({ className }: { className?: string }) {
  return (
    <ToneBadge tone="partial" plain className={className} title="Key session">
      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
      Key<span className="sr-only"> session</span>
    </ToneBadge>
  );
}
