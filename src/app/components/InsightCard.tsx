import { Sparkles } from 'lucide-react';
import { Card } from './ui/card';

interface Insight {
  text: string;
  isPositive: boolean;
}

interface InsightCardProps {
  insights: Insight[];
}

export function InsightCard({ insights }: InsightCardProps) {
  return (
    <Card className="p-4 bg-gradient-to-br from-blue-500/10 via-purple-500/10 to-blue-500/5 border-blue-500/30">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center flex-shrink-0">
          <Sparkles className="w-5 h-5 text-blue-400" />
        </div>
        <div className="flex-1">
          <h3 className="font-medium mb-2 text-white">Performance Insights</h3>
          <div className="space-y-1.5">
            {insights.map((insight, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <div className={`w-1.5 h-1.5 rounded-full ${insight.isPositive ? 'bg-emerald-400' : 'bg-red-400'}`} />
                <p className="text-sm text-zinc-200" dangerouslySetInnerHTML={{ __html: insight.text }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
