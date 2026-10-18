import { useEffect, useRef, useState } from 'react';
import { Loader2, Satellite, Unplug } from 'lucide-react';
import { useNavigate } from 'react-router';
import { CollapsibleCard, ToneBadge } from '../glass';
import { disconnectGarmin, fetchGarminConnectionStatus } from '../../api/runcompare';
import { toApiError } from '../../api/client';
import type { GarminConnectionStatusDto } from '../../api/contracts';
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

/** Used when the server confirmed the disconnect but the fresh status could not be read. */
function disconnectedStatus(previous: GarminConnectionStatusDto | null, athleteEmail: string): GarminConnectionStatusDto {
  return {
    connected: false,
    athleteEmail: previous?.athleteEmail ?? athleteEmail,
    lastSyncAt: previous?.lastSyncAt ?? null,
    needsReconnect: false,
    status: 'disconnected',
    errorCode: null,
    errorMessage: null,
    workoutImportAllowed: null,
  };
}

export const meRowClass = 'flex min-h-12 w-full min-w-0 items-center gap-3 rounded-g-sm text-start text-[14.5px] no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]';


/** The Garmin connection card of the "You" screen: status, reconnect, disconnect with a confirmation. Athletes only. */
export function GarminSettingsCard() {
  const navigate = useNavigate();
  const { authContext, athleteEmail, garmin, updateGarminStatus } = useSession();
  const garminConnectionUi = resolveGarminConnectionUi(garmin);
  const badge = GARMIN_BADGE[garminConnectionUi.kind];
  const lastSync = garminConnectionUi.kind === 'connected' ? formatLastSync(garmin?.lastSyncAt) : '';
  const garminEmail = authContext?.athleteEmail?.trim() || athleteEmail?.trim() || authContext?.user?.email?.trim() || '';

  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState('');
  const [disconnected, setDisconnected] = useState(false);
  const confirmHeadingRef = useRef<HTMLHeadingElement>(null);
  const disconnectButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirmingDisconnect) confirmHeadingRef.current?.focus();
  }, [confirmingDisconnect]);

  const cancelDisconnect = () => {
    setConfirmingDisconnect(false);
    setDisconnectError('');
    // Back to the button that opened the confirmation.
    requestAnimationFrame(() => disconnectButtonRef.current?.focus());
  };

  const handleDisconnect = async () => {
    if (!garminEmail) {
      setDisconnectError(t('Please sign in again to disconnect Garmin.'));
      return;
    }
    setDisconnecting(true);
    setDisconnectError('');
    try {
      await disconnectGarmin(garminEmail);
      let next: GarminConnectionStatusDto;
      try {
        next = await fetchGarminConnectionStatus(garminEmail);
      } catch {
        next = disconnectedStatus(garmin, garminEmail);
      }
      // The server confirmed the disconnect, so a stale "connected" read never wins.
      updateGarminStatus(next.connected ? disconnectedStatus(next, garminEmail) : next);
      setConfirmingDisconnect(false);
      setDisconnected(true);
    } catch (err) {
      setDisconnectError(toApiError(err).message);
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <CollapsibleCard cardId="me-garmin" storageId="me.garmin" title={<span className="inline-flex flex-wrap items-center gap-2">{t('Garmin')}<ToneBadge tone={badge.tone}>{t(badge.label)}</ToneBadge></span>} forceOpen={confirmingDisconnect || Boolean(disconnectError)}>
      <div className="flex min-w-0 items-start gap-3">
        <Satellite className="mt-0.5 h-4 w-4 shrink-0 text-planned" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h3 className="g-h3 m-0">{garminConnectionUi.settingsStatus}</h3>
            <ToneBadge tone={badge.tone}>{t(badge.label)}</ToneBadge>
          </div>
          <p className="g-small g-sub m-0 mt-1 leading-relaxed">{garminConnectionUi.description}</p>
          {lastSync ? <p className="g-small g-muted m-0 mt-1">{t('Last sync {time}', { time: lastSync })}</p> : null}
        </div>
      </div>

      {disconnected && garminConnectionUi.kind === 'connect' ? (
        <p role="status" className="m-0 rounded-g-md border border-g-hair bg-[rgba(147,164,255,0.06)] p-3.5 text-sm text-g-text">
          {t('Garmin is disconnected. Runs that already synced stay here. Connect again any time to resume.')}
        </p>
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

      {garminConnectionUi.kind !== 'connect' ? (
        confirmingDisconnect ? (
          <div
            role="group"
            aria-labelledby="disconnect-garmin-title"
            className="flex min-w-0 flex-col gap-3 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-4"
          >
            <h3 id="disconnect-garmin-title" ref={confirmHeadingRef} tabIndex={-1} className="m-0 text-sm font-semibold text-g-text outline-none">
              {t('Disconnect Garmin?')}
            </h3>
            <ul className="m-0 flex list-disc flex-col gap-1 ps-5 text-sm text-g-text">
              <li>{t("Workouts from your coach won't reach your watch.")}</li>
              <li>{t("New runs won't sync to the app.")}</li>
              <li>{t('Runs that already synced stay here.')}</li>
            </ul>
            <p className="g-small g-sub m-0">{t('You can connect Garmin again at any time.')}</p>
            {disconnectError ? (
              <p role="alert" className="m-0 text-sm text-[var(--g-negative)]">{disconnectError}</p>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="g-btn" disabled={disconnecting} onClick={cancelDisconnect}>
                {t('Keep connected')}
              </button>
              <button
                type="button"
                className="g-btn border-[rgba(255,122,92,0.5)] text-[var(--g-missed)]"
                disabled={disconnecting}
                onClick={() => void handleDisconnect()}
              >
                {disconnecting ? (
                  <>
                    <Loader2 className="animate-spin" aria-hidden="true" />
                    {t('Disconnecting...')}
                  </>
                ) : t('Disconnect')}
              </button>
            </div>
          </div>
        ) : (
          <button
            ref={disconnectButtonRef}
            type="button"
            className={`${meRowClass} cursor-pointer border-0 bg-transparent text-[var(--g-missed)] hover:text-[var(--g-negative)]`}
            onClick={() => {
              setDisconnected(false);
              setConfirmingDisconnect(true);
            }}
          >
            <Unplug className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('Disconnect Garmin')}</span>
          </button>
        )
      ) : null}
    </CollapsibleCard>
  );
}
