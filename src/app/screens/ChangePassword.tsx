import { useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { GlassPasswordInput } from '../components/auth/GlassPasswordInput';
import { PageHeader } from '../components/glass';
import { changePassword } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { useNavigate } from 'react-router';
import { PageBackNavigation } from '../components/PageBackNavigation';
import { PASSWORD_MIN_LENGTH, validatePasswordChange } from '../utils/passwordPolicy';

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

  const handleBackToLogin = async () => {
    setError('');
    setSuccess('');
    await logout();
    navigate('/login', { replace: true });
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
      setSuccess('Password updated successfully.');
      await refresh();
      navigate('/', { replace: true });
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
          <PageBackNavigation fallback={{ to: '/settings', label: 'Settings' }} />
        ) : null}
        eyebrow={mustChangePassword ? 'Account security' : undefined}
        title="Change Password"
        subtitle={<span id="change-password-rule">Update your account password (minimum {PASSWORD_MIN_LENGTH} characters).</span>}
      />

      <section className="g-solid g-card g-pad-lg flex w-full max-w-[520px] min-w-0 flex-col gap-4" aria-label="New password">
        {mustChangePassword ? (
          <p className="m-0 flex items-start gap-2.5 rounded-g-md border border-[rgba(245,199,107,0.35)] bg-[rgba(245,199,107,0.08)] p-3.5 text-sm text-[var(--g-warning)]" role="note">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            You are using a temporary password. Please choose a new password to continue.
          </p>
        ) : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="flex flex-col gap-4"
        >
          <div className="g-field">
            <label htmlFor="current-password">Current password</label>
            <GlassPasswordInput
              id="current-password"
              name="currentPassword"
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              aria-describedby={error ? describedBy : undefined}
            />
          </div>
          <div className="g-field">
            <label htmlFor="new-password">New password</label>
            <GlassPasswordInput
              id="new-password"
              name="newPassword"
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              aria-describedby={describedBy}
            />
          </div>
          <div className="g-field">
            <label htmlFor="confirm-password">Confirm new password</label>
            <GlassPasswordInput
              id="confirm-password"
              name="confirmPassword"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              aria-describedby={error ? describedBy : undefined}
            />
          </div>
          {error ? <p id="change-password-error" role="alert" className="m-0 text-sm text-[var(--g-negative)]">{error}</p> : null}
          {success ? <p role="status" className="m-0 text-sm text-g-accent">{success}</p> : null}
          <div className="flex flex-col gap-2.5">
            <button type="submit" disabled={saving} className="g-btn g-btn-accent g-btn-block h-12">
              {saving ? (
                <>
                  <Loader2 className="animate-spin" aria-hidden="true" />
                  Updating password...
                </>
              ) : 'Update Password'}
            </button>
            {(mustChangePassword || error) ? (
              <button type="button" onClick={() => void handleBackToLogin()} className="g-btn g-btn-block h-12">
                Back to login
              </button>
            ) : null}
          </div>
        </form>
      </section>
    </div>
  );
}
