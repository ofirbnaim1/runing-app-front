import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { AuthBrand } from '../components/auth/AuthBrand';
import { GlassPasswordInput } from '../components/auth/GlassPasswordInput';
import { GlassCard } from '../components/glass';
import { resetPasswordWithLink } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { t } from '../i18n/i18n.ts';
import { LanguageToggle } from '../i18n/LanguageToggle';
import { PASSWORD_MIN_LENGTH, validateNewPassword } from '../utils/passwordPolicy';
import {
  isInvalidLinkMessage,
  passwordLinkThrottledMessage,
  readResetLinkParams,
  RESET_LINK_INVALID_MESSAGE,
  RESET_PASSWORD_DONE_MESSAGE,
} from '../utils/passwordLink';

// Public page behind the emailed single-use link (self-service reset, invite, coach / owner reset).
// It works signed in or out; a successful reset revokes every session server-side.
export function ResetPassword() {
  const location = useLocation();
  const navigate = useNavigate();
  const { authenticated, logout } = useSession();
  const link = useMemo(() => readResetLinkParams(location.search), [location.search]);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [linkInvalid, setLinkInvalid] = useState(!link);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!link || saving) return;
    setError('');
    const validationError = validateNewPassword({ newPassword, confirmPassword });
    if (validationError) return setError(validationError);

    try {
      setSaving(true);
      await resetPasswordWithLink({ userId: link.userId, token: link.token, newPassword });
      setNewPassword('');
      setConfirmPassword('');
      // The server signed out every session of this account, so drop the local one too.
      if (authenticated) await logout();
      setDone(true);
    } catch (err) {
      const message = passwordLinkThrottledMessage(err) ?? toApiError(err).message;
      if (isInvalidLinkMessage(message)) setLinkInvalid(true);
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  const describedBy = error ? 'reset-password-error' : 'reset-password-rule';

  return (
    <div className="app-screen flex flex-col text-g-text">
      <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col gap-6 px-4 pb-6 pt-6 sm:px-6 lg:justify-center lg:py-12">
        <div className="flex items-center justify-between gap-3">
          <AuthBrand to="/welcome" />
          <LanguageToggle />
        </div>

        <GlassCard as="section" padding="lg" className="flex w-full min-w-0 flex-col gap-5" aria-labelledby="reset-password-title">
          <div className="flex flex-col gap-1">
            <h1 id="reset-password-title" className="g-h1">{done ? t('Password set') : t('Choose a new password')}</h1>
            {!done && !linkInvalid ? (
              <p id="reset-password-rule" className="g-sub t-small m-0">
                {t('Use at least {min} characters.', { min: PASSWORD_MIN_LENGTH })}
              </p>
            ) : null}
          </div>

          {done ? (
            <>
              <p role="status" className="t-small m-0 text-g-accent">{t(RESET_PASSWORD_DONE_MESSAGE)}</p>
              <button type="button" onClick={() => navigate('/login', { replace: true })} className="g-btn g-btn-accent g-btn-block h-[52px] t-lead">
                {t('Sign in')}
              </button>
            </>
          ) : linkInvalid ? (
            <>
              <p role="alert" className="t-small m-0 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5 text-[var(--g-negative)]">
                {error || t(RESET_LINK_INVALID_MESSAGE)}
              </p>
              <p className="g-hint m-0 text-g-text-2">
                {t('To get a new link, use Forgot password? on the sign-in screen, or ask your coach to reset your password.')}
              </p>
              <Link to="/login" className="g-btn g-btn-accent g-btn-block h-[52px] t-lead no-underline">
                {t('Go to sign in')}
              </Link>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
              className="flex flex-col gap-4"
              noValidate
            >
              <div className="g-field">
                <label htmlFor="reset-new-password">{t('New password')}</label>
                <GlassPasswordInput
                  id="reset-new-password"
                  name="newPassword"
                  placeholder={t('New password')}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  aria-describedby={describedBy}
                  aria-invalid={error ? true : undefined}
                />
              </div>
              <div className="g-field">
                <label htmlFor="reset-confirm-password">{t('Confirm new password')}</label>
                <GlassPasswordInput
                  id="reset-confirm-password"
                  name="confirmPassword"
                  placeholder={t('Confirm new password')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  aria-describedby={error ? describedBy : undefined}
                  aria-invalid={error ? true : undefined}
                />
              </div>
              {error ? (
                <p
                  id="reset-password-error"
                  role="alert"
                  className="t-small m-0 rounded-g-md border border-[rgba(255,122,92,0.35)] bg-[rgba(255,122,92,0.08)] p-3.5 text-[var(--g-negative)]"
                >
                  {error}
                </p>
              ) : null}
              <button type="submit" disabled={saving} aria-busy={saving || undefined} className="g-btn g-btn-accent g-btn-block h-[52px] t-lead">
                {saving ? (
                  <>
                    <Loader2 className="animate-spin" aria-hidden="true" />
                    {t('Saving password...')}
                  </>
                ) : (
                  t('Set password')
                )}
              </button>
            </form>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
