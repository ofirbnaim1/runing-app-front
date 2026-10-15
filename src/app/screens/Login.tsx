import { useState } from 'react';
import { BarChart3, ClipboardCheck, Loader2, TrendingUp } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { resolvePostLoginTarget } from '../navigation/postLoginRedirect';
import { AuthBrand, AuthHeadline } from '../components/auth/AuthBrand';
import { GlassPasswordInput } from '../components/auth/GlassPasswordInput';
import { hasCoachWorkspace, shouldUseOwnerDashboardAsDefault, useSession } from '../session-provider';
import { toApiError } from '../api/client';
import { isRejectedLogin, LOGIN_FAILED_MESSAGE, loginThrottledMessage } from '../utils/loginFailure';
import { APP_NAME } from '../brand';

// Self-service reset is disabled on the server until an emailed reset link exists.
export const PASSWORD_RESET_HELP_MESSAGE = 'Ask your coach to reset your password. Coaches can ask their club owner.';

const FEATURES = [
  { title: 'Compare workouts', body: 'Side by side, by distance, time or lap.', icon: BarChart3, color: 'var(--g-actual)', chip: 'Compare' },
  { title: 'Planned vs actual', body: 'Every step checked against its target.', icon: ClipboardCheck, color: 'var(--g-planned)', chip: 'Planned vs actual' },
  { title: 'Track progress', body: 'Weekly volume, zones and compliance.', icon: TrendingUp, color: 'var(--g-partial)', chip: 'Progress' },
] as const;

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showResetHelp, setShowResetHelp] = useState(false);
  const navigate = useNavigate();
  const { login } = useSession();
  const location = useLocation();

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;

    setIsLoading(true);
    setError('');

    try {
      const auth = await login(email, password);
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
      setError(loginThrottledMessage(err) ?? (isRejectedLogin(err) ? LOGIN_FAILED_MESSAGE : toApiError(err).message));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-screen flex flex-col text-g-text">
      <div className="mx-auto flex w-full max-w-[1250px] flex-1 flex-col gap-8 px-4 pb-6 pt-8 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:items-center lg:gap-16 lg:px-12 lg:py-12">
        {/* Hero */}
        <section className="flex min-w-0 flex-col gap-6 lg:gap-9" aria-label={`About ${APP_NAME}`}>
          <AuthBrand />
          <AuthHeadline className="text-[36px] sm:text-[44px] lg:text-[64px]" />
          <p className="g-sub m-0 hidden max-w-[520px] text-[17px] leading-relaxed lg:block">
            Coaches build and assign structured workouts. Athletes run them, Garmin syncs the result, and {APP_NAME}
            shows planned against actual, step by step.
          </p>
          <ul className="m-0 hidden list-none grid-cols-3 gap-4 p-0 lg:grid">
            {FEATURES.map(({ title, body, icon: Icon, color }) => (
              <li key={title} className="g-glass g-card g-pad-md flex min-w-0 flex-col gap-2.5">
                <Icon className="h-4 w-4" style={{ color }} aria-hidden="true" />
                <span className="g-h3">{title}</span>
                <span className="g-small g-muted">{body}</span>
              </li>
            ))}
          </ul>
          <ul className="g-chips m-0 list-none p-0 lg:hidden" aria-label={`What ${APP_NAME} does`}>
            {FEATURES.map(({ chip, color }) => (
              <li key={chip} className="g-chip g-chip-sm shrink-0 cursor-default">
                <span className="g-dot" style={{ background: color }} aria-hidden="true" />
                {chip}
              </li>
            ))}
          </ul>
        </section>

        {/* Sign-in card */}
        <section
          className="g-solid g-card g-pad-lg mt-auto flex w-full min-w-0 flex-col gap-5 lg:mt-0"
          aria-labelledby="login-title"
        >
          <div className="flex flex-col gap-1">
            <h1 id="login-title" className="g-h1">Welcome back</h1>
            <p className="g-sub m-0 text-sm">Sign in to your club account</p>
          </div>

          <form onSubmit={handleContinue} className="flex flex-col gap-4">
            <div className="g-field">
              <label htmlFor="login-email">Email</label>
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
              <label htmlFor="login-password">Password</label>
              <GlassPasswordInput
                id="login-password"
                name="password"
                autoComplete="current-password"
                placeholder="Enter your password"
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
                Forgot password?
              </button>
            </div>

            {showResetHelp ? (
              <p id="login-reset-help" className="g-hint m-0 text-g-text-2" role="status">
                {PASSWORD_RESET_HELP_MESSAGE}
              </p>
            ) : null}

            {error ? (
              <p
                id="login-error"
                role="alert"
                className="m-0 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5 text-sm text-[var(--g-negative)]"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={isLoading || !email || !password}
              className="g-btn g-btn-accent g-btn-block h-[52px] text-[15px]"
            >
              {isLoading ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  Signing in...
                </>
              ) : (
                'Sign in'
              )}
            </button>
          </form>

          <p className="g-hint m-0">Accounts are created by your club&apos;s coach or owner. Ask them for an invite.</p>
          <p className="g-hint m-0 flex flex-wrap gap-x-4"><Link to="/terms" className="g-link inline-flex min-h-11 items-center">Terms of Service</Link><Link to="/privacy" className="g-link inline-flex min-h-11 items-center">Privacy Policy</Link></p>
        </section>
      </div>
    </div>
  );
}
