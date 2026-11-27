import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Gauge, Loader2, Plus, TriangleAlert, X } from 'lucide-react';
import { ClubMark } from '../brand/ClubMark';
import { fetchMyIntake, saveMyIntake, submitMyIntake } from '../../api/runcompare';
import { toApiError } from '../../api/client';
import type { AthleteIntakeResponseDto, CompleteOnboardingRequestDto, IntakeAnswersDto } from '../../api/contracts';
import { ChoiceChips, GlassCard, GroupedInputRow, MultiChoiceChips } from '../glass';
import { BodyMap } from '../body/BodyMap';
import { DurationField } from '../DurationField';
import { DateInputField } from '../DateRangeFields';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { parseDurationText } from '../../utils/durationParts';
import { parseOptionalProfileTime } from '../../utils/profileTimeValidation';
import { PAIN_POINTS_MAX, regionLabel } from '../../utils/bodyMap.ts';
import { todayKey } from '../../utils/monthCalendar';
import { ONBOARDING_DISTANCES } from '../../utils/onboarding';
import {
  birthDateText,
  parseBirthDate,
  CONSECUTIVE_WEEKS_OPTIONS,
  GOAL_OPTIONS,
  INJURY_SINCE_OPTIONS,
  INTAKE_SCREEN_COUNT,
  INTAKE_SCREENS,
  LAST_RAN_OPTIONS,
  PAIN_NOW_OPTIONS,
  RACE_DISTANCE_OPTIONS,
  REST_DAY_LABELS,
  ROUTE_OPTIONS,
  RUNS_PER_WEEK_OPTIONS,
  SEX_OPTIONS,
  SHOES_OPTIONS,
  SLEEP_OPTIONS,
  SPORT_HOURS_OPTIONS,
  SPORT_OPTIONS,
  SPORT_YEARS_OPTIONS,
  STRENGTH_OPTIONS,
  improveGap,
  intakeAnswersToSave,
  intakeOnboardingRequest,
  intakeScreenErrors,
  isResultOld,
  latestResultSeconds,
  mainSportOf,
  needsCareNotice,
  parseIntakeNumber,
  resultDrafts,
  setLongRunDay,
  setNoSport,
  toggleRunDay,
  toggleSport,
  typePaceText,
  type IntakeScreenContext,
  type ResultDraft,
} from '../../utils/intake.ts';
import { scrollPageTo } from '../../navigation/pageScroll.ts';

const MAX_RESULTS = 4;

export type IntakeFlowProps = {
  /** onboarding: the starting paces are requested after the submit and "Back" on the intro returns to Garmin. */
  mode: 'onboarding' | 'standalone';
  onExit?: () => void;
  /** After a successful submit, with the onboarding pace request (onboarding only). */
  onSubmitted: (response: AthleteIntakeResponseDto, onboardingRequest: CompleteOnboardingRequestDto | null) => void | Promise<void>;
  /** Busy outside the flow (notifications / completing the onboarding after the submit). */
  busy?: boolean;
  /** The screen to reopen when the caller steps back into the flow (the last one, from notifications). */
  initialScreen?: number;
};

/** A typed m:ss pace per km in seconds, or null; the screen check holds the ranges. */
function parsePace(text: string): number | null {
  if (!text.trim()) return null;
  try {
    return parseOptionalProfileTime(text.trim(), 'mm:ss');
  } catch {
    return null;
  }
}

function durationSeconds(text: string): number | null {
  const parts = parseDurationText(text);
  return parts ? parts.hours * 3600 + parts.minutes * 60 + parts.seconds : null;
}

/** One question: the title above a milky card, the error under it. */
function Question({ title, optional, error, children, wide, testId }: {
  title: ReactNode;
  optional?: boolean;
  error?: string;
  children: ReactNode;
  wide?: boolean;
  testId?: string;
}) {
  return (
    <section className={cn('g-glist-sec min-w-0', wide && 'lg:col-span-2')} data-testid={testId} data-invalid={error ? 'true' : undefined}>
      <h3 className="g-glist-title">
        {title}
        {optional ? <span className="font-normal"> · {t('Optional answer')}</span> : null}
      </h3>
      <div className={cn('g-milky g-intake-q', error && 'g-intake-q-invalid')}>{children}</div>
      {error ? <p className="g-glist-note !text-[var(--g-negative)]" role="alert">{error}</p> : null}
    </section>
  );
}

