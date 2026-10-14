import { useState } from 'react';
import { ArrowLeft, Loader2, Lock, Mail } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { PasswordInput } from '../components/ui/password-input';
import { hasCoachWorkspace, shouldUseOwnerDashboardAsDefault, useSession } from '../session-provider';
import { toApiError } from '../api/client';
import { isRejectedLogin, LOGIN_FAILED_MESSAGE, loginThrottledMessage } from '../utils/loginFailure';

// Self-service reset is disabled on the server until an emailed reset link exists.
export const PASSWORD_RESET_HELP_MESSAGE = 'Ask your coach to reset your password. Coaches can ask their club owner.';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showResetHelp, setShowResetHelp] = useState(false);
  const navigate = useNavigate();
  const { login } = useSession();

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
      navigate(nextTarget, { replace: true });
    } catch (err) {
      setError(loginThrottledMessage(err) ?? (isRejectedLogin(err) ? LOGIN_FAILED_MESSAGE : toApiError(err).message));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-screen bg-zinc-950 text-white flex flex-col">
      {/* Header */}
      <div className="px-4 pt-8 pb-4">
        <Link to="/welcome" className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm">Back</span>
        </Link>
      </div>

      {/* Content */}
      <div className="app-content flex-1 flex flex-col justify-center px-4 pb-10 sm:px-6">
        <div className="max-w-md mx-auto w-full">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-2">Welcome back</h1>
            <p className="text-zinc-400">Enter your credentials to continue</p>
          </div>

          <form onSubmit={handleContinue} className="space-y-6">
            {/* Email Input */}
            <div>
              <label className="text-sm font-medium mb-2 block text-zinc-300">Email address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-500" />
                <Input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-11 h-12 bg-zinc-900 border-zinc-800 text-white placeholder:text-zinc-500 focus:border-blue-500/50 focus:ring-blue-500/20"
                  required
                />
              </div>
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block text-zinc-300">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-500" />
                <PasswordInput
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-11 h-12 bg-zinc-900 border-zinc-800 text-white placeholder:text-zinc-500 focus:border-blue-500/50 focus:ring-blue-500/20"
                  required
                />
              </div>
            </div>

            {error && (
              <Card className="p-4 bg-red-500/5 border-red-500/20">
                <p className="text-sm text-red-200">{error}</p>
              </Card>
            )}

              <button
                type="button"
                onClick={() => setShowResetHelp((shown) => !shown)}
                aria-expanded={showResetHelp}
                className="w-full text-sm text-blue-300 hover:text-blue-200 transition-colors"
              >
                Forgot password?
              </button>

              {showResetHelp ? (
                <Card className="p-4 bg-zinc-800/40 border-zinc-700" role="status">
                  <p className="text-sm text-zinc-200">{PASSWORD_RESET_HELP_MESSAGE}</p>
                </Card>
              ) : null}

              {/* Continue Button */}
              <button
                type="submit"
                disabled={isLoading || !email || !password}
                className="w-full py-4 px-6 bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 rounded-xl font-semibold text-white shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 disabled:shadow-none transition-all duration-200 flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Signing in...
                  </>
                ) : (
                  'Continue'
                )}
              </button>
          </form>
        </div>
      </div>
    </div>
  );
}
