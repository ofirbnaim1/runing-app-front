import { useCallback, useState, type ReactNode } from 'react';
import { Activity, Bell, CalendarCheck, Check, ClipboardList, Loader2, Watch } from 'lucide-react';
import { GlassCard } from '../glass';
import { ClubBrand } from '../brand/ClubBrand';
import { BoardToast, type BoardToastState } from '../coach-board/BoardToast';
import { t } from '../../i18n/i18n.ts';

export type IntakeFinishProps = {
  /** Kept for the callers; the club has one coach, so the copy speaks as "me" and needs no name. */
  coachName?: string;
  weekSent: boolean;
  /** Kept for the callers: the three steps are the same in the first run and from the Home card. */
  firstRun?: boolean;
  onHome: () => void;
  busy?: boolean;
};

type Step = { done: boolean; icon: ReactNode; title: string; text: string; testId: string };

/**
 * "What happens now": the last screen after the questionnaire, the same in the first run and from the Home card.
 * Up to four steps (week, notification, watch, the run comes back), no date for the first week (the coach decides when) and no claim about past runs (the new Garmin
 * app brings no history): only what is true for everyone.
 */
export function IntakeFinish({ weekSent, onHome, busy = false }: IntakeFinishProps) {
  // The questionnaire was just sent: a short toast says so, and hides itself.
  const [toast, setToast] = useState<BoardToastState | null>(() => ({ id: 1, message: t('The questionnaire was sent'), tone: 'success' }));
  const dismissToast = useCallback(() => setToast(null), []);
  const steps: Step[] = [
    weekSent
      ? { done: true, icon: <CalendarCheck />, title: t('Your first week is ready'), text: t('It is waiting for you on the Home page'), testId: 'intake-finish-week' }
      : { done: false, icon: <ClipboardList />, title: t('Your coach builds your first week'), text: t('From your answers and your goal'), testId: 'intake-finish-week' },
    ...(weekSent ? [] : [{ done: false, icon: <Bell />, title: t('A notification when it is ready'), text: t('The workouts show on the Home page'), testId: 'intake-finish-notify' }]),
    // No watch brand in the copy: more watches than Garmin are coming (owner, 2026-11-23).
    { done: false, icon: <Watch />, title: t('The workouts go to your watch'), text: t('Every workout shows on your watch automatically, you only start it'), testId: 'intake-finish-watch' },
    // The loop closes: the run comes back and is compared with the plan (owner, 2026-11-23).
    { done: false, icon: <Activity />, title: t('You run, and I see every run'), text: t('The run comes back from the watch and I compare it with the plan'), testId: 'intake-finish-run' },
  ];

  return (
    <GlassCard as="section" padding="lg" className="g-intake-finish flex w-full max-w-[720px] min-w-0 flex-col gap-6" aria-labelledby="intake-finish-title" data-testid="intake-finish">
      <ClubBrand />
      <div className="flex min-w-0 flex-col items-center gap-3 text-center">
        <span className="g-intake-finish-badge" data-pop="true" aria-hidden="true"><Check /></span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 id="intake-finish-title" className="g-h2 m-0">{t('Thank you, that is all')}</h2>
          <p className="t-body m-0 text-g-text-2">{t('From here your coach takes it on. This is what comes next:')}</p>
        </div>
      </div>
      <ol className="g-intake-timeline m-0 list-none p-0">
        {steps.map((step) => (
          <li key={step.testId} className="g-intake-timeline-row" data-done={step.done ? 'true' : undefined} data-testid={step.testId}>
            <span className="g-intake-step" data-done={step.done ? 'true' : undefined} aria-hidden="true">{step.icon}</span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="t-body font-semibold text-g-text">{step.title}</span>
              <span className="t-small g-muted">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>
      <button type="button" className="g-btn g-btn-accent min-h-12 self-stretch" disabled={busy} onClick={onHome} data-testid="intake-finish-home">
        {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
        {t('To the Home page')}
      </button>
      <BoardToast toast={toast} onDismiss={dismissToast} />
    </GlassCard>
  );
}