function YesNo({ value, onChange, label }: { value: boolean | null | undefined; onChange: (value: boolean) => void; label: string }) {
  return (
    <ChoiceChips<'yes' | 'no'>
      ariaLabel={label}
      value={value == null ? '' : value ? 'yes' : 'no'}
      onChange={(next) => onChange(next === 'yes')}
      options={[{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No') }]}
    />
  );
}

/** Empty fields stay right to left, so a Hebrew placeholder never sits on the left; typed text follows its own language. */
function textDir(value: string | null | undefined): 'auto' | 'rtl' {
  return value ? 'auto' : 'rtl';
}

function TextArea({ value, onChange, placeholder, label }: { value: string | null | undefined; onChange: (value: string) => void; placeholder?: string; label: string }) {
  return (
    <textarea
      className="g-glist-textarea"
      dir={textDir(value)}
      rows={2}
      maxLength={600}
      aria-label={label}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/**
 * The intake questionnaire: an intro and six short screens, saved as a draft on every "Continue" and submitted
 * once from the last one. Used in the first-run onboarding (after Garmin) and from the Home card.
 */
export function IntakeFlow({ mode, onExit, onSubmitted, busy = false, initialScreen }: IntakeFlowProps) {
  const today = useMemo(() => todayKey(), []);
  const [loaded, setLoaded] = useState<AthleteIntakeResponseDto | null>(null);
  const [loadError, setLoadError] = useState('');
  const [screen, setScreen] = useState(initialScreen ?? 0);
  const [answers, setAnswers] = useState<IntakeAnswersDto>({});
  const [hasResult, setHasResult] = useState<'yes' | 'no' | ''>('');
  const [results, setResults] = useState<ResultDraft[]>([]);
  const [paceText, setPaceText] = useState({ easy: '', threshold: '' });
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [numbers, setNumbers] = useState({ height: '', weight: '', weeklyKm: '', peakKm: '', longest: '', maxHr: '' });
  // The date of birth as typed ("10.7.1990"); the answers hold yyyy-MM-dd once it is a real date.
  const [birthText, setBirthText] = useState('');
  // The improve times as typed (a half-typed 0:75 is kept until fixed); the answers hold the seconds.
  const [improveText, setImproveText] = useState({ now: '', target: '' });

  useEffect(() => {
    let alive = true;
    fetchMyIntake()
      .then((response) => {
        if (!alive) return;
        setLoaded(response);
        const saved = response.answers ?? {};
        setAnswers(saved);
        const drafts = resultDrafts(saved.results);
        setResults(drafts);
        if (drafts.length) setHasResult('yes');
        setImproveText({
          now: saved.improveCurrentSeconds ? clock(saved.improveCurrentSeconds) : '',
          target: saved.improveTargetSeconds ? clock(saved.improveTargetSeconds) : '',
        });
        setNumbers({
          height: saved.heightCm ? String(saved.heightCm) : '',
          weight: saved.weightKg ? String(saved.weightKg) : '',
          weeklyKm: saved.weeklyKm != null ? String(saved.weeklyKm) : '',
          peakKm: saved.peakWeeklyKm != null ? String(saved.peakWeeklyKm) : '',
          longest: saved.longestRunKm != null ? String(saved.longestRunKm) : '',
          maxHr: saved.maxHr ? String(saved.maxHr) : '',
        });
        setBirthText(birthDateText(saved.birthDate));
        setPaceText({
          easy: saved.easyPaceSeconds ? shortClock(saved.easyPaceSeconds) : '',
          threshold: saved.thresholdPaceSeconds ? shortClock(saved.thresholdPaceSeconds) : '',
        });
        // A saved draft without a result answered "no" on screen 4 once its pace answers are in.
        if (!drafts.length && (saved.easyPaceSeconds || saved.easyPaceUnknown || saved.thresholdKnown != null)) setHasResult('no');
        // A return opens where the athlete stopped (an update request opens at the start, answers kept).
        if (initialScreen == null && response.status === 'draft' && response.step > 0) setScreen(Math.min(response.step, INTAKE_SCREEN_COUNT));
      })
      .catch((error) => { if (alive) setLoadError(toApiError(error).message); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const context: IntakeScreenContext = { today, hasResult, results };
  const errors = screen > 0 ? intakeScreenErrors(screen, answers, context) : {};
  // The checks keep the English keys (tk); the screen shows them in the user's language.
  const err = (key: string) => (showErrors && errors[key] ? t(errors[key]) : undefined);

  const set = (patch: Partial<IntakeAnswersDto>) => setAnswers((current) => ({ ...current, ...patch }));
  const setNumber = (key: keyof typeof numbers, text: string, apply: (value: number | null) => Partial<IntakeAnswersDto>) => {
    setNumbers((current) => ({ ...current, [key]: text }));
    set(apply(text.trim() ? parseNumberFor(key, text) : null));
  };

  const go = (next: number) => {
    setShowErrors(false);
    setScreen(next);
    scrollPageTo(0);
  };

  const next = async () => {
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      // The first missing answer comes into view with its red ring.
      window.requestAnimationFrame?.(() => {
        const first = document.querySelector<HTMLElement>('[data-testid^="intake-screen-"] [data-invalid="true"]');
        const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        first?.scrollIntoView?.({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
      });
      return;
    }
    const toSave = intakeAnswersToSave(answers, context);
    if (screen < INTAKE_SCREEN_COUNT) {
      // The draft is a convenience (resume later); the submit carries every answer anyway.
      void saveMyIntake({ step: screen + 1, answers: toSave }).catch(() => undefined);
      go(screen + 1);
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const response = await submitMyIntake({ step: INTAKE_SCREEN_COUNT, answers: toSave });
      await onSubmitted(response, mode === 'onboarding' ? intakeOnboardingRequest(toSave, context) : null);
    } catch (error) {
      setSubmitError(toApiError(error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const back = () => {
    if (screen === 0) onExit?.();
    else go(screen - 1);
  };

  if (loadError) {
    return (
      <GlassCard as="section" padding="lg" className="flex w-full max-w-[720px] min-w-0 flex-col gap-3" data-testid="intake-load-error">
        <p className="t-body m-0 text-[var(--g-negative)]">{loadError}</p>
        <button type="button" className="g-btn min-h-12 self-start" onClick={() => window.location.reload()}>{t('Try again')}</button>
      </GlassCard>
    );
  }
  if (!loaded) {
    return (
      <div className="flex w-full max-w-[720px] items-center justify-center py-16" data-testid="intake-loading">
        <Loader2 aria-hidden="true" className="h-6 w-6 animate-spin text-g-accent" />
      </div>
    );
  }

  const working = submitting || busy;
  const footer = (
    <div className="g-intake-footer" data-dock={mode === 'standalone' ? 'true' : undefined} data-testid="intake-footer">
      {screen > 0 || onExit ? (
        <button type="button" className="g-btn min-h-[52px]" disabled={working} onClick={back}>{t('Back')}</button>
      ) : null}
      <button type="button" className="g-btn g-btn-accent ms-auto min-h-[52px]" disabled={working} onClick={() => void next()} data-testid="intake-next">
        {working ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
        {screen === 0 ? t('Let’s start') : screen === INTAKE_SCREEN_COUNT ? (working ? t('Sending...') : t('Send to the coach')) : t('Continue')}
      </button>
    </div>
  );

  if (screen === 0) {
    return (
      <div className="flex w-full max-w-[720px] min-w-0 flex-col gap-4" data-testid="intake-intro">
        <GlassCard as="section" padding="lg" className="flex min-w-0 flex-col gap-4" aria-labelledby="intake-intro-title">
          <div className="flex min-w-0 items-center gap-3">
            <span className="g-intake-icon" aria-hidden="true"><span className="block w-7"><ClubMark /></span></span>
            <h2 id="intake-intro-title" className="g-h2 m-0">{t('Let’s get to know you')}</h2>
          </div>
          <p className="t-body m-0 text-g-text-2">{t('So the plan fits you exactly, your coach would like to know you a little: your routine, your sport background and what you want to reach.')}</p>
          <p className="t-body m-0 text-g-text-2">{t('There are no right or wrong answers. Answer as it really is.')}</p>
          <p className="t-small g-muted m-0">{t('About 4 minutes · you can stop and go on later')}</p>
        </GlassCard>
        {footer}
      </div>
    );
  }

  const info = INTAKE_SCREENS[screen - 1];
  const runDayCount = answers.runDays?.length ?? 0;
  const main = mainSportOf(answers);
  const sportLabel = (value: string) => {
    const label = t(SPORT_OPTIONS.find((option) => option.value === value)?.label ?? value);
    return answers.mainSport === value ? `★ ${label}` : label;
  };

  return (
    <div
      className="flex w-full max-w-[720px] min-w-0 flex-col gap-4"
      data-testid={`intake-screen-${screen}`}
      onKeyDown={(event) => {
        // Enter in a field goes on, like "Continue" (the phone keyboard shows "next").
        if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(event.target instanceof HTMLInputElement) || working) return;
        event.preventDefault();
        void next();
      }}
    >
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h2 className="g-h2 m-0">{t(info.title)}</h2>
          <span className="t-small g-muted shrink-0 g-num" data-testid="intake-progress">{t('{current} of {total}', { current: screen, total: INTAKE_SCREEN_COUNT })}</span>
        </div>
        <div className="g-intake-dots" aria-hidden="true">
          {Array.from({ length: INTAKE_SCREEN_COUNT }, (_, index) => <span key={index} data-on={index < screen ? 'true' : undefined} />)}
        </div>
        <p className="t-small g-muted m-0">{t(info.subtitle)}</p>
      </div>

      <div className="grid min-w-0 gap-[18px] lg:grid-cols-2">
        {screen === 1 ? (
          <>
            <section className="g-glist-sec min-w-0 lg:col-span-2">
              <div className="g-milky g-glist">
                <GroupedInputRow label={t('City')} value={answers.city ?? ''} onChange={(value) => set({ city: value })} className="g-glist-input-wide" dir={textDir(answers.city)} autoComplete="address-level2" enterKeyHint="next" />
                <GroupedInputRow label={t('Occupation')} value={answers.occupation ?? ''} onChange={(value) => set({ occupation: value })} className="g-glist-input-wide" dir={textDir(answers.occupation)} enterKeyHint="next" />
              </div>
            </section>
            <section className="g-glist-sec min-w-0 lg:col-span-2" data-testid="intake-body-size">
              <div className="g-milky g-glist g-intake-two">
                <GroupedInputRow
                  label={<>{t('Height')}<span className="g-muted font-normal"> · {t('Optional answer')}</span></>}
                  value={numbers.height}
                  onChange={(value) => setNumber('height', value, (number) => ({ heightCm: number }))}
                  inputMode="numeric"
                  enterKeyHint="next"
                  dir="ltr"
                  unit={t('cm')}
                  placeholder="170"
                />
                <GroupedInputRow
                  label={<>{t('Weight')}<span className="g-muted font-normal"> · {t('Optional answer')}</span></>}
                  value={numbers.weight}
                  onChange={(value) => setNumber('weight', value, (number) => ({ weightKg: number }))}
                  inputMode="decimal"
                  enterKeyHint="next"
                  dir="ltr"
                  unit={t('kg')}
                  placeholder="65"
                />
              </div>
            </section>
            <Question title={t('Date of birth and sex')} error={err('birthSex')} wide testId="intake-birth-sex">
              <div className="flex min-w-0 flex-col gap-2.5">
                <div className="g-glist">
                  <GroupedInputRow
                    label={t('Date of birth')}
                    value={birthText}
                    onChange={(value) => {
                      setBirthText(value);
                      const iso = parseBirthDate(value);
                      set({ birthDate: iso, birthYear: iso ? Number(iso.slice(0, 4)) : null });
                    }}
                    inputMode="decimal"
                    enterKeyHint="next"
                    maxLength={10}
                    dir="ltr"
                    placeholder="10.07.1990"
                    data-testid="intake-birth-date"
                  />
                </div>
                <ChoiceChips ariaLabel={t('Sex')} value={answers.sex ?? ''} onChange={(value) => set({ sex: value })} options={SEX_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
                <p className="t-small g-muted m-0">{t('Max heart rate and recovery depend on them. What you already filled in the profile shows here')}</p>
              </div>
            </Question>
            <Question title={t('How many hours do you sleep a night, on average?')} error={err('sleepHours')} wide testId="intake-sleep">
              <ChoiceChips ariaLabel={t('How many hours do you sleep a night, on average?')} value={answers.sleepHours ?? ''} onChange={(value) => set({ sleepHours: value })} options={SLEEP_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
            </Question>
          </>
        ) : null}

        {screen === 2 ? (
          <>
            <Question title={t('How many hours a week can you give to sport?')} error={err('weeklySportHours')} wide>
              <ChoiceChips ariaLabel={t('How many hours a week can you give to sport?')} value={answers.weeklySportHours ?? ''} onChange={(value) => set({ weeklySportHours: value })} options={SPORT_HOURS_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
            </Question>
            <Question title={t('Which days can you run? · you can pick several')} error={err('runDays')} wide testId="intake-run-days">
              <div className="flex min-w-0 flex-col gap-2.5">
                <MultiChoiceChips<string>
                  ariaLabel={t('Which days can you run? · you can pick several')}
                  className="g-intake-days"
                  value={(answers.runDays ?? []).map(String)}
                  onToggle={(value) => setAnswers((current) => toggleRunDay(current, Number(value)))}
                  options={REST_DAY_LABELS.map((label, day) => ({ value: String(day), label }))}
                />
                {runDayCount ? (
                  <p className="t-small g-muted m-0" data-testid="intake-run-days-count">
                    {runDayCount === 1 ? t('One day a week') : t('{count} days a week', { count: runDayCount })}
                  </p>
                ) : null}
              </div>
            </Question>
            {runDayCount ? (
              <Question title={t('Which day suits the long run?')} error={err('longRunDay')} wide testId="intake-long-run-day">
                <ChoiceChips<string>
                  ariaLabel={t('Which day suits the long run?')}
                  value={answers.noLongRunPreference ? 'any' : answers.longRunDay != null ? String(answers.longRunDay) : ''}
                  onChange={(value) => setAnswers((current) => setLongRunDay(current, value === 'any' ? 'any' : Number(value)))}
                  options={[...(answers.runDays ?? []).map((day) => ({ value: String(day), label: REST_DAY_LABELS[day] })), { value: 'any', label: t('No preference') }]}
                />
              </Question>
            ) : null}
            <Question title={t('Do you have access to a gym?')} error={err('gymAccess')}>
              <YesNo label={t('Do you have access to a gym?')} value={answers.gymAccess} onChange={(value) => set({ gymAccess: value })} />
            </Question>
            <Question title={t('Other things that take time and energy')} optional>
              <TextArea label={t('Other things that take time and energy')} placeholder={t('Kids, shifts, hobbies…')} value={answers.commitments} onChange={(value) => set({ commitments: value })} />
            </Question>
          </>
        ) : null}

        {screen === 3 ? (
          <>
            <Question title={t('Sports you did')} error={err('sports')} wide testId="intake-sports">
              <div className="flex min-w-0 flex-col gap-2.5">
                <p className="t-small g-muted m-0">{t('Tap again to mark ★ your main sport')}</p>
                <MultiChoiceChips<string>
                  ariaLabel={t('Sports you did')}
                  value={answers.sports ?? []}
                  onToggle={(value) => setAnswers((current) => toggleSport(current, value))}
                  options={SPORT_OPTIONS.map((option) => ({ value: option.value, label: sportLabel(option.value) }))}
                />
                <MultiChoiceChips<'none'>
                  ariaLabel={t('I did not do any sport')}
                  value={answers.noSport ? ['none'] : []}
                  onToggle={() => setAnswers((current) => setNoSport(current))}
                  options={[{ value: 'none', label: t('I did not do any sport') }]}
                />
                {(answers.sports ?? []).includes('other') ? (
                  <input className="g-glist-input g-glist-input-wide !w-full" dir={textDir(answers.sportsOther)} aria-label={t('Which sport?')} placeholder={t('Which sport?')} value={answers.sportsOther ?? ''} onChange={(event) => set({ sportsOther: event.target.value })} />
                ) : null}
              </div>
            </Question>
            {(answers.sports ?? []).length > 0 ? (
              <Question title={main ? t('How many years in {sport}?', { sport: sportLabel(main).replace('★ ', '') }) : t('How many years in your main sport?')} error={err('mainSportYears')} wide>
                <ChoiceChips ariaLabel={t('How many years in your main sport?')} value={answers.mainSportYears ?? ''} onChange={(value) => set({ mainSportYears: value })} options={SPORT_YEARS_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
              </Question>
            ) : null}
            <Question title={t('Did you run regularly in the past?')} error={err('ranBefore')} wide>
              <div className="flex min-w-0 flex-col gap-2.5">
                <YesNo label={t('Did you run regularly in the past?')} value={answers.ranBefore} onChange={(value) => set({ ranBefore: value })} />
                {answers.ranBefore ? (
                  <TextArea label={t('Tell us briefly')} placeholder={t('Tell us briefly')} value={answers.runningBackground} onChange={(value) => set({ runningBackground: value })} />
                ) : null}
              </div>
            </Question>
          </>
        ) : null}

        {screen === 4 ? (
          <>
            <Question title={t('Did you run in the last three months?')} error={err('ranLast3Months')} wide>
              <YesNo label={t('Did you run in the last three months?')} value={answers.ranLast3Months} onChange={(value) => set({ ranLast3Months: value })} />
            </Question>
            {answers.ranLast3Months === false ? (
              <Question title={t('When did you last run?')} error={err('lastRan')} wide testId="intake-last-ran">
                <ChoiceChips ariaLabel={t('When did you last run?')} value={answers.lastRan ?? ''} onChange={(value) => set({ lastRan: value })} options={LAST_RAN_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
              </Question>
            ) : null}
            {answers.ranLast3Months ? (
              <>
                <Question title={t('How many runs a week?')} error={err('runsPerWeek')} wide>
                  <ChoiceChips ariaLabel={t('How many runs a week?')} value={answers.runsPerWeek ?? ''} onChange={(value) => set({ runsPerWeek: value })} options={RUNS_PER_WEEK_OPTIONS} />
                </Question>
                <section className="g-glist-sec min-w-0 lg:col-span-2" data-testid="intake-volume" data-invalid={err('weeklyKm') ? 'true' : undefined}>
                  <div className={cn('g-milky g-glist', err('weeklyKm') && 'g-intake-q-invalid')}>
                    <GroupedInputRow
                      label={t('Km per week in the last month')}
                      value={numbers.weeklyKm}
                      onChange={(value) => setNumber('weeklyKm', value, (number) => ({ weeklyKm: number }))}
                      inputMode="numeric"
                      enterKeyHint="next"
                      dir="ltr"
                      unit={t('km')}
                      placeholder="20"
                      error={err('weeklyKm')}
                    />
                    <GroupedInputRow
                      label={<>{t('Peak km in a week')}<span className="g-muted font-normal"> · {t('Optional answer')}</span></>}
                      value={numbers.peakKm}
                      onChange={(value) => setNumber('peakKm', value, (number) => ({ peakWeeklyKm: number }))}
                      inputMode="numeric"
                      enterKeyHint="next"
                      dir="ltr"
                      unit={t('km')}
                      placeholder="30"
                      data-testid="intake-peak-km"
                    />
                    <GroupedInputRow
                      label={<>{t('The longest run')}<span className="g-muted font-normal"> · {t('Optional answer')}</span></>}
                      value={numbers.longest}
                      onChange={(value) => setNumber('longest', value, (number) => ({ longestRunKm: number }))}
                      inputMode="decimal"
                      enterKeyHint="next"
                      dir="ltr"
                      unit={t('km')}
                      placeholder="10"
                    />
                  </div>
                </section>
                <Question title={t('How many weeks in a row did you run?')} error={err('consecutiveWeeks')} wide testId="intake-weeks">
                  <ChoiceChips ariaLabel={t('How many weeks in a row did you run?')} value={answers.consecutiveWeeks ?? ''} onChange={(value) => set({ consecutiveWeeks: value })} options={CONSECUTIVE_WEEKS_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
                </Question>
              </>
            ) : null}
            <Question title={t('Do you have a result from a race or a timed run?')} error={err('hasResult')} wide testId="intake-has-result">
              <ChoiceChips<'yes' | 'no'>
                ariaLabel={t('Do you have a result from a race or a timed run?')}
                value={hasResult}
                onChange={(value) => {
                  setHasResult(value);
                  if (value === 'yes' && results.length === 0) setResults([{ distance: '', time: '', timeSeconds: null, date: '' }]);
                }}
                options={[{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('No') }]}
              />
            </Question>
            {hasResult === 'yes' ? (
              <Question title={t('Your results')} error={err('results')} wide testId="intake-results">
                <div className="flex min-w-0 flex-col gap-3">
                  {results.map((result, index) => (
                    <div key={index} className="g-intake-result" data-testid="intake-result">
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <ChoiceChips
                          ariaLabel={t('Distance')}
                          value={result.distance}
                          onChange={(value) => setResults((list) => list.map((item, i) => (i === index ? { ...item, distance: value } : item)))}
                          options={ONBOARDING_DISTANCES.map((option) => ({ value: option.value, label: t(option.label) }))}
                        />
                        {results.length > 1 ? (
                          <button type="button" className="g-icon-btn shrink-0" aria-label={t('Remove the result')} onClick={() => setResults((list) => list.filter((_, i) => i !== index))}>
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                        <DurationField
                          label={t('Time')}
                          value={result.time}
                          onChange={(value) => setResults((list) => list.map((item, i) => (i === index ? { ...item, time: value, timeSeconds: durationSeconds(value) } : item)))}
                          invalid={Boolean(err('results')) && !result.timeSeconds}
                        />
                        <DateInputField label="Date" value={result.date} max={today} onChange={(value) => setResults((list) => list.map((item, i) => (i === index ? { ...item, date: value } : item)))} />
                      </div>
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <span className="g-label">{t('The route')}<span className="g-muted font-normal"> · {t('Optional answer')}</span></span>
                        <ChoiceChips
                          ariaLabel={t('The route')}
                          value={result.route ?? ''}
                          onChange={(value) => setResults((list) => list.map((item, i) => (i === index ? { ...item, route: value } : item)))}
                          options={ROUTE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))}
                        />
                      </div>
                      {isResultOld(result.date, today) ? (
                        <p className="g-intake-oldnote" data-testid="intake-old-result">{t('The result is over a year old. I will keep it as a record, and set paces from it only after I check it')}</p>
                      ) : null}
                    </div>
                  ))}
                  {results.length < MAX_RESULTS ? (
                    <button type="button" className="g-btn min-h-11 self-start" onClick={() => setResults((list) => [...list, { distance: '', time: '', timeSeconds: null, date: '' }])}>
                      <Plus aria-hidden="true" />
                      {t('Add a result')}
                    </button>
                  ) : null}
                </div>
              </Question>
            ) : null}
            {hasResult === 'no' ? (
              <>
                <Question title={t('What is your easy pace?')} error={err('easyPace')} wide testId="intake-easy-pace">
                  <div className="flex min-w-0 flex-col gap-2.5">
                    {answers.easyPaceUnknown ? null : (
                      <PaceInput
                        label={t('Easy pace (per km)')}
                        placeholder="6:15"
                        value={paceText.easy}
                        invalid={Boolean(err('easyPace'))}
                        hint={`${t('A pace you can hold a conversation at while running.')} ${t('Type digits, and the colon is added by itself.')}`}
                        onChange={(text) => { setPaceText((current) => ({ ...current, easy: text })); set({ easyPaceSeconds: parsePace(text) }); }}
                        testId="intake-easy-pace-input"
                      />
                    )}
                    <MultiChoiceChips<'unknown'>
                      ariaLabel={t('I don’t know')}
                      value={answers.easyPaceUnknown ? ['unknown'] : []}
                      onToggle={() => set({ easyPaceUnknown: !answers.easyPaceUnknown })}
                      options={[{ value: 'unknown', label: t('I don’t know') }]}
                    />
                  </div>
                </Question>
                <Question title={t('Do you know your threshold pace?')} error={err('threshold')} wide testId="intake-threshold">
                  <div className="flex min-w-0 flex-col gap-2.5">
                    <ChoiceChips<'yes' | 'no'>
                      ariaLabel={t('Do you know your threshold pace?')}
                      value={answers.thresholdKnown == null ? '' : answers.thresholdKnown ? 'yes' : 'no'}
                      onChange={(value) => set({ thresholdKnown: value === 'yes' })}
                      options={[{ value: 'yes', label: t('Yes') }, { value: 'no', label: t('I don’t know') }]}
                    />
                    {answers.thresholdKnown ? (
                      <PaceInput
                        label={t('Threshold pace (per km)')}
                        badge={<span className="g-intake-selfest" data-testid="intake-self-estimate">{t('Self-estimate · I will check it')}</span>}
                        placeholder="4:45"
                        value={paceText.threshold}
                        invalid={Boolean(err('threshold'))}
                        hint={`${t('The pace you can hold in a hard run for about an hour.')} ${t('Type digits, and the colon is added by itself.')}`}
                        onChange={(text) => { setPaceText((current) => ({ ...current, threshold: text })); set({ thresholdPaceSeconds: parsePace(text) }); }}
                        testId="intake-threshold-input"
                      />
                    ) : null}
                  </div>
                </Question>
              </>
            ) : null}
            <Question title={t('Do you know a max heart rate you actually measured?')} optional error={err('maxHr')} wide testId="intake-max-hr">
              <div className="flex min-w-0 flex-col gap-2.5">
                <YesNo label={t('Do you know a max heart rate you actually measured?')} value={answers.maxHrKnown} onChange={(value) => set({ maxHrKnown: value })} />
                {answers.maxHrKnown ? (
                  <div className="g-glist">
                    <GroupedInputRow
                      label={t('The max heart rate')}
                      value={numbers.maxHr}
                      onChange={(value) => setNumber('maxHr', value, (number) => ({ maxHr: number }))}
                      inputMode="numeric"
                      enterKeyHint="next"
                      maxLength={3}
                      dir="ltr"
                      unit={t('per minute')}
                      placeholder="185"
                      data-testid="intake-max-hr-input"
                    />
                  </div>
                ) : null}
              </div>
            </Question>
          </>
        ) : null}

        {screen === 5 ? (
          <>
            <Question title={t('Is there pain or a limitation right now?')} error={err('painNow')} wide testId="intake-pain-now">
              <div className="flex min-w-0 flex-col gap-2.5">
                <ChoiceChips ariaLabel={t('Is there pain or a limitation right now?')} value={answers.painNow ?? ''} onChange={(value) => set({ painNow: value })} options={PAIN_NOW_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
                {answers.painNow === 'mild' || answers.painNow === 'limits' ? (
                  <TextArea label={t('Pain right now')} placeholder={t('Where, and when it shows up')} value={answers.painText} onChange={(value) => set({ painText: value })} />
                ) : null}
              </div>
            </Question>
            <Question title={t('Were you ever injured doing sport?')} error={err('injured') ?? err('injurySince')} wide testId="intake-injured">
              <div className="flex min-w-0 flex-col gap-3">
                <YesNo label={t('Were you ever injured doing sport?')} value={answers.injured} onChange={(value) => set({ injured: value })} />
                {answers.injured ? (
                  <>
                    <span className="t-small g-muted">{t('Mark where the injury was, up to {max} areas', { max: PAIN_POINTS_MAX })}</span>
                    <BodyMap
                      points={(answers.injuryPoints ?? []).map((region) => ({ region }))}
                      onToggle={(region) => setAnswers((current) => {
                        const points = current.injuryPoints ?? [];
                        if (points.includes(region)) return { ...current, injuryPoints: points.filter((item) => item !== region) };
                        return points.length >= PAIN_POINTS_MAX ? current : { ...current, injuryPoints: [...points, region] };
                      })}
                    />
                    {(answers.injuryPoints ?? []).length ? (
                      <p className="t-small m-0 text-g-text-2" data-testid="intake-injury-areas">{(answers.injuryPoints ?? []).map(regionLabel).join(' · ')}</p>
                    ) : null}
                    <div className="flex min-w-0 flex-col gap-1.5" data-testid="intake-injury-since">
                      <span className="g-label">{t('Since when?')}</span>
                      <ChoiceChips ariaLabel={t('Since when?')} value={answers.injurySince ?? ''} onChange={(value) => set({ injurySince: value })} options={INJURY_SINCE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
                    </div>
                    <TextArea label={t('What happened')} placeholder={t('What happened')} value={answers.injuryText} onChange={(value) => set({ injuryText: value })} />
                  </>
                ) : null}
              </div>
            </Question>
            {needsCareNotice(answers) ? (
              <div className="g-intake-notice lg:col-span-2" role="status" data-testid="intake-care-notice">
                <TriangleAlert aria-hidden="true" />
                <div className="min-w-0">
                  <b>{t('I will start carefully')}</b>
                  <p className="m-0">{t('I will check it with you before the first week, and build it with a lower load')}</p>
                </div>
              </div>
            ) : null}
            <Question title={t('Do you do strength training?')} error={err('strength') ?? err('strengthFrequency')} wide>
              <div className="flex min-w-0 flex-col gap-2.5">
                <YesNo label={t('Do you do strength training?')} value={answers.strength} onChange={(value) => set({ strength: value })} />
                {answers.strength ? (
                  <>
                    <ChoiceChips ariaLabel={t('How often?')} value={answers.strengthFrequency ?? ''} onChange={(value) => set({ strengthFrequency: value })} options={STRENGTH_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
                    <input className="g-glist-input g-glist-input-wide !w-full" dir={textDir(answers.strengthText)} aria-label={t('What exactly')} placeholder={t('What exactly')} value={answers.strengthText ?? ''} onChange={(event) => set({ strengthText: event.target.value })} />
                  </>
                ) : null}
              </div>
            </Question>
            <Question title={t('When did you last replace your running shoes?')} error={err('shoesAge')} wide>
              <ChoiceChips ariaLabel={t('When did you last replace your running shoes?')} value={answers.shoesAge ?? ''} onChange={(value) => set({ shoesAge: value })} options={SHOES_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
            </Question>
          </>
        ) : null}

        {screen === 6 ? (
          <>
            <Question title={t('What is your goal?')} error={err('goalKind')} wide testId="intake-goal">
              <div className="flex min-w-0 flex-col gap-2.5">
                <ChoiceChips ariaLabel={t('What is your goal?')} value={answers.goalKind ?? ''} onChange={(value) => set({ goalKind: value })} options={GOAL_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
                {answers.goalKind === 'other' ? (
                  <input className="g-glist-input g-glist-input-wide !w-full" dir={textDir(answers.goalOther)} aria-label={t('What is the goal?')} placeholder={t('What is the goal?')} value={answers.goalOther ?? ''} onChange={(event) => set({ goalOther: event.target.value })} />
                ) : null}
              </div>
            </Question>
            {answers.goalKind === 'race' ? (
              <Question title={t('The race')} error={err('raceDistance') ?? err('raceDate')} wide testId="intake-race">
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="flex min-w-0 flex-col gap-1.5" data-testid="intake-race-distance">
                    <span className="g-label">{t('Which distance?')}</span>
                    <ChoiceChips ariaLabel={t('Which distance?')} value={answers.raceDistance ?? ''} onChange={(value) => set({ raceDistance: value })} options={RACE_DISTANCE_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
                    {answers.raceDistance === 'other' ? (
                      <input className="g-glist-input g-glist-input-wide !w-full" dir={textDir(answers.raceDistanceOther)} enterKeyHint="next" aria-label={t('Which distance?')} placeholder={t('Which distance?')} value={answers.raceDistanceOther ?? ''} onChange={(event) => set({ raceDistanceOther: event.target.value })} />
                    ) : null}
                  </div>
                  <input className="g-glist-input g-glist-input-wide !w-full" dir={textDir(answers.raceName)} aria-label={t('Race name')} placeholder={t('Race name')} value={answers.raceName ?? ''} onChange={(event) => set({ raceName: event.target.value })} />
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <DateInputField label="Date" value={answers.raceDate ?? ''} min={today} onChange={(value) => set({ raceDate: value || null })} />
                    <DurationField
                      label={`${t('Race goal time')} · ${t('Optional answer')}`}
                      value={answers.raceTargetSeconds ? clock(answers.raceTargetSeconds) : ''}
                      onChange={(value) => set({ raceTargetSeconds: durationSeconds(value) })}
                    />
                  </div>
                </div>
              </Question>
            ) : null}
            {answers.goalKind === 'improve' ? (
              <Question title={t('Which result do you want to improve?')} error={err('improve')} wide testId="intake-improve">
                <div className="flex min-w-0 flex-col gap-3">
                  <ChoiceChips
                    ariaLabel={t('Distance')}
                    value={answers.improveDistance ?? ''}
                    onChange={(value) => {
                      const distance = value as NonNullable<IntakeAnswersDto['improveDistance']>;
                      // Today's result starts from the latest one on screen 4 for that distance, when there is one.
                      const known = latestResultSeconds(results, distance);
                      if (known) setImproveText((current) => ({ ...current, now: clock(known) }));
                      set({ improveDistance: distance, ...(known ? { improveCurrentSeconds: known } : {}) });
                    }}
                    options={ONBOARDING_DISTANCES.map((option) => ({ value: option.value, label: t(option.label) }))}
                  />
                  {answers.improveDistance ? (
                    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                      <DurationField
                        label={t('Your result today')}
                        value={improveText.now}
                        onChange={(value) => { setImproveText((current) => ({ ...current, now: value })); set({ improveCurrentSeconds: durationSeconds(value) }); }}
                        invalid={Boolean(err('improve')) && !answers.improveCurrentSeconds}
                      />
                      <DurationField
                        label={t('The time you want to reach')}
                        value={improveText.target}
                        onChange={(value) => { setImproveText((current) => ({ ...current, target: value })); set({ improveTargetSeconds: durationSeconds(value) }); }}
                        invalid={Boolean(err('improve')) && !answers.improveTargetSeconds}
                      />
                    </div>
                  ) : null}
                  <ImproveGapLine answers={answers} />
                </div>
              </Question>
            ) : null}
            <Question title={t('Did you have difficulties in training or races? Mental ones too')} optional wide>
              <TextArea label={t('Did you have difficulties in training or races? Mental ones too')} placeholder={t('For example: I find it hard to hold the pace at the start')} value={answers.difficulties} onChange={(value) => set({ difficulties: value })} />
            </Question>
            <Question title={t('Anything else your coach should know?')} optional wide>
              <TextArea label={t('Anything else your coach should know?')} value={answers.notes} onChange={(value) => set({ notes: value })} />
            </Question>
          </>
        ) : null}
      </div>

      {submitError ? <p className="t-small m-0 text-[var(--g-negative)]" role="alert">{submitError}</p> : null}
      {footer}
    </div>
  );
}

/** m:ss, or h:mm:ss from an hour. */
function shortClock(total: number): string {
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/** The gap the goal asks for: time to cut and percent, then today's pace → the goal pace per km. */
function ImproveGapLine({ answers }: { answers: IntakeAnswersDto }) {
  const gap = improveGap(answers);
  if (!gap) return null;
  return (
    <div className="g-intake-gap" data-testid="intake-improve-gap">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="t-small g-muted">{t('The gap')}</span>
        <span className="t-body font-semibold text-g-text"><bdi className="g-num" dir="ltr">−{shortClock(gap.savedSeconds)}</bdi></span>
        <span className="t-small g-muted">·</span>
        <span className="t-body text-g-text">{t('{percent}% faster', { percent: gap.percent })}</span>
      </div>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 t-small text-g-text-2">
        <span>{t('Pace per km')}</span>
        <bdi className="g-num" dir="ltr">{shortClock(gap.paceNowSeconds)}</bdi>
        <span aria-hidden="true">←</span>
        <bdi className="g-num font-semibold text-g-text" dir="ltr">{shortClock(gap.paceTargetSeconds)}</bdi>
      </div>
    </div>
  );
}

function clock(total: number): string {
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${hours}:${pad(minutes)}:${pad(seconds)}`;
}

function parseNumberFor(key: 'height' | 'weight' | 'weeklyKm' | 'peakKm' | 'longest' | 'maxHr', text: string): number | null {
  switch (key) {
    case 'height': return parseIntakeNumber(text, { min: 100, max: 230, integer: true });
    case 'weight': return parseIntakeNumber(text, { min: 30, max: 250 });
    case 'weeklyKm': return parseIntakeNumber(text, { min: 0, max: 300, integer: true });
    case 'peakKm': return parseIntakeNumber(text, { min: 0, max: 400, integer: true });
    case 'longest': return parseIntakeNumber(text, { min: 0, max: 250 });
    case 'maxHr': return parseIntakeNumber(text, { min: 1, max: 999, integer: true });
  }
}

/** A pace per km typed as digits ("615" → "6:15"), with its label, an optional badge and the hint under it. */
function PaceInput({ label, badge, placeholder, value, invalid, hint, onChange, testId }: {
  label: string;
  badge?: ReactNode;
  placeholder: string;
  value: string;
  invalid: boolean;
  hint: string;
  onChange: (text: string) => void;
  testId: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="g-label flex flex-wrap items-center gap-2">
        <Gauge className="h-4 w-4 text-g-accent" aria-hidden="true" />
        {label}
        {badge}
      </span>
      <input
        className="g-input min-h-12 !text-[16px]"
        dir="ltr"
        inputMode="numeric"
        enterKeyHint="next"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(typePaceText(event.target.value))}
        aria-invalid={invalid || undefined}
        data-testid={testId}
      />
      <span className="t-small g-muted">{hint}</span>
    </label>
  );
}
