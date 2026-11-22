import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ClipboardList, Loader2, Send } from 'lucide-react';
import { fetchAthleteIntake, requestAthleteIntakeUpdate, type CoachIntakeDto } from '../../../api/coach';
import { toApiError } from '../../../api/client';
import type { IntakeAnswersDto } from '../../../api/contracts';
import { t } from '../../../i18n/i18n.ts';
import { formatMonthDay } from '../../../utils/coachGlass';
import { formatDuration } from '../../../utils/formatters';
import { regionLabel } from '../../../utils/bodyMap.ts';
import { ONBOARDING_DISTANCES } from '../../../utils/onboarding';
import {
  CONSECUTIVE_WEEKS_OPTIONS,
  GOAL_OPTIONS,
  INJURY_SINCE_OPTIONS,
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
} from '../../../utils/intake';
import { GlassCard } from '../../glass';
import { cn } from '../../ui/utils';

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: CoachIntakeDto };
type Row = { label: string; value: ReactNode; flag?: 'red' | 'gold' };

const labelOf = (options: readonly { value: string; label: string }[], value: string | null | undefined) =>
  value ? t(options.find((option) => option.value === value)?.label ?? value) : null;
const yesNo = (value: boolean | null | undefined) => (value == null ? null : value ? t('Yes') : t('No'));
const text = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

