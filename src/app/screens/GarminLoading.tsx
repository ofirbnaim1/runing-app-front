import { Loader2, Shield } from 'lucide-react';
import { useEffect, useState } from 'react';

export function GarminLoading() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // Simulate progress
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 2) return 2;
        return prev + 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6"
      style={{
        background: 'radial-gradient(circle at center, rgb(59, 130, 246, 0.05) 0%, rgb(9, 9, 11) 50%)'
      }}
    >
      <div className="max-w-md w-full text-center">
        {/* Animated Loader */}
        <div className="mb-8 flex justify-center">
          <div className="relative">
            <div className="w-20 h-20 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shadow-2xl shadow-blue-500/30 animate-pulse">
              <Loader2 className="w-10 h-10 text-white animate-spin" />
            </div>
            {/* Outer ring */}
            <div className="absolute inset-0 w-20 h-20 rounded-full border-4 border-blue-500/20 animate-ping" />
          </div>
        </div>

        {/* Loading Text */}
        <h2 className="text-2xl font-bold mb-2">Connecting to Garmin</h2>
        <p className="text-zinc-400 mb-8">
          Redirecting you to Garmin's secure authentication...
        </p>

        {/* Progress Steps */}
        <div className="space-y-3 mb-8">
          <div className="flex items-center gap-3 text-sm">
            <div className={`w-2 h-2 rounded-full transition-all duration-300 ${progress >= 0 ? 'bg-blue-500' : 'bg-zinc-700'} ${progress === 0 ? 'animate-pulse' : ''}`} />
            <span className={`transition-colors duration-300 ${progress >= 0 ? 'text-zinc-300' : 'text-zinc-600'}`}>Establishing secure connection</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <div className={`w-2 h-2 rounded-full transition-all duration-300 ${progress >= 1 ? 'bg-blue-500' : 'bg-zinc-700'} ${progress === 1 ? 'animate-pulse' : ''}`} />
            <span className={`transition-colors duration-300 ${progress >= 1 ? 'text-zinc-300' : 'text-zinc-600'}`}>Verifying credentials</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <div className={`w-2 h-2 rounded-full transition-all duration-300 ${progress >= 2 ? 'bg-blue-500' : 'bg-zinc-700'} ${progress === 2 ? 'animate-pulse' : ''}`} />
            <span className={`transition-colors duration-300 ${progress >= 2 ? 'text-zinc-300' : 'text-zinc-600'}`}>Syncing data</span>
          </div>
        </div>

        {/* Security Badge */}
        <div className="inline-flex items-center gap-2 px-4 py-2 bg-zinc-900/50 border border-zinc-800 rounded-full text-xs text-zinc-400">
          <Shield className="w-3 h-3 text-emerald-400" />
          <span>Secure OAuth 2.0 Connection</span>
        </div>
      </div>
    </div>
  );
}
