import { XCircle, RefreshCw, HelpCircle, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Card } from '../components/ui/card';

export function GarminError() {
  const navigate = useNavigate();

  const handleTryAgain = () => {
    navigate('/connect-garmin');
  };

  const handleGoBack = () => {
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center px-6">
      <div className="max-w-md w-full">
        {/* Error Icon */}
        <div className="mb-8 flex justify-center">
          <div className="w-24 h-24 rounded-full bg-gradient-to-br from-red-500/20 to-red-600/20 border-2 border-red-500/30 flex items-center justify-center shadow-xl shadow-red-500/20">
            <XCircle className="w-14 h-14 text-red-400" strokeWidth={2} />
          </div>
        </div>

        {/* Title */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-3">Connection failed</h1>
          <p className="text-zinc-400 leading-relaxed">
            We couldn't connect to your Garmin account. This might be due to a network issue or authorization denial.
          </p>
        </div>

        {/* Common Issues */}
        <Card className="p-4 bg-zinc-900/50 border-zinc-800 mb-6">
          <div className="flex items-start gap-3 mb-3">
            <HelpCircle className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-medium mb-2">Common issues:</h3>
              <ul className="text-xs text-zinc-400 space-y-1.5">
                <li className="flex items-start gap-2">
                  <span className="text-blue-400 mt-1">•</span>
                  <span>Check your internet connection</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-blue-400 mt-1">•</span>
                  <span>Make sure you approved the authorization request</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-blue-400 mt-1">•</span>
                  <span>Verify your Garmin credentials are correct</span>
                </li>
              </ul>
            </div>
          </div>
        </Card>

        {/* Action Buttons */}
        <div className="space-y-3">
          <button
            onClick={handleTryAgain}
            className="w-full py-4 px-6 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 rounded-xl font-semibold text-white shadow-lg shadow-blue-500/30 hover:shadow-blue-500/40 transition-all duration-200 flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-5 h-5" />
            Try again
          </button>

          <button
            onClick={handleGoBack}
            className="w-full py-3 px-6 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 rounded-xl font-medium text-white transition-all duration-200 flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-5 h-5" />
            Go to dashboard
          </button>
        </div>

        {/* Help Link */}
        <div className="mt-6 text-center">
          <button className="text-sm text-blue-400 hover:text-blue-300 transition-colors">
            Contact support for help
          </button>
        </div>
      </div>
    </div>
  );
}
