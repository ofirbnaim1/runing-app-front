import { Activity, ChevronRight, Target, TrendingUp, BarChart3 } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '../components/ui/card';
import { useEffect, useState } from 'react';

export function Welcome() {
  const [showContent, setShowContent] = useState(false);

  useEffect(() => {
    // Animate content in
    setTimeout(() => setShowContent(true), 100);
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col"
      style={{
        background: 'radial-gradient(circle at top, rgb(59, 130, 246, 0.1) 0%, rgb(9, 9, 11) 50%)'
      }}
    >
      {/* Hero Section */}
      <div className="flex-1 flex flex-col justify-center px-6 pt-20 pb-12">
        <div className={`max-w-md mx-auto w-full text-center transition-all duration-700 ${showContent ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}>
          {/* Logo */}
          <div className="mb-8 flex justify-center">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shadow-2xl shadow-blue-500/30 animate-pulse">
              <Activity className="w-10 h-10 text-white" strokeWidth={2.5} />
            </div>
          </div>

          {/* App Name */}
          <h1 className="text-4xl font-bold mb-3 bg-gradient-to-r from-blue-400 via-purple-400 to-blue-400 bg-clip-text text-transparent animate-in fade-in duration-700">
            Welcome
          </h1>

          {/* Value Proposition */}
          <p className="text-lg text-zinc-300 mb-12 leading-relaxed">
            Track, compare and improve your running against your training plan
          </p>

          {/* Features */}
          <div className="space-y-3 mb-12">
            <Card className="p-3 bg-zinc-900/50 border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                  <TrendingUp className="w-5 h-5 text-blue-400" />
                </div>
                <div className="text-left">
                  <h3 className="text-sm font-medium mb-0.5">Compare Workouts</h3>
                  <p className="text-xs text-zinc-400">Analyze side-by-side</p>
                </div>
              </div>
            </Card>

            <Card className="p-3 bg-zinc-900/50 border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center flex-shrink-0">
                  <Target className="w-5 h-5 text-purple-400" />
                </div>
                <div className="text-left">
                  <h3 className="text-sm font-medium mb-0.5">Planned vs Actual</h3>
                  <p className="text-xs text-zinc-400">See how each run matched the plan, step by step</p>
                </div>
              </div>
            </Card>

            <Card className="p-3 bg-zinc-900/50 border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center flex-shrink-0">
                  <BarChart3 className="w-5 h-5 text-emerald-400" />
                </div>
                <div className="text-left">
                  <h3 className="text-sm font-medium mb-0.5">Track Progress</h3>
                  <p className="text-xs text-zinc-400">Monitor weekly trends and improvements</p>
                </div>
              </div>
            </Card>
          </div>

          {/* CTA Button */}
          <Link to="/login">
            <button className="w-full py-4 px-6 bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 rounded-xl font-semibold text-white shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 transition-all duration-200 flex items-center justify-center gap-2">
              Continue with Email
              <ChevronRight className="w-5 h-5" />
            </button>
          </Link>

          {/* Trust Message */}
          <p className="text-xs text-zinc-500 mt-6">
            Secure authentication · Your data stays private
          </p>
        </div>
      </div>

      {/* Dev Tools access: local development only, compiled out of production builds */}
      {import.meta.env.DEV ? (
        <Link to="/dev" className="fixed bottom-4 right-4 opacity-0 hover:opacity-100 transition-opacity">
          <button className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded text-xs text-zinc-500 hover:text-zinc-300 transition-colors">
            Dev Tools
          </button>
        </Link>
      ) : null}
    </div>
  );
}
