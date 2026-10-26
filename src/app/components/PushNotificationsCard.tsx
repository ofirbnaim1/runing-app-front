import { useCallback, useEffect, useState } from 'react';
import { BellRing, Loader2, Smartphone } from 'lucide-react';
import { toApiError } from '../api/client';
import {
  deletePushSubscription,
  fetchNotificationPreferences,
  fetchPushConfig,
  reportAppMoved,
  savePushSubscription,
  sendPushTest,
  updateNotificationPreferences,
} from '../api/notifications';
import { t } from '../i18n/i18n.ts';
import { maybeReportAppMoved } from '../utils/appMoveReport';
import { CollapsibleCard } from './glass';
import {
  DEFAULT_PUSH_PREFERENCES,
  normalizePushPreferences,
  pushIntroText,
  pushToggleItems,
  type PushAudience,
  type PushPreferenceKey,
} from '../utils/pushPreferences';
import type { NotificationPreferencesDto } from '../api/contracts';
import {
  describeDevice,
  isIosDevice,
  resolvePushSupportState,
  urlBase64ToUint8Array,
  type PushSupportState,
} from '../utils/pushSupport';

// Settings card (coach and athlete): turn Web Push on for this phone/browser and choose what to be told about.

export interface PushNotificationsCardViewProps {
  state: PushSupportState;
  /** Which toggles are offered: coaches and athletes hear about different things. */
  audience: PushAudience;
  busy: boolean;
  /** Error from the last action; shown as an alert. */
  error: string;
  /** Positive feedback from the last action; shown as status. */
  message: string;
  preferences: NotificationPreferencesDto;
  onEnable: () => void;
  onDisable: () => void;
  onTest: () => void;
  onTogglePreference: (key: PushPreferenceKey, next: boolean) => void;
  /** Settings: fold the card away (closed unless `defaultOpen`; the choice is remembered). Default off. */
  collapsible?: boolean;
  defaultOpen?: boolean;
}

function statusText(state: PushSupportState, audience: PushAudience) {
  switch (state) {
    case 'enabled':
      return t('Notifications are on for this device.');
    case 'denied':
      return t('Notifications are blocked for this site. Allow them in your browser or phone settings, then come back.');
    case 'server-disabled':
      return t('Phone notifications are not available yet. Ask the app owner to finish the setup.');
    case 'unsupported':
      return t("This browser can't show phone notifications. Try Chrome on Android or the installed app on iPhone.");
    case 'checking':
      return t('Checking notification support...');
    case 'ios-install':
      return t('On iPhone, notifications work only from the app installed on your Home Screen.');
    default:
      return pushIntroText(audience);
  }
}

