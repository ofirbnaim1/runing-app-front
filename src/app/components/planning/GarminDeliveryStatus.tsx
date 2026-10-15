import { AlertCircle, Loader2, Watch } from 'lucide-react';
import { cn } from '../ui/utils';
import type { DeliveryStatusUi, DeliveryTone } from '../../utils/garminDelivery';

const ICON_CLASS: Record<DeliveryTone, string> = {
  planned: 'text-planned',
  neutral: 'text-g-muted',
  missed: 'text-missed',
};

type GarminDeliveryStatusProps = {
  delivery: DeliveryStatusUi;
  /** Called with the action's route (Connect / Reconnect Garmin). Without it the action is hidden. */
  onAction?: (path: string) => void;
  className?: string;
};

/** Whether a scheduled workout reached Garmin. Copy comes from utils/garminDelivery. */
export function GarminDeliveryStatus({ delivery, onAction, className }: GarminDeliveryStatusProps) {
  const Icon = delivery.state === 'failed' ? AlertCircle : delivery.state === 'sending' ? Loader2 : Watch;
  const action = onAction ? delivery.action : null;

  return (
    <section
      aria-labelledby="garmin-delivery-title"
      data-delivery-state={delivery.state}
      className={cn('g-tile flex min-w-0 items-start gap-3 p-3.5', delivery.tone === 'missed' && 'border-missed/40', className)}
    >
      <Icon aria-hidden="true" className={cn('mt-0.5 h-4 w-4 shrink-0', ICON_CLASS[delivery.tone], delivery.state === 'sending' && 'animate-spin')} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="g-h3 m-0 break-words" id="garmin-delivery-title">{delivery.title}</h2>
        {delivery.hint ? <p className="g-small g-sub m-0 break-words">{delivery.hint}</p> : null}
        {action ? (
          <button type="button" className="g-btn mt-1.5 self-start" onClick={() => onAction?.(action.path)}>
            {action.label}
          </button>
        ) : null}
      </div>
    </section>
  );
}
