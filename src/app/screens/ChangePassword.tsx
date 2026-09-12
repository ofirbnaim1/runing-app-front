import { useState } from 'react';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { PasswordInput } from '../components/ui/password-input';
import { changePassword } from '../api/runcompare';
import { toApiError } from '../api/client';
import { useSession } from '../session-provider';
import { useNavigate } from 'react-router';
import { PageBackNavigation } from '../components/PageBackNavigation';

export function ChangePassword() {
  const passwordMinLength = 3;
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
    if (!currentPassword.trim()) return setError('Current password is required.');
    if (!newPassword.trim()) return setError('New password is required.');
    if (newPassword.length < passwordMinLength) return setError(`New password must be at least ${passwordMinLength} characters.`);
    if (newPassword !== confirmPassword) return setError('New password and confirmation do not match.');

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

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pt-safe pt-8 pb-4">
        {!mustChangePassword ? (
          <PageBackNavigation fallback={{ to: '/settings', label: 'Settings' }} className="mb-2" />
        ) : null}
        <h1 className="text-2xl font-bold">Change Password</h1>
        <p className="text-sm text-zinc-400 mt-2">Update your account password (minimum {passwordMinLength} characters).</p>
      </div>
      <div className="px-4">
        <Card className="space-y-3 border-zinc-800 bg-zinc-900/60 p-4">
          {mustChangePassword ? (
            <p className="text-xs text-amber-200">
              You are using a temporary password. Please choose a new password to continue.
            </p>
          ) : null}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-3"
          >
            <div className="space-y-2">
              <label htmlFor="current-password" className="text-sm font-medium text-zinc-300">
                Current password
              </label>
            <PasswordInput
              id="current-password"
              name="currentPassword"
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              className="border-zinc-700 bg-zinc-900"
            />
            </div>
            <div className="space-y-2">
              <label htmlFor="new-password" className="text-sm font-medium text-zinc-300">
                New password
              </label>
            <PasswordInput
              id="new-password"
              name="newPassword"
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              className="border-zinc-700 bg-zinc-900"
            />
            </div>
            <div className="space-y-2">
              <label htmlFor="confirm-password" className="text-sm font-medium text-zinc-300">
                Confirm new password
              </label>
            <PasswordInput
              id="confirm-password"
              name="confirmPassword"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              autoCapitalize="none"
              autoCorrect="off"
              className="border-zinc-700 bg-zinc-900"
            />
            </div>
            {error ? <p className="text-xs text-red-300">{error}</p> : null}
            {success ? <p className="text-xs text-emerald-300">{success}</p> : null}
            <div className="space-y-2">
              <Button type="submit" disabled={saving} className="w-full">
                {saving ? 'Updating password...' : 'Update Password'}
              </Button>
              {(mustChangePassword || error) ? (
                <Button type="button" variant="outline" onClick={() => void handleBackToLogin()} className="w-full border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800 hover:text-white">
                  Back to login
                </Button>
              ) : null}
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
