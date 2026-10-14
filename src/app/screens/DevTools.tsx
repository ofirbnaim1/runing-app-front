import { Trash2, CheckCircle2, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { useSession } from '../session-provider';

export function DevTools() {
  const navigate = useNavigate();
  const { authenticated, athleteEmail, garmin, login, logout, refresh } = useSession();
  const isConnected = garmin?.status === 'connected' || garmin?.status === 'syncing';

  const handleClearAuth = async () => {
    await logout();
    navigate('/welcome');
  };

  // Never hardcode credentials here. Put them in .env.development.local (git-ignored).
  const devLoginEmail = import.meta.env.VITE_DEV_LOGIN_EMAIL || athleteEmail || '';
  const devLoginPassword = import.meta.env.VITE_DEV_LOGIN_PASSWORD || '';
  const canSetAuth = Boolean(devLoginEmail && devLoginPassword);

  const handleSetAuth = async () => {
    if (!canSetAuth) return;
    await login(devLoginEmail, devLoginPassword);
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white px-6 py-12">
      <div className="max-w-md mx-auto">
        <h1 className="text-2xl font-bold mb-2">Dev Tools</h1>
        <p className="text-zinc-400 mb-8 text-sm">Testing utilities for authentication flow</p>

        <div className="space-y-4">
          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium">Auth Status</span>
              <span className={`text-xs px-2 py-1 rounded ${isConnected ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}`}>
                {authenticated ? (isConnected ? 'Connected' : garmin?.status || 'Authenticated') : 'Not Connected'}
              </span>
            </div>
            <div className="text-xs text-zinc-500">{athleteEmail || 'No athlete email stored'}</div>
          </Card>

          <div className="space-y-3">
            <button
              onClick={refresh}
              className="w-full py-3 px-4 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/30 rounded-lg text-blue-400 font-medium transition-all flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Refresh Bootstrap State
            </button>

            <button
              onClick={handleSetAuth}
              disabled={!canSetAuth}
              className="w-full py-3 px-4 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 rounded-lg text-emerald-400 font-medium transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4" />
              Set as Authenticated
            </button>
            {!canSetAuth ? (
              <p className="text-xs text-zinc-500">
                Set VITE_DEV_LOGIN_EMAIL and VITE_DEV_LOGIN_PASSWORD in .env.development.local to enable.
              </p>
            ) : null}

            <button
              onClick={handleClearAuth}
              className="w-full py-3 px-4 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 font-medium transition-all flex items-center justify-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              Clear Auth & Reset
            </button>
          </div>

          <div className="pt-6 space-y-2">
            <h3 className="text-sm font-semibold mb-3">Quick Navigation</h3>
            <button
              onClick={() => navigate('/welcome')}
              className="w-full py-2 px-4 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-sm text-zinc-300 transition-all"
            >
              Welcome Screen
            </button>
            <button
              onClick={() => navigate('/login')}
              className="w-full py-2 px-4 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-sm text-zinc-300 transition-all"
            >
              Login Screen
            </button>
            <button
              onClick={() => navigate('/connect-garmin')}
              className="w-full py-2 px-4 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-sm text-zinc-300 transition-all"
            >
              Connect Garmin
            </button>
            <button
              onClick={() => navigate('/')}
              className="w-full py-2 px-4 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg text-sm text-zinc-300 transition-all"
            >
              Dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
