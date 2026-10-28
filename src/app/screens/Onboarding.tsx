import { useMemo, useState } from 'react';
import { AlertCircle, Bell, Check, CheckCircle2, Clock, Gauge, Smartphone, Timer, Trophy, Watch } from 'lucide-react';
import { useNavigate } from 'react-router';
import { completeOnboarding, requestGarminAuthorizationUrl } from '../api/runcompare';
import { fetchPushConfig } from '../api/notifications';
import { toApiError } from '../api/client';
import type { OnboardingDistance, OnboardingNoResultChoice, OnboardingPaceSource } from '../api/contracts';
import { ChoiceChips, GlassCard, PageHeader } from '../components/glass';
import { AuthStepper } from '../components/auth/AuthStepper';
import { GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { DurationField } from '../components/DurationField';
import { DateInputField } from '../components/DateRangeFields';
import { useSession } from '../session-provider';
import { parseDurationText } from '../utils/durationParts';
import { parseMetricInput } from '../utils/athleteMetrics';
import { todayKey } from '../utils/monthCalendar';
import { canUsePush, readPushEnvironment, subscribeThisDevice } from '../utils/pushDevice';
import {
  ONBOARDING_DISTANCES,
  ONBOARDING_STEPS,
  buildOnboardingRequest,
  isOlderThanSixMonths,
  onboardingNextStep,
  onboardingStepOf,
  type OnboardingAnswers,
  type OnboardingStage,
} from '../utils/onboarding';
import { t, tk } from '../i18n/i18n.ts';

// The Garmin permission toggles, named exactly as Garmin shows them (same list as Connect Garmin).
const GARMIN_TOGGLES: { name: string; hint: string; key?: boolean }[] = [
  { name: 'Activities', hint: tk('Your runs') },
  { name: 'Workout import', hint: tk('Workouts for your watch'), key: true },
  { name: 'Daily health stats', hint: tk('Resting heart rate') },
];

const NO_RESULT_OPTIONS: { value: OnboardingNoResultChoice; label: string; hint: string }[] = [
  { value: 'garmin', label: tk('My watch measures VO2max'), hint: tk('Your coach will set your paces from the Garmin measurement.') },
  { value: 'threshold', label: tk('I know my threshold pace'), hint: tk('The pace you can hold for about an hour of hard running.') },
  { value: 'test_run', label: tk('A short test run'), hint: tk('Your coach will schedule one with you. Recommended if you are not sure.') },
];

type HasResult = 'yes' | 'no' | '';
type PushState = 'idle' | 'busy' | 'on' | 'error';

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
  const [thresholdText, setThresholdText] = useState('');
  const [showErrors, setShowErrors] = useState(false);

  const pushEnv = useMemo(() => readPushEnvironment(), []);
  const pushPossible = canUsePush(pushEnv);
  const [pushState, setPushState] = useState<PushState>(pushEnv.permission === 'granted' ? 'on' : 'idle');
  const [pushError, setPushError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [source, setSource] = useState<OnboardingPaceSource | ''>('');

  const email = authContext?.athleteEmail?.trim() || athleteEmail?.trim() || authContext?.user?.email?.trim() || '';
  const durationParts = parseDurationText(time);
  const timeSeconds = durationParts ? durationParts.hours * 3600 + durationParts.minutes * 60 + durationParts.seconds : null;
  const threshold = choice === 'threshold' && thresholdText.trim() ? parseMetricInput('thresholdPaceSeconds', thresholdText) : null;
  const answers: OnboardingAnswers | null = hasResult === 'yes'
    ? { kind: 'result', distance, timeSeconds, date }
    : hasResult === 'no'
      ? { kind: 'none', choice, thresholdPaceSeconds: threshold?.value ?? null }
      : null;
  const request = answers ? buildOnboardingRequest(answers, today) : null;
  const oldResult = hasResult === 'yes' && Boolean(date) && isOlderThanSixMonths(date, today);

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

  const enablePush = async () => {
    setPushState('busy');
    setPushError('');
    try {
      // requestPermission must start inside the tap (iOS/Safari require a user gesture).
      const result = await Notification.requestPermission();
      if (result !== 'granted') {
        setPushState('idle');
        setPushError(t('Notifications are blocked in the browser settings. You can turn them on later in You.'));
        return;
      }
      const config = await fetchPushConfig();
      if (config.enabled) await subscribeThisDevice(config.publicKey);
      setPushState('on');
    } catch (error) {
      setPushState('error');
      setPushError(toApiError(error).message);
    }
  };

  const finish = async () => {
    if (!request) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const response = await completeOnboarding(request);
      setSource(response.paceSource);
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
    setStage('notifications');
  };

  const enterApp = async () => {
    await refresh();
    navigate('/', { replace: true });
  };

  const cardClass = 'flex w-full max-w-[720px] min-w-0 flex-col gap-4';

  return (
    <div className="g-page-stack flex w-full min-w-0 flex-col px-4 pb-10 pt-safe lg:px-0 lg:pb-0 lg:pt-0" data-testid="onboarding-screen">
      <PageHeader title={t('Getting started')} subtitle={t('A few short steps and you are in.')} />

      {stage !== 'done' ? (
        <AuthStepper className="w-full max-w-[720px]" steps={ONBOARDING_STEPS.map((step) => t(step))} current={onboardingStepOf(stage)} />
      ) : null}

      {stage === 'garmin' ? (
        <GlassCard as="section" padding="lg" className={cardClass} aria-labelledby="onboarding-garmin-title" data-testid="onboarding-garmin">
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

          <div className="flex flex-col gap-2.5">
            {garminConnected ? (
              <button type="button" className="g-btn g-btn-accent g-btn-block min-h-12" onClick={() => setStage('result')}>
                {t('Continue')}
              </button>
            ) : (
              <button type="button" className="g-btn g-btn-accent g-btn-block min-h-12" disabled={connecting} onClick={() => void connectGarmin()}>
                {connecting ? t('Redirecting to Garmin...') : t('Connect to Garmin')}
              </button>
            )}
            <ErrorLine message={garminError} />
          </div>
        </GlassCard>
      ) : null}

      {stage === 'result' ? (
        <div className={cardClass}>
          <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" aria-labelledby="onboarding-result-title" data-testid="onboarding-result">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id="onboarding-result-title" className="g-h2 m-0">{t('Do you have a result from a race or a timed run?')}</h2>
              <p className="t-small g-muted m-0">{t('Your coach uses it to set your training paces.')}</p>
            </div>
            <ChoiceChips<HasResult>
              variant="cards"
              ariaLabel={t('Do you have a result from a race or a timed run?')}
              value={hasResult}
              onChange={(next) => { setHasResult(next); setShowErrors(false); }}
              options={[
                { value: 'yes', label: t('I have a result'), hint: t('5 km, 10 km, half marathon or marathon') },
                { value: 'no', label: t('I have no result'), hint: t('That is fine, there are other ways') },
              ]}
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
                <ChoiceChips<OnboardingDistance | ''>
                  ariaLabel={t('Distance')}
                  value={distance}
                  onChange={setDistance}
                  options={ONBOARDING_DISTANCES.map((option) => ({ value: option.value, label: t(option.label) }))}
                />
              </div>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <DurationField label={t('Time')} value={time} onChange={setTime} invalid={showErrors && !timeSeconds} />
                <DateInputField label="Date" value={date} onChange={setDate} max={today} />
              </div>
              {oldResult ? (
                <p className="m-0 flex items-start gap-2.5 rounded-g-md border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.08)] p-3 t-small text-g-text" role="status" data-testid="onboarding-old-result">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--g-partial)]" aria-hidden="true" />
                  {t('This result is more than six months old. Your coach will set provisional paces from it and schedule a test run with you.')}
                </p>
              ) : null}
              {showErrors && !request ? <ErrorLine message={t('Choose a distance and fill in the time and the date.')} /> : null}
            </GlassCard>
          ) : null}

          {hasResult === 'no' ? (
            <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" data-testid="onboarding-no-result">
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="g-h3 m-0">{t('No result? That is fine.')}</h3>
                <p className="t-small g-muted m-0">{t('Choose how your coach will set your paces:')}</p>
              </div>
              <ChoiceChips<OnboardingNoResultChoice | ''>
                variant="cards"
                ariaLabel={t('Choose how your coach will set your paces:')}
                value={choice}
                onChange={(next) => { setChoice(next); setShowErrors(false); }}
                options={NO_RESULT_OPTIONS.map((option) => ({ value: option.value, label: t(option.label), hint: t(option.hint) }))}
              />
              {choice === 'threshold' ? (
                <label className="flex min-w-0 flex-col gap-1.5">
                  <span className="g-label flex items-center gap-2"><Gauge className="h-4 w-4 text-g-accent" aria-hidden="true" />{t('Threshold pace (per km)')}</span>
                  <input
                    className="g-input min-h-12 !text-[16px]"
                    dir="ltr"
                    inputMode="numeric"
                    placeholder="4:45"
                    value={thresholdText}
                    onChange={(event) => setThresholdText(event.target.value)}
                    aria-invalid={Boolean(threshold?.error) || undefined}
                  />
                  {threshold?.error ? <span className="t-small text-[var(--g-negative)]">{threshold.error}</span> : null}
                </label>
              ) : null}
              {choice === 'test_run' ? (
                <p className="m-0 flex items-start gap-2.5 t-small g-muted">
                  <Timer className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                  {t('Until then, your easy runs have no target pace.')}
                </p>
              ) : null}
              {showErrors && !request ? <ErrorLine message={choice ? t('Fill in your threshold pace.') : t('Choose one of the options.')} /> : null}
            </GlassCard>
          ) : null}

          <div className="flex gap-2.5">
            <button type="button" className="g-btn min-h-12" onClick={() => setStage('garmin')}>{t('Back')}</button>
            <button type="button" className="g-btn g-btn-accent min-h-12 flex-1" disabled={!hasResult} onClick={goToResultNotifications}>
              {t('Continue')}
            </button>
          </div>
        </div>
      ) : null}

      {stage === 'notifications' ? (
        <GlassCard as="section" padding="lg" className={cardClass} aria-labelledby="onboarding-push-title" data-testid="onboarding-notifications">
          <div className="flex min-w-0 items-center gap-3">
            <GarminStateIcon tone="accent" size={48}>{pushState === 'on' ? <Check /> : <Bell />}</GarminStateIcon>
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id="onboarding-push-title" className="g-h2 m-0">{pushState === 'on' ? t('Notifications are on') : t('Notifications from your coach')}</h2>
              <p className="t-small g-muted m-0">{t('You will get a notification when your coach sends a new workout or a message.')}</p>
            </div>
          </div>

          {!pushPossible && pushState !== 'on' ? (
            <p className="m-0 flex items-start gap-2.5 rounded-g-md border border-g-border bg-g-surface-2 p-3 t-small text-g-text" data-testid="onboarding-push-ios">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
              {pushEnv.isIos
                ? t('On iPhone, notifications work only from the app on the home screen: in Safari tap Share, then "Add to Home Screen", and open the app from there.')
                : t('This browser does not support notifications. You can turn them on later from your phone, in You.')}
            </p>
          ) : null}

          <div className="flex flex-col gap-2.5">
            {pushPossible && pushState !== 'on' ? (
              <button type="button" className="g-btn g-btn-accent g-btn-block min-h-12" disabled={pushState === 'busy' || submitting} onClick={() => void enablePush()}>
                {pushState === 'busy' ? t('Turning on...') : t('Turn on notifications')}
              </button>
            ) : null}
            <ErrorLine message={pushError} />
            <div className="flex gap-2.5">
              <button type="button" className="g-btn min-h-12" disabled={submitting} onClick={() => setStage('result')}>{t('Back')}</button>
              <button
                type="button"
                className={`g-btn min-h-12 flex-1 ${pushState === 'on' || !pushPossible ? 'g-btn-accent' : ''}`}
                disabled={submitting || pushState === 'busy'}
                onClick={() => void finish()}
              >
                {submitting ? t('Saving...') : pushState === 'on' || !pushPossible ? t('Finish') : t('Not now')}
              </button>
            </div>
            <ErrorLine message={submitError} />
          </div>
        </GlassCard>
      ) : null}

      {stage === 'done' ? (
        <GlassCard as="section" className="flex w-full max-w-[720px] min-w-0 flex-col items-center gap-3 py-8 text-center" data-testid="onboarding-done">
          <span className="grid h-16 w-16 place-items-center rounded-full border-2 border-[var(--g-good)] bg-[rgba(95,212,154,0.16)] text-[var(--g-good)]">
            <CheckCircle2 aria-hidden="true" className="h-8 w-8" />
          </span>
          <h2 className="g-h2 m-0">{t('You are all set')}</h2>
          <p className="m-0 max-w-[36ch] text-[16px] text-g-text-2" data-testid="onboarding-next-step">{t(onboardingNextStep(source))}</p>
          <button type="button" className="g-btn g-btn-accent mt-2 min-h-12 w-full max-w-xs" onClick={() => void enterApp()}>
            {t('Enter the app')}
          </button>
        </GlassCard>
      ) : null}
    </div>
  );
}
