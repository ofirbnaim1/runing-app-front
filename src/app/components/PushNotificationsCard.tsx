import { useCallback, useEffect, useState } from 'react';
import { Bell, BellRing, ChevronRight, Loader2, Smartphone } from 'lucide-react';
import { toApiError } from '../api/client';
import {
  deletePushSubscription,
  fetchNotificationPreferences,
  fetchPushConfig,
  sendPushTest,
  updateNotificationPreferences,
} from '../api/notifications';
import { t } from '../i18n/i18n.ts';
import { BottomSheet, CollapsibleCard, GlassCard, ToneBadge } from './glass';
import { useIsDesktopShell } from './shell/ShellSlots';
import {
  DEFAULT_PUSH_PREFERENCES,
  normalizePushPreferences,
  pushAlwaysSentItems,
  pushIntroText,
  pushToggleItems,
  type PushAudience,
  type PushPreferenceKey,
  type PushToggleItem,
} from '../utils/pushPreferences';
import type { NotificationPreferencesDto } from '../api/contracts';
import { resolvePushSupportState, type PushSupportState } from '../utils/pushSupport';
import { canUsePush, currentPushSubscription, readPushEnvironment, rememberPushTurnedOff, subscribeThisDevice } from '../utils/pushDevice';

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
  /**
   * Coach "You": a row with the device status chip. The phone opens the settings in a sheet; the desktop
   * shows them open in the card, with the same chip by the title.
   */
  layout?: 'card' | 'row';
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

/** On this device or not: the one status a coach looks for before opening the settings. */
function PushStatusChip({ state }: { state: PushSupportState }) {
  if (state === 'checking') return null;
  return state === 'enabled'
    ? <span className="shrink-0" data-push-chip="on"><ToneBadge tone="actual">{t('On on this device')}</ToneBadge></span>
    : <span className="shrink-0" data-push-chip="off"><ToneBadge tone="missed">{t('Off')}</ToneBadge></span>;
}

/** Coach toggles under "Instant" and "Summary"; athletes get one plain list. */
function toggleGroups(audience: PushAudience): Array<{ key: string; title: string; items: PushToggleItem[] }> {
  const items = pushToggleItems(audience);
  if (!items.some((item) => item.group)) return [{ key: 'all', title: '', items }];
  return [
    { key: 'instant', title: t('Instant'), items: items.filter((item) => item.group === 'instant') },
    { key: 'summary', title: t('Summary'), items: items.filter((item) => item.group === 'summary') },
  ].filter((group) => group.items.length > 0);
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
  layout = 'card',
}: PushNotificationsCardViewProps) {
  const isDesktop = useIsDesktopShell();
  const [sheetOpen, setSheetOpen] = useState(false);
  // With every type switched off nothing would ever be sent, so the test is off too.
  const anyOn = pushToggleItems(audience).some((item) => preferences[item.key]);
  const alwaysSent = pushAlwaysSentItems(audience);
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
          <li>{t('Open the app from your Home Screen and return to the You screen.')}</li>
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
          <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0" data-push-audience={audience}>
            <legend className="sr-only">{t('Choose what to hear about')}</legend>
            {toggleGroups(audience).map((group) => (
              <div key={group.key} className="flex min-w-0 flex-col" data-push-group={group.key}>
                {group.title ? <p className="g-label m-0 pb-1">{group.title}</p> : null}
                {group.items.map((item) => (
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
              </div>
            ))}
            {alwaysSent.length > 0 ? (
              <div className="flex min-w-0 flex-col gap-1" data-push-group="always">
                <p className="g-label m-0 pb-1">{t('Always sent')}</p>
                <ul className="m-0 flex list-disc flex-col gap-1 ps-5 text-[14.5px] text-g-text">
                  {alwaysSent.map((line) => <li key={line} className="break-words">{line}</li>)}
                </ul>
              </div>
            ) : null}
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

  if (layout === 'row') {
    const chip = <PushStatusChip state={state} />;
    if (isDesktop) {
      return (
        <section id="settings-notifications" aria-labelledby="settings-notifications-title" className="g-glass g-card g-pad-md flex min-w-0 scroll-mt-24 flex-col gap-3" data-testid="me-push-card">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
            <h2 id="settings-notifications-title" className="g-h3 m-0">{t('Phone notifications')}</h2>
            {chip}
          </div>
          {body}
        </section>
      );
    }
    return (
      <>
        <GlassCard padding="sm" id="settings-notifications">
          <button type="button" onClick={() => setSheetOpen(true)} className="flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-start text-[14.5px] text-g-text hover:text-g-accent" data-testid="me-push-row">
            <Bell className="h-4 w-4 shrink-0 text-g-muted" aria-hidden="true" />
            <span className="min-w-0 flex-1">{t('Phone notifications')}</span>
            {chip}
            <ChevronRight className="h-4 w-4 shrink-0 text-g-muted rtl:rotate-180" aria-hidden="true" />
          </button>
        </GlassCard>
        <BottomSheet open={sheetOpen} onOpenChange={setSheetOpen} title={t('Phone notifications')} data-testid="me-push-sheet">
          <div className="flex min-w-0 flex-col gap-3">{body}</div>
        </BottomSheet>
      </>
    );
  }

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

export function PushNotificationsCard({ audience, collapsible = false, defaultOpen = false, layout = 'card' }: { audience: PushAudience; collapsible?: boolean; defaultOpen?: boolean; layout?: 'card' | 'row' }) {
  const [serverEnabled, setServerEnabled] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState(() => readPushEnvironment().permission);
  const [preferences, setPreferences] = useState<NotificationPreferencesDto>(DEFAULT_PUSH_PREFERENCES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const env = readPushEnvironment();

  useEffect(() => {
    let cancelled = false;
    if (!canUsePush(env)) return undefined;

    void (async () => {
      try {
        const [config, subscription] = await Promise.all([fetchPushConfig(), currentPushSubscription()]);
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

      await subscribeThisDevice(publicKey);
      setSubscribed(true);
      setMessage(t('Notifications are on for this device.'));
    });
  };

  const handleDisable = () => {
    void run(async () => {
      const subscription = await currentPushSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await deletePushSubscription(endpoint);
      }
      rememberPushTurnedOff(true);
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
      layout={layout}
    />
  );
}
