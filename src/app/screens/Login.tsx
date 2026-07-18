import { useState } from 'react';
import { ArrowLeft, Copy, Loader2, Lock, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { PasswordInput } from '../components/ui/password-input';
import { hasCoachWorkspace, isDualOwnerCoach, isOwner, isOwnerOnly, shouldUseOwnerDashboardAsDefault, useSession } from '../session-provider';
import { toApiError } from '../api/client';
import { forgotPassword } from '../api/runcompare';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResetLoading, setIsResetLoading] = useState(false);
  const [error, setError] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [resetWarning, setResetWarning] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useSession();

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;

    setIsLoading(true);
    setError('');

    try {
      const auth = await login(email, password);
      const target = typeof location.state === 'object' && location.state && 'from' in location.state
        ? String((location.state as { from?: string }).from || '/')
        : '/';
      const nextTarget = shouldUseOwnerDashboardAsDefault(auth) ? '/owner' : target;
      console.info('[owner-debug] role', (auth.role || '').trim().toLowerCase() || 'unknown');
      console.info('[owner-debug] isGlobalOwner', Boolean(auth.isGlobalOwner));
      console.info('[owner-debug] isOwner', isOwner(auth));
      console.info('[owner-debug] hasCoachWorkspace', hasCoachWorkspace(auth));
      console.info('[owner-debug] isOwnerOnly', isOwnerOnly(auth));
      console.info('[owner-debug] isDualOwnerCoach', isDualOwnerCoach(auth));
      console.info('[owner-debug] ownerDashboardDefault', shouldUseOwnerDashboardAsDefault(auth));
      console.info('[owner-debug] current path', location.pathname);
      console.info('[owner-debug] redirect target', nextTarget);
      navigate(nextTarget, { replace: true });
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) return;

    setIsResetLoading(true);
    setError('');
    setResetWarning('');
    setResetSuccess('');
    setTemporaryPassword('');
    setCopyStatus('');

    try {
      const response = await forgotPassword(resetEmail.trim());
      if (response.temporaryPassword) {
        setTemporaryPassword(response.temporaryPassword);
        setResetSuccess('Temporary password generated successfully.');
      } else {
        setResetWarning(response.message || 'If the account exists, a temporary password can be generated.');
      }
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setIsResetLoading(false);
    }
  };

  const handleCopyTemporaryPassword = async () => {
    if (!temporaryPassword) return;

    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopyStatus('Copied.');
    } catch {
      setCopyStatus('Copy failed. Please copy manually.');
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

          {!showForgotPassword ? (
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

            {/* Info Card */}
            <Card className="p-4 bg-blue-500/5 border-blue-500/20">
              <p className="text-sm text-zinc-300">
                We&apos;ll create a secure auth session and load the right account context automatically.
              </p>
            </Card>

            {error && (
              <Card className="p-4 bg-red-500/5 border-red-500/20">
                <p className="text-sm text-red-200">{error}</p>
              </Card>
            )}

              <button
                type="button"
                onClick={() => {
                  setShowForgotPassword(true);
                  setResetEmail(email);
                  setError('');
                }}
                className="w-full text-sm text-blue-300 hover:text-blue-200 transition-colors"
              >
                Forgot password?
              </button>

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
          ) : (
            <form onSubmit={handleForgotPasswordSubmit} className="space-y-6">
              <div>
                <label className="text-sm font-medium mb-2 block text-zinc-300">Email address</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-500" />
                  <Input
                    type="email"
                    placeholder="you@example.com"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="pl-11 h-12 bg-zinc-900 border-zinc-800 text-white placeholder:text-zinc-500 focus:border-blue-500/50 focus:ring-blue-500/20"
                    required
                  />
                </div>
              </div>

              {resetSuccess ? (
                <Card className="p-4 bg-emerald-500/5 border-emerald-500/20 space-y-3">
                  <p className="text-sm text-emerald-200">{resetSuccess}</p>
                  {temporaryPassword ? (
                    <div className="rounded-lg border border-emerald-500/30 bg-zinc-900 px-3 py-2 flex items-center justify-between gap-3">
                      <span className="font-mono text-lg tracking-widest text-emerald-100">{temporaryPassword}</span>
                      <button type="button" onClick={handleCopyTemporaryPassword} className="text-emerald-200 hover:text-emerald-100">
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  ) : null}
                  <p className="text-xs text-amber-200">
                    This temporary password will not be shown again. Use it to log in, then choose a new password.
                  </p>
                  {copyStatus ? <p className="text-xs text-emerald-100">{copyStatus}</p> : null}
                </Card>
              ) : null}

              {resetWarning ? (
                <Card className="p-4 bg-zinc-800/40 border-zinc-700">
                  <p className="text-sm text-zinc-200">{resetWarning}</p>
                </Card>
              ) : null}

              {error ? (
                <Card className="p-4 bg-red-500/5 border-red-500/20">
                  <p className="text-sm text-red-200">{error}</p>
                </Card>
              ) : null}

              <button
                type="submit"
                disabled={isResetLoading || !resetEmail.trim()}
                className="w-full py-4 px-6 bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 rounded-xl font-semibold text-white shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 disabled:shadow-none transition-all duration-200 flex items-center justify-center gap-2"
              >
                {isResetLoading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Generating...
                  </>
                ) : (
                  'Generate Temporary Password'
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowForgotPassword(false);
                  setResetSuccess('');
                  setTemporaryPassword('');
                  setCopyStatus('');
                  setResetWarning('');
                }}
                className="w-full text-sm text-zinc-300 hover:text-white transition-colors"
              >
                Back to Login
              </button>
            </form>
          )}

          {/* Trust Indicators */}
          <div className="mt-8 text-center">
            <p className="text-xs text-zinc-500">
              Protected by end-to-end encryption
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