export function PushNotificationsCardView({
  state,
  audience,
  busy,
  error,
  message,
  preferences,
  onEnable,
  onDisable,
  onTest,
  onTogglePreference,
  collapsible = false,
  defaultOpen = false,
}: PushNotificationsCardViewProps) {
  // With every type switched off nothing would ever be sent, so the test is off too.
  const anyOn = pushToggleItems(audience).some((item) => preferences[item.key]);
  const body = (
    <>
      <div className="flex min-w-0 items-start gap-3">
        <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-planned" aria-hidden="true" />
        <p className="g-small g-sub m-0 min-w-0 flex-1 break-words leading-relaxed" data-push-state={state}>{statusText(state, audience)}</p>
      </div>

      {state === 'ios-install' ? (
        <ol className="m-0 flex list-decimal flex-col gap-1 ps-9 text-sm text-g-text">
          <li>{t('Open this page in Safari.')}</li>
          <li>{t('Tap Share, then Add to Home Screen.')}</li>
          <li>{t('Open the app from your Home Screen and return to Settings.')}</li>
        </ol>
      ) : null}

      {state === 'can-enable' ? (
        <button type="button" className="g-btn g-btn-accent g-btn-block min-h-11" disabled={busy} onClick={onEnable}>
          {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <BellRing aria-hidden="true" />}
          {t('Turn on notifications')}
        </button>
      ) : null}

      {state === 'enabled' ? (
        <>
          <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0" data-push-audience={audience}>
            <legend className="sr-only">{t('Choose what to hear about')}</legend>
            {pushToggleItems(audience).map((item) => (
              <label key={item.key} className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 py-1.5 text-[14.5px] text-g-text">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="break-words">{item.label}</span>
                  <span className="g-small g-sub break-words leading-snug">{item.hint}</span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  name={item.key}
                  className="h-6 w-6 shrink-0 cursor-pointer accent-[var(--g-accent)]"
                  checked={preferences[item.key]}
                  disabled={busy}
                  onChange={(event) => onTogglePreference(item.key, event.target.checked)}
                />
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" className="g-btn min-h-11 sm:flex-1" disabled={busy || !anyOn} aria-describedby={anyOn ? undefined : 'push-test-off-hint'} onClick={onTest}>
              {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {t('Send a test notification')}
            </button>
            <button type="button" className="g-btn min-h-11 sm:flex-1" disabled={busy} onClick={onDisable}>
              {t('Turn off on this device')}
            </button>
          </div>
          {anyOn ? null : <p id="push-test-off-hint" className="g-small g-sub m-0">{t('Every notification type is off. Turn one on to send a test.')}</p>}
        </>
      ) : null}

      {error ? <p role="alert" className="m-0 text-sm text-[var(--g-negative)]">{error}</p> : null}
      {message ? <p role="status" className="m-0 text-sm text-g-text">{message}</p> : null}
    </>
  );

  if (collapsible) {
    return (
      <CollapsibleCard cardId="settings-notifications" storageId="settings.notifications" title={t('Phone notifications')} defaultOpen={defaultOpen} forceOpen={Boolean(error)}>
        {body}
      </CollapsibleCard>
    );
  }
  return (
    <section id="settings-notifications" aria-labelledby="settings-notifications-title" className="g-glass g-card g-pad-md flex min-w-0 flex-col gap-3">
      <h2 id="settings-notifications-title" className="g-label m-0">{t('Phone notifications')}</h2>
      {body}
    </section>
  );
}

function readEnvironment() {
  const nav = typeof navigator === 'undefined' ? null : navigator;
  const standalone = typeof window !== 'undefined'
    && (((nav as unknown as { standalone?: boolean } | null)?.standalone === true)
      || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches));
  return {
    isIos: nav ? isIosDevice(nav.userAgent, nav.platform, nav.maxTouchPoints) : false,
    isStandalone: standalone,
    hasServiceWorker: !!nav && 'serviceWorker' in nav,
    hasPushManager: typeof window !== 'undefined' && 'PushManager' in window,
    hasNotification: typeof window !== 'undefined' && 'Notification' in window,
    permission: (typeof Notification === 'undefined' ? 'default' : Notification.permission) as 'default' | 'granted' | 'denied',
  };
}

async function currentSubscription(): Promise<PushSubscription | null> {
  try {
    const registration = await navigator.serviceWorker.ready;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export function PushNotificationsCard({ audience, collapsible = false, defaultOpen = false }: { audience: PushAudience; collapsible?: boolean; defaultOpen?: boolean }) {
  const [serverEnabled, setServerEnabled] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState(() => readEnvironment().permission);
  const [preferences, setPreferences] = useState<NotificationPreferencesDto>(DEFAULT_PUSH_PREFERENCES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const env = readEnvironment();

  useEffect(() => {
    let cancelled = false;
    const supported = env.hasServiceWorker && env.hasPushManager && env.hasNotification && !(env.isIos && !env.isStandalone);
    if (!supported) return undefined;

    void (async () => {
      try {
        const [config, subscription] = await Promise.all([fetchPushConfig(), currentSubscription()]);
        if (cancelled) return;
        setServerEnabled(config.enabled);
        setPublicKey(config.publicKey);
        setSubscribed(!!subscription);
        if (config.enabled) {
          try {
            const prefs = await fetchNotificationPreferences();
            if (!cancelled) setPreferences(normalizePushPreferences(prefs));
          } catch {
            // The default (on) stays; the toggle reports a real error when used.
          }
        }
      } catch (err) {
        if (cancelled) return;
        setServerEnabled(false);
        setError(toApiError(err).message);
      }
    })();

    return () => {
      cancelled = true;
    };
    // The environment flags never change during the page's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }, []);

  const handleEnable = () => {
    // requestPermission must start inside the click handler (iOS/Safari require a user gesture).
    void run(async () => {
      const result = await Notification.requestPermission();
      setPermission(result === 'granted' || result === 'denied' ? result : 'default');
      if (result !== 'granted') return;

      const registration = await navigator.serviceWorker.ready;
      const subscription = (await registration.pushManager.getSubscription())
        ?? (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
        }));
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) {
        throw new Error(t('Something went wrong. Please try again.'));
      }

      await savePushSubscription({
        endpoint: json.endpoint,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        deviceLabel: describeDevice(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
      });
      setSubscribed(true);
      setMessage(t('Notifications are on for this device.'));
      void maybeReportAppMoved(reportAppMoved);
    });
  };

  const handleDisable = () => {
    void run(async () => {
      const subscription = await currentSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await deletePushSubscription(endpoint);
      }
      setSubscribed(false);
      setMessage(t('Notifications are off for this device.'));
    });
  };

  const handleTest = () => {
    void run(async () => {
      const result = await sendPushTest();
      setMessage(result.sent > 0
        ? t('Test notification sent. It should appear in a few seconds.')
        : t('No device received the test. Turn notifications off and on again.'));
    });
  };

  const handleToggle = (key: PushPreferenceKey, next: boolean) => {
    const previous = preferences[key];
    setPreferences((current) => ({ ...current, [key]: next }));
    void run(async () => {
      try {
        // Only the toggled key is sent, so a stale copy of the others can never overwrite them.
        const saved = await updateNotificationPreferences({ [key]: next });
        setPreferences(normalizePushPreferences(saved));
      } catch (err) {
        setPreferences((current) => ({ ...current, [key]: previous }));
        throw err;
      }
    });
  };

  const state = resolvePushSupportState({ ...env, permission, serverEnabled, subscribed });
  return (
    <PushNotificationsCardView
      state={state}
      audience={audience}
      busy={busy}
      error={error}
      message={message}
      preferences={preferences}
      onEnable={handleEnable}
      onDisable={handleDisable}
      onTest={handleTest}
      onTogglePreference={handleToggle}
      collapsible={collapsible}
      defaultOpen={defaultOpen}
    />
  );
}