/** The answers as the six screens of the questionnaire, empty answers left out. */
export function intakeSections(answers: IntakeAnswersDto, flags: CoachIntakeDto['flags']): { title: string; rows: Row[] }[] {
  const flagOf = (kind: string) => flags.find((flag) => flag.kind === kind)?.level as Row['flag'];
  const sports = answers.noSport
    ? t('I did not do any sport')
    : (answers.sports ?? [])
        .map((sport) => (sport === 'other' ? text(answers.sportsOther) ?? t('Other') : labelOf(SPORT_OPTIONS, sport)))
        .map((label, index) => ((answers.sports ?? [])[index] === answers.mainSport ? `★ ${label}` : label))
        .join(' · ') || null;
  const days = (list: number[] | undefined) => (list ?? []).slice().sort((a, b) => a - b).map((day) => REST_DAY_LABELS[day]).join(' ') || null;
  // Older answers carry rest days instead of run days.
  const runDays = (answers.runDays ?? []).length ? days(answers.runDays) : null;
  const restDays = runDays ? null : answers.noRestPreference ? t('No preference') : days(answers.restDays);
  const longRunDay = answers.noLongRunPreference ? t('No preference') : answers.longRunDay != null ? REST_DAY_LABELS[answers.longRunDay] : null;
  const results = (answers.results ?? []).map((result) =>
    [`${labelOf(ONBOARDING_DISTANCES, result.distance)} ${formatDuration(result.timeSeconds)}`, formatMonthDay(result.date), labelOf(ROUTE_OPTIONS, result.route)]
      .filter(Boolean)
      .join(' · '),
  );
  const goal = answers.goalKind === 'other' ? text(answers.goalOther) ?? t('Other') : labelOf(GOAL_OPTIONS, answers.goalKind);
  const raceDistance = answers.raceDistance === 'other' ? text(answers.raceDistanceOther) : labelOf(RACE_DISTANCE_OPTIONS, answers.raceDistance);
  const race = [text(answers.raceName), raceDistance, answers.raceDate ? formatMonthDay(answers.raceDate) : null, answers.raceTargetSeconds ? formatDuration(answers.raceTargetSeconds) : null]
    .filter(Boolean)
    .join(' · ');
  const improve = answers.goalKind === 'improve' && answers.improveDistance
    ? [labelOf(ONBOARDING_DISTANCES, answers.improveDistance), answers.improveCurrentSeconds ? formatDuration(answers.improveCurrentSeconds) : null, answers.improveTargetSeconds ? `→ ${formatDuration(answers.improveTargetSeconds)}` : null]
        .filter(Boolean)
        .join(' · ')
    : null;
  const birthSex = [answers.birthYear ?? null, labelOf(SEX_OPTIONS, answers.sex)].filter(Boolean).join(' · ') || null;
  const easyPace = answers.easyPaceUnknown ? t('I don’t know') : answers.easyPaceSeconds ? formatDuration(answers.easyPaceSeconds) : null;
  const threshold = answers.thresholdKnown == null ? null : answers.thresholdKnown && answers.thresholdPaceSeconds ? formatDuration(answers.thresholdPaceSeconds) : t('I don’t know');
  const maxHr = answers.maxHrKnown && answers.maxHr ? `${answers.maxHr} ${t('per minute')}` : answers.maxHrKnown === false ? t('No') : null;
  const painNow = answers.painNow ? [labelOf(PAIN_NOW_OPTIONS, answers.painNow), answers.painNow !== 'none' ? text(answers.painText) : null].filter(Boolean).join(' · ') : null;

  const sections: { title: string; rows: (Row | null)[] }[] = [
    {
      title: INTAKE_SCREENS[0].title,
      rows: [
        { label: t('City'), value: text(answers.city) },
        { label: t('Occupation'), value: text(answers.occupation) },
        { label: t('Height (cm)'), value: answers.heightCm ?? null },
        { label: t('Weight (kg)'), value: answers.weightKg ?? null },
        { label: t('Birth year and sex'), value: birthSex },
        { label: t('How many hours do you sleep a night, on average?'), value: labelOf(SLEEP_OPTIONS, answers.sleepHours), flag: flagOf('sleep') },
      ],
    },
    {
      title: INTAKE_SCREENS[1].title,
      rows: [
        { label: t('How many hours a week can you give to sport?'), value: labelOf(SPORT_HOURS_OPTIONS, answers.weeklySportHours) },
        { label: t('Which days can you run? · you can pick several'), value: runDays },
        { label: t('Which day suits the long run?'), value: runDays ? longRunDay : null },
        { label: t('Preferred rest day · you can pick several'), value: restDays },
        { label: t('Do you have access to a gym?'), value: yesNo(answers.gymAccess) },
        { label: t('Other things that take time and energy'), value: text(answers.commitments) },
      ],
    },
    {
      title: INTAKE_SCREENS[2].title,
      rows: [
        { label: t('Sports you did'), value: sports },
        { label: t('How many years in your main sport?'), value: labelOf(SPORT_YEARS_OPTIONS, answers.mainSportYears) },
        { label: t('Did you run regularly in the past?'), value: yesNo(answers.ranBefore) },
        { label: t('Tell us briefly'), value: text(answers.runningBackground) },
      ],
    },
    {
      title: INTAKE_SCREENS[3].title,
      rows: [
        { label: t('Did you run in the last three months?'), value: yesNo(answers.ranLast3Months) },
        { label: t('When did you last run?'), value: labelOf(LAST_RAN_OPTIONS, answers.lastRan) },
        { label: t('How many runs a week?'), value: labelOf(RUNS_PER_WEEK_OPTIONS, answers.runsPerWeek) },
        { label: t('Km per week in the last month'), value: answers.weeklyKm ?? null },
        { label: t('Peak km in a week'), value: answers.peakWeeklyKm ?? null },
        { label: t('The longest run'), value: answers.longestRunKm != null ? `${answers.longestRunKm} ${t('km')}` : null },
        { label: t('How many weeks in a row did you run?'), value: labelOf(CONSECUTIVE_WEEKS_OPTIONS, answers.consecutiveWeeks) },
        { label: t('Your results'), value: results.length ? results.map((line) => <span key={line} className="block">{line}</span>) : null, flag: flagOf('old_result') },
        { label: t('Easy pace (per km)'), value: easyPace },
        { label: t('Threshold pace (per km)'), value: threshold, flag: flagOf('threshold_self') },
        { label: t('The max heart rate'), value: maxHr },
      ],
    },
    {
      title: INTAKE_SCREENS[4].title,
      rows: [
        { label: t('Is there pain or a limitation right now?'), value: painNow, flag: flagOf('pain') },
        {
          label: t('Were you ever injured doing sport?'),
          value: answers.injured == null
            ? null
            : [yesNo(answers.injured), labelOf(INJURY_SINCE_OPTIONS, answers.injurySince), (answers.injuryPoints ?? []).map(regionLabel).join(' · ')].filter(Boolean).join(' · '),
          flag: answers.injured ? flagOf('injury_recent') ?? flagOf('injury') ?? 'red' : undefined,
        },
        { label: t('What happened'), value: text(answers.injuryText) },
        { label: t('Do you do strength training?'), value: [yesNo(answers.strength), labelOf(STRENGTH_OPTIONS, answers.strengthFrequency)].filter(Boolean).join(' · ') || null },
        { label: t('What exactly'), value: text(answers.strengthText) },
        { label: t('When did you last replace your running shoes?'), value: labelOf(SHOES_OPTIONS, answers.shoesAge), flag: flagOf('shoes') },
      ],
    },
    {
      title: INTAKE_SCREENS[5].title,
      rows: [
        { label: t('What is your goal?'), value: goal },
        { label: t('Race name'), value: race || null },
        { label: t('Which result do you want to improve?'), value: improve },
        { label: t('Did you have difficulties in training or races? Mental ones too'), value: text(answers.difficulties) },
        { label: t('Anything else your coach should know?'), value: text(answers.notes) },
      ],
    },
  ];
  return sections
    .map((section) => ({ title: section.title, rows: section.rows.filter((row): row is Row => row != null && row.value != null && row.value !== '') }))
    .filter((section) => section.rows.length);
}

