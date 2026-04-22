import { LogOut, Settings, User, Shield } from 'lucide-react';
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
import { disconnectGarmin } from '../api/runcompare';
import { useSession } from '../session-provider';

export function SettingsDialog() {
  const navigate = useNavigate();
  const { athleteEmail, logout } = useSession();

  const handleDisconnect = async () => {
    try {
      if (athleteEmail) {
        await disconnectGarmin(athleteEmail);
      }
    } finally {
      await logout();
      navigate('/welcome');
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
                <div className="text-sm font-medium">Garmin Connected</div>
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

          {/* Disconnect Button */}
          <button
            onClick={handleDisconnect}
            className="w-full py-3 px-4 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 hover:border-red-500/50 rounded-lg text-red-400 font-medium transition-all duration-200 flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Disconnect Garmin
          </button>

          <p className="text-xs text-zinc-500 text-center">
            You'll need to reconnect to access your workouts
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
