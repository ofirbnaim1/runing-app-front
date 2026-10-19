import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { GlassCard } from './GlassCard';
import { CardFooter } from './CardHeaderAction';
import { cn } from '../ui/utils';
import { readCardOpen, writeCardOpen } from '../../utils/collapsibleState';

export type CollapsibleCardProps = {
  /** Stable id; the open/closed state is remembered under it. Also the anchor id of the card. */
  cardId: string;
  /** Key for the remembered state; defaults to cardId. */
  storageId?: string;
  title: ReactNode;
  description?: ReactNode;
  defaultOpen?: boolean;
  /** Opens the card (without changing the remembered choice), e.g. when a field inside has an error. */
  forceOpen?: boolean;
  className?: string;
  /** Called after the person opens or closes the card (not for forceOpen or the #hash opening). */
  onToggle?: (open: boolean) => void;
  /** The shared card-level action (CardHeaderAction) shown at the bottom-left corner of the open body. */
  action?: ReactNode;
  children: ReactNode;
};

/**
 * A card whose body can be folded away. Disclosure pattern: the heading holds a real button with
 * aria-expanded and aria-controls. The body stays mounted (hidden) so form state is never lost.
 */
export function CollapsibleCard({ cardId, storageId, title, description, defaultOpen = false, forceOpen = false, className, onToggle, action, children }: CollapsibleCardProps) {
  const uid = useId();
  const bodyId = `${uid}-body`;
  const [open, setOpen] = useState(() => readCardOpen(storageId ?? cardId, defaultOpen));
  const expanded = open || forceOpen;

  // A link to "#card-id" (for example "edit inputs" under the training zones) opens the card it points at.
  useEffect(() => {
    const openFromHash = () => {
      if (window.location.hash === `#${cardId}`) setOpen(true);
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, [cardId]);

  const toggle = () => {
    const next = !expanded;
    setOpen(next);
    writeCardOpen(storageId ?? cardId, next);
    onToggle?.(next);
  };

  return (
    <GlassCard as="section" id={cardId} data-collapsible-card data-open={expanded ? 'true' : 'false'} className={cn('flex min-w-0 scroll-mt-24 flex-col gap-3', className)}>
      <div className="flex min-w-0 items-center gap-3">
      <h3 className="m-0 min-w-0 flex-1">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={toggle}
          className="flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 text-start text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--g-accent)]"
        >
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="g-h3 break-words">{title}</span>
            {description && !expanded ? <span className="g-small g-muted break-words font-normal">{description}</span> : null}
          </span>
          <ChevronDown aria-hidden="true" className={cn('h-5 w-5 shrink-0 text-g-muted transition-transform', expanded && 'rotate-180')} />
        </button>
      </h3>
      </div>
      <div id={bodyId} hidden={!expanded} className="flex min-w-0 flex-col gap-3">
        {description && expanded ? <p className="g-small g-muted m-0">{description}</p> : null}
        {children}
        {action ? <CardFooter>{action}</CardFooter> : null}
      </div>
    </GlassCard>
  );
}
