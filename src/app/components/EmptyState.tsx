import { LucideIcon } from 'lucide-react';
import { Card } from './ui/card';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <Card className="p-8 bg-zinc-900/50 border-zinc-800 text-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-16 h-16 rounded-full bg-zinc-800/50 flex items-center justify-center">
          <Icon className="w-8 h-8 text-zinc-500" />
        </div>
        <div>
          <h3 className="font-medium text-white mb-1">{title}</h3>
          <p className="text-sm text-zinc-400">{description}</p>
        </div>
        {action && (
          <button
            onClick={action.onClick}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg text-sm font-medium hover:bg-blue-600 transition-colors"
          >
            {action.label}
          </button>
        )}
      </div>
    </Card>
  );
}
