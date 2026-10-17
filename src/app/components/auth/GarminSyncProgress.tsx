import { Check } from 'lucide-react';
import type { GarminSyncPhase } from '../../utils/garminSyncState';
import { t } from '../../i18n/i18n.ts';

/**
 * First-sync status block for the "Garmin connected" screen: an indeterminate bar while the initial
 * backfill runs (static under prefers-reduced-motion), a calm confirmation once it has finished.
 */
export function GarminSyncProgress({ phase }: { phase: GarminSyncPhase }) {
  const done = phase === 'done';
  const background = phase === 'background';

  return (
    <div className="g-tile flex min-w-0 flex-col gap-2.5" role="status" aria-live="polite" aria-busy={phase === 'syncing'}>
      <div className="flex min-w-0 items-center gap-2.5">
        {done ? <Check className="h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" /> : null}
        <p className="g-h3 m-0 min-w-0">{done ? t('Sync complete') : t('Syncing your data…')}</p>
      </div>
      {done ? null : (
        <div
          className="g-indeterminate"
          role="progressbar"
          aria-label={t('Sync progress')}
          aria-valuetext={t('Syncing your data…')}
          data-paused={background ? 'true' : undefined}
        />
      )}
      <p className="g-small g-muted m-0 leading-relaxed">
        {done
          ? t('Activities from the last 30 days are in the app.')
          : background
            ? t('You can continue. Activities keep arriving in the background.')
            : t('The first sync can take a few minutes. Activities from the last 30 days will appear in the app.')}
      </p>
    </div>
  );
}
