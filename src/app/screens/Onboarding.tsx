import { useMemo, useState } from 'react';
import { AlertCircle, Bell, CalendarDays, Check, Loader2, MessageCircle, Watch } from 'lucide-react';
import { useNavigate } from 'react-router';
import { completeOnboarding, requestGarminAuthorizationUrl } from '../api/runcompare';
import { fetchPushConfig } from '../api/notifications';
import { toApiError } from '../api/client';
import type { AthleteIntakeResponseDto, CompleteOnboardingRequestDto } from '../api/contracts';
import { GlassCard, PageHeader } from '../components/glass';
import { AuthStepper } from '../components/auth/AuthStepper';
import { GarminStateIcon } from '../components/auth/GarminScreenFrame';
import { ClubBrand } from '../components/brand/ClubBrand';
import { IntakeFlow } from '../components/intake/IntakeFlow';
import { IntakeFinish } from '../components/intake/IntakeFinish';
import { useSession } from '../session-provider';
import { canUsePush, readPushEnvironment, subscribeThisDevice } from '../utils/pushDevice';
import { ONBOARDING_STEPS, onboardingStepOf, type OnboardingStage } from '../utils/onboarding';
import { t, tk } from '../i18n/i18n.ts';

// The Garmin permission toggles, named exactly as Garmin shows them (same list as Connect Garmin).
const GARMIN_TOGGLES: { name: string; hint: string; key?: boolean }[] = [
  { name: 'Activities', hint: tk('Your runs') },
  { name: 'Workout import', hint: tk('Workouts for your watch'), key: true },
  { name: 'Daily health stats', hint: tk('Resting heart rate') },
];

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
 * intake questionnaire (its running screen carries the latest result, or the pace without one) and notifications.
 * The onboarding is completed once, at the end, so the forced screen and the hidden bottom bar stay until the
 * athlete finishes.
 */
export function Onboarding() {
  const navigate = useNavigate();
  const { authContext, athleteEmail, garmin, refresh } = useSession();
  const garminConnected = garmin?.status === 'connected' || garmin?.status === 'syncing';
  const [stage, setStage] = useState<OnboardingStage>(garminConnected ? 'intake' : 'garmin');

  const [connecting, setConnecting] = useState(false);
  const [garminError, setGarminError] = useState('');

  // Filled by the questionnaire's submit: the finish screen lines and the result / pace for the onboarding.
  const [intake, setIntake] = useState<AthleteIntakeResponseDto | null>(null);
  const [request, setRequest] = useState<CompleteOnboardingRequestDto | null>(null);

  const pushEnv = useMemo(() => readPushEnvironment(), []);
  const pushPossible = canUsePush(pushEnv);
  const [pushState, setPushState] = useState<PushState>(pushEnv.permission === 'granted' ? 'on' : 'idle');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const email = authContext?.athleteEmail?.trim() || athleteEmail?.trim() || authContext?.user?.email?.trim() || '';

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
    await finish(request);
  };

  const finish = async (onboardingRequest: CompleteOnboardingRequestDto | null) => {
    if (!onboardingRequest) {
      setSubmitError(t('Choose a distance and fill in the time and the date.'));
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      await completeOnboarding(onboardingRequest);
      setStage('done');
    } catch (error) {
      setSubmitError(toApiError(error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const onIntakeSubmitted = async (response: AthleteIntakeResponseDto, onboardingRequest: CompleteOnboardingRequestDto | null) => {
    setIntake(response);
    setRequest(onboardingRequest);
    // Notifications already allowed on this device: nothing to ask, the onboarding ends here.
    if (pushState === 'on') await finish(onboardingRequest);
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
              <button type="button" className={primaryClass} onClick={() => setStage('intake')}>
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

      {/* Kept mounted behind the notifications step, so "Back" returns to the last screen with every answer. */}
      {stage === 'intake' || stage === 'notifications' ? (
        <div className={stage === 'intake' ? 'contents' : 'hidden'} data-testid="onboarding-intake">
          <IntakeFlow mode="onboarding" onExit={() => setStage('garmin')} onSubmitted={onIntakeSubmitted} busy={submitting} />
          {stage === 'intake' ? <ErrorLine message={submitError} /> : null}
        </div>
      ) : null}

      {stage === 'notifications' ? (
        <div className={cardClass}>
          <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" aria-labelledby="onboarding-push-title" data-testid="onboarding-notifications">
            <div className="flex min-w-0 items-center gap-3">
              <GarminStateIcon tone="accent" size={48}><Bell /></GarminStateIcon>
              <div className="flex min-w-0 flex-col gap-1">
                <h2 id="onboarding-push-title" className="g-h2 m-0">{t('Notifications')}</h2>
                <p className="t-body m-0 text-g-text-2">{t('So you never miss a workout or a message from me')}</p>
              </div>
            </div>
            {/* The iPhone install steps are in the invite already: here only what a notification brings. */}
            <ul className="g-push-rows g-milky g-intake-q">
              {([
                [CalendarDays, 'Your new week is ready', 'The workouts wait on the Home page and on your watch'],
                [MessageCircle, 'A message from me', 'A reply on a run or a word before a workout'],
              ] as const).map(([Icon, title, text]) => (
                <li key={title}>
                  <span className="g-push-icon" aria-hidden="true"><Icon /></span>
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="t-body font-semibold text-g-text">{t(title)}</span>
                    <span className="t-small g-muted">{t(text)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="t-small g-muted m-0" data-testid="onboarding-push-settings">{t('You can turn them off any time, in You')}</p>
            {pushPossible || pushEnv.isIos ? null : (
              <p className="t-small g-muted m-0 flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-g-accent" aria-hidden="true" />
                {t('This browser does not support notifications. You can turn them on later from your phone, in You.')}
              </p>
            )}
          </GlassCard>

          <ErrorLine message={submitError} />
          <div className={actionsClass}>
            <button type="button" className="g-btn min-h-12" disabled={busy} onClick={() => setStage('intake')}>{t('Back')}</button>
            {pushPossible ? (
              <button type="button" className={primaryClass} disabled={busy} onClick={() => void enablePush()}>
                {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Bell aria-hidden="true" />}
                {pushState === 'busy' ? t('Turning on...') : t('Turn on notifications')}
              </button>
            ) : (
              <button type="button" className={primaryClass} disabled={submitting} onClick={() => void finish(request)}>
                {submitting ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
                {submitting ? t('Saving...') : t('Continue')}
              </button>
            )}
          </div>
        </div>
      ) : null}

      {stage === 'done' ? (
        <div className="w-full max-w-[720px] min-w-0" data-testid="onboarding-done">
          <IntakeFinish
            firstRun
            coachName={intake?.coachName ?? ''}
            weekSent={intake?.weekSent ?? false}
            onHome={() => void enterApp()}
          />
        </div>
      ) : null}
    </div>
  );
}
