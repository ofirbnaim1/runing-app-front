import { useEffect, useState } from 'react';
import { BottomSheet } from '../glass';
import { fetchPushConfig } from '../../api/notifications';
import { toApiError } from '../../api/client';
import { canUsePush, currentPushSubscription, pushEndpointChanged, pushTurnedOffHere, readPushEnvironment, setPushAccount, subscribeThisDevice } from '../../utils/pushDevice';
import { useSession } from '../../session-provider';
import { t } from '../../i18n/i18n.ts';

// One check per person per page load: the shell mounts on every route.
let checkedFor = '';

const snoozeKey = (userKey: string) => `rc.pushPrompt.${userKey}`;
const today = () => new Date().toISOString().slice(0, 10);

function snoozedToday(userKey: string): boolean {
  try {
    return localStorage.getItem(snoozeKey(userKey)) === today();
  } catch {
    return false;
  }
}

function snooze(userKey: string) {
  try {
    localStorage.setItem(snoozeKey(userKey), today());
  } catch {
    // Private mode: the prompt simply comes back next time.
  }
}

/**
 * Notifications are on by default for athletes and coaches. The browser only lets a tap turn them on, so a signed-in
 * person without a subscription on this device (a new phone, or the app opened from its new address) gets one short
 * sheet. If the browser already allowed notifications, the device is subscribed silently. "Not now" hides it until
 * tomorrow; turning them off is done in You and is remembered on the device.
 */
export function NotificationsPrompt() {
  const { authContext } = useSession();
  const userKey = authContext?.user?.email?.trim().toLowerCase() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const signedIn = Boolean(authContext?.role);
  const [open, setOpen] = useState(false);
  const [publicKey, setPublicKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // Before the checks below: they compare the saved endpoint against this account.
    setPushAccount(signedIn ? userKey : '');
    if (!signedIn || !userKey || checkedFor === userKey || pushTurnedOffHere()) return undefined;
    const env = readPushEnvironment();
    if (!canUsePush(env) || env.permission === 'denied') return undefined;
    if (env.permission === 'default' && snoozedToday(userKey)) return undefined;
    let alive = true;
    checkedFor = userKey;
    void (async () => {
      try {
        const [config, subscription] = await Promise.all([fetchPushConfig(), currentPushSubscription()]);
        if (!alive || !config.enabled) return;
        if (subscription) {
          if (env.permission === 'granted' && pushEndpointChanged(subscription)) await subscribeThisDevice(config.publicKey);
          return;
        }
        if (env.permission === 'granted') {
          await subscribeThisDevice(config.publicKey);
          return;
        }
        setPublicKey(config.publicKey);
        setOpen(true);
      } catch {
        // Optional: the card in You still offers it.
      }
    })();
    return () => {
      alive = false;
    };
  }, [signedIn, userKey]);

  // The installed app is resumed far more often than it is reloaded: check the subscription again on the way back.
  useEffect(() => {
    if (!signedIn || !userKey) return undefined;
    let lastCheck = 0;
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 60_000 || pushTurnedOffHere()) return;
      const env = readPushEnvironment();
      if (!canUsePush(env) || env.permission !== 'granted') return;
      lastCheck = Date.now();
      void (async () => {
        try {
          const subscription = await currentPushSubscription();
          if (subscription && !pushEndpointChanged(subscription)) return;
          const config = await fetchPushConfig();
          if (config.enabled) await subscribeThisDevice(config.publicKey);
        } catch {
          // Tried again on the next return to the app.
        }
      })();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [signedIn, userKey]);

  const later = () => {
    snooze(userKey);
    setOpen(false);
  };

  const enable = async () => {
    setBusy(true);
    setError('');
    try {
      // requestPermission must start inside the tap (iOS/Safari require a user gesture).
      const result = await Notification.requestPermission();
      if (result === 'granted') await subscribeThisDevice(publicKey);
      setOpen(false);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  if (!signedIn) return null;
  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!next && !busy) later(); }}
      size="sm"
      title={isAthlete ? t('Notifications from your coach') : t('Notifications about your athletes')}
      description={isAthlete
        ? t("We'll let you know when your coach adds a workout. You can turn this off any time in You.")
        : t("We'll let you know when an athlete finishes a workout or sends a message. You can turn this off any time in You.")}
      data-testid="notifications-prompt"
      footer={(
        <>
          <button type="button" className="g-btn" disabled={busy} onClick={later}>{t('Not now')}</button>
          <button type="button" className="g-btn g-btn-accent" disabled={busy} onClick={() => void enable()}>{t('Got it')}</button>
        </>
      )}
    >
      {error ? <p role="alert" className="g-small m-0 text-[var(--g-negative)]">{error}</p> : null}
    </BottomSheet>
  );
}
