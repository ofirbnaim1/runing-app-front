import { useState } from 'react';
import { CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { GlassPasswordInput } from '../components/auth/GlassPasswordInput';
import { PageHeader } from '../components/glass';
import { changePassword } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { useNavigate } from 'react-router';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { PASSWORD_MIN_LENGTH, validatePasswordChange } from '../utils/passwordPolicy';
import { t } from '../i18n/i18n.ts';

export function ChangePassword() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const navigate = useNavigate();
  const { authContext, refresh, logout } = useSession();
  const mustChangePassword = Boolean(authContext?.mustChangePassword);

  // Only offered during a forced password change, where there is no app to go back to.
  const handleBackToLogin = async () => {
    setError('');
    setSuccess('');
    await logout();
    navigate('/login', { replace: true });
  };

  // Refreshing the session clears mustChangePassword; this screen unmounts while it loads.
  const handleContinue = async () => {
    await refresh();
    navigate('/', { replace: true });
  };

  const submit = async () => {
    setError('');
    setSuccess('');
    const validationError = validatePasswordChange({ currentPassword, newPassword, confirmPassword });
    if (validationError) return setError(validationError);

    try {
      setSaving(true);
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      // Stay on this screen so the confirmation can be read; the next step is the person's choice.
      setSuccess(t('Your password is updated.'));
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const describedBy = error ? 'change-password-error' : 'change-password-rule';

  return (
    <div className="flex w-full min-w-0 flex-col gap-5 px-4 pb-24 pt-safe pt-6 lg:px-0 lg:pb-0 lg:pt-0">
      <PageHeader
        leading={!mustChangePassword ? (
          <PageBackNavigation fallback={{ to: '/me', label: t('You') }} />
        ) : null}
        eyebrow={mustChangePassword ? t('Account security') : undefined}
        title={t('Change Password')}
        subtitle={<span id="change-password-rule">{t('Update your account password (minimum {min} characters).', { min: PASSWORD_MIN_LENGTH })}</span>}
      />

      <section className="g-solid g-card g-pad-lg flex w-full max-w-[520px] min-w-0 flex-col gap-4" aria-label={t('New password')}>
        {mustChangePassword && !success ? (
          <p className="m-0 flex items-start gap-2.5 rounded-g-md border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.08)] p-3.5 text-sm text-[var(--g-warning)]" role="note">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {t('You are using a temporary password. Please choose a new password to continue.')}
          </p>
        ) : null}
        {success ? (
          <div className="flex flex-col gap-4">
            <p role="status" className="m-0 flex items-start gap-2.5 text-sm text-g-accent">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {success}
            </p>
            {mustChangePassword ? (
              <button type="button" onClick={() => void handleContinue()} className="g-btn g-btn-accent g-btn-block h-12">
                {t('Continue')}
              </button>
            ) : (
              <button type="button" onClick={() => navigate('/me')} className="g-btn g-btn-accent g-btn-block h-12">
                {t('Back to You')}
              </button>
            )}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="flex flex-col gap-4"
          >
            <div className="g-field">
              <label htmlFor="current-password">{mustChangePassword ? t('Your temporary password') : t('Current password')}</label>
              <GlassPasswordInput
                id="current-password"
                name="currentPassword"
                placeholder={mustChangePassword ? t('Your temporary password') : t('Current password')}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                autoCapitalize="none"
                autoCorrect="off"
                aria-describedby={error ? describedBy : undefined}
              />
            </div>
            <div className="g-field">
              <label htmlFor="new-password">{t('New password')}</label>
              <GlassPasswordInput
                id="new-password"
                name="newPassword"
                placeholder={t('New password')}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                aria-describedby={describedBy}
              />
            </div>
            <div className="g-field">
              <label htmlFor="confirm-password">{t('Confirm new password')}</label>
              <GlassPasswordInput
                id="confirm-password"
                name="confirmPassword"
                placeholder={t('Confirm new password')}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                autoCapitalize="none"
                autoCorrect="off"
                aria-describedby={error ? describedBy : undefined}
              />
            </div>
            {error ? <p id="change-password-error" role="alert" className="m-0 text-sm text-[var(--g-negative)]">{error}</p> : null}
            <div className="flex flex-col gap-2.5">
              <button type="submit" disabled={saving} className="g-btn g-btn-accent g-btn-block h-12">
                {saving ? (
                  <>
                    <Loader2 className="animate-spin" aria-hidden="true" />
                    {t('Updating password...')}
                  </>
                ) : t('Update Password')}
              </button>
              {mustChangePassword ? (
                <button type="button" onClick={() => void handleBackToLogin()} className="g-btn g-btn-block h-12">
                  {t('Sign out')}
                </button>
              ) : null}
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