/** Coach's "היכרות" tab: the athlete's questionnaire, the flags, and a request to fill it again. */
export function AthleteIntakePanel({ athleteId, athleteName }: { athleteId: string; athleteName: string }) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    setLoad({ status: 'loading' });
    fetchAthleteIntake(athleteId)
      .then((data) => alive && setLoad({ status: 'ready', data }))
      .catch((error) => alive && setLoad({ status: 'error', message: toApiError(error).message }));
    return () => {
      alive = false;
    };
  }, [athleteId]);

  const requestUpdate = async () => {
    setSending(true);
    setNotice(null);
    try {
      const response = await requestAthleteIntakeUpdate(athleteId);
      setNotice({ tone: 'ok', text: t('A request was sent to {name}', { name: athleteName }) });
      setLoad((current) => (current.status === 'ready' ? { status: 'ready', data: { ...current.data, requestedAt: response.requestedAt } } : current));
    } catch (error) {
      setNotice({ tone: 'error', text: toApiError(error).message });
    } finally {
      setSending(false);
    }
  };

  if (load.status === 'loading') {
    return (
      <div className="flex min-h-32 items-center justify-center" data-testid="athlete-intake-loading">
        <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-g-muted" />
      </div>
    );
  }
  if (load.status === 'error') {
    return <GlassCard className="g-small text-missed" role="alert">{load.message}</GlassCard>;
  }

  const { data } = load;
  const submitted = data.status === 'submitted' && data.answers;
  const sections = submitted ? intakeSections(data.answers!, data.flags) : [];
  const warnings = sections.flatMap((section) => section.rows.filter((row) => row.flag));

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="athlete-intake-panel">
      <GlassCard as="section" className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
        <span className="g-intake-icon shrink-0" aria-hidden="true"><ClipboardList className="h-5 w-5" /></span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="g-h3 m-0">{t('Intake questionnaire')}</h2>
          <p className="g-small g-muted m-0" data-testid="athlete-intake-status">
            {submitted
              ? t('Filled in on {date}', { date: formatMonthDay(data.submittedAt!.slice(0, 10)) }) + (data.origin === 'sheet' ? ` · ${t('From the old form')}` : '')
              : t('{name} has not filled in the questionnaire yet.', { name: athleteName })}
            {data.requestedAt ? ` · ${t('Update requested on {date}', { date: formatMonthDay(data.requestedAt.slice(0, 10)) })}` : ''}
          </p>
        </div>
        <button type="button" className="g-btn g-btn-sm shrink-0" onClick={() => void requestUpdate()} disabled={sending} data-testid="athlete-intake-request">
          {sending ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Send aria-hidden="true" className="h-4 w-4" />}
          {submitted ? t('Ask for an update') : t('Ask to fill it in')}
        </button>
      </GlassCard>
      {notice ? (
        <p role="status" className={cn('g-small m-0', notice.tone === 'ok' ? 'text-actual' : 'text-missed')} data-testid="athlete-intake-notice">{notice.text}</p>
      ) : null}

      {warnings.length ? (
        <GlassCard as="section" className="flex min-w-0 flex-col gap-1.5" data-testid="athlete-intake-flags">
          {warnings.map((row) => (
            <p key={row.label} className={cn('g-small m-0 inline-flex items-start gap-1.5', row.flag === 'red' ? 'text-missed' : 'text-partial')}>
              <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 break-words"><span className="font-semibold">{row.label}</span> {row.value}</span>
            </p>
          ))}
        </GlassCard>
      ) : null}

      {data.applied.length && submitted ? (
        <p className="g-small g-muted m-0" data-testid="athlete-intake-applied">
          {t('Filled on the profile: {fields}', { fields: data.applied.map((key) => t(APPLIED_LABEL[key] ?? key)).join(' · ') })}
        </p>
      ) : null}

      {sections.length ? (
        <div className="grid min-w-0 gap-3 lg:grid-cols-3">
          {sections.map((section) => (
            <GlassCard as="section" key={section.title} className="flex min-w-0 flex-col gap-2">
              <h3 className="g-label m-0">{t(section.title)}</h3>
              <dl className="m-0 flex min-w-0 flex-col gap-2">
                {section.rows.map((row) => (
                  <div key={row.label} className="flex min-w-0 flex-col">
                    <dt className="g-small g-muted">{row.label}</dt>
                    <dd className={cn('g-body m-0 whitespace-pre-wrap break-words', row.flag === 'red' && 'text-missed', row.flag === 'gold' && 'text-partial')}>{row.value}</dd>
                  </div>
                ))}
              </dl>
            </GlassCard>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const APPLIED_LABEL: Record<string, string> = {
  city: 'City',
  occupation: 'Occupation',
  weekly_km: 'Km per week in the last month',
  notes: 'Notes',
  records: 'Results',
  rest_days: 'Rest days',
  long_run_day: 'Long run day',
  gender: 'Gender',
  goal: 'Goal',
};
