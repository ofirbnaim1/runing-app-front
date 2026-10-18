import { Watch } from 'lucide-react';
import { ToneBadge } from '../glass';
import { t } from '../../i18n/i18n.ts';
import type { WatchState } from './scheduled-step-rows.ts';

const SPEC: Record<WatchState, { tone: 'neutral' | 'planned' | 'good'; label: () => string }> = {
  not_sent: { tone: 'neutral', label: () => t('Not sent to watch') },
  sent: { tone: 'planned', label: () => t('Sent to watch') },
  on_watch: { tone: 'good', label: () => t('On watch') },
};

/** Where the workout is relative to the watch: not sent / sent / on watch. */
export function WatchStateChip({ state }: { state: WatchState }) {
  const spec = SPEC[state];
  return (
    <ToneBadge tone={spec.tone} plain className="gap-1">
      <Watch aria-hidden="true" className="h-3 w-3" />
      {spec.label()}
    </ToneBadge>
  );
}
