import { useMemo, useState } from 'react';
import { AlertCircle, Bell, Check, CheckCircle2, Gauge, Loader2, Settings, Smartphone, Trophy, Watch } from 'lucide-react';
import { useNavigate } from 'react-router';
import { completeOnboarding, requestGarminAuthorizationUrl } from '../api/runcompare';
import { fetchPushConfig } from '../api/notifications';
import { toApiError } from '../api/client';
import type { OnboardingDistance, OnboardingNoResultChoice } from '../api/contracts';
import { GlassCard, PageHeader } from '../components/glass';
import { AuthStepper } from '../components/auth/AuthStepper';
import { GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { ClubBrand } from '../components/brand/ClubBrand';
import { DurationField } from '../components/DurationField';
import { DateInputField } from '../components/DateRangeFields';
import { useSession } from '../session-provider';
import { parseDurationText } from '../utils/durationParts';
import { parseMetricInput } from '../utils/athleteMetrics';
import { parseOptionalProfileTime } from '../utils/profileTimeValidation';
import { todayKey } from '../utils/monthCalendar';
import { canUsePush, readPushEnvironment, subscribeThisDevice } from '../utils/pushDevice';
import {
  ONBOARDING_DISTANCES,
  ONBOARDING_STEPS,
  EASY_PACE_RANGE,
  buildOnboardingRequest,
  onboardingStepOf,
  type OnboardingAnswers,
  type OnboardingStage,
} from '../utils/onboarding';
import { cn } from '../components/ui/utils';
import { t, tk } from '../i18n/i18n.ts';

// The Garmin permission toggles, named exactly as Garmin shows them (same list as Connect Garmin).
const GARMIN_TOGGLES: { name: string; hint: string; key?: boolean }[] = [
  { name: 'Activities', hint: tk('Your runs') },
  { name: 'Workout import', hint: tk('Workouts for your watch'), key: true },
  { name: 'Daily health stats', hint: tk('Resting heart rate') },
];

type HasResult = 'yes' | 'no' | '';
type PushState = 'idle' | 'busy' | 'on' | 'error';

/**
 * Light answer buttons, the same look as the yes/no answers of the health declaration: hairline border, the picked
 * one tinted with the accent. Two options sit side by side, more wrap in a grid.
 */
function AnswerChoice<T extends string>({ value, onChange, options, label, columns = 2 }: {
  value: T | '';
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  label: string;
  columns?: 2 | 4;
}) {
  return (
    <div role="group" aria-label={label} className={cn('grid gap-2', columns === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
      {options.map((option) => {
        const checked = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={checked}
            onClick={() => onChange(option.value)}
            className={cn(
              'min-h-11 rounded-[12px] border px-3 text-[16px] font-semibold transition-colors motion-reduce:transition-none',
              checked
                ? 'border-[var(--g-accent)] bg-[rgba(227,160,255,0.12)] text-g-accent'
                : 'border-[var(--g-hair)] bg-transparent text-g-text-2 hover:text-g-text',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** mm:ss per km inside the easy range, or the reason it is not. */
function parseEasyPace(text: string): { value?: number; error?: string } {
  let seconds: number | null = null;
  try {
    seconds = parseOptionalProfileTime(text.trim(), 'mm:ss');
  } catch {
    seconds = null;
  }
  if (seconds == null) return { error: t('Use mm:ss per km, for example 05:30.') };
  if (seconds < EASY_PACE_RANGE.min || seconds > EASY_PACE_RANGE.max) return { error: t('An easy pace is between 4:00 and 12:00 per km.') };
  return { value: seconds };
}

function ErrorLine({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div className="flex items-start gap-2.5 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-2.5" role="alert">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-missed)]" aria-hidden="true" />
      <p className="t-small m-0 min-w-0 text-[var(--g-negative)]">{message}</p>
    </div>
  );
}

/**
 * First-run onboarding of a new athlete, after the password and the health declaration: Garmin (required), the
 * latest result (never paces: the coach sets them) and notifications. Submitted once, at the end, so the forced
 * screen and the hidden bottom bar stay until the athlete finishes.
 */
export function Onboarding() {
  const navigate = useNavigate();
  const { authContext, athleteEmail, garmin, refresh } = useSession();
  const garminConnected = garmin?.status === 'connected' || garmin?.status === 'syncing';
  const [stage, setStage] = useState<OnboardingStage>(garminConnected ? 'result' : 'garmin');
  const today = useMemo(() => todayKey(), []);

  const [connecting, setConnecting] = useState(false);
  const [garminError, setGarminError] = useState('');

  const [hasResult, setHasResult] = useState<HasResult>('');
  const [distance, setDistance] = useState<OnboardingDistance | ''>('');
  const [time, setTime] = useState('');
  const [date, setDate] = useState('');
  const [choice, setChoice] = useState<OnboardingNoResultChoice | ''>('');
  const [paceText, setPaceText] = useState('');
  const [showErrors, setShowErrors] = useState(false);

  const pushEnv = useMemo(() => readPushEnvironment(), []);
  const pushPossible = canUsePush(pushEnv);
  const [pushState, setPushState] = useState<PushState>(pushEnv.permission === 'granted' ? 'on' : 'idle');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const email = authContext?.athleteEmail?.trim() || athleteEmail?.trim() || authContext?.user?.email?.trim() || '';
  const durationParts = parseDurationText(time);
  const timeSeconds = durationParts ? durationParts.hours * 3600 + durationParts.minutes * 60 + durationParts.seconds : null;
  const pace = !paceText.trim() ? null : choice === 'threshold' ? parseMetricInput('thresholdPaceSeconds', paceText) : choice === 'easy' ? parseEasyPace(paceText) : null;
  const answers: OnboardingAnswers | null = hasResult === 'yes'
    ? { kind: 'result', distance, timeSeconds, date }
    : hasResult === 'no'
      ? { kind: 'none', choice, paceSeconds: pace?.value ?? null }
      : null;
  const request = answers ? buildOnboardingRequest(answers, today) : null;

  const connectGarmin = async () => {
    if (!email) {
      setGarminError(t('Please sign in again to connect Garmin.'));
      return;
    }
    setGarminError('');
    setConnecting(true);
    try {
      window.location.assign(await requestGarminAuthorizationUrl(email));
    } catch (error) {
      setGarminError(toApiError(error).message);
      setConnecting(false);
    }
  };

  // Notifications are on by default: there is no "not now". If the browser refuses or the
  // subscription fails, the onboarding still ends; the athlete can change it later in You.
  const enablePush = async () => {
    setPushState('busy');
    try {
      // requestPermission must start inside the tap (iOS/Safari require a user gesture).
      const result = await Notification.requestPermission();
      if (result === 'granted') {
        const config = await fetchPushConfig();
        if (config.enabled) await subscribeThisDevice(config.publicKey);
        setPushState('on');
      } else {
        setPushState('idle');
      }
    } catch {
      setPushState('error');
    }
    await finish();
  };

  const finish = async () => {
    if (!request) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      await completeOnboarding(request);
      setStage('done');
    } catch (error) {
      setSubmitError(toApiError(error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const goToResultNotifications = () => {
    if (!request) {
      setShowErrors(true);
      return;
    }
    setShowErrors(false);
    // Notifications already allowed on this device: nothing to ask, the onboarding ends here.
    if (pushState === 'on') void finish();
    else setStage('notifications');
  };

  const enterApp = async () => {
    await refresh();
    navigate('/', { replace: true });
  };

  const cardClass = 'flex w-full max-w-[720px] min-w-0 flex-col gap-4';
  // Same action row as the health declaration: the secondary action first, the primary one at the end edge.
  const actionsClass = 'flex flex-wrap items-center gap-2.5';
  const primaryClass = 'g-btn g-btn-accent ms-auto min-h-12';
  const busy = submitting || pushState === 'busy';

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-10 pt-safe lg:px-0 lg:pb-0 lg:pt-0" data-testid="onboarding-screen">
      {stage !== 'done' ? <ClubBrand className="max-w-[720px]" /> : null}
      <PageHeader title={t('Getting started')} subtitle={stage === 'done' ? undefined : t('A few short steps and you are in.')} />

      {stage !== 'done' ? (
        <AuthStepper className="w-full max-w-[720px]" steps={ONBOARDING_STEPS.map((step) => t(step))} current={onboardingStepOf(stage)} />
      ) : null}

      {stage === 'garmin' ? (
        <div className={cardClass}>
          <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" aria-labelledby="onboarding-garmin-title" data-testid="onboarding-garmin">
            <div className="flex min-w-0 items-center gap-3">
              <GarminStateIcon tone="accent" size={48}>{garminConnected ? <Check /> : <Watch />}</GarminStateIcon>
              <div className="flex min-w-0 flex-col gap-1">
                <h2 id="onboarding-garmin-title" className="g-h2 m-0">{garminConnected ? t('Garmin is connected') : t('Connect your Garmin account')}</h2>
                <p className="t-small g-muted m-0">{t('Your coach sends workouts to your watch, and your runs come back here by themselves.')}</p>
              </div>
            </div>

            {garminConnected ? null : (
              <div className="flex min-w-0 flex-col gap-2" data-testid="onboarding-garmin-toggles">
                <h3 className="g-label m-0">{t('On the Garmin page, keep all of these checked')}</h3>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {GARMIN_TOGGLES.map(({ name, hint, key }) => (
                    <li key={name} className={`g-tile flex min-w-0 items-center justify-between gap-3 px-3 py-2.5 ${key ? 'border border-[rgba(245,199,107,0.5)]' : ''}`}>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Check className={`h-4 w-4 shrink-0 ${key ? 'text-[var(--g-partial)]' : 'text-g-accent'}`} aria-hidden="true" />
                        <bdi dir="ltr" className="t-body text-g-text">{name}</bdi>
                      </span>
                      <span className="t-small g-muted shrink-0">{t(hint)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </GlassCard>

          <ErrorLine message={garminError} />
          <div className={actionsClass}>
            {garminConnected ? (
              <button type="button" className={primaryClass} onClick={() => setStage('result')}>
                {t('Continue')}
              </button>
            ) : (
              <button type="button" className={primaryClass} disabled={connecting} onClick={() => void connectGarmin()}>
                {connecting ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Watch aria-hidden="true" />}
                {connecting ? t('Redirecting to Garmin...') : t('Connect to Garmin')}
              </button>
            )}
          </div>
        </div>
      ) : null}

      {stage === 'result' ? (
        <div className={cardClass}>
          <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" aria-labelledby="onboarding-result-title" data-testid="onboarding-result">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id="onboarding-result-title" className="g-h2 m-0">{t('Do you have a result from a race or a timed run?')}</h2>
              <p className="t-small g-muted m-0">{t('Your coach uses it to set your training paces.')}</p>
            </div>
            <AnswerChoice<'yes' | 'no'>
              label={t('Do you have a result from a race or a timed run?')}
              value={hasResult}
              onChange={(next) => { setHasResult(next); setShowErrors(false); }}
              options={[{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No') }]}
            />
          </GlassCard>

          {hasResult === 'yes' ? (
            <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" data-testid="onboarding-result-form">
              <div className="flex min-w-0 items-center gap-2.5">
                <Trophy className="h-5 w-5 shrink-0 text-g-accent" aria-hidden="true" />
                <h3 className="g-h3 m-0">{t('Your latest result')}</h3>
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <span className="g-label">{t('Distance')}</span>
                <AnswerChoice<OnboardingDistance>
                  label={t('Distance')}
                  columns={4}
                  value={distance}
                  onChange={setDistance}
                  options={ONBOARDING_DISTANCES.map((option) => ({ value: option.value, label: t(option.label) }))}
                />
              </div>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <DurationField label={t('Time')} value={time} onChange={setTime} invalid={showErrors && !timeSeconds} />
                <DateInputField label="Date" value={date} onChange={setDate} max={today} />
              </div>
              {showErrors && !request ? <ErrorLine message={t('Choose a distance and fill in the time and the date.')} /> : null}
            </GlassCard>
          ) : null}

          {hasResult === 'no' ? (
            <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" data-testid="onboarding-no-result">
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="g-h3 m-0">{t('Do you know your threshold pace?')}</h3>
                <p className="t-small g-muted m-0">{t('The pace you can hold for about an hour of hard running.')}</p>
              </div>
              <AnswerChoice<OnboardingNoResultChoice>
                label={t('Do you know your threshold pace?')}
                value={choice}
                onChange={(next) => { setChoice(next); setPaceText(''); setShowErrors(false); }}
                options={[{ value: 'threshold', label: t('Yes') }, { value: 'easy', label: t('No, I will enter my easy pace') }]}
              />
              {choice ? (
                <label className="flex min-w-0 flex-col gap-1.5">
                  <span className="g-label flex items-center gap-2">
                    <Gauge className="h-4 w-4 text-g-accent" aria-hidden="true" />
                    {choice === 'easy' ? t('Easy pace (per km)') : t('Threshold pace (per km)')}
                  </span>
                  <input
                    className="g-input min-h-12 !text-[16px]"
                    dir="ltr"
                    inputMode="numeric"
                    placeholder={choice === 'easy' ? '6:15' : '4:45'}
                    value={paceText}
                    onChange={(event) => setPaceText(event.target.value)}
                    aria-invalid={Boolean(pace?.error) || undefined}
                  />
                  {pace?.error ? (
                    <span className="t-small text-[var(--g-negative)]">{pace.error}</span>
                  ) : choice === 'easy' ? (
                    <span className="t-small g-muted">{t('A pace you can hold a conversation at while running.')}</span>
                  ) : null}
                </label>
              ) : null}
              {showErrors && !request ? (
                <ErrorLine message={!choice ? t('Choose one of the options.') : choice === 'easy' ? t('Fill in your easy pace.') : t('Fill in your threshold pace.')} />
              ) : null}
            </GlassCard>
          ) : null}

          <ErrorLine message={submitError} />
          <div className={actionsClass}>
            <button type="button" className="g-btn min-h-12" disabled={submitting} onClick={() => setStage('garmin')}>{t('Back')}</button>
            <button type="button" className={primaryClass} disabled={!hasResult || submitting} onClick={goToResultNotifications}>
              {submitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {submitting ? t('Saving...') : t('Continue')}
            </button>
          </div>
        </div>
      ) : null}

      {stage === 'notifications' ? (
        <div className={cardClass}>
          <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" aria-labelledby="onboarding-push-title" data-testid="onboarding-notifications">
            <div className="flex min-w-0 items-center gap-3">
              <GarminStateIcon tone="accent" size={48}><Bell /></GarminStateIcon>
              <div className="flex min-w-0 flex-col gap-1">
                <h2 id="onboarding-push-title" className="g-h2 m-0">{t('Notifications from your coach')}</h2>
                <p className="t-small g-muted m-0">{t('You will get a notification when your coach sends a new workout or a message.')}</p>
              </div>
            </div>
            <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
              <li className="flex items-start gap-2.5 t-small g-muted" data-testid="onboarding-push-ios">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                {t('On iPhone, notifications work only from the app on the home screen: in Safari tap Share, then "Add to Home Screen", and open the app from there.')}
              </li>
              {pushPossible || pushEnv.isIos ? null : (
                <li className="flex items-start gap-2.5 t-small g-muted">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                  {t('This browser does not support notifications. You can turn them on later from your phone, in You.')}
                </li>
              )}
              <li className="flex items-start gap-2.5 t-small g-muted" data-testid="onboarding-push-settings">
                <Settings className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                {t('You can change the notification settings at any time in your personal settings, in You.')}
              </li>
            </ul>
          </GlassCard>

          <ErrorLine message={submitError} />
          <div className={actionsClass}>
            <button type="button" className="g-btn min-h-12" disabled={busy} onClick={() => setStage('result')}>{t('Back')}</button>
            {pushPossible ? (
              <button type="button" className={primaryClass} disabled={busy} onClick={() => void enablePush()}>
                {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Bell aria-hidden="true" />}
                {pushState === 'busy' ? t('Turning on...') : t('Turn on notifications')}
              </button>
            ) : (
              <button type="button" className={primaryClass} disabled={submitting} onClick={() => void finish()}>
                {submitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
                {submitting ? t('Saving...') : t('Continue')}
              </button>
            )}
          </div>
        </div>
      ) : null}

      {stage === 'done' ? (
        <GlassCard as="section" className="flex w-full max-w-[720px] min-w-0 flex-col items-center gap-5 py-10 text-center" data-testid="onboarding-done">
          <ClubBrand hero />
          <h2 className="g-h2 m-0 flex items-center gap-2">
            <CheckCircle2 aria-hidden="true" className="h-6 w-6 shrink-0 text-[var(--g-good)]" />
            {t('All done, everything is ready')}
          </h2>
          <button type="button" className="g-btn g-btn-accent min-h-12" onClick={() => void enterApp()}>
            {t('Enter the app')}
          </button>
        </GlassCard>
      ) : null}
    </div>
  );
}
