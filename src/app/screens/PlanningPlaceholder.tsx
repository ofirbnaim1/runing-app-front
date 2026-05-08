import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';

type PlanningPlaceholderProps = {
  title: string;
  description: string;
};

export function PlanningPlaceholder({ title, description }: PlanningPlaceholderProps) {
  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <Link to="/planning" className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Planning
        </Link>
        <h1 className="mt-3 text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-sm text-zinc-400">{description}</p>
      </div>

      <div className="px-4">
        <Card className="border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-sm text-zinc-300">Coming next in C2.3+.</p>
        </Card>
      </div>

      <BottomNav />
    </div>
  );
}
