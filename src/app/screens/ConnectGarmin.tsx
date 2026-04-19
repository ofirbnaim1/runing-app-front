import { useState } from 'react';
import { ArrowLeft, Shield, Activity, Heart, TrendingUp, AlertCircle } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Card } from '../components/ui/card';

export function ConnectGarmin() {
  const navigate = useNavigate();

  const handleConnect = () => {
    // Navigate to loading screen
    navigate('/garmin-loading');

    // Simulate OAuth redirect
    setTimeout(() => {
      // Randomly succeed or fail for demo purposes
      const success = Math.random() > 0.2; // 80% success rate
      if (success) {
        navigate('/garmin-success');
      } else {
        navigate('/garmin-error');
      }
    }, 3000);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col">
      {/* Header */}
      <div className="px-4 pt-8 pb-4">
        <Link to="/login" className="flex items-center gap-2 text-zinc-400 hover:text-white transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-sm">Back</span>
        </Link>
      </div>

      {/* Content */}
      <div className="flex-1 flex flex-col justify-center px-6 pb-12">
        <div className="max-w-md mx-auto w-full">
          {/* Garmin Logo Placeholder */}
          <div className="mb-8 flex justify-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 flex items-center justify-center shadow-xl shadow-blue-600/30">
              <Activity className="w-8 h-8 text-white" strokeWidth={2.5} />
            </div>
          </div>

          {/* Title */}
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold mb-3">Connect your Garmin account</h1>
            <p className="text-zinc-400 leading-relaxed">
              Link your Garmin to unlock intelligent workout analysis and performance insights
            </p>
          </div>

          {/* Why Connect Section */}
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-zinc-300 mb-3">What we'll access:</h3>
            <div className="space-y-2">
              <Card className="p-3 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                    <TrendingUp className="w-4 h-4 text-blue-400" />
                  </div>
                  <div className="text-sm text-zinc-300">Workout activities and splits</div>
                </div>
              </Card>

              <Card className="p-3 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-red-500/10 flex items-center justify-center flex-shrink-0">
                    <Heart className="w-4 h-4 text-red-400" />
                  </div>
                  <div className="text-sm text-zinc-300">Heart rate and health data</div>
                </div>
              </Card>

              <Card className="p-3 bg-zinc-900/50 border-zinc-800">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center flex-shrink-0">
                    <Activity className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="text-sm text-zinc-300">Performance metrics and stats</div>
                </div>
              </Card>
            </div>
          </div>

          {/* Trust Message */}
          <Card className="p-4 bg-blue-500/5 border-blue-500/20 mb-6">
            <div className="flex items-start gap-3">
              <Shield className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-medium text-blue-400 mb-1">Your data is secure</h4>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  We only use your data for analysis and performance insights. We never share your information with third parties.
                </p>
              </div>
            </div>
          </Card>

          {/* Connect Button */}
          <button
            onClick={handleConnect}
            className="w-full py-4 px-6 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 rounded-xl font-semibold text-white shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 transition-all duration-200"
          >
            Connect to Garmin
          </button>

          {/* Secondary Action */}
          <button
            onClick={() => navigate('/')}
            className="w-full mt-3 py-3 px-6 text-zinc-400 hover:text-white text-sm transition-colors"
          >
            Skip for now
          </button>

          {/* Privacy Note */}
          <div className="mt-6 text-center">
            <p className="text-xs text-zinc-500">
              By connecting, you agree to our Terms of Service and Privacy Policy
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
