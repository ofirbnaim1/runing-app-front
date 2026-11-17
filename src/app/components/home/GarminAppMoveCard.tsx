import { GlassCard } from '../glass';
import { t } from '../../i18n/i18n.ts';

/**
 * Home card for a connected athlete whose Garmin connection still has to move to the club's own Garmin
 * app (isGarminAppMoveNeeded). One press opens Connect Garmin; after the athlete approves on Garmin's
 * page the server stops asking and the card is gone.
 */
export function GarminAppMoveCard({ onReconnect }: { onReconnect: () => void }) {
  return (
    <GlassCard
      padding="sm"
      className="flex flex-col gap-3 border-[rgba(255,122,92,0.3)] sm:flex-row sm:items-center sm:justify-between"
      role="region"
      aria-label={t('Garmin connection')}
      data-testid="garmin-app-move-card"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="g-h3 m-0">{t('We moved to a new Garmin connection')}</h2>
        <p className="g-small g-sub m-0">{t('Approve it once on the Garmin page. Runs that already synced are still here.')}</p>
      </div>
      <button type="button" onClick={onReconnect} className="g-btn g-btn-sm g-btn-accent shrink-0">
        {t('Reconnect Garmin')}
      </button>
    </GlassCard>
  );
}
