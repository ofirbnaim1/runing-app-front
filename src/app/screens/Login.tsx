import { useState } from 'react';
import { ArrowLeft, Mail, Loader2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { resolveAuthenticatedRoute, useSession } from '../session-provider';
import { toApiError } from '../api/client';

export function Login() {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { login } = useSession();

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    setIsLoading(true);
    setError('');

    try {
      const bootstrap = await login(email);
      navigate(resolveAuthenticatedRoute(bootstrap.garmin), { replace: true });
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col">
      {/* Header */}
      <div className="px-4 pt-8 pb-4">
        <Link to="/welcome" className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm">Back</span>
        </Link>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col justify-center px-6 pb-20">
        <div className="max-w-md mx-auto w-full">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-2">Welcome back</h1>
            <p className="text-zinc-400">Enter your email to continue</p>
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

            {/* Info Card */}
            <Card className="p-4 bg-blue-500/5 border-blue-500/20">
              <p className="text-sm text-zinc-300">
                We&apos;ll store a secure backend session for this athlete before continuing to Garmin connection.
              </p>
            </Card>

            {error && (
              <Card className="p-4 bg-red-500/5 border-red-500/20">
                <p className="text-sm text-red-200">{error}</p>
              </Card>
            )}

            {/* Continue Button */}
            <button
              type="submit"
              disabled={isLoading || !email}
              className="w-full py-4 px-6 bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 rounded-xl font-semibold text-white shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 disabled:shadow-none transition-all duration-200 flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Starting session...
                </>
              ) : (
                'Continue'
              )}
            </button>
          </form>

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
