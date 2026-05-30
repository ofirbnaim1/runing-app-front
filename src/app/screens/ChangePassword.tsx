import { useState } from 'react';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Button } from '../components/ui/button';
import { changePassword } from '../api/runcompare';
import { toApiError } from '../api/client';
import { BottomNav } from '../components/BottomNav';
import { useSession } from '../session-provider';
import { useNavigate } from 'react-router';

export function ChangePassword() {
  const passwordMinLength = 3;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const navigate = useNavigate();
  const { authContext, refresh } = useSession();
  const mustChangePassword = Boolean(authContext?.mustChangePassword);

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
        <h1 className="text-2xl font-bold">Change Password</h1>
        <p className="text-sm text-zinc-400 mt-2">Update your account password (minimum {passwordMinLength} characters).</p>
      </div>
      <div className="px-4">
        <Card className="border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          {mustChangePassword ? (
            <p className="text-xs text-amber-200">
              You are using a temporary password. Please choose a new password to continue.
            </p>
          ) : null}
          <Input type="password" placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="border-zinc-700 bg-zinc-900" />
          <Input type="password" placeholder="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="border-zinc-700 bg-zinc-900" />
          <Input type="password" placeholder="Confirm new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="border-zinc-700 bg-zinc-900" />
          {error ? <p className="text-xs text-red-300">{error}</p> : null}
          {success ? <p className="text-xs text-emerald-300">{success}</p> : null}
          <Button type="button" onClick={() => void submit()} disabled={saving} className="w-full">
            {saving ? 'Updating password...' : 'Update Password'}
          </Button>
        </Card>
      </div>
      {!mustChangePassword ? <BottomNav /> : null}
    </div>
  );
}
