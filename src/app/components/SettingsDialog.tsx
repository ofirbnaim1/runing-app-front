import { LogOut, Settings, User, Shield, KeyRound } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog';
import { Card } from './ui/card';
import { isGlobalOwner, useSession } from '../session-provider';
import { Button } from './ui/button';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';

export function SettingsDialog() {
  const navigate = useNavigate();
  const { athleteEmail, garmin, logout, authContext } = useSession();
  const globalOwner = isGlobalOwner(authContext);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const fullName = authContext?.user?.fullName?.trim() || authContext?.user?.displayName?.trim() || athleteEmail || 'User';
  const initials = fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'U';

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label="Settings" className="g-icon-btn">
          <Settings aria-hidden="true" />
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
              <Avatar className="w-10 h-10">
                {authContext?.user?.profileImageUrl ? <AvatarImage src={authContext.user.profileImageUrl} alt="Profile" /> : null}
                <AvatarFallback className="bg-blue-500/10 text-blue-400">{initials}</AvatarFallback>
              </Avatar>
              <div>
                <div className="text-sm font-medium">{globalOwner ? 'Global Owner Account' : garmin?.connected ? 'Garmin Connected' : 'Garmin Not Connected'}</div>
                <div className="text-xs text-zinc-500">{fullName} ({athleteEmail || authContext?.user?.email || 'No email'})</div>
                <div className="text-xs text-zinc-500 mt-1">Avatar: {initials}</div>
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
                  Your workout data is encrypted and stored securely. We never sell your information.
                </p>
                <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
                  <Link to="/privacy" className="g-link inline-flex min-h-11 items-center">Privacy Policy</Link>
                  <Link to="/terms" className="g-link inline-flex min-h-11 items-center">Terms of Service</Link>
                </p>
              </div>
            </div>
          </Card>

          {!globalOwner ? (
            <Button type="button" variant="outline" className="w-full border-zinc-700 justify-start" onClick={() => navigate('/profile')}>
              <User className="w-4 h-4 mr-2" />
              Profile
            </Button>
          ) : null}
          <Button type="button" variant="outline" className="w-full border-zinc-700 justify-start" onClick={() => navigate('/change-password')}>
            <KeyRound className="w-4 h-4 mr-2" />
            Change Password
          </Button>

          <button
            onClick={handleLogout}
            className="w-full py-3 px-4 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 hover:border-zinc-600 rounded-lg text-zinc-100 font-medium transition-all duration-200 flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Log out
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
