import { useState } from 'react';
import { CalendarCheck2, ChartColumn, RefreshCw, Watch } from 'lucide-react';
import { Link } from 'react-router';
import { AuthBrand } from '../components/auth/AuthBrand';
import { appName } from '../brand';
import { buildCoachJoinMailto, CONTACT_EMAIL } from '../copy/contact';
import { t, tk } from '../i18n/i18n.ts';
import { LanguageToggle } from '../i18n/LanguageToggle';

const STEPS = [
  {
    title: tk('Your coach plans'),
    body: tk('Workouts with steps and targets, scheduled on your calendar.'),
    icon: CalendarCheck2,
    color: 'var(--g-planned)',
  },
  {
    title: tk('Garmin syncs'),
    body: tk('The workout goes to your watch, and your run comes back on its own.'),
    icon: RefreshCw,
    color: 'var(--g-sync)',
  },
  {
    title: tk('You compare'),
    body: tk('Every step of the run next to its target, so you both see what happened.'),
    icon: ChartColumn,
    color: 'var(--g-actual)',
  },
] as const;

// Planned (outlined) and actual (filled) bars for one interval session. Heights stand for speed.
const ILLUSTRATION_STEPS = [
  { planned: 44, actual: 46 },
  { planned: 96, actual: 92 },
  { planned: 30, actual: 32 },
  { planned: 96, actual: 98 },
  { planned: 30, actual: 28 },
  { planned: 96, actual: 84 },
  { planned: 44, actual: 42 },
] as const;

function PlannedVsActualIllustration() {
  const baseline = 128;
  const width = 30;
  const gap = 14;
  return (
    <figure className="g-glass g-card g-pad-md m-0 flex min-w-0 flex-col gap-3">
      <svg
        viewBox="0 0 316 140"
        className="h-auto w-full"
        role="img"
        aria-label={t("Example run: each step's planned bar next to the actual bar, almost all on target")}
      >
        <line x1="0" x2="316" y1={baseline + 0.5} y2={baseline + 0.5} stroke="var(--g-hair-strong)" />
        {ILLUSTRATION_STEPS.map((step, index) => {
          const x = 8 + index * (width + gap);
          return (
            <g key={x}>
              <rect
                x={x}
                y={baseline - step.planned}
                width={width}
                height={step.planned}
                rx="6"
                fill="none"
                stroke="var(--g-planned)"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
              <rect
                x={x + 7}
                y={baseline - step.actual}
                width={width - 14}
                height={step.actual}
                rx="4"
                fill="var(--g-actual)"
                opacity="0.9"
              />
            </g>
          );
        })}
      </svg>
      <figcaption className="g-small g-muted flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-[3px] border-2 border-dashed" style={{ borderColor: 'var(--g-planned)' }} aria-hidden="true" />
          {t('Planned')}
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-3 w-3 rounded-[3px]" style={{ background: 'var(--g-actual)' }} aria-hidden="true" />
          {t('Actual')}
        </span>
      </figcaption>
    </figure>
  );
}

/** Landing page for signed-out visitors. Linked from the Login logo; "/" still goes to sign-in. */
export function Welcome() {
  const [showJoin, setShowJoin] = useState(false);
  const mailto = buildCoachJoinMailto(CONTACT_EMAIL);

  return (
    <div className="app-screen flex flex-col text-g-text">
      <div className="mx-auto flex w-full max-w-[1100px] flex-1 flex-col gap-8 px-4 pb-10 pt-6 sm:px-6 lg:px-12 lg:pt-10">
        <header className="flex items-center justify-between gap-3">
          <AuthBrand />
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <Link to="/login" className="g-link inline-flex min-h-11 items-center px-1">{t('Sign in')}</Link>
          </div>
        </header>

        <main className="flex min-w-0 flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:items-center lg:gap-14">
          <section className="flex min-w-0 flex-col gap-5" aria-labelledby="welcome-title">
            <h1 id="welcome-title" className="m-0 text-[34px] font-normal leading-[1.05] tracking-[-0.03em] sm:text-[44px] lg:text-[56px]">
              {t('See every run next to the workout your coach planned.')}
            </h1>
            <p className="g-sub m-0 max-w-[520px] text-[16px] leading-relaxed">
              {t("{app} puts your coach's plan and your Garmin run side by side, step by step.", { app: appName() })}
            </p>
            <p className="g-chip g-chip-sm m-0 self-start cursor-default">
              <Watch className="h-4 w-4" aria-hidden="true" />
              {t('Works with Garmin')}
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Link to="/login" className="g-btn g-btn-accent h-[52px] px-6 text-[15px]">{t('Sign in')}</Link>
              <button
                type="button"
                className="g-btn h-[52px] px-6 text-[15px]"
                onClick={() => setShowJoin((shown) => !shown)}
                aria-expanded={showJoin}
                aria-controls="welcome-coach-join"
              >
                {t("I'm a coach, how do I join?")}
              </button>
            </div>
            {showJoin ? (
              <section id="welcome-coach-join" className="g-solid g-card g-pad-md flex min-w-0 flex-col gap-2" aria-labelledby="welcome-coach-join-title">
                <h2 id="welcome-coach-join-title" className="g-h3 m-0">{t('Coaches join by invite')}</h2>
                {mailto ? (
                  <>
                    <p className="g-sub m-0 text-sm">
                      {t("Email us your name and your club. We'll set up your club and send you your sign-in details.")}
                    </p>
                    <a href={mailto} className="g-link min-h-11 select-all self-start break-all py-2 text-[15px]">
                      {CONTACT_EMAIL}
                    </a>
                  </>
                ) : (
                  <p className="g-sub m-0 text-sm">
                    {t("Ask the owner of your club to add you as a coach. You'll then get your sign-in details.")}
                  </p>
                )}
              </section>
            ) : null}
          </section>

          <PlannedVsActualIllustration />
        </main>

        <section aria-labelledby="welcome-how-title" className="flex min-w-0 flex-col gap-3">
          <h2 id="welcome-how-title" className="g-label m-0">{t('How it works')}</h2>
          <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
            {STEPS.map(({ title, body, icon: Icon, color }, index) => (
              <li key={title} className="g-glass g-card g-pad-md flex min-w-0 flex-col gap-2">
                <span className="flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0" style={{ color }} aria-hidden="true" />
                  <span className="g-small g-muted">{t('Step {number}', { number: index + 1 })}</span>
                </span>
                <span className="g-h3">{t(title)}</span>
                <span className="g-small g-muted">{t(body)}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
