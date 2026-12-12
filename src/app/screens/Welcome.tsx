import { Link } from 'react-router';
import { ClubMark } from '../components/brand/ClubMark';
import { AuthFooterLinks } from '../components/auth/AuthFooterLinks';
import { useAppName } from '../useAppName';
import { t } from '../i18n/i18n.ts';
import { LanguageToggle } from '../i18n/LanguageToggle';
import { FitOneLine } from '../components/brand/FitOneLine';
import { isSealDevice } from '../components/brand/sealAudience';
import { InstallAppPrompt } from '../components/InstallAppPrompt';

/** Landing page for signed-out visitors: the club mark, a welcome, the club name and one way in. Linked from the Login logo. */
export function Welcome() {
  const name = useAppName();

  // Tried on the owner's devices first (sealAudience.ts): the top starts under the status bar (pt-safe) and the
  // installed phone app is not cut short. Everyone else keeps the layout they had.
  const ownerFirst = isSealDevice();

  return (
    <div className={`app-screen flex flex-col text-g-text${ownerFirst ? ' app-screen--still pt-safe' : ''}`}>
      <div className={`mx-auto flex w-full max-w-[560px] flex-1 flex-col gap-6 px-4 pb-[max(env(safe-area-inset-bottom),16px)] ${ownerFirst ? '' : 'pt-[max(env(safe-area-inset-top),16px)] '}sm:px-6 lg:pt-10`}>
        <header className="flex justify-end">
          <LanguageToggle />
        </header>

        <main className="flex min-w-0 flex-1 flex-col items-center justify-center gap-6 text-center" aria-labelledby="welcome-title">
          <span className="w-20 shrink-0" aria-hidden="true"><ClubMark /></span>
          <div className="flex w-full min-w-0 flex-col gap-2">
            <h1 id="welcome-title" className="m-0 text-[34px] font-normal leading-[1.1] tracking-[-0.02em] [text-wrap:balance] sm:text-[42px]">
              {t('Welcome to the club')}
            </h1>
            <FitOneLine className="g-sub text-[17px] font-semibold"><bdi>{name}</bdi></FitOneLine>
          </div>
          <Link to="/login" className="g-btn g-btn-accent g-btn-block h-[52px] max-w-[360px] text-[15px]">{t('Sign in')}</Link>
        </main>

        {ownerFirst ? <InstallAppPrompt inline /> : null}
        <AuthFooterLinks />
      </div>
    </div>
  );
}
