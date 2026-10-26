import { useEffect, useState } from 'react';
import { BottomSheet } from '../glass';
import { fetchPushConfig } from '../../api/notifications';
import { toApiError } from '../../api/client';
import { canUsePush, currentPushSubscription, readPushEnvironment, subscribeThisDevice } from '../../utils/pushDevice';
import { whenGenderPromptSettled } from './GenderPrompt';
import { useSession } from '../../session-provider';
import { t } from '../../i18n/i18n.ts';

// One check per person per page load, like the gender question.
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
 * Notifications are on by default for athletes. The browser only lets a tap turn them on, so a signed-in athlete
 * without a subscription on this device gets one short sheet (after the gender question). If the browser already
 * allowed notifications, the device is subscribed silently. "Not now" hides it until tomorrow; turning them off
 * is done in You.
 */
export function NotificationsPrompt() {
  const { authContext } = useSession();
  const userKey = authContext?.user?.email?.trim().toLowerCase() || '';
  const isAthlete = (authContext?.role || '').trim().toLowerCase() === 'athlete';
  const [open, setOpen] = useState(false);
  const [publicKey, setPublicKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isAthlete || !userKey || checkedFor === userKey) return undefined;
    const env = readPushEnvironment();
    if (!canUsePush(env) || env.permission === 'denied') return undefined;
    if (env.permission === 'default' && snoozedToday(userKey)) return undefined;
    let alive = true;
    const stop = whenGenderPromptSettled(userKey, () => {
      if (checkedFor === userKey) return;
      checkedFor = userKey;
      void (async () => {
        try {
          const [config, subscription] = await Promise.all([fetchPushConfig(), currentPushSubscription()]);
          if (!alive || !config.enabled || subscription) return;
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
    });
    return () => {
      alive = false;
      stop();
    };
  }, [isAthlete, userKey]);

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

  if (!isAthlete) return null;
  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => { if (!next && !busy) later(); }}
      size="sm"
      title={t('Notifications from your coach')}
      description={t("We'll let you know when your coach adds a workout. You can turn this off any time in You.")}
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
