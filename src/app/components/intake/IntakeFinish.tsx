import { Check, Loader2 } from 'lucide-react';
import { GlassCard } from '../glass';
import { ClubBrand } from '../brand/ClubBrand';
import { t } from '../../i18n/i18n.ts';
import { formatShortDay, formatWeekdayName } from '../../utils/athleteWeek';

export type IntakeFinishProps = {
  coachName: string;
  firstWeekBy: string;
  weekSent: boolean;
  /** First run: the Garmin and watch lines belong to the whole path, not only to the questionnaire. */
  firstRun: boolean;
  onHome: () => void;
  busy?: boolean;
};

/** "What happens now": the last screen after the questionnaire, the same in the first run and from the Home card. */
export function IntakeFinish({ coachName, firstWeekBy, weekSent, firstRun, onHome, busy = false }: IntakeFinishProps) {
  const coach = coachName.trim();
  const when = firstWeekBy ? `${formatWeekdayName(firstWeekBy)}, ${formatShortDay(firstWeekBy)}` : '';
  const steps: { done: boolean; text: string; testId: string }[] = [
    { done: true, text: coach ? t('The questionnaire was sent to {coach}', { coach }) : t('The questionnaire was sent to your coach'), testId: 'intake-finish-sent' },
    ...(firstRun ? [{ done: true, text: t('Your runs from Garmin are already syncing'), testId: 'intake-finish-garmin' }] : []),
    {
      done: weekSent,
      text: weekSent ? t('Your first week is waiting for you') : when ? t('Your first week arrives by {when}, with a notification', { when }) : t('Your first week arrives soon, with a notification'),
      testId: 'intake-finish-week',
    },
    ...(firstRun ? [{ done: false, text: t('The workouts also appear on your watch'), testId: 'intake-finish-watch' }] : []),
  ];

  return (
    <GlassCard as="section" padding="lg" className="flex w-full max-w-[720px] min-w-0 flex-col gap-5" aria-labelledby="intake-finish-title" data-testid="intake-finish">
      {firstRun ? <ClubBrand hero /> : null}
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id="intake-finish-title" className="g-h2 m-0">{t('What happens now')}</h2>
        <p className="t-body m-0 text-g-text-2">{t('It is all with your coach now. This is how it goes on:')}</p>
      </div>
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {steps.map((step, index) => (
          <li key={step.testId} className="flex min-w-0 items-center gap-3" data-testid={step.testId}>
            <span className="g-intake-step" data-done={step.done ? 'true' : undefined} aria-hidden="true">
              {step.done ? <Check /> : <span className="g-num">{index + 1}</span>}
            </span>
            <span className="t-body min-w-0 text-g-text">{step.text}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="g-btn g-btn-accent min-h-12 self-stretch sm:self-start" disabled={busy} onClick={onHome} data-testid="intake-finish-home">
        {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
        {t('To the Home page')}
      </button>
    </GlassCard>
  );
}
