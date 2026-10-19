import { Satellite } from 'lucide-react';
import { useNavigate } from 'react-router';
import { ToneBadge } from '../glass';
import { useSession } from '../../session-provider';
import { GARMIN_HEALTH_PERMISSION_WARNING, isGarminHealthExportBlocked, isGarminWorkoutImportBlocked, navigateToGarminConnection, navigateToGarminReconnect, resolveGarminConnectionUi } from '../../utils/garminConnectionUi';
import { GarminWorkoutPermissionWarning } from '../GarminWorkoutPermissionWarning';
import { getLocale, t, tk } from '../../i18n/i18n.ts';

const GARMIN_BADGE = {
  connected: { tone: 'actual', label: tk('Connected') },
  reconnect: { tone: 'partial', label: tk('Needs attention') },
  connect: { tone: 'neutral', label: tk('Not connected') },
} as const;

function formatLastSync(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export const meRowClass = 'flex min-h-12 w-full min-w-0 items-center gap-3 rounded-g-sm text-start text-[14.5px] no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]';

/**
 * The Garmin connection section of the Account card on the "You" screen: a compact status row and, when needed, connect/reconnect.
 * Athletes only. Disconnecting is the coach's action (the athlete's actions menu), not offered here.
 */
export function GarminSettingsCard() {
  const navigate = useNavigate();
  const { garmin } = useSession();
  const garminConnectionUi = resolveGarminConnectionUi(garmin);
  const badge = GARMIN_BADGE[garminConnectionUi.kind];
  const lastSync = garminConnectionUi.kind === 'connected' ? formatLastSync(garmin?.lastSyncAt) : '';

  return (
    <section id="me-garmin" aria-label={t('Garmin')} className="flex min-w-0 scroll-mt-24 flex-col gap-3 py-1" data-testid="me-garmin-row">
      <div className="flex min-h-12 min-w-0 items-center gap-3 text-[14.5px]">
        <Satellite className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-g-text">{t('Garmin')}</span>
          {lastSync ? <span className="g-small g-muted">{t('Last sync {time}', { time: lastSync })}</span> : null}
        </div>
        <ToneBadge tone={badge.tone}>{t(badge.label)}</ToneBadge>
      </div>
      {garminConnectionUi.kind !== 'connected' ? (
        <p className="g-small g-sub m-0 leading-relaxed">{garminConnectionUi.description}</p>
      ) : null}

      {isGarminWorkoutImportBlocked(garmin) ? (
        <GarminWorkoutPermissionWarning onReconnect={() => navigateToGarminReconnect(navigate)} />
      ) : null}
      {!isGarminWorkoutImportBlocked(garmin) && isGarminHealthExportBlocked(garmin) ? (
        <GarminWorkoutPermissionWarning message={GARMIN_HEALTH_PERMISSION_WARNING} onReconnect={() => navigateToGarminReconnect(navigate)} />
      ) : null}

      {garminConnectionUi.actionLabel ? (
        <button
          type="button"
          className="g-btn g-btn-accent g-btn-block"
          onClick={() => navigateToGarminConnection(navigate)}
        >
          {garminConnectionUi.actionLabel}
        </button>
      ) : null}
    </section>
  );
}
