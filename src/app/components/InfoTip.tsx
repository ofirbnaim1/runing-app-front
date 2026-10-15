import { Info } from 'lucide-react';
import { t } from '../i18n/i18n.ts';

interface InfoTipProps {
  message: string;
}

export function InfoTip({ message }: InfoTipProps) {
  return (
    <div className="flex items-start gap-2 p-3 bg-blue-500/5 border border-blue-500/20 rounded-lg">
      <Info className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
      <p className="text-xs text-blue-300/90">{t(message)}</p>
    </div>
  );
}
