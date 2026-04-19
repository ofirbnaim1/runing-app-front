import { CheckCircle2, Activity, TrendingUp, Sparkles, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Card } from '../components/ui/card';
import { useEffect, useState } from 'react';

export function GarminSuccess() {
  const navigate = useNavigate();
  const [showContent, setShowContent] = useState(false);

  useEffect(() => {
    // Animate content in
    setTimeout(() => setShowContent(true), 100);
  }, []);

  const handleStart = () => {
    // Store auth state (in real app, this would be managed by auth context)
    localStorage.setItem('garmin_connected', 'true');
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6">
      <div className={`max-w-md w-full transition-all duration-500 ${showContent ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
        {/* Success Icon */}
        <div className="mb-8 flex justify-center">
          <div className="relative">
            <div className="w-24 h-24 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 flex items-center justify-center shadow-2xl shadow-emerald-500/30 animate-in zoom-in duration-300">
              <CheckCircle2 className="w-14 h-14 text-white" strokeWidth={2.5} />
            </div>
            {/* Success particles */}
            <div className="absolute inset-0 w-24 h-24 rounded-full border-4 border-emerald-500/20 animate-ping" />
          </div>
        </div>

        {/* Title */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-3">Garmin connected!</h1>
          <p className="text-zinc-400 leading-relaxed">
            Your account is now linked. We're ready to analyze your workouts and provide personalized insights.
          </p>
        </div>

        {/* Features Unlocked */}
        <div className="space-y-3 mb-8">
          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center flex-shrink-0">
                <Activity className="w-5 h-5 text-blue-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium mb-1">Workout Analysis</h3>
                <p className="text-xs text-zinc-400">Compare your runs and track performance trends</p>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-purple-500/10 flex items-center justify-center flex-shrink-0">
                <TrendingUp className="w-5 h-5 text-purple-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium mb-1">Progress Tracking</h3>
                <p className="text-xs text-zinc-400">Monitor weekly volume and pace improvements</p>
              </div>
            </div>
          </Card>

          <Card className="p-4 bg-zinc-900/50 border-zinc-800">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-sm font-medium mb-1">AI Insights</h3>
                <p className="text-xs text-zinc-400">Get personalized performance recommendations</p>
              </div>
            </div>
          </Card>
        </div>

        {/* CTA Button */}
        <button
          onClick={handleStart}
          className="w-full py-4 px-6 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 rounded-xl font-semibold text-white shadow-lg shadow-emerald-500/30 hover:shadow-emerald-500/40 transition-all duration-200 flex items-center justify-center gap-2"
        >
          Start analyzing your workouts
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Stats Preview */}
        <div className="mt-6 text-center">
          <p className="text-xs text-zinc-500">
            Syncing your latest activities...
          </p>
        </div>
      </div>
    </div>
  );
}
