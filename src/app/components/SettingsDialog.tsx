import { useState } from 'react';
import { KeyRound, LogOut, Settings, User, Shield } from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { useSession } from '../session-provider';
import { changePassword } from '../api/runcompare';
import { toApiError } from '../api/client';

export function SettingsDialog() {
  const navigate = useNavigate();
  const { athleteEmail, garmin, logout } = useSession();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const handleChangePassword = async () => {
    setPasswordError('');
    setPasswordMessage('');

    if (!currentPassword.trim()) {
      setPasswordError('Current password is required.');
      return;
    }
    if (!newPassword.trim()) {
      setPasswordError('New password is required.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    try {
      setSavingPassword(true);
      await changePassword({
        currentPassword,
        newPassword,
      });
      setPasswordMessage('Password updated.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(toApiError(err).message);
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button className="w-10 h-10 rounded-full bg-zinc-900 hover:bg-zinc-800 flex items-center justify-center transition-colors border border-zinc-800">
          <Settings className="w-5 h-5 text-zinc-400" />
        </button>
      </DialogTrigger>
      <DialogContent className="bg-zinc-900 border-zinc-800 text-white max-w-sm">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription className="text-zinc-400">
            Manage your account and preferences
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 mt-4">
          {/* Account Info */}
          <Card className="p-4 bg-zinc-950/50 border-zinc-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center">
                <User className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <div className="text-sm font-medium">{garmin?.connected ? 'Garmin Connected' : 'Garmin Not Connected'}</div>
                <div className="text-xs text-zinc-500">{athleteEmail || 'No athlete email stored'}</div>
              </div>
            </div>
          </Card>

          {/* Security */}
          <Card className="p-4 bg-zinc-950/50 border-zinc-800">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              <div>
                <div className="text-sm font-medium mb-1">Data Privacy</div>
                <p className="text-xs text-zinc-400">
                  Your workout data is encrypted and stored securely. We never share your information.
                </p>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-zinc-950/50 border-zinc-800 space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-400" />
              <div className="text-sm font-medium">Change Password</div>
            </div>
            <Input
              type="password"
              placeholder="Current password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className="border-zinc-700 bg-zinc-900"
            />
            <Input
              type="password"
              placeholder="New password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className="border-zinc-700 bg-zinc-900"
            />
            <Input
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="border-zinc-700 bg-zinc-900"
            />
            {passwordMessage ? <p className="text-xs text-emerald-300">{passwordMessage}</p> : null}
            {passwordError ? <p className="text-xs text-red-300">{passwordError}</p> : null}
            <Button type="button" onClick={() => void handleChangePassword()} disabled={savingPassword} className="w-full">
              {savingPassword ? 'Updating password...' : 'Change Password'}
            </Button>
          </Card>

          <button
            onClick={handleLogout}
            className="w-full py-3 px-4 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 hover:border-zinc-600 rounded-lg text-zinc-100 font-medium transition-all duration-200 flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Log out
          </button>

          <p className="text-xs text-zinc-500 text-center">
            Logging out only clears local app session.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
