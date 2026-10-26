import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { AuthBrand } from '../../components/auth/AuthBrand';
import { PageBackNavigation } from '../../components/PageBackNavigation';
import { useSession } from '../../session-provider';
import { getLang, t } from '../../i18n/i18n.ts';

// Shared frame for the public legal pages (/terms, /privacy). They open signed in or signed out,
// outside the app shell, so the frame brings its own brand row and a way back.

export const LEGAL_LAST_UPDATED = '26 Oct 2026';
export const LEGAL_CONTACT_EMAIL = 'privacy@coachofir.com';

export type LegalSection = {
  title: string;
  paragraphs?: string[];
  bullets?: string[];
};

/** The contact address as plain text the reader can select and copy. */
export function LegalContactEmail() {
  return <span dir="ltr" className="select-all break-all font-semibold text-g-text">{LEGAL_CONTACT_EMAIL}</span>;
}

/**
 * Switches only this page's language: a full load of the same page with ?lang=, which is not saved
 * as the visitor's app language. Labelled in the language it switches to.
 */
function LegalLanguageSwitch({ pathname }: { pathname: string }) {
  const other = getLang() === 'he' ? 'en' : 'he';
  return (
    <a href={`${pathname}?lang=${other}`} lang={other} className="g-btn shrink-0 no-underline" style={{ minHeight: 44 }}>
      {other === 'he' ? 'עברית' : 'English'}
    </a>
  );
}

type LegalPageProps = {
  title: string;
  intro: string;
  sections: LegalSection[];
  /** Extra content after the sections, e.g. the contact block. */
  footer?: ReactNode;
};

export function LegalPage({ title, intro, sections, footer }: LegalPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { authenticated } = useSession();
  // 'default' is the first entry of this tab (opened from a link or typed in): nothing to go back to.
  const canGoBack = location.key !== 'default';
  const fallback = authenticated ? { to: '/me', label: t('You') } : { to: '/login', label: t('Sign in') };

  return (
    <div className="app-screen flex flex-col text-g-text">
      {/* The app draws under the iPhone status bar (viewport-fit=cover), so the frame starts below it. */}
      <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-6 px-4 pb-10 pt-[calc(24px+env(safe-area-inset-top))] sm:px-6 lg:pt-10">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <AuthBrand />
          <LegalLanguageSwitch pathname={location.pathname} />
        </div>

        <main className="flex min-w-0 flex-col gap-5">
          {/* The same back control as every other screen, in the same place: above the title. */}
          <PageBackNavigation
            fallback={fallback}
            className="self-start"
            onBack={() => (canGoBack ? navigate(-1) : navigate(fallback.to))}
          />
          <p className="g-sub m-0 text-sm">
            {t('Last updated {date}', { date: LEGAL_LAST_UPDATED })}
          </p>

          <article className="g-solid g-card g-pad-lg flex min-w-0 flex-col gap-6" aria-labelledby="legal-title">
            <header className="flex min-w-0 flex-col gap-2">
              <h1 id="legal-title" className="g-h1 m-0 break-words">{title}</h1>
              <p className="g-sub m-0 leading-relaxed">{intro}</p>
            </header>

            {sections.map((section) => (
              <section key={section.title} className="flex min-w-0 flex-col gap-2">
                <h2 className="g-h3 m-0">{t(section.title)}</h2>
                {section.paragraphs?.map((paragraph) => (
                  <p key={paragraph} className="m-0 text-[15px] leading-relaxed text-g-text-2">{t(paragraph)}</p>
                ))}
                {section.bullets?.length ? (
                  <ul className="m-0 flex list-disc flex-col gap-1.5 ps-5 text-[15px] leading-relaxed text-g-text-2">
                    {section.bullets.map((bullet) => <li key={bullet}>{t(bullet)}</li>)}
                  </ul>
                ) : null}
              </section>
            ))}

            {footer}
          </article>

          <nav aria-label={t('Legal')} className="flex flex-wrap items-center justify-center gap-x-4 text-sm">
            <Link to="/terms" className="g-link inline-flex min-h-11 items-center">{t('Terms of Service')}</Link>
            <Link to="/privacy" className="g-link inline-flex min-h-11 items-center">{t('Privacy Policy')}</Link>
          </nav>
        </main>
      </div>
    </div>
  );
}
