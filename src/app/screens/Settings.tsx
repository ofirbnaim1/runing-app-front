import { useEffect, useRef, useState } from 'react';
import { ChevronRight, FileText, KeyRound, Languages, Loader2, LogOut, Ruler, Satellite, ShieldCheck, Unplug } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { CollapsibleCard, GlassAvatar, PageHeader, ToneBadge } from '../components/glass';
import { disconnectGarmin, fetchGarminConnectionStatus } from '../api/runcompare';
import { toApiError } from '../api/client';
import type { GarminConnectionStatusDto } from '../api/contracts';
import { useSession } from '../session-provider';
import { GARMIN_HEALTH_PERMISSION_WARNING, isGarminHealthExportBlocked, isGarminWorkoutImportBlocked, navigateToGarminConnection, navigateToGarminReconnect, resolveGarminConnectionUi } from '../utils/garminConnectionUi';
import { GarminWorkoutPermissionWarning } from '../components/GarminWorkoutPermissionWarning';
import { getLocale, t, tk } from '../i18n/i18n.ts';
import { LanguageToggle } from '../i18n/LanguageToggle';
import { PushNotificationsCard } from '../components/PushNotificationsCard';
import { ClubLogoCard } from '../components/club/ClubLogoCard';

// Settings answers "how does the app behave": units, Garmin, password, language, sign out.
// Who the person is (name, photo, running profile, goals) lives on /profile, linked at the top.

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

const rowClass = 'flex min-h-12 w-full min-w-0 items-center gap-3 rounded-g-sm text-start text-[14.5px] no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]';

export function Settings() {
  const navigate = useNavigate();
  const { authContext, athleteEmail, garmin, logout, updateGarminStatus } = useSession();
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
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

  const name = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || authContext?.user?.email?.trim() || t('Your profile');
  const email = authContext?.user?.email?.trim() || '';
  const imageUrl = authContext?.user?.profileImageUrl?.trim() || '';

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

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
    <div className="flex w-full min-w-0 flex-col gap-5 px-4 pb-24 pt-safe pt-6 lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader title={t('Settings')} subtitle={t('How the app works for you')} />

      {/* Prominent way into Profile (who you are). */}
      <Link
        to="/profile"
        className="g-solid g-card g-pad-md flex min-w-0 items-center gap-4 text-g-text no-underline transition-colors hover:text-g-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]"
      >
        <GlassAvatar name={name} email={email} imageUrl={imageUrl} size="lg" className="h-14 w-14 shrink-0 text-[20px]" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="g-h3 break-words">{t('Profile')}</span>
          <span className="g-small g-sub break-words">
            {isAthlete ? t('Name, photo, running profile and goals') : t('Name, photo and contact details')}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
      </Link>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        {isAthlete ? (
          <CollapsibleCard cardId="settings-garmin" storageId="settings.garmin" title={t('Garmin')} defaultOpen forceOpen={confirmingDisconnect || Boolean(disconnectError)}>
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
                  className={`${rowClass} cursor-pointer border-0 bg-transparent text-[var(--g-missed)] hover:text-[var(--g-negative)]`}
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
        ) : null}

        <div className="flex min-w-0 flex-col gap-4">
          {/* Only the first card of the page starts open: Garmin for athletes, notifications for coaches. */}
          <PushNotificationsCard audience={isAthlete ? 'athlete' : 'coach'} collapsible defaultOpen={!isAthlete} />
          {!isAthlete && authContext?.club?.clubId ? <ClubLogoCard /> : null}
          <CollapsibleCard cardId="settings-app" storageId="settings.app" title={t('App')}>
            <div className="g-list flex min-w-0 flex-col">
              <div className={`${rowClass} text-g-text`}>
                <Ruler className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t('Units')}</span>
                <span className="g-small g-sub shrink-0">{t('Kilometres · min/km')}</span>
              </div>
              <div className={`${rowClass} text-g-text`}>
                <Languages className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t('Language')}</span>
                <LanguageToggle className="shrink-0" />
              </div>
            </div>
          </CollapsibleCard>

          <CollapsibleCard cardId="settings" storageId="settings.account" title={t('Account')}>
            <div className="g-list flex min-w-0 flex-col">
              <Link to="/change-password" className={`${rowClass} text-g-text hover:text-g-accent`}>
                <KeyRound className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t('Change password')}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
              </Link>

              <Link to="/terms" className={`${rowClass} text-g-text hover:text-g-accent`}>
                <FileText className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t('Terms of Service')}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
              </Link>

              <Link to="/privacy" className={`${rowClass} text-g-text hover:text-g-accent`}>
                <ShieldCheck className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t('Privacy Policy')}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
              </Link>

              <button type="button" onClick={() => void handleLogout()} className={`${rowClass} cursor-pointer border-0 bg-transparent text-[var(--g-missed)] hover:text-[var(--g-negative)]`}>
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">{t('Sign out')}</span>
              </button>
            </div>
          </CollapsibleCard>
        </div>
      </div>
    </div>
  );
}
