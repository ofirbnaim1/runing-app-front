import { useState } from 'react';
import { Link } from 'react-router';
import { ClubMark } from '../components/brand/ClubMark';
import { AuthFooterLinks } from '../components/auth/AuthFooterLinks';
import { useAppName } from '../useAppName';
import { buildCoachJoinMailto, CONTACT_EMAIL } from '../copy/contact';
import { t } from '../i18n/i18n.ts';
import { LanguageToggle } from '../i18n/LanguageToggle';

/** Landing page for signed-out visitors: the club, one line, one way in. Linked from the Login logo. */
export function Welcome() {
  const name = useAppName();
  const [showJoin, setShowJoin] = useState(false);
  const mailto = buildCoachJoinMailto(CONTACT_EMAIL);

  return (
    <div className="app-screen flex flex-col text-g-text">
      <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-6 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-[max(env(safe-area-inset-top),16px)] sm:px-6 lg:pt-10">
        <header className="flex justify-end">
          <LanguageToggle />
        </header>

        <main className="flex min-w-0 flex-1 flex-col items-center justify-center gap-6 text-center" aria-labelledby="welcome-title">
          <span className="w-20 shrink-0" aria-hidden="true"><ClubMark /></span>
          <div className="flex min-w-0 flex-col gap-2">
            <h1 id="welcome-title" className="m-0 text-[34px] font-normal leading-[1.1] tracking-[-0.02em] [text-wrap:balance] sm:text-[42px]">
              {t('Welcome to the club')}
            </h1>
            <p className="g-sub m-0 text-[16px]">
              <bdi>{name}</bdi> · {t('your training, in one place')}
            </p>
          </div>
          <Link to="/login" className="g-btn g-btn-accent g-btn-block h-[52px] max-w-[360px] text-[15px]">{t('Sign in')}</Link>
          {showJoin ? (
            <section id="welcome-coach-join" className="g-solid g-card g-pad-md flex w-full max-w-[360px] min-w-0 flex-col gap-2 text-start" aria-labelledby="welcome-coach-join-title">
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
        </main>

        <AuthFooterLinks
          extra={[
            <button
              key="coach"
              type="button"
              className="g-link inline-flex min-h-11 cursor-pointer items-center border-0 bg-transparent p-0"
              onClick={() => setShowJoin((shown) => !shown)}
              aria-expanded={showJoin}
              aria-controls="welcome-coach-join"
            >
              {t('Coaches? How to join')}
            </button>,
          ]}
        />
      </div>
    </div>
  );
}
