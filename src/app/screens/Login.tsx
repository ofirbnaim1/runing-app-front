import { useRef, useState } from 'react';
import { BarChart3, ClipboardCheck, Loader2, TrendingUp } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { resolvePostLoginTarget } from '../navigation/postLoginRedirect';
import { AuthBrand, AuthHeadline } from '../components/auth/AuthBrand';
import { GlassPasswordInput } from '../components/auth/GlassPasswordInput';
import { hasCoachWorkspace, shouldUseOwnerDashboardAsDefault, useSession } from '../session-provider';
import { toApiError } from '../api/client';
import { isRejectedLogin, LOGIN_FAILED_MESSAGE, loginThrottledMessage } from '../utils/loginFailure';
import { appName } from '../brand';
import { findLoginProblem, readLoginCredentials } from '../utils/loginForm';
import { t, tk } from '../i18n/i18n.ts';
import { GlassCard } from '../components/glass';
import { LanguageToggle } from '../i18n/LanguageToggle';
import { SavedAccountsList } from '../components/me/SavedAccountsList';
import { listSavedAccounts } from '../saved-accounts';

// Self-service reset is disabled on the server until an emailed reset link exists.
export const PASSWORD_RESET_HELP_MESSAGE = tk('Ask your coach to reset your password. Coaches can ask their club owner.');

const FEATURES = [
  { title: tk('Compare workouts'), body: tk('Side by side, by distance, duration or lap.'), icon: BarChart3, color: 'var(--g-actual)' },
  { title: tk('Planned vs actual'), body: tk('Every step checked against its target.'), icon: ClipboardCheck, color: 'var(--g-planned)' },
  { title: tk('Track progress'), body: tk('Weekly volume, zones and compliance.'), icon: TrendingUp, color: 'var(--g-partial)' },
] as const;

export function Login() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(() => searchParams.get('email')?.trim() ?? '');
  const [savedAccounts] = useState(() => listSavedAccounts());
  const passwordRef = useRef<HTMLInputElement | null>(null);
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showResetHelp, setShowResetHelp] = useState(false);
  const navigate = useNavigate();
  const { login, switchAccount } = useSession();
  const location = useLocation();

  const handleContinue = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isLoading) return;
    // Autofill may fill the fields without a change event, so read what the form holds.
    const form = e.currentTarget;
    const credentials = readLoginCredentials(new FormData(form), { email, password });
    setEmail(credentials.email);
    setPassword(credentials.password);

    const problem = findLoginProblem(credentials);
    if (problem) {
      setError(problem.message);
      const field = form.elements.namedItem(problem.field);
      if (field instanceof HTMLElement) field.focus();
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const auth = await login(credentials.email, credentials.password);
      const role = (auth.role || '').trim().toLowerCase();
      const nextTarget = shouldUseOwnerDashboardAsDefault(auth)
        ? '/owner'
        : role === 'athlete'
          ? '/'
          : hasCoachWorkspace(auth)
            ? '/planning'
            : '/';
      navigate(resolvePostLoginTarget(location.state, nextTarget), { replace: true });
    } catch (err) {
      setError(loginThrottledMessage(err) ?? (isRejectedLogin(err) ? t(LOGIN_FAILED_MESSAGE) : toApiError(err).message));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-screen flex flex-col text-g-text">
      <div className="mx-auto flex w-full max-w-[1250px] flex-1 flex-col gap-5 px-4 pb-6 pt-6 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-center lg:gap-16 lg:px-12 lg:py-12">
        {/* Phones: a small brand row, then the form, so the form is above the fold at 360px. */}
        <div className="flex items-center justify-between gap-3 lg:hidden">
          <AuthBrand to="/welcome" />
          <LanguageToggle />
        </div>
        <div className="hidden justify-end lg:col-span-2 lg:flex">
          <LanguageToggle />
        </div>

        {/* Hero: desktop only */}
        <section className="hidden min-w-0 flex-col gap-9 lg:flex" aria-label={t('About {app}', { app: appName() })}>
          <AuthBrand to="/welcome" className="self-start" />
          <AuthHeadline className="text-[64px]" />
          <p className="g-sub m-0 max-w-[520px] text-[17px] leading-relaxed">
            {t('Coaches build and assign structured workouts. Athletes run them, Garmin syncs the result, and {app} shows planned against actual, step by step.', { app: appName() })}
          </p>
          <ul className="m-0 grid list-none grid-cols-3 gap-4 p-0">
            {FEATURES.map(({ title, body, icon: Icon, color }) => (
              <li key={title} className="g-glass g-card g-pad-md flex min-w-0 flex-col gap-2.5">
                <Icon className="h-4 w-4" style={{ color }} aria-hidden="true" />
                <span className="g-h3">{t(title)}</span>
                <span className="g-small g-muted">{t(body)}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Sign-in card */}
        <GlassCard
          as="section"
          padding="lg"
          className="flex w-full min-w-0 flex-col gap-5"
          aria-labelledby="login-title"
        >
          <div className="flex flex-col gap-1">
            <h1 id="login-title" className="g-h1">{t('Welcome back')}</h1>
            <p className="g-sub t-small m-0">{t('Sign in to your club account')}</p>
          </div>

          {savedAccounts.length > 0 ? (
            <section className="flex min-w-0 flex-col gap-2" aria-labelledby="login-saved-title">
              <span id="login-saved-title" className="g-label">{t('Continue as')}</span>
              <SavedAccountsList
                accounts={savedAccounts}
                onPick={(account) => {
                  if (switchAccount(account.email)) return;
                  setEmail(account.email);
                  passwordRef.current?.focus();
                }}
              />
            </section>
          ) : null}

          <form onSubmit={handleContinue} className="flex flex-col gap-4" noValidate>
            <div className="g-field">
              <label htmlFor="login-email">{t('Email')}</label>
              <input
                id="login-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'login-error' : undefined}
                required
              />
            </div>

            <div className="g-field">
              <label htmlFor="login-password">{t('Password')}</label>
              <GlassPasswordInput
                ref={passwordRef}
                id="login-password"
                name="password"
                autoComplete="current-password"
                placeholder={t('Enter your password')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'login-error' : undefined}
                required
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowResetHelp((shown) => !shown)}
                aria-expanded={showResetHelp}
                aria-controls="login-reset-help"
                className="g-link min-h-11 cursor-pointer border-0 bg-transparent px-1"
              >
                {t('Forgot password?')}
              </button>
            </div>

            {showResetHelp ? (
              <p id="login-reset-help" className="g-hint m-0 text-g-text-2" role="status">
                {t(PASSWORD_RESET_HELP_MESSAGE)}
              </p>
            ) : null}

            {error ? (
              <p
                id="login-error"
                role="alert"
                className="t-small m-0 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5 text-[var(--g-negative)]"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={isLoading}
              aria-busy={isLoading || undefined}
              className="g-btn g-btn-accent g-btn-block h-[52px] t-lead"
            >
              {isLoading ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  {t('Signing in...')}
                </>
              ) : (
                t('Sign in')
              )}
            </button>
          </form>

          <p className="g-small g-muted m-0">{t("Accounts are created by your club's coach or owner. Ask them for an invite.")}</p>
          <p className="g-small m-0 flex flex-wrap gap-x-4"><Link to="/terms" className="g-link inline-flex min-h-11 items-center">{t('Terms of Service')}</Link><Link to="/privacy" className="g-link inline-flex min-h-11 items-center">{t('Privacy Policy')}</Link></p>
        </GlassCard>
      </div>
    </div>
  );
}
